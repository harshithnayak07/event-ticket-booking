"""Request and response contracts for bookings and seat additions."""

from decimal import Decimal
from typing import Annotated

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

from app.models import BookingStatus

PositiveQuantity = Annotated[int, Field(strict=True, gt=0)]


class BookTicketsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tickets: PositiveQuantity


class AddSeatsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    seats: PositiveQuantity


class BookingResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    event_id: int
    tickets: int
    total_price: Decimal
    booked_at: AwareDatetime
    status: BookingStatus


class BookedEventSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    name: str
    venue: str
    category: str
    event_datetime: AwareDatetime


class BookingListItem(BookingResponse):
    event: BookedEventSummary
