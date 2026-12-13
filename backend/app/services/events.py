"""Event queries and transactional event management."""

from datetime import datetime, time, timezone

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Event
from app.schemas.events import EventFields, EventSearch


class EventNotFoundError(Exception):
    """The event does not exist."""


class DuplicateEventCodeError(Exception):
    """Another event already uses the code."""


class EventHasBookingsError(Exception):
    """A booking references the event."""


def _commit_event_change(session: Session) -> None:
    try:
        session.commit()
    except IntegrityError as error:
        session.rollback()
        constraint = getattr(getattr(error.orig, "diag", None), "constraint_name", None)
        if constraint == "uq_events_event_code":
            raise DuplicateEventCodeError from None
        if constraint == "fk_bookings_event_id":
            raise EventHasBookingsError from None
        raise


def lock_event(session: Session, event_id: int) -> Event:
    """Lock the event shared by event management and booking writes."""
    event = session.get(Event, event_id, with_for_update=True, populate_existing=True)
    if event is None:
        raise EventNotFoundError
    return event


def create_event(session: Session, fields: EventFields) -> Event:
    event = Event(**fields.model_dump(), created_at=datetime.now(timezone.utc))
    session.add(event)
    _commit_event_change(session)
    return event


def list_upcoming_events(session: Session) -> list[Event]:
    statement = (
        select(Event)
        .where(Event.event_datetime >= datetime.now(timezone.utc))
        .order_by(Event.event_datetime, Event.id)
    )
    return list(session.scalars(statement))


def search_events(session: Session, filters: EventSearch) -> list[Event]:
    statement = select(Event).order_by(Event.event_datetime, Event.id)
    if filters.upcoming_only:
        statement = statement.where(Event.event_datetime >= datetime.now(timezone.utc))
    if filters.q is not None:
        statement = statement.where(or_(
            Event.name.icontains(filters.q, autoescape=True),
            Event.venue.icontains(filters.q, autoescape=True),
        ))
    if filters.name is not None:
        statement = statement.where(Event.name.icontains(filters.name, autoescape=True))
    if filters.venue is not None:
        statement = statement.where(Event.venue.icontains(filters.venue, autoescape=True))
    if filters.category is not None:
        statement = statement.where(func.lower(Event.category) == func.lower(filters.category))
    if filters.start_date is not None:
        start = datetime.combine(filters.start_date, time.min, tzinfo=timezone.utc)
        statement = statement.where(Event.event_datetime >= start)
    if filters.end_date is not None:
        end = datetime.combine(filters.end_date, time.max, tzinfo=timezone.utc)
        statement = statement.where(Event.event_datetime <= end)
    if filters.min_price is not None:
        statement = statement.where(Event.ticket_price >= filters.min_price)
    if filters.max_price is not None:
        statement = statement.where(Event.ticket_price <= filters.max_price)
    return list(session.scalars(statement))


def update_event(session: Session, event_id: int, fields: EventFields) -> Event:
    event = lock_event(session, event_id)
    for name, value in fields.model_dump().items():
        setattr(event, name, value)
    _commit_event_change(session)
    return event


def delete_event(session: Session, event_id: int) -> None:
    session.delete(lock_event(session, event_id))
    _commit_event_change(session)
