from datetime import datetime, timedelta, timezone
from decimal import Decimal

import jwt
import pytest
from sqlalchemy import select

from app.models import Booking, BookingStatus, Event, User, UserRole

EVENTS = "/api/events"
SIGNING_KEY = "event-api-test-signing-key-not-for-use"


@pytest.fixture(autouse=True)
def test_signing_key(monkeypatch):
    monkeypatch.setenv("JWT_SECRET_KEY", SIGNING_KEY)
    monkeypatch.setenv("JWT_ALGORITHM", "HS256")


@pytest.fixture
def today():
    return datetime.now(timezone.utc).replace(hour=12, minute=0, second=0, microsecond=0)


@pytest.fixture
def event_payload(today):
    return {
        "event_code": "JAZZ-01",
        "name": "Jazz Night",
        "venue": "Main Hall",
        "category": "Music",
        "event_datetime": (today + timedelta(days=3)).isoformat(),
        "ticket_price": "20.00",
        "seats_available": 40,
    }


@pytest.fixture
def seed_event(db_session, event_payload, today):
    def create(**overrides):
        fields = {**event_payload, **overrides}
        fields["event_datetime"] = datetime.fromisoformat(fields["event_datetime"])
        fields["ticket_price"] = Decimal(fields["ticket_price"])
        event = Event(**fields, created_at=today)
        db_session.add(event)
        db_session.flush()
        event_id = event.id
        db_session.commit()
        return event_id

    return create


@pytest.fixture
def seed_user(db_session, today):
    def create(role):
        user = User(
            name="Event API test user",
            email=f"event-{role.value}@example.com",
            password_hash="unused-test-placeholder",
            role=role,
            created_at=today,
        )
        db_session.add(user)
        db_session.flush()
        user_id = user.id
        db_session.commit()
        return user_id

    return create


def bearer_headers(user_id):
    token = jwt.encode(
        {"sub": str(user_id), "exp": datetime.now(timezone.utc) + timedelta(minutes=5)},
        SIGNING_KEY,
        algorithm="HS256",
    )
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def admin_headers(seed_user):
    return bearer_headers(seed_user(UserRole.ADMIN))


@pytest.fixture
def customer_headers(seed_user):
    return bearer_headers(seed_user(UserRole.CUSTOMER))


def event_rows(db_session):
    return set(db_session.scalars(select(Event.event_code)))


def assert_event_fields(actual, expected):
    assert actual["event_code"] == expected["event_code"]
    assert actual["name"] == expected["name"]
    assert actual["venue"] == expected["venue"]
    assert actual["category"] == expected["category"]
    assert actual["seats_available"] == expected["seats_available"]
    assert Decimal(str(actual["ticket_price"])) == Decimal(expected["ticket_price"])
    timestamp = actual["event_datetime"]
    if isinstance(timestamp, str):
        timestamp = datetime.fromisoformat(timestamp.replace("Z", "+00:00"))
    assert timestamp == datetime.fromisoformat(expected["event_datetime"])


def assert_persisted_event(db_session, event_id, expected):
    event = db_session.get(Event, event_id)
    assert event is not None
    assert_event_fields({field: getattr(event, field) for field in expected}, expected)


def test_admin_creates_event(client, db_session, admin_headers, event_payload):
    response = client.post(EVENTS, json=event_payload, headers=admin_headers)

    assert response.status_code == 201
    body = response.json()
    assert_event_fields(body, event_payload)
    assert_persisted_event(db_session, body["id"], event_payload)


@pytest.mark.parametrize(
    "field",
    ["event_code", "name", "venue", "category", "event_datetime", "ticket_price", "seats_available"],
)
def test_create_event_requires_all_fields(client, db_session, admin_headers, event_payload, field):
    event_payload.pop(field)

    response = client.post(EVENTS, json=event_payload, headers=admin_headers)

    assert response.status_code == 422
    assert event_rows(db_session) == set()


def test_create_rejects_duplicate_event_code(
    client, db_session, admin_headers, seed_event, event_payload
):
    event_id = seed_event()

    response = client.post(
        EVENTS, json={**event_payload, "name": "Duplicate event"}, headers=admin_headers
    )

    assert response.status_code == 409
    assert event_rows(db_session) == {event_payload["event_code"]}
    assert_persisted_event(db_session, event_id, event_payload)


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("ticket_price", "-0.01"),
        ("ticket_price", "invalid"),
        ("seats_available", -1),
        ("seats_available", 1.5),
    ],
    ids=["negative-price", "nonnumeric-price", "negative-seats", "fractional-seats"],
)
def test_create_rejects_invalid_inventory(
    client, db_session, admin_headers, event_payload, field, value
):
    response = client.post(EVENTS, json={**event_payload, field: value}, headers=admin_headers)

    assert response.status_code == 422
    assert event_rows(db_session) == set()


def test_list_returns_only_upcoming_events(client, seed_event, customer_headers, today):
    seed_event(event_code="PAST", event_datetime=(today - timedelta(days=2)).isoformat())
    seed_event(event_code="NEXT")
    seed_event(event_code="SOLD-OUT", seats_available=0)

    response = client.get(EVENTS, headers=customer_headers)

    assert response.status_code == 200
    assert {event["event_code"] for event in response.json()} == {"NEXT", "SOLD-OUT"}


@pytest.mark.parametrize(
    "headers",
    [{}, {"Authorization": "Bearer invalid-token"}],
    ids=["missing-token", "invalid-token"],
)
def test_list_requires_authenticated_user(client, headers):
    response = client.get(EVENTS, headers=headers)

    assert response.status_code == 401


def test_list_preserves_legacy_event_text(client, seed_event, customer_headers):
    seed_event(name="  Legacy event  ", venue="")

    response = client.get(EVENTS, headers=customer_headers)

    assert response.status_code == 200
    assert response.json()[0]["name"] == "  Legacy event  "
    assert response.json()[0]["venue"] == ""


@pytest.fixture
def search_catalog(seed_event, today):
    seed_event(event_code="MATCH")
    seed_event(event_code="OTHER-NAME", name="Rock Night")
    seed_event(event_code="OTHER-VENUE", venue="Annex")
    seed_event(event_code="OTHER-CATEGORY", category="Culture")
    seed_event(event_code="LATER", event_datetime=(today + timedelta(days=8)).isoformat())
    seed_event(event_code="LOW", ticket_price="19.99")
    seed_event(event_code="HIGH", ticket_price="25.01")
    seed_event(
        event_code="UPPER-BOUND",
        event_datetime=(today + timedelta(days=5)).isoformat(),
        ticket_price="25.00",
    )
    return {
        "start_date": (today + timedelta(days=3)).date().isoformat(),
        "end_date": (today + timedelta(days=5)).date().isoformat(),
    }


@pytest.mark.parametrize(
    "headers",
    [{}, {"Authorization": "Bearer invalid-token"}],
    ids=["missing-token", "invalid-token"],
)
def test_search_requires_authenticated_user(client, seed_event, headers):
    seed_event()

    response = client.get(f"{EVENTS}/search", headers=headers)

    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == "Bearer"
    assert "JAZZ-01" not in response.text


@pytest.mark.parametrize(
    ("filters", "excluded"),
    [
        ({"name": "jazz"}, {"OTHER-NAME"}),
        ({"venue": "main hall"}, {"OTHER-VENUE"}),
        ({"category": "Music"}, {"OTHER-CATEGORY"}),
        ({"min_price": "20.00", "max_price": "25.00"}, {"LOW", "HIGH"}),
    ],
    ids=["name", "venue", "category", "price-range"],
)
def test_search_filters_by_field(client, search_catalog, db_session, customer_headers, filters, excluded):
    response = client.get(f"{EVENTS}/search", params=filters, headers=customer_headers)

    assert response.status_code == 200
    assert {event["event_code"] for event in response.json()} == event_rows(db_session) - excluded


def test_search_filters_by_inclusive_date_range(client, search_catalog, db_session, customer_headers):
    response = client.get(f"{EVENTS}/search", params=search_catalog, headers=customer_headers)

    assert response.status_code == 200
    assert {event["event_code"] for event in response.json()} == event_rows(db_session) - {"LATER"}


def test_search_combines_filters(client, search_catalog, customer_headers):
    response = client.get(
        f"{EVENTS}/search",
        headers=customer_headers,
        params={
            **search_catalog,
            "name": "jazz",
            "venue": "main hall",
            "category": "Music",
            "min_price": "20.00",
            "max_price": "25.00",
        },
    )

    assert response.status_code == 200
    assert {event["event_code"] for event in response.json()} == {"MATCH", "UPPER-BOUND"}


def test_single_search_matches_name_or_venue_and_can_limit_to_upcoming(
    client, seed_event, customer_headers, today
):
    by_name = seed_event(event_code="FIND-NAME", name="Jazz Night", venue="Main Hall")
    by_venue = seed_event(event_code="FIND-VENUE", name="Film Night", venue="Jazz Hall")
    past = seed_event(event_code="FIND-PAST", name="Jazz Workshop",
                      event_datetime=(today - timedelta(days=1)).isoformat())
    seed_event(event_code="FIND-CATEGORY", name="Other", venue="Other Hall", category="Jazz")

    for filters, expected in [
        ({"q": "jAzZ"}, {by_name, by_venue, past}),
        ({"q": "jAzZ", "upcoming_only": "true"}, {by_name, by_venue}),
    ]:
        response = client.get(f"{EVENTS}/search", params=filters, headers=customer_headers)
        assert response.status_code == 200
        assert {row["id"] for row in response.json()} == expected


def test_search_treats_wildcards_as_literal_text(client, seed_event, customer_headers):
    seed_event(event_code="PERCENT", name="50% Jazz", venue="Room_1")
    seed_event(event_code="OTHER", name="500 Jazz", venue="Room01")

    response = client.get(
        f"{EVENTS}/search", params={"name": "50%", "venue": "room_"}, headers=customer_headers
    )

    assert response.status_code == 200
    assert {event["event_code"] for event in response.json()} == {"PERCENT"}


@pytest.mark.parametrize(
    "filters",
    [
        {"start_date": "2030-01-02", "end_date": "2030-01-01"},
        {"min_price": "30.00", "max_price": "20.00"},
    ],
    ids=["inverted-date-range", "inverted-price-range"],
)
def test_search_rejects_inverted_ranges(client, customer_headers, filters):
    response = client.get(f"{EVENTS}/search", params=filters, headers=customer_headers)

    assert response.status_code == 422


def test_admin_updates_event(client, db_session, admin_headers, seed_event, event_payload, today):
    event_id = seed_event()
    updated = {
        **event_payload,
        "event_code": "JAZZ-02",
        "name": "Jazz Gala",
        "venue": "Second Hall",
        "category": "Festival",
        "event_datetime": (today + timedelta(days=5)).isoformat(),
        "ticket_price": "30.50",
        "seats_available": 15,
    }

    response = client.put(f"{EVENTS}/{event_id}", json=updated, headers=admin_headers)

    assert response.status_code == 200
    assert response.json()["id"] == event_id
    assert_event_fields(response.json(), updated)
    assert_persisted_event(db_session, event_id, updated)
    assert event_rows(db_session) == {"JAZZ-02"}


def test_update_rejects_duplicate_event_code(
    client, db_session, admin_headers, seed_event, event_payload
):
    event_id = seed_event()
    other = {**event_payload, "event_code": "OTHER", "name": "Other event"}
    other_id = seed_event(**other)

    response = client.put(
        f"{EVENTS}/{event_id}", json={**other, "name": "Should not change"}, headers=admin_headers
    )

    assert response.status_code == 409
    assert_persisted_event(db_session, event_id, event_payload)
    assert_persisted_event(db_session, other_id, other)
    assert event_rows(db_session) == {"JAZZ-01", "OTHER"}


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("name", ""),
        ("event_datetime", "invalid"),
        ("ticket_price", "-0.01"),
        ("seats_available", -1),
    ],
    ids=["empty-name", "invalid-date", "negative-price", "negative-seats"],
)
def test_update_rejects_invalid_input(
    client, db_session, admin_headers, seed_event, event_payload, field, value
):
    event_id = seed_event()
    invalid = {**event_payload, "venue": "Should not change", field: value}

    response = client.put(f"{EVENTS}/{event_id}", json=invalid, headers=admin_headers)

    assert response.status_code == 422
    assert_persisted_event(db_session, event_id, event_payload)
    assert event_rows(db_session) == {event_payload["event_code"]}


@pytest.mark.parametrize("method", ["PUT", "DELETE"])
def test_mutation_returns_not_found_for_missing_event(
    client, db_session, admin_headers, seed_event, event_payload, method
):
    event_id = seed_event()
    body = {"json": {**event_payload, "event_code": "SHOULD-NOT-EXIST"}} if method == "PUT" else {}

    response = client.request(method, f"{EVENTS}/{event_id + 1}", headers=admin_headers, **body)

    assert response.status_code == 404
    assert response.json()["detail"] == "Event not found"
    assert_persisted_event(db_session, event_id, event_payload)
    assert event_rows(db_session) == {event_payload["event_code"]}


def test_admin_deletes_unbooked_event(client, db_session, admin_headers, seed_event):
    event_id = seed_event()

    response = client.delete(f"{EVENTS}/{event_id}", headers=admin_headers)

    assert response.status_code == 204
    assert not response.content
    assert db_session.get(Event, event_id) is None


def test_delete_preserves_existing_booking_records(
    client, db_session, admin_headers, seed_event, seed_user, event_payload, today
):
    event_id = seed_event()
    user_id = seed_user(UserRole.CUSTOMER)
    booking = Booking(
        event_id=event_id,
        user_id=user_id,
        tickets=2,
        total_price=Decimal("40.00"),
        booked_at=today,
        status=BookingStatus.CONFIRMED,
    )
    db_session.add(booking)
    db_session.flush()
    booking_id = booking.id
    db_session.commit()

    response = client.delete(f"{EVENTS}/{event_id}", headers=admin_headers)

    assert response.status_code == 409
    assert_persisted_event(db_session, event_id, event_payload)
    stored_booking = db_session.get(Booking, booking_id)
    assert stored_booking is not None
    assert stored_booking.event_id == event_id
    assert stored_booking.user_id == user_id
    assert stored_booking.tickets == 2
    assert stored_booking.total_price == Decimal("40.00")
    assert stored_booking.booked_at == today
    assert stored_booking.status is BookingStatus.CONFIRMED


@pytest.mark.parametrize("method", ["POST", "PUT", "DELETE"])
@pytest.mark.parametrize(
    ("credential", "status_code"),
    [("missing", 401), ("invalid", 401), ("customer", 403)],
)
def test_event_mutations_require_admin(
    client, db_session, seed_event, seed_user, event_payload, method, credential, status_code
):
    event_id = seed_event()
    headers = {}
    if credential == "invalid":
        headers = {"Authorization": "Bearer invalid-token"}
    elif credential == "customer":
        headers = bearer_headers(seed_user(UserRole.CUSTOMER))
    path = EVENTS if method == "POST" else f"{EVENTS}/{event_id}"
    body = {"json": {**event_payload, "event_code": "UNAUTHORIZED"}} if method != "DELETE" else {}

    response = client.request(method, path, headers=headers, **body)

    assert response.status_code == status_code
    assert_persisted_event(db_session, event_id, event_payload)
    assert event_rows(db_session) == {event_payload["event_code"]}
