from datetime import datetime, timezone
from typing import Annotated

import pytest
from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.main import app
from app.models import User

TEST_EMAIL = "fixture@example.test"


@pytest.fixture
def probe_routes(monkeypatch):
    router = APIRouter()

    @router.get("/_test/users")
    def read_users(session: Annotated[Session, Depends(get_db)]):
        return list(session.scalars(select(User.email)))

    @router.post("/_test/users", status_code=201)
    def create_user(session: Annotated[Session, Depends(get_db)]):
        session.add(
            User(
                name="Test user",
                email=TEST_EMAIL,
                password_hash="test-hash",
                created_at=datetime.now(timezone.utc),
            )
        )
        session.commit()

    monkeypatch.setattr(app.router, "routes", list(app.router.routes))
    app.include_router(router)


@pytest.mark.parametrize("repeat", [1, 2])
def test_client_can_commit_without_leaking_data_between_tests(repeat, probe_routes, client):
    response = client.get("/_test/users")
    assert response.status_code == 200
    assert response.json() == []
    assert client.post("/_test/users").status_code == 201
    assert client.get("/_test/users").json() == [TEST_EMAIL]


def test_client_can_read_records_committed_by_db_session(probe_routes, db_session, client):
    db_session.add(
        User(
            name="Seeded user",
            email=TEST_EMAIL,
            password_hash="test-hash",
            created_at=datetime.now(timezone.utc),
        )
    )
    db_session.commit()

    assert client.get("/_test/users").json() == [TEST_EMAIL]
