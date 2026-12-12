import asyncio

import httpx
import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.main import app


@pytest.fixture(autouse=True)
def clean_environment(monkeypatch):
    for name in Settings.model_fields:
        monkeypatch.delenv(name.upper(), raising=False)
    monkeypatch.setitem(Settings.model_config, "env_file", None)


def test_settings_load_from_dotenv_with_environment_precedence(tmp_path, monkeypatch):
    env_file = tmp_path / ".env"
    env_file.write_text(
        f"JWT_SECRET_KEY={'x' * 32}\n"
        "DATABASE_URL=\n"
        "TEST_DATABASE_URL=\n"
        "JWT_ACCESS_TOKEN_EXPIRE_MINUTES=30\n",
        encoding="utf-8",
    )
    monkeypatch.setenv("JWT_ACCESS_TOKEN_EXPIRE_MINUTES", "45")

    settings = Settings(_env_file=env_file)

    assert settings.database_url is None
    assert settings.test_database_url is None
    assert settings.jwt_algorithm == "HS256"
    assert settings.jwt_access_token_expire_minutes == 45
    assert "x" * 32 not in repr(settings)


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("jwt_secret_key", ""),
        ("jwt_secret_key", "replace_me"),
        ("jwt_secret_key", " " * 32),
        ("jwt_algorithm", "none"),
        ("jwt_access_token_expire_minutes", 0),
        ("database_url", "sqlite:///local.db"),
        ("test_database_url", "postgresql+psycopg://localhost"),
    ],
)
def test_settings_reject_invalid_values(field, value):
    values = {"jwt_secret_key": "x" * 32}
    values[field] = value

    with pytest.raises(ValidationError) as error:
        Settings(_env_file=None, **values)

    assert error.value.errors(include_input=False)[0]["loc"] == (field,)
    assert "input_value=" not in str(error.value)


def test_settings_require_a_jwt_secret():
    with pytest.raises(ValidationError, match="jwt_secret_key"):
        Settings(_env_file=None)


def test_settings_accept_psycopg_urls_and_hide_credentials():
    database_url = "postgresql+psycopg://sample:sample-password@localhost:5432/booking"
    settings = Settings(_env_file=None, jwt_secret_key="x" * 32, database_url=database_url)

    assert str(settings.database_url) == database_url
    assert "sample-password" not in repr(settings)
    assert "database_url" not in settings.model_dump()


def test_fastapi_startup_validates_settings(monkeypatch):
    monkeypatch.setenv("JWT_SECRET_KEY", "invalid")

    async def start_app():
        async with app.router.lifespan_context(app):
            pytest.fail("FastAPI started with an invalid JWT secret")

    with pytest.raises(ValidationError, match="jwt_secret_key"):
        asyncio.run(start_app())


def test_fastapi_serves_openapi_without_database_credentials(monkeypatch):
    monkeypatch.setenv("JWT_SECRET_KEY", "x" * 32)
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("TEST_DATABASE_URL", "")

    async def read_openapi():
        async with app.router.lifespan_context(app):
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
                return await client.get("/openapi.json")

    response = asyncio.run(read_openapi())

    assert response.status_code == 200
    assert response.json()["info"]["title"] == "Event Ticket Booking System"
