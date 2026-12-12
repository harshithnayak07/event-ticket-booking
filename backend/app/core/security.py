"""Password hashing and signed access tokens."""

from datetime import datetime, timedelta, timezone

import jwt
from pwdlib.hashers.argon2 import Argon2Hasher

from app.core.config import Settings

password_hasher = Argon2Hasher()


def create_access_token(user_id: int, settings: Settings) -> str:
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(minutes=settings.jwt_access_token_expire_minutes)
    return jwt.encode(
        {"sub": str(user_id), "iat": now, "exp": expires_at},
        settings.jwt_secret_key.get_secret_value(),
        algorithm=settings.jwt_algorithm,
    )


def read_access_token(token: str, settings: Settings) -> int | None:
    try:
        claims = jwt.decode(
            token,
            settings.jwt_secret_key.get_secret_value(),
            algorithms=[settings.jwt_algorithm],
            options={"require": ["sub", "exp"]},
        )
        user_id = int(claims["sub"])
    except (jwt.InvalidTokenError, ValueError):
        return None

    return user_id if user_id > 0 and str(user_id) == claims["sub"] else None
