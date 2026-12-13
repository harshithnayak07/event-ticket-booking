from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path
from time import monotonic, sleep
from uuid import uuid4

import jwt
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.schema import CreateSchema, DropSchema

from app.database import get_db
from app.main import app
from app.models import Booking, BookingStatus, Event, User, UserRole

SIGNING_KEY = "booking-tests-signing-key-only-not-for-production"
EVENTS = "/api/events"
BOOKINGS = "/api/bookings"
TICKET_PRICE = Decimal("19.99")


@pytest.fixture(autouse=True)
def test_jwt_settings(monkeypatch):
    monkeypatch.setenv("JWT_SECRET_KEY", SIGNING_KEY)
    monkeypatch.setenv("JWT_ALGORITHM", "HS256")


def bearer_headers(user_id):
    token = jwt.encode(
        {"sub": str(user_id), "exp": datetime.now(timezone.utc) + timedelta(minutes=5)},
        SIGNING_KEY,
        algorithm="HS256",
    )
    return {"Authorization": f"Bearer {token}"}


def new_user(name, role=UserRole.CUSTOMER):
    return User(
        name=name,
        email=f"{name}@example.com",
        password_hash="unused-test-placeholder",
        role=role,
        created_at=datetime.now(timezone.utc),
    )


def new_event(seats=5, *, past=False):
    now = datetime.now(timezone.utc)
    return Event(
        event_code="BOOK-TEST",
        name="Booking test event",
        venue="Main Hall",
        category="Music",
        event_datetime=now + timedelta(days=-2 if past else 2),
        ticket_price=TICKET_PRICE,
        seats_available=seats,
        created_at=now,
    )


def persist(session, row):
    session.add(row)
    session.flush()
    row_id = row.id
    session.commit()
    return row_id


@pytest.fixture
def owner_id(db_session):
    return persist(db_session, new_user("owner"))


@pytest.fixture
def other_user_id(db_session):
    return persist(db_session, new_user("other"))


@pytest.fixture
def admin_headers(db_session):
    return bearer_headers(persist(db_session, new_user("admin", UserRole.ADMIN)))


@pytest.fixture
def seed_event(db_session):
    def seed(seats=5, *, past=False):
        return persist(db_session, new_event(seats, past=past))

    return seed


@pytest.fixture
def seed_booking(db_session):
    def seed(event_id, user_id, *, status=BookingStatus.CONFIRMED):
        return persist(
            db_session,
            Booking(
                event_id=event_id,
                user_id=user_id,
                tickets=2,
                total_price=TICKET_PRICE * 2,
                booked_at=datetime.now(timezone.utc) - timedelta(days=3),
                status=status,
            ),
        )

    return seed


def assert_seats(session, event_id, expected):
    assert session.get(Event, event_id).seats_available == expected


def assert_no_bookings(session):
    assert list(session.scalars(select(Booking.id))) == []


def assert_booking(session, booking_id, event_id, user_id, status):
    booking = session.get(Booking, booking_id)
    assert booking is not None
    assert booking.event_id == event_id
    assert booking.user_id == user_id
    assert booking.tickets == 2
    assert booking.total_price == Decimal("39.98")
    assert booking.status is status


def test_book_creates_confirmed_booking_and_deducts_seats(client, db_session, seed_event, owner_id):
    event_id = seed_event()

    response = client.post(
        f"{EVENTS}/{event_id}/book", headers=bearer_headers(owner_id), json={"tickets": 2}
    )

    assert response.status_code == 201
    body = response.json()
    assert body["tickets"] == 2
    assert Decimal(str(body["total_price"])) == Decimal("39.98")
    assert body["status"] == "confirmed"
    assert_booking(db_session, body["id"], event_id, owner_id, BookingStatus.CONFIRMED)
    assert_seats(db_session, event_id, 3)


@pytest.mark.parametrize(
    "quantity",
    [0, -1, 1.5, True, "2"],
    ids=["zero", "negative", "fractional", "boolean", "numeric-string"],
)
@pytest.mark.parametrize(("action", "field"), [("book", "tickets"), ("add-seats", "seats")])
def test_rejects_nonpositive_or_noninteger_quantity(
    client, db_session, seed_event, owner_id, admin_headers, action, field, quantity
):
    event_id = seed_event()
    headers = bearer_headers(owner_id) if action == "book" else admin_headers

    response = client.post(f"{EVENTS}/{event_id}/{action}", headers=headers, json={field: quantity})

    assert response.status_code == 422
    assert_seats(db_session, event_id, 5)
    assert_no_bookings(db_session)


@pytest.mark.parametrize(
    ("seats", "past"),
    [(1, False), (0, False), (5, True)],
    ids=["insufficient-seats", "sold-out", "past-event"],
)
def test_booking_conflict_leaves_inventory_unchanged(
    client, db_session, seed_event, owner_id, seats, past
):
    event_id = seed_event(seats, past=past)

    response = client.post(
        f"{EVENTS}/{event_id}/book", headers=bearer_headers(owner_id), json={"tickets": 2}
    )

    assert response.status_code == 409
    assert_seats(db_session, event_id, seats)
    assert_no_bookings(db_session)


def test_booking_nonexistent_event_returns_event_error(client, db_session, seed_event, owner_id):
    event_id = seed_event()

    response = client.post(
        f"{EVENTS}/{event_id + 1}/book", headers=bearer_headers(owner_id), json={"tickets": 2}
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Event not found"
    assert_seats(db_session, event_id, 5)
    assert_no_bookings(db_session)


def test_admin_adds_seats_without_creating_booking(client, db_session, seed_event, admin_headers):
    event_id = seed_event()

    response = client.post(f"{EVENTS}/{event_id}/add-seats", headers=admin_headers, json={"seats": 3})

    assert response.status_code == 200
    assert response.json()["seats_available"] == 8
    assert_seats(db_session, event_id, 8)
    assert_no_bookings(db_session)


def test_customer_cannot_add_seats(client, db_session, seed_event, owner_id):
    event_id = seed_event()

    response = client.post(
        f"{EVENTS}/{event_id}/add-seats", headers=bearer_headers(owner_id), json={"seats": 3}
    )

    assert response.status_code == 403
    assert_seats(db_session, event_id, 5)
    assert_no_bookings(db_session)


def test_my_bookings_only_returns_authenticated_users_records(
    client, seed_event, seed_booking, owner_id, other_user_id
):
    event_id = seed_event()
    confirmed = seed_booking(event_id, owner_id)
    cancelled = seed_booking(event_id, owner_id, status=BookingStatus.CANCELLED)
    seed_booking(event_id, other_user_id)

    response = client.get(f"{BOOKINGS}/me", headers=bearer_headers(owner_id))

    assert response.status_code == 200
    assert {(row["id"], row["status"]) for row in response.json()} == {
        (confirmed, "confirmed"),
        (cancelled, "cancelled"),
    }


def test_owner_cancels_booking_and_restores_seats(
    client, db_session, seed_event, seed_booking, owner_id
):
    event_id = seed_event(3)
    booking_id = seed_booking(event_id, owner_id)
    db_session.get(Event, event_id).ticket_price = Decimal("25.00")
    db_session.commit()

    response = client.post(f"{BOOKINGS}/{booking_id}/cancel", headers=bearer_headers(owner_id))

    assert response.status_code == 200
    assert response.json()["id"] == booking_id
    assert response.json()["status"] == "cancelled"
    assert Decimal(str(response.json()["total_price"])) == Decimal("39.98")
    assert_booking(db_session, booking_id, event_id, owner_id, BookingStatus.CANCELLED)
    assert_seats(db_session, event_id, 5)


def test_my_bookings_includes_event_details_after_start(
    client, db_session, seed_event, seed_booking, owner_id
):
    event_id = seed_event(past=True)
    booking_id = seed_booking(event_id, owner_id)
    start = db_session.get(Event, event_id).event_datetime
    db_session.commit()

    response = client.get(f"{BOOKINGS}/me", headers=bearer_headers(owner_id))

    assert response.status_code == 200
    booking, = response.json()
    assert booking["id"] == booking_id
    assert booking["event_id"] == event_id
    assert booking["event"] == {
        "name": "Booking test event",
        "venue": "Main Hall",
        "category": "Music",
        "event_datetime": start.isoformat().replace("+00:00", "Z"),
    }


def test_nonowner_cannot_cancel_booking(
    client, db_session, seed_event, seed_booking, owner_id, other_user_id
):
    event_id = seed_event(3)
    booking_id = seed_booking(event_id, owner_id)

    response = client.post(f"{BOOKINGS}/{booking_id}/cancel", headers=bearer_headers(other_user_id))

    assert response.status_code == 403
    assert_booking(db_session, booking_id, event_id, owner_id, BookingStatus.CONFIRMED)
    assert_seats(db_session, event_id, 3)


def test_cancelling_missing_booking_does_not_change_inventory(client, db_session, seed_event, owner_id):
    event_id = seed_event()

    response = client.post(f"{BOOKINGS}/1/cancel", headers=bearer_headers(owner_id))

    assert response.status_code == 404
    assert response.json()["detail"] == "Booking not found"
    assert_seats(db_session, event_id, 5)
    assert_no_bookings(db_session)


def test_booking_total_must_fit_stored_price(client, db_session, seed_event, owner_id):
    event_id = seed_event()
    db_session.get(Event, event_id).ticket_price = Decimal("9999999999.99")
    db_session.commit()

    response = client.post(
        f"{EVENTS}/{event_id}/book", headers=bearer_headers(owner_id), json={"tickets": 2}
    )

    assert response.status_code == 409
    assert_seats(db_session, event_id, 5)
    assert_no_bookings(db_session)


def test_add_seats_rejects_inventory_overflow(client, db_session, seed_event, admin_headers):
    event_id = seed_event(seats=2_147_483_647)

    response = client.post(f"{EVENTS}/{event_id}/add-seats", headers=admin_headers, json={"seats": 1})

    assert response.status_code == 409
    assert_seats(db_session, event_id, 2_147_483_647)


@pytest.mark.parametrize("past", [True, False], ids=["event-started", "already-cancelled"])
def test_cancellation_conflict_does_not_restore_seats(
    client, db_session, seed_event, seed_booking, owner_id, past
):
    initial_status = BookingStatus.CONFIRMED if past else BookingStatus.CANCELLED
    seats = 3 if past else 5
    event_id = seed_event(seats, past=past)
    booking_id = seed_booking(event_id, owner_id, status=initial_status)

    response = client.post(f"{BOOKINGS}/{booking_id}/cancel", headers=bearer_headers(owner_id))

    assert response.status_code == 409
    assert_booking(db_session, booking_id, event_id, owner_id, initial_status)
    assert_seats(db_session, event_id, seats)


@pytest.mark.parametrize("action", ["book", "add-seats", "me", "cancel"])
@pytest.mark.parametrize(
    "headers", [{}, {"Authorization": "Bearer not-a-token"}], ids=["missing-token", "invalid-token"]
)
def test_booking_routes_require_authentication(
    client, db_session, seed_event, seed_booking, owner_id, action, headers
):
    event_id = seed_event(3)
    booking_id = seed_booking(event_id, owner_id)
    if action == "book":
        response = client.post(f"{EVENTS}/{event_id}/book", headers=headers, json={"tickets": 1})
    elif action == "add-seats":
        response = client.post(f"{EVENTS}/{event_id}/add-seats", headers=headers, json={"seats": 1})
    elif action == "me":
        response = client.get(f"{BOOKINGS}/me", headers=headers)
    else:
        response = client.post(f"{BOOKINGS}/{booking_id}/cancel", headers=headers)

    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == "Bearer"
    assert_seats(db_session, event_id, 3)
    assert list(db_session.scalars(select(Booking.id))) == [booking_id]
    assert_booking(db_session, booking_id, event_id, owner_id, BookingStatus.CONFIRMED)


@pytest.fixture
def failure_client(client):
    # The shared client owns the lifespan and override. This client only captures the HTTP error.
    test_client = TestClient(client.app, raise_server_exceptions=False)
    try:
        yield test_client
    finally:
        test_client.close()


def test_failed_booking_insert_rolls_back_seat_deduction(failure_client, db_session, seed_event, owner_id):
    event_id = seed_event()
    db_session.execute(
        text("ALTER TABLE bookings ADD CONSTRAINT reject_booking_in_test CHECK (tickets <> 2)")
    )
    db_session.commit()

    response = failure_client.post(
        f"{EVENTS}/{event_id}/book", headers=bearer_headers(owner_id), json={"tickets": 2}
    )

    assert response.status_code in {409, 422, 500}
    assert_seats(db_session, event_id, 5)
    assert_no_bookings(db_session)


def test_failed_seat_restoration_rolls_back_cancellation(
    failure_client, db_session, seed_event, seed_booking, owner_id
):
    event_id = seed_event(3)
    booking_id = seed_booking(event_id, owner_id)
    db_session.execute(
        text("ALTER TABLE events ADD CONSTRAINT reject_restoration_in_test CHECK (seats_available <= 3)")
    )
    db_session.commit()

    response = failure_client.post(
        f"{BOOKINGS}/{booking_id}/cancel", headers=bearer_headers(owner_id)
    )

    assert response.status_code in {409, 422, 500}
    assert_booking(db_session, booking_id, event_id, owner_id, BookingStatus.CONFIRMED)
    assert_seats(db_session, event_id, 3)


@pytest.fixture
def concurrent_booking_database(test_database, monkeypatch):
    test_sessions, application_name = test_database
    schema = f"pytest_booking_{uuid4().hex}"

    # Independent request sessions need committed setup, unlike the rollback-only fixtures.
    with test_sessions.begin() as session:
        connection = session.connection()
        test_name = connection.scalar(text("SELECT current_database()"))
        if test_name == application_name:
            pytest.fail("Concurrent booking tests require a separate database.", pytrace=False)
        database_url = connection.engine.url
        connection.execute(CreateSchema(schema))
        connection.execute(text("SELECT set_config('search_path', :schema, true)"), {"schema": schema})
        config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
        config.attributes.update(connection=connection, version_table_schema=schema)
        command.upgrade(config, "head")

    try:
        engine = create_engine(
            database_url,
            hide_parameters=True,
            connect_args={
                "options": f"-c search_path={schema} -c statement_timeout=10000",
                "application_name": schema,
            },
        )
        try:
            scoped_sessions = sessionmaker(bind=engine)
            with scoped_sessions() as session:
                identity = session.execute(text("SELECT current_database(), current_schema()")).one()
                assert identity == (test_name, schema)

            def override_get_db():
                with scoped_sessions() as session:
                    yield session

            monkeypatch.setitem(app.dependency_overrides, get_db, override_get_db)
            monkeypatch.setenv("DATABASE_URL", "")
            with TestClient(app) as client:
                yield client, scoped_sessions, schema
        finally:
            engine.dispose()
    finally:
        with test_sessions.begin() as session:
            if session.scalar(text("SELECT current_database()")) != test_name:
                pytest.fail("The concurrent booking test database changed before cleanup.", pytrace=False)
            session.execute(DropSchema(schema, cascade=True))


def requests_waiting_on_locks(sessions, application_name, requests):
    deadline = monotonic() + 5
    with sessions() as observer:
        while monotonic() < deadline and not all(request.done() for request in requests):
            waiting = observer.scalar(
                text(
                    "SELECT count(*) FROM pg_stat_activity "
                    "WHERE application_name = :name AND wait_event_type = 'Lock'"
                ),
                {"name": application_name},
            )
            if waiting >= 2:
                return True
            observer.rollback()
            sleep(0.02)
    return False


def post_while_event_is_locked(client, sessions, application_name, event_id, posts):
    with ThreadPoolExecutor(max_workers=2) as pool:
        # Hold the event row until both requests are contending at PostgreSQL.
        with sessions.begin() as gate:
            gate.execute(select(Event.id).where(Event.id == event_id).with_for_update()).scalar_one()
            requests = [pool.submit(client.post, path, **options) for path, options in posts]
            overlapped = requests_waiting_on_locks(sessions, application_name, requests)
        responses = [request.result(timeout=12) for request in requests]
    return responses, overlapped


def test_concurrent_requests_cannot_oversell_last_seat(concurrent_booking_database):
    client, sessions, application_name = concurrent_booking_database
    with sessions.begin() as session:
        event = new_event(seats=1)
        users = [new_user("first-buyer"), new_user("second-buyer")]
        session.add_all([event, *users])
        session.flush()
        event_id = event.id
        buyer_ids = [user.id for user in users]

    posts = [
        (f"{EVENTS}/{event_id}/book", {"headers": bearer_headers(buyer_id), "json": {"tickets": 1}})
        for buyer_id in buyer_ids
    ]
    responses, overlapped = post_while_event_is_locked(
        client, sessions, application_name, event_id, posts
    )

    assert sorted(response.status_code for response in responses) == [201, 409]
    assert overlapped, "Both booking requests must contend for the event row in PostgreSQL."
    winning_response = next(response for response in responses if response.status_code == 201)
    with sessions() as session:
        assert_seats(session, event_id, 0)
        bookings = list(session.scalars(select(Booking).where(Booking.event_id == event_id)))
        assert len(bookings) == 1
        assert bookings[0].id == winning_response.json()["id"]
        assert bookings[0].user_id in buyer_ids
        assert bookings[0].tickets == 1
        assert bookings[0].total_price == TICKET_PRICE
        assert bookings[0].status is BookingStatus.CONFIRMED


def test_concurrent_cancellations_restore_seats_only_once(concurrent_booking_database):
    client, sessions, application_name = concurrent_booking_database
    with sessions.begin() as session:
        event = new_event(seats=3)
        owner = new_user("cancel-owner")
        booking = Booking(
            event=event,
            user=owner,
            tickets=2,
            total_price=Decimal("39.98"),
            booked_at=datetime.now(timezone.utc),
            status=BookingStatus.CONFIRMED,
        )
        session.add(booking)
        session.flush()
        event_id, booking_id, user_id = event.id, booking.id, owner.id

    post = (f"{BOOKINGS}/{booking_id}/cancel", {"headers": bearer_headers(user_id)})
    responses, overlapped = post_while_event_is_locked(
        client, sessions, application_name, event_id, [post, post]
    )

    assert sorted(response.status_code for response in responses) == [200, 409]
    assert overlapped, "Both cancellation requests must contend in PostgreSQL."
    with sessions() as session:
        assert_seats(session, event_id, 5)
        assert_booking(session, booking_id, event_id, user_id, BookingStatus.CANCELLED)


def test_concurrent_booking_and_add_seats_preserve_both_changes(concurrent_booking_database):
    client, sessions, application_name = concurrent_booking_database
    with sessions.begin() as session:
        event = new_event(seats=3)
        owner = new_user("concurrent-owner")
        admin = new_user("concurrent-admin", UserRole.ADMIN)
        session.add_all([event, owner, admin])
        session.flush()
        event_id, owner_id, admin_id = event.id, owner.id, admin.id

    posts = [
        (f"{EVENTS}/{event_id}/book", {"headers": bearer_headers(owner_id), "json": {"tickets": 2}}),
        (f"{EVENTS}/{event_id}/add-seats", {"headers": bearer_headers(admin_id), "json": {"seats": 4}}),
    ]
    responses, overlapped = post_while_event_is_locked(
        client, sessions, application_name, event_id, posts
    )

    assert [response.status_code for response in responses] == [201, 200]
    assert overlapped, "Both inventory changes must contend in PostgreSQL."
    with sessions() as session:
        assert_seats(session, event_id, 5)
        assert_booking(session, responses[0].json()["id"], event_id, owner_id, BookingStatus.CONFIRMED)
