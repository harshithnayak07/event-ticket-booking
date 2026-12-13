"""Authenticated booking and seat-inventory endpoints."""

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Booking, User
from app.routers.dependencies import get_current_user, require_admin
from app.schemas.bookings import AddSeatsRequest, BookingListItem, BookingResponse, BookTicketsRequest
from app.schemas.events import EventResponse
from app.services import bookings
from app.services.events import EventNotFoundError

router = APIRouter(prefix="/api", tags=["bookings"])
BookingSession = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[User, Depends(get_current_user)]


@contextmanager
def _booking_http_errors() -> Iterator[None]:
    try:
        yield
    except EventNotFoundError:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Event not found") from None
    except bookings.BookingNotFoundError:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found") from None
    except bookings.BookingOwnershipError:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the booking owner may cancel") from None
    except bookings.BookingConflictError as error:
        raise HTTPException(status.HTTP_409_CONFLICT, str(error)) from None
    except IntegrityError:
        raise HTTPException(
            status.HTTP_500_INTERNAL_SERVER_ERROR, "Booking changes could not be saved"
        ) from None


@router.post("/events/{event_id}/book", status_code=status.HTTP_201_CREATED)
def book(event_id: int, payload: BookTicketsRequest, user: CurrentUser, session: BookingSession) -> BookingResponse:
    with _booking_http_errors():
        return bookings.book_event(session, event_id, user.id, payload.tickets)


@router.post("/events/{event_id}/add-seats", dependencies=[Depends(require_admin)])
def add_seats(event_id: int, payload: AddSeatsRequest, session: BookingSession) -> EventResponse:
    with _booking_http_errors():
        return bookings.add_seats(session, event_id, payload.seats)


@router.get("/bookings/me", response_model=list[BookingListItem])
def mine(user: CurrentUser, session: BookingSession) -> list[Booking]:
    return bookings.list_user_bookings(session, user.id)


@router.post("/bookings/{booking_id}/cancel")
def cancel(booking_id: int, user: CurrentUser, session: BookingSession) -> BookingResponse:
    with _booking_http_errors():
        return bookings.cancel_booking(session, booking_id, user.id)
