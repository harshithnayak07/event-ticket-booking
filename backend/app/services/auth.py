"""Registration and credential verification use cases."""

from datetime import datetime, timezone
from secrets import token_urlsafe

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import password_hasher
from app.models import User, UserRole

_DUMMY_PASSWORD_HASH = password_hasher.hash(token_urlsafe(32))


class DuplicateEmailError(Exception):
    """The submitted email is already registered."""


def _create_user(session: Session, name: str, email: str, password: str, role: UserRole) -> User:
    user = User(
        name=name,
        email=email,
        password_hash=password_hasher.hash(password),
        role=role,
        created_at=datetime.now(timezone.utc),
    )
    try:
        with session.begin():
            session.add(user)
    except IntegrityError as error:
        if getattr(getattr(error.orig, "diag", None), "constraint_name", None) == "uq_users_email":
            raise DuplicateEmailError from None
        raise
    return user


def register_user(session: Session, name: str, email: str, password: str) -> User:
    return _create_user(session, name, email, password, UserRole.CUSTOMER)


def provision_admin(session: Session, name: str, email: str, password: str) -> User:
    return _create_user(session, name, email, password, UserRole.ADMIN)


def authenticate_user(session: Session, email: str, password: str) -> User | None:
    user = session.scalar(select(User).where(User.email == email))
    stored_hash = user.password_hash if user is not None else _DUMMY_PASSWORD_HASH
    return user if password_hasher.verify(password, stored_hash) else None
