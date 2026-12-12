"""FastAPI application entry point."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.core.config import Settings
from app.database import database_sessions
from app.routers.auth import router as auth_router
from app.routers.bookings import router as bookings_router
from app.routers.events import router as events_router


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = Settings()
    app.state.settings = settings
    with database_sessions(settings.database_url) as session_factory:
        app.state.db_session_factory = session_factory
        yield


app = FastAPI(title="Event Ticket Booking System", lifespan=lifespan)
app.include_router(auth_router)
app.include_router(events_router)
app.include_router(bookings_router)
