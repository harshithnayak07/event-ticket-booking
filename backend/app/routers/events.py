"""HTTP endpoints for event management."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Event
from app.routers.dependencies import get_current_user, require_admin
from app.schemas.events import EventFields, EventResponse, EventSearch
from app.services import events

router = APIRouter(
    prefix="/api/events", tags=["events"], dependencies=[Depends(get_current_user)]
)
EventSession = Annotated[Session, Depends(get_db)]


@router.post(
    "",
    dependencies=[Depends(require_admin)],
    response_model=EventResponse,
    status_code=status.HTTP_201_CREATED,
)
def create(payload: EventFields, session: EventSession) -> Event:
    try:
        return events.create_event(session, payload)
    except events.DuplicateEventCodeError:
        raise HTTPException(status.HTTP_409_CONFLICT, "Event code already exists") from None


@router.get("", response_model=list[EventResponse])
def list_upcoming(session: EventSession) -> list[Event]:
    return events.list_upcoming_events(session)


@router.get("/search", response_model=list[EventResponse])
def search(filters: Annotated[EventSearch, Query()], session: EventSession) -> list[Event]:
    return events.search_events(session, filters)


@router.put("/{event_id}", dependencies=[Depends(require_admin)], response_model=EventResponse)
def update(event_id: int, payload: EventFields, session: EventSession) -> Event:
    try:
        return events.update_event(session, event_id, payload)
    except events.EventNotFoundError:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Event not found") from None
    except events.DuplicateEventCodeError:
        raise HTTPException(status.HTTP_409_CONFLICT, "Event code already exists") from None


@router.delete(
    "/{event_id}",
    dependencies=[Depends(require_admin)],
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete(event_id: int, session: EventSession) -> Response:
    try:
        events.delete_event(session, event_id)
    except events.EventNotFoundError:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Event not found") from None
    except events.EventHasBookingsError:
        raise HTTPException(status.HTTP_409_CONFLICT, "Event has bookings") from None
    return Response(status_code=status.HTTP_204_NO_CONTENT)
