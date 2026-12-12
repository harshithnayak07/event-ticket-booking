import asyncio
from contextlib import contextmanager
from unittest.mock import patch

import pytest
from fastapi import HTTPException, Request
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings
from app.database import get_db
from app.main import app


def test_app_lifespan_configures_postgres_and_disposes_engine(monkeypatch):
    monkeypatch.setitem(Settings.model_config, "env_file", None)
    monkeypatch.setenv("JWT_SECRET_KEY", "x" * 32)
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://unused.invalid/booking")
    monkeypatch.setenv("TEST_DATABASE_URL", "")

    async def check_lifespan():
        with patch.object(Engine, "dispose", autospec=True) as dispose:
            async with app.router.lifespan_context(app):
                session_factory = getattr(app.state, "db_session_factory", None)
                assert session_factory is not None
                with session_factory() as session:
                    engine = session.get_bind()
                    assert isinstance(engine, Engine)
                    assert engine.url.drivername == "postgresql+psycopg"
                    assert engine.url.database == "booking"
                dispose.assert_not_called()
            dispose.assert_called_once_with(engine)

    asyncio.run(check_lifespan())


@pytest.mark.parametrize("request_fails", [False, True])
def test_get_db_closes_sessions_without_committing(monkeypatch, request_fails):
    monkeypatch.setattr(app.state, "db_session_factory", sessionmaker(), raising=False)
    request = Request({"type": "http", "app": app})
    session_dependency = contextmanager(get_db)

    with patch.object(Session, "commit", autospec=True) as commit:
        with session_dependency(request) as first_session:
            first_session.begin()
            if request_fails:
                with pytest.raises(RuntimeError, match="request failed"):
                    with session_dependency(request) as failed_session:
                        failed_session.begin()
                        raise RuntimeError("request failed")
                assert not failed_session.in_transaction()
            with session_dependency(request) as second_session:
                assert second_session is not first_session
        assert not first_session.in_transaction()
        commit.assert_not_called()


def test_get_db_returns_service_unavailable_without_database(monkeypatch):
    monkeypatch.setattr(app.state, "db_session_factory", None, raising=False)
    request = Request({"type": "http", "app": app})

    with pytest.raises(HTTPException) as error:
        next(get_db(request))

    assert error.value.status_code == 503
