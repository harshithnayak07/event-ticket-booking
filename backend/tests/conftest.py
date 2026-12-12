"""Shared fixtures for API and database tests."""

from collections.abc import Iterator
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.schema import CreateSchema

from app.core.config import Settings
from app.database import database_sessions, get_db
from app.main import app


@pytest.fixture(scope="session")
def test_database():
    settings = Settings()
    if settings.test_database_url is None or settings.database_url is None:
        pytest.fail("DATABASE_URL and TEST_DATABASE_URL are required for PostgreSQL tests.", pytrace=False)
    if settings.test_database_url == settings.database_url:
        pytest.fail("TEST_DATABASE_URL points to the application database.", pytrace=False)

    with database_sessions(settings.database_url) as app_sessions, app_sessions() as application:
        application.execute(text("SET TRANSACTION READ ONLY"))
        application_name = application.scalar(text("SELECT current_database()"))

    with database_sessions(settings.test_database_url) as test_sessions:
        yield test_sessions, application_name


@pytest.fixture
def test_session_factory(test_database):
    sessions, application_name = test_database
    # The outer session owns a transaction that always rolls back on close.
    with sessions() as transaction_owner:
        connection = transaction_owner.connection()
        if connection.scalar(text("SELECT current_database()")) == application_name:
            pytest.fail("Test and application connections resolve to the same database name.", pytrace=False)

        schema = f"pytest_{uuid4().hex}"
        connection.execute(CreateSchema(schema))
        connection.execute(
            text("SELECT set_config('search_path', :schema, true)"), {"schema": schema}
        )
        config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
        config.attributes.update(connection=connection, version_table_schema=schema)
        command.upgrade(config, "head")
        yield sessionmaker(bind=connection, join_transaction_mode="create_savepoint")


@pytest.fixture
def db_session(test_session_factory) -> Iterator[Session]:
    with test_session_factory() as session:
        yield session


@pytest.fixture
def client(monkeypatch, test_session_factory):
    def override_get_db() -> Iterator[Session]:
        with test_session_factory() as session:
            yield session

    monkeypatch.setitem(app.dependency_overrides, get_db, override_get_db)
    monkeypatch.setenv("DATABASE_URL", "")
    with TestClient(app) as test_client:
        yield test_client
