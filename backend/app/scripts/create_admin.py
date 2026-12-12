"""Provision an admin account from an interactive terminal."""

import sys
import warnings
from collections.abc import Sequence
from getpass import GetPassWarning, getpass

from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import Settings
from app.database import database_sessions
from app.schemas.auth import RegisterRequest
from app.services.auth import DuplicateEmailError, provision_admin


def _error(message: str) -> int:
    print(message, file=sys.stderr)
    return 1


def main(args: Sequence[str] = ()) -> int:
    if args:
        return _error("This command does not accept arguments.")
    if sys.stdin is None or not sys.stdin.isatty():
        return _error("Run this command in an interactive terminal.")

    try:
        settings = Settings()
    except ValidationError:
        return _error("Backend configuration is invalid. Check the application environment settings.")
    if settings.database_url is None:
        return _error("Configure DATABASE_URL before creating an admin account.")

    try:
        name = input("Name: ")
        email = input("Email: ")
        with warnings.catch_warnings():
            # getpass otherwise falls back to echoed input if it cannot disable echo.
            warnings.simplefilter("error", GetPassWarning)
            password = getpass("Password: ")
        registration = RegisterRequest(name=name, email=email, password=password)
    except GetPassWarning:
        return _error("Hidden password input is unavailable. Admin provisioning stopped.")
    except (EOFError, KeyboardInterrupt, OSError):
        return _error("Admin provisioning cancelled.")
    except ValidationError:
        return _error("Invalid name, email, or password.")

    try:
        with database_sessions(settings.database_url) as sessions, sessions() as session:
            provision_admin(
                session, registration.name, registration.email,
                registration.password.get_secret_value(),
            )
    except DuplicateEmailError:
        return _error("An account with that email already exists.")
    except SQLAlchemyError:
        return _error("Admin account could not be created. Check the database configuration and migrations.")

    print("Admin account created.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
