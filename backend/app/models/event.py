"""Event and available ticket inventory persistence model."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, DateTime, Numeric, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.booking import Booking


class Event(Base):
    __tablename__ = "events"
    __table_args__ = (
        UniqueConstraint("event_code", name="uq_events_event_code"),
        CheckConstraint("ticket_price >= 0", name="ck_events_ticket_price_nonnegative"),
        CheckConstraint("seats_available >= 0", name="ck_events_seats_available_nonnegative"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    event_code: Mapped[str] = mapped_column(String)
    name: Mapped[str] = mapped_column(String)
    venue: Mapped[str] = mapped_column(String)
    category: Mapped[str] = mapped_column(String)
    event_datetime: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ticket_price: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    seats_available: Mapped[int]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    bookings: Mapped[list[Booking]] = relationship(
        back_populates="event", passive_deletes="all"
    )
