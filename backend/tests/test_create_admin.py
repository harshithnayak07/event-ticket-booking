import sys
import warnings
from contextlib import contextmanager
from datetime import datetime, timezone
from getpass import GetPassWarning
from importlib import import_module
from importlib.util import find_spec
from secrets import token_urlsafe

import pytest
from pwdlib.hashers.argon2 import Argon2Hasher
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import Settings
from app.models import User, UserRole

ADMIN_EMAIL = "operator@example.com"


def load_command():
    assert find_spec("app.scripts") is not None, "Admin provisioning CLI is missing"
    module = "app.scripts.create_admin"
    assert find_spec(module) is not None, "Admin provisioning CLI is missing"
    return import_module(module)


@pytest.fixture
def admin_cli(monkeypatch, test_session_factory):
    def load(*, name="  Ops Admin  ", email=ADMIN_EMAIL, password=None):
        command = load_command()
        secret = token_urlsafe(32) if password is None else password
        prompts = []
        responses = iter((name, email))

        def read_text(prompt):
            prompts.append(prompt)
            return next(responses)

        def read_password(prompt):
            prompts.append(prompt)
            return secret

        settings = Settings(
            _env_file=None,
            database_url="postgresql+psycopg://unused.invalid/admin_cli_test",
            jwt_secret_key=token_urlsafe(32),
        )

        @contextmanager
        def isolated_sessions(database_url):
            assert database_url == settings.database_url
            yield test_session_factory

        monkeypatch.setattr(sys.stdin, "isatty", lambda: True)
        monkeypatch.setattr("builtins.input", read_text)
        monkeypatch.setattr(command, "getpass", read_password)
        monkeypatch.setattr(command, "Settings", lambda: settings)
        monkeypatch.setattr(command, "database_sessions", isolated_sessions)
        return command, secret, prompts

    return load


def test_admin_cli_creates_admin_with_hidden_password(admin_cli, db_session, capsys):
    command, password, prompts = admin_cli()

    assert command.main() == 0

    admin = db_session.scalar(select(User).where(User.email == ADMIN_EMAIL))
    assert admin is not None
    assert admin.name == "Ops Admin"
    assert admin.role is UserRole.ADMIN
    assert Argon2Hasher().verify(password, admin.password_hash)
    assert len(prompts) == 3 and "password" in prompts[-1].lower()
    captured = capsys.readouterr()
    assert "Admin account created" in captured.out
    output = captured.out + captured.err
    assert password not in output
    assert admin.password_hash not in output


@pytest.mark.parametrize("role", [UserRole.CUSTOMER, UserRole.ADMIN])
def test_admin_cli_cannot_overwrite_or_promote_existing_account(admin_cli, db_session, capsys, role):
    command, password, _ = admin_cli()
    original_hash = Argon2Hasher().hash(token_urlsafe(32))
    existing = User(
        name="Original",
        email=ADMIN_EMAIL,
        password_hash=original_hash,
        role=role,
        created_at=datetime.now(timezone.utc),
    )
    db_session.add(existing)
    db_session.flush()
    original_id = existing.id
    db_session.commit()

    assert command.main() != 0

    users = list(db_session.scalars(select(User)))
    assert len(users) == 1
    assert users[0].id == original_id
    assert users[0].name == "Original"
    assert users[0].role is role
    assert users[0].password_hash == original_hash
    captured = capsys.readouterr()
    assert "already exists" in captured.err
    assert password not in captured.out + captured.err
    assert original_hash not in captured.out + captured.err


@pytest.mark.parametrize(
    "values",
    [{"name": " "}, {"email": "not-an-email"}, {"password": ""}],
    ids=["blank-name", "invalid-email", "empty-password"],
)
def test_admin_cli_rejects_invalid_input(admin_cli, db_session, capsys, values):
    command, _, _ = admin_cli(**values)

    assert command.main() != 0

    assert db_session.scalar(select(User.id)) is None
    assert "Invalid name, email, or password" in capsys.readouterr().err


def test_admin_cli_aborts_when_hidden_input_is_unavailable(admin_cli, db_session, monkeypatch, capsys):
    command, password, _ = admin_cli()

    def insecure_password_prompt(prompt):
        warnings.warn("Echo-free input unavailable", GetPassWarning)
        pytest.fail("The command allowed getpass to fall back to echoed input.")

    monkeypatch.setattr(command, "getpass", insecure_password_prompt)

    assert command.main() != 0

    assert db_session.scalar(select(User.id)) is None
    captured = capsys.readouterr()
    assert "Hidden password input is unavailable" in captured.err
    assert password not in captured.out + captured.err


def test_admin_cli_rejects_noninteractive_input(monkeypatch, capsys):
    command = load_command()
    monkeypatch.setattr(sys.stdin, "isatty", lambda: False)
    monkeypatch.setattr("builtins.input", lambda _: pytest.fail("Prompted outside a terminal."))

    assert command.main() != 0

    assert "interactive terminal" in capsys.readouterr().err


def test_admin_cli_rejects_arguments_without_echoing_them(monkeypatch, capsys):
    command = load_command()
    sentinel = token_urlsafe(32)
    monkeypatch.setattr("builtins.input", lambda _: pytest.fail("Prompted with unexpected arguments."))

    assert command.main(["--password", sentinel]) != 0

    captured = capsys.readouterr()
    assert "does not accept arguments" in captured.err
    assert sentinel not in captured.out + captured.err


def test_admin_cli_suppresses_database_error_details(admin_cli, monkeypatch, capsys):
    command, password, _ = admin_cli()

    def fail_connection(database_url):
        raise SQLAlchemyError(f"Internal failure containing {password}")

    monkeypatch.setattr(command, "database_sessions", fail_connection)

    assert command.main() != 0

    captured = capsys.readouterr()
    assert "database" in captured.err
    assert password not in captured.out + captured.err
