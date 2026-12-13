from datetime import datetime, timedelta, timezone
from importlib import import_module
from importlib.util import find_spec
from typing import Annotated

import jwt
import pytest
from fastapi import APIRouter, Depends
from pwdlib.hashers.argon2 import Argon2Hasher
from sqlalchemy import func, select

from app.main import app
from app.models import User, UserRole

EMAIL = "attendee@example.com"
PASSWORD = "Test fixture password 42!"
SIGNING_KEY = "authentication-test-signing-key-only"
OTHER_KEY = "different-authentication-test-key-only"
ALGORITHM = "HS256"
REGISTER = "/api/auth/register"
LOGIN = "/api/auth/login"
PROBE = "/_test/auth/identity"
DEPENDENCIES_MODULE = "app.routers.dependencies"


@pytest.fixture(autouse=True)
def test_signing_key(monkeypatch):
    monkeypatch.setenv("JWT_SECRET_KEY", SIGNING_KEY)
    monkeypatch.setenv("JWT_ALGORITHM", ALGORITHM)


@pytest.fixture
def registration():
    return {"name": "Test Attendee", "email": EMAIL, "password": PASSWORD}


@pytest.fixture
def seed_user(db_session):
    def create_user(role=UserRole.CUSTOMER):
        user = User(
            name="Test Attendee",
            email=EMAIL,
            password_hash=Argon2Hasher().hash(PASSWORD),
            role=role,
            created_at=datetime.now(timezone.utc),
        )
        db_session.add(user)
        db_session.flush()
        user_id = user.id
        db_session.commit()
        return user_id

    return create_user


@pytest.fixture
def mount_auth_probe(monkeypatch):
    def mount(dependency_name):
        # Resolve the public dependency during the test so Red is an assertion, not an import error.
        assert find_spec(DEPENDENCIES_MODULE) is not None, (
            f"Authentication/authorization dependency {DEPENDENCIES_MODULE}.{dependency_name} is missing"
        )
        dependency = getattr(import_module(DEPENDENCIES_MODULE), dependency_name, None)
        assert callable(dependency), f"{DEPENDENCIES_MODULE}.{dependency_name} is missing"

        router = APIRouter()

        @router.get(PROBE)
        def identity(user: Annotated[User, Depends(dependency)]):
            return {"id": user.id, "role": user.role}

        monkeypatch.setattr(app.router, "routes", list(app.router.routes))
        app.include_router(router)

    return mount


def bearer_token(user_id, *, lifetime=timedelta(minutes=5), key=SIGNING_KEY):
    now = datetime.now(timezone.utc)
    expires_at = now + lifetime
    issued_at = min(now, expires_at - timedelta(seconds=1))
    token = jwt.encode(
        {"sub": str(user_id), "iat": issued_at, "exp": expires_at},
        key,
        algorithm=ALGORITHM,
    )
    return {"Authorization": f"Bearer {token}"}


def test_register_creates_user(client, db_session, registration):
    response = client.post(REGISTER, json=registration)

    assert response.status_code == 201
    body = response.json()
    user = db_session.scalar(select(User).where(User.email == EMAIL))
    assert user is not None
    assert body["id"] == user.id
    assert body["name"] == user.name == registration["name"]
    assert body["email"] == EMAIL
    assert {"password", "password_hash"}.isdisjoint(body)


def test_register_rejects_duplicate_email(client, db_session, seed_user, registration):
    seed_user()

    response = client.post(REGISTER, json=registration)

    assert response.status_code == 409
    count = db_session.scalar(select(func.count()).select_from(User).where(User.email == EMAIL))
    assert count == 1


@pytest.mark.parametrize(
    ("field", "value"),
    [("email", "not-an-email"), ("name", ""), ("password", ""), ("password", None)],
    ids=["malformed-email", "empty-name", "empty-password", "missing-password"],
)
def test_register_rejects_invalid_input(client, db_session, registration, field, value):
    if value is None:
        registration.pop(field)
    else:
        registration[field] = value

    response = client.post(REGISTER, json=registration)

    assert response.status_code == 422
    assert db_session.scalar(select(func.count()).select_from(User)) == 0


def test_register_stores_argon2_hash(client, db_session, registration):
    response = client.post(REGISTER, json=registration)

    assert response.status_code == 201
    password_hash = db_session.scalar(select(User.password_hash).where(User.email == EMAIL))
    assert password_hash is not None
    assert password_hash != PASSWORD
    assert Argon2Hasher().verify(PASSWORD, password_hash)


def test_register_defaults_to_customer(client, db_session, registration):
    response = client.post(REGISTER, json=registration)

    assert response.status_code == 201
    assert response.json()["role"] == "customer"
    assert db_session.scalar(select(User.role).where(User.email == EMAIL)) is UserRole.CUSTOMER


def test_register_rejects_admin_self_registration(client, db_session, registration):
    response = client.post(REGISTER, json={**registration, "role": "admin"})

    assert response.status_code == 422
    assert db_session.scalar(select(User.id).where(User.email == EMAIL)) is None


@pytest.mark.parametrize("path", [REGISTER, LOGIN])
def test_validation_response_does_not_echo_credentials(client, path):
    password = "validation-password-sentinel"
    password_hash = "validation-hash-sentinel"
    payload = {"email": EMAIL, "password": {"value": password}, "password_hash": password_hash}
    if path == REGISTER:
        payload["name"] = "Test Attendee"

    response = client.post(path, json=payload)

    assert response.status_code == 422
    assert password not in response.text
    assert password_hash not in response.text


def test_login_issues_signed_jwt(client, seed_user):
    user_id = seed_user()

    response = client.post(LOGIN, json={"email": EMAIL, "password": PASSWORD})

    assert response.status_code == 200
    body = response.json()
    assert body["token_type"].lower() == "bearer"
    claims = jwt.decode(
        body["access_token"], SIGNING_KEY, algorithms=[ALGORITHM], options={"require": ["sub", "exp"]}
    )
    assert claims["sub"] == str(user_id)
    assert {"password", "password_hash"}.isdisjoint(body | claims)


@pytest.mark.parametrize(
    ("email", "password"),
    [(EMAIL, "wrong password"), ("unknown@example.com", PASSWORD)],
    ids=["wrong-password", "unknown-email"],
)
def test_login_rejects_invalid_credentials(client, seed_user, email, password):
    seed_user()

    response = client.post(LOGIN, json={"email": email, "password": password})

    assert response.status_code == 401
    assert "access_token" not in response.json()


def test_authentication_accepts_valid_jwt(client, seed_user, mount_auth_probe):
    user_id = seed_user()
    mount_auth_probe("get_current_user")

    response = client.get(PROBE, headers=bearer_token(user_id))

    assert response.status_code == 200
    assert response.json() == {"id": user_id, "role": "customer"}


def test_authentication_rejects_missing_jwt(client, mount_auth_probe):
    mount_auth_probe("get_current_user")

    response = client.get(PROBE)

    assert response.status_code == 401


@pytest.mark.parametrize("invalid_token", ["malformed", "wrong-signature"])
def test_authentication_rejects_invalid_jwt(client, seed_user, mount_auth_probe, invalid_token):
    user_id = seed_user()
    mount_auth_probe("get_current_user")
    headers = (
        {"Authorization": "Bearer not-a-jwt"}
        if invalid_token == "malformed"
        else bearer_token(user_id, key=OTHER_KEY)
    )

    response = client.get(PROBE, headers=headers)

    assert response.status_code == 401


def test_authentication_rejects_expired_jwt(client, seed_user, mount_auth_probe):
    user_id = seed_user()
    mount_auth_probe("get_current_user")

    response = client.get(PROBE, headers=bearer_token(user_id, lifetime=-timedelta(minutes=5)))

    assert response.status_code == 401


def test_authentication_rejects_jwt_for_unknown_user(client, mount_auth_probe):
    mount_auth_probe("get_current_user")

    response = client.get(PROBE, headers=bearer_token(1))

    assert response.status_code == 401


def test_authorization_allows_admin(client, seed_user, mount_auth_probe):
    user_id = seed_user(UserRole.ADMIN)
    mount_auth_probe("require_admin")

    response = client.get(PROBE, headers=bearer_token(user_id))

    assert response.status_code == 200
    assert response.json() == {"id": user_id, "role": "admin"}


def test_authorization_rejects_customer(client, seed_user, mount_auth_probe):
    user_id = seed_user()
    mount_auth_probe("require_admin")

    response = client.get(PROBE, headers=bearer_token(user_id))

    assert response.status_code == 403

@pytest.mark.parametrize("role", [UserRole.CUSTOMER, UserRole.ADMIN])
def test_current_identity_uses_database_role(client, seed_user, role):
    user_id = seed_user(role)
    token = client.post(LOGIN, json={"email": EMAIL, "password": PASSWORD}).json()["access_token"]
    response = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 200
    assert response.json() == {"id": user_id, "name": "Test Attendee", "email": EMAIL, "role": role.value}


def test_current_identity_rejects_expired_token(client, seed_user):
    user_id = seed_user()
    token = jwt.encode(
        {"sub": str(user_id), "exp": datetime.now(timezone.utc) - timedelta(minutes=1)},
        SIGNING_KEY,
        algorithm=ALGORITHM,
    )
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401
