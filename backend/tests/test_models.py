from datetime import datetime, timezone
from decimal import Decimal

import pytest
from sqlalchemy import CheckConstraint, DateTime, Enum, Numeric, String, UniqueConstraint
from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateTable

from app import models


def test_model_registry_exposes_all_three_tables():
    assert {"Base", "User", "Event", "Booking"}.issubset(vars(models))
    assert set(models.Base.metadata.tables) == {"users", "events", "bookings"}
    for model in (models.User, models.Event, models.Booking):
        assert list(model.__table__.primary_key.columns.keys()) == ["id"]
        assert all(not column.nullable for column in model.__table__.columns)


def test_models_match_schema_columns_and_types():
    users = models.User.__table__.c
    events = models.Event.__table__.c
    bookings = models.Booking.__table__.c
    assert set(users.keys()) == {"id", "name", "email", "password_hash", "role", "created_at"}
    assert set(events.keys()) == {
        "id", "event_code", "name", "venue", "category", "event_datetime",
        "ticket_price", "seats_available", "created_at",
    }
    assert set(bookings.keys()) == {
        "id", "user_id", "event_id", "tickets", "total_price", "booked_at", "status",
    }
    for column in (
        users.name, users.email, users.password_hash,
        events.event_code, events.name, events.venue, events.category,
    ):
        assert isinstance(column.type, String)
    for column in (users.created_at, events.event_datetime, events.created_at, bookings.booked_at):
        assert isinstance(column.type, DateTime)
        assert column.type.timezone
    for column in (events.ticket_price, bookings.total_price):
        assert isinstance(column.type, Numeric)
        assert (column.type.precision, column.type.scale) == (12, 2)
        assert column.type.asdecimal


@pytest.mark.parametrize(
    ("model_name", "column_name", "labels", "default"),
    [
        ("User", "role", ["customer", "admin"], "customer"),
        ("Booking", "status", ["confirmed", "cancelled"], "confirmed"),
    ],
)
def test_postgresql_enum_values_and_defaults(model_name, column_name, labels, default):
    table = getattr(models, model_name).__table__
    enum_type = table.c[column_name].type
    assert isinstance(enum_type, Enum)
    assert enum_type.native_enum
    assert enum_type.enums == labels
    ddl = str(CreateTable(table).compile(dialect=postgresql.dialect()))
    assert f"DEFAULT '{default}'" in ddl


def test_database_uniqueness_and_check_constraints():
    for model, unique_column in ((models.User, "email"), (models.Event, "event_code")):
        assert any(
            isinstance(constraint, UniqueConstraint)
            and list(constraint.columns.keys()) == [unique_column]
            for constraint in model.__table__.constraints
        )
    for model, expression in (
        (models.Event, "ticket_price >= 0"),
        (models.Event, "seats_available >= 0"),
        (models.Booking, "tickets > 0"),
        (models.Booking, "total_price >= 0"),
    ):
        assert any(
            isinstance(constraint, CheckConstraint) and str(constraint.sqltext) == expression
            for constraint in model.__table__.constraints
        )


def test_booking_requires_indexed_foreign_keys_to_user_and_event():
    bookings = models.Booking.__table__
    assert {
        (key.parent.name, key.target_fullname, key.ondelete)
        for key in bookings.foreign_keys
    } == {
        ("user_id", "users.id", "RESTRICT"),
        ("event_id", "events.id", "RESTRICT"),
    }
    assert {tuple(index.columns.keys()) for index in bookings.indexes} == {
        ("user_id",),
        ("event_id",),
    }


def test_booking_relationships_are_bidirectional():
    timestamp = datetime(2030, 1, 1, tzinfo=timezone.utc)
    user = models.User(
        name="Attendee",
        email="attendee@example.test",
        password_hash="test-hash",
        created_at=timestamp,
    )
    event = models.Event(
        event_code="CONF-1",
        name="Conference",
        venue="Hall",
        category="Conference",
        event_datetime=timestamp,
        ticket_price=Decimal("12.50"),
        seats_available=0,
        created_at=timestamp,
    )
    booking = models.Booking(
        user=user,
        event=event,
        tickets=1,
        total_price=Decimal("12.50"),
        booked_at=timestamp,
    )

    assert user.bookings == [booking]
    assert event.bookings == [booking]
    assert booking.user is user
    assert booking.event is event
