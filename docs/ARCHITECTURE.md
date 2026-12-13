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

## Public frontend

The public landing route lives in `frontend/src/main.jsx`. React Router mounts `LandingPage` at `/`. Its navigation uses native fragment links so section destinations can be bookmarked. The page renders from local content and assets. `components/Hero.jsx` owns headline timing, `components/Categories.jsx` handles rail input, and `src/styles.css` defines typography, colors, layout and motion. The CTA uses the Radix Slot-based shadcn/ui Button adapted from the [21st.dev Editorial Image Hero](https://21st.dev/@felipemenezes098/components/hero-07). The navbar stays sticky and fully transparent over the hero, then switches to dark text with a soft white scrim once the hero leaves the viewport. The hero fills the viewport width and height with the stage photograph from `public/photos`. On pointer devices, wheel scrolling eases to its target; touch and reduced-motion users keep native scrolling.

The landing navigation links to the registration route at `/register` in `frontend/src/pages/Register.jsx` with scoped styles in `Register.css`. The form validates locally, then calls `registerCustomer` from `src/lib/api.js`, which posts `name`, `email`, and `password` to `POST /api/auth/register`. The dev server proxies `/api` to `http://127.0.0.1:8000` unless `VITE_API_PROXY` overrides it, and `VITE_API_BASE_URL` can point the client at another origin at build time. A 201 response shows a confirmation and redirects to `/login`; 409 sets an email error, 422 shows a form-level message, and network or server failures keep the form editable. The client never sends a role, so the backend creates customer accounts only. `/login` shares the digital ticket layout with registration.

Login sends email and password to `POST /api/auth/login`, then calls `GET /api/auth/me` with the returned bearer token. The identity endpoint verifies the JWT and reads the role from PostgreSQL. The client retains the token in tab-scoped session storage and rechecks identity after reload. It uses the JWT expiration claim to schedule local sign-out. The customer events route uses the verified customer role. The admin route uses the verified admin role. Sign-out clears the browser session. Issued JWTs expire on the server according to the configured token lifetime.

The customer dashboard loads upcoming events from `GET /api/events` and applies the backend's search fields with `GET /api/events/search`. It reuses the session bearer token and clears the session when a protected request receives 401. Date filters use UTC while cards show the browser time zone. Prices use the backend decimals without a currency symbol because the event schema has no currency field. The booking dialog sends a positive integer to `POST /api/events/{id}/book`, shows the server-confirmed total, and reloads the current results after booking or an availability conflict.

My Bookings uses the same customer route guard, navigation, and authenticated request helper as Events. It lists full booking history and offers cancellation only for confirmed bookings before the event start time. The client refreshes its list after cancellation and keeps the original booking total visible. The booking service enforces ownership and timing and restores seats in the same transaction that marks a booking cancelled.

The admin dashboard uses `GET /api/events/search` with or without filters, so past events remain manageable. The authenticated client submits the existing event payload to create or edit, sends a positive seat increment to add seats, and confirms deletion before issuing its request. After a successful write it reruns the active search. FastAPI checks the admin role for every write. The editor accepts local date and time, then sends an offset-aware timestamp. The existing edit endpoint replaces the full record and has no version check.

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

## Authentication and authorization

`POST /api/auth/register` accepts JSON with `name`, `email`, and `password`. The service stores an Argon2 hash and assigns the customer role. The database's unique email constraint handles duplicate registrations. Both auth endpoints use response schemas and return a generic validation error that keeps supplied values out of the response.

`POST /api/auth/login` verifies the password and returns a signed bearer token with the user ID as its subject and an expiration from the JWT settings. `get_current_user` validates both token claims and the signature, then loads the user from PostgreSQL. `require_admin` checks the user's current database role.

## Event management

Admins can create, update, and delete events. The service commits each write through the request-scoped SQLAlchemy session. PostgreSQL enforces event code uniqueness and restricts deletion when any booking references the event. The service rolls back these rejected writes and the router returns HTTP 409.

All event routes require bearer authentication. `GET /api/events` lists events whose start time is at or after the current time. `GET /api/events/search` combines supplied filters with AND. Name and venue use case-insensitive substring matching. Category uses case-insensitive equality. Date bounds are inclusive UTC calendar days and price bounds are inclusive decimals. Both endpoints order results by event time and then ID.

## Data and booking flow

The SQLAlchemy models implement the quantity-based schema below. All fields are required, and each table has a generated integer primary key.

| Table | Other columns | Constraints |
| --- | --- | --- |
| `users` | `name`, `email`, `password_hash`, `role`, `created_at` | Email is unique. The PostgreSQL enum accepts `customer` and `admin` and defaults to `customer`. |
| `events` | `event_code`, `name`, `venue`, `category`, `event_datetime`, `ticket_price`, `seats_available`, `created_at` | Event code is unique. Ticket price and available seats are nonnegative. |
| `bookings` | `user_id`, `event_id`, `tickets`, `total_price`, `booked_at`, `status` | Tickets must be positive and total price nonnegative. The PostgreSQL enum accepts `confirmed` and `cancelled` and defaults to `confirmed`. Both foreign keys are indexed and restrict deletion of referenced users and events. |

Each booking references one user and one event. Both users and events expose a collection of their bookings through the ORM. PostgreSQL stores prices as `NUMERIC(12,2)`, mapped to Python `Decimal`, and stores timestamps with time zone. A booking stores the total calculated at purchase from the locked event price, so later price edits and cancellation leave that total intact.

`POST /api/events/{id}/book` accepts a positive integer `tickets` for a future event and creates a confirmed booking while deducting inventory. Admins can add a positive integer `seats` with `POST /api/events/{id}/add-seats`. `GET /api/bookings/me` selects only bookings owned by the authenticated user and includes the event name, venue, category, and start time, including for past events. `POST /api/bookings/{id}/cancel` marks an owner's confirmed booking cancelled and restores its seats before the event starts.

Booking, seat addition, cancellation, and event edits acquire a PostgreSQL row lock on the event before changing it. Cancellation locks the booking after the event and checks its current status, so a competing cancellation cannot restore seats twice. The service commits inventory and booking changes together and rolls them back on failure. Concurrency tests use independently committed connections in a disposable test schema to exercise contention in PostgreSQL.

## Configuration, security, and test isolation

Use environment settings for PostgreSQL, the JWT signing key, the signing algorithm, and the token lifetime. `backend/.env.example` lists placeholder values. Hash passwords with Argon2 and check booking ownership in the backend using the authenticated identity.

The FastAPI lifespan creates the engine from `DATABASE_URL` and disposes it on shutdown. The engine opens a connection on first use. Routes can declare `Depends(get_db)` to receive a fresh SQLAlchemy session per request. Services control commits, and dependency cleanup rolls back any open transaction when it closes the session. If `DATABASE_URL` is blank, routes that depend on `get_db` return HTTP 503.

Pytest's `db_session` fixture gives tests a SQLAlchemy session. The `client` fixture runs FastAPI's lifespan and overrides `get_db` with a fresh test session per request. Both fixtures share the same connection within a test. Commit or roll back pending work in `db_session` before using the client so their savepoints stay properly nested.

The fixtures verify that the configured application and test database names differ before writing. Each test gets a uniquely named schema on the test database, migrated to Alembic head. Sessions commit to savepoints within the test transaction. Teardown rolls back that transaction, including the schema and any rows. Separate schemas isolate parallel test workers. The test database role needs permission to create schemas.

Run the backend tests from `backend/` with `python -m pytest --cov`. Pytest collects from `tests/`, and pytest-cov reports line and branch coverage for `app/`.

## Database migrations

Run these commands from `backend/` with its virtual environment active:

```powershell
python -m alembic upgrade head
python -m alembic -x database=test upgrade head
```

Alembic loads model metadata from `app.models.Base` and reads database URLs from the existing settings. It uses `DATABASE_URL` by default and `TEST_DATABASE_URL` for the explicit test target. For online test migrations, Alembic connects to both databases and requires distinct PostgreSQL database names before it runs any DDL. Run `python -m alembic check` with the same target selector to check for model-to-schema drift.
