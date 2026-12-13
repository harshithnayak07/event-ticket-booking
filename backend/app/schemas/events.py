"""Validation and response schemas for event management."""

from datetime import date
from decimal import Decimal
from typing import Annotated

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints, model_validator

EventText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, pattern=r"^[^\x00]+$")
]
Price = Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=2, allow_inf_nan=False)]


class EventFields(BaseModel):
    model_config = ConfigDict(extra="forbid")

    event_code: EventText
    name: EventText
    venue: EventText
    category: EventText
    event_datetime: AwareDatetime
    ticket_price: Price
    seats_available: Annotated[int, Field(ge=0, le=2_147_483_647)]


class EventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_code: str
    name: str
    venue: str
    category: str
    event_datetime: AwareDatetime
    ticket_price: Decimal
    seats_available: int


class EventSearch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    q: EventText | None = None
    upcoming_only: bool = False
    name: EventText | None = None
    venue: EventText | None = None
    category: EventText | None = None
    start_date: date | None = None
    end_date: date | None = None
    min_price: Price | None = None
    max_price: Price | None = None

    @model_validator(mode="after")
    def validate_ranges(self) -> "EventSearch":
        if self.start_date is not None and self.end_date is not None and self.start_date > self.end_date:
            raise ValueError("start_date must be on or before end_date.")
        if self.min_price is not None and self.max_price is not None and self.min_price > self.max_price:
            raise ValueError("min_price must be less than or equal to max_price.")
        return self
