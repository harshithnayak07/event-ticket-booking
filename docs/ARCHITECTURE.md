# Event Ticket Booking System architecture

## Purpose and status

This document describes how developers will structure the system, where to implement a change, and which boundaries protect data integrity. The scaffold establishes package boundaries and a FastAPI application entry point. The request flows and data design below describe the planned implementation for the proposed requirements in `REQUIREMENTS.md`.

## System boundaries

```text
Browser (React) → HTTP/JSON → FastAPI router → service → SQLAlchemy → PostgreSQL
                                 ↕
                          Pydantic schemas
```

React renders event and booking views and sends requests to FastAPI. Vite handles frontend development and builds. Tailwind CSS provides styling. FastAPI is the authority for identity, permissions, and booking decisions. PostgreSQL stores durable application state. Alembic manages database schema revisions.

## Backend responsibilities

| Location | Responsibility |
| --- | --- |
| `backend/app/main.py` | Create the FastAPI application and register routers as features are added. |
| `backend/app/core/` | Load environment settings and provide common security primitives for password hashing and token handling. |
| `backend/app/routers/` | Validate requests through schemas, resolve dependencies, call services, and translate service outcomes into HTTP responses. |
| `backend/app/schemas/` | Define Pydantic request and response types and the data exposed by the API. |
| `backend/app/services/` | Implement use cases, enforce business rules and ownership, and define transaction boundaries. |
| `backend/app/models/` | Define SQLAlchemy mappings, relationships, and database constraints. |
| `backend/app/database.py` | Configure the SQLAlchemy engine and session factory, and provide request-scoped sessions. |
| `backend/tests/` | Keep Pytest tests and shared fixtures for HTTPX and the isolated test database. |

Routers depend on services. Services use SQLAlchemy models and a database session and expose outcomes that routers can map to HTTP. Models stay independent of API schemas and routers.

## Planned data and booking flow

The proposed data model has users, events, and bookings. A booking references one attendee and one event and records the ticket quantity. The exact inventory model depends on the assessment's ticketing rules.

For the proposed quantity-based flow, the router authenticates the attendee and validates the request shape. The service validates the requested quantity, reserves inventory, and creates the booking within one database transaction. The availability check must occur as part of a guarded database update or while the inventory row is locked. This prevents two requests from claiming the same remaining ticket. If any step fails, the transaction rolls back both changes. API and database tests will cover insufficient inventory, rollback, and concurrent requests.

## Configuration, security, and test isolation

Use environment settings for PostgreSQL and JWT configuration. `backend/.env.example` lists placeholder values. Treat the JWT algorithm and lifetime in that file as initial configuration proposals. Hash passwords with Argon2 and check booking ownership in the backend using the authenticated identity.

The FastAPI lifespan creates the engine from `DATABASE_URL` and disposes it on shutdown. The engine opens a connection on first use. Routes can declare `Depends(get_db)` to receive a fresh SQLAlchemy session per request. Services control commits, and dependency cleanup rolls back any open transaction when it closes the session. If `DATABASE_URL` is blank, routes that depend on `get_db` return HTTP 503.

Apply Alembic revisions to the isolated PostgreSQL test database before running persistence tests. HTTPX tests will use the FastAPI application with its database dependency overridden for the test database. Keep the test database and its credentials separate from development and deployment databases.
