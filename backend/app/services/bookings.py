"""Atomic booking, cancellation, and inventory operations."""

from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models import Booking, BookingStatus, Event
from app.schemas.bookings import BookingResponse
from app.schemas.events import EventResponse
from app.services.events import lock_event

MAX_SEATS = 2_147_483_647
MAX_BOOKING_PRICE = Decimal("9999999999.99")


class BookingNotFoundError(Exception):
    """The booking does not exist."""


class BookingOwnershipError(Exception):
    """Only the owner may cancel a booking."""


class BookingConflictError(Exception):
    """Current inventory or booking state prevents the operation."""


@contextmanager
def _booking_transaction(session: Session) -> Iterator[None]:
    # Authentication already uses this request's transaction.
    try:
        yield
        session.commit()
    except Exception:
        session.rollback()
        raise


def _require_upcoming(event: Event, now: datetime) -> None:
    if event.event_datetime <= now:
        raise BookingConflictError("Event has already started")


def _increase_seats(event: Event, seats: int) -> None:
    new_total = event.seats_available + seats
    if new_total > MAX_SEATS:
        raise BookingConflictError("Seat count exceeds the storage limit")
    event.seats_available = new_total


def book_event(session: Session, event_id: int, user_id: int, tickets: int) -> BookingResponse:
    with _booking_transaction(session):
        event = lock_event(session, event_id)
        booked_at = datetime.now(timezone.utc)
        _require_upcoming(event, booked_at)
        if tickets > event.seats_available:
            raise BookingConflictError("Not enough seats available")

        total_price = event.ticket_price * tickets
        if not total_price.is_finite() or total_price > MAX_BOOKING_PRICE:
            raise BookingConflictError("Booking total exceeds the storage limit")

        event.seats_available -= tickets
        booking = Booking(
            user_id=user_id,
            event_id=event_id,
            tickets=tickets,
            total_price=total_price,
            booked_at=booked_at,
            status=BookingStatus.CONFIRMED,
        )
        session.add(booking)
        session.flush()
        return BookingResponse.model_validate(booking)


def add_seats(session: Session, event_id: int, seats: int) -> EventResponse:
    with _booking_transaction(session):
        event = lock_event(session, event_id)
        _increase_seats(event, seats)
        return EventResponse.model_validate(event)


def list_user_bookings(session: Session, user_id: int) -> list[Booking]:
    statement = (
        select(Booking)
        .options(joinedload(Booking.event))
        .where(Booking.user_id == user_id)
        .order_by(Booking.booked_at.desc(), Booking.id.desc())
    )
    return list(session.scalars(statement))


def cancel_booking(session: Session, booking_id: int, user_id: int) -> BookingResponse:
    with _booking_transaction(session):
        reference = session.execute(
            select(Booking.event_id, Booking.user_id).where(Booking.id == booking_id)
        ).one_or_none()
        if reference is None:
            raise BookingNotFoundError
        if reference.user_id != user_id:
            raise BookingOwnershipError

        # Always lock the event before the booking, then recheck the current booking state.
        event = lock_event(session, reference.event_id)
        booking = session.scalar(
            select(Booking)
            .where(Booking.id == booking_id, Booking.user_id == user_id, Booking.event_id == event.id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        if booking is None:
            raise BookingNotFoundError
        if booking.status is BookingStatus.CANCELLED:
            raise BookingConflictError("Booking is already cancelled")
        _require_upcoming(event, datetime.now(timezone.utc))

        _increase_seats(event, booking.tickets)
        booking.status = BookingStatus.CANCELLED
        return BookingResponse.model_validate(booking)
