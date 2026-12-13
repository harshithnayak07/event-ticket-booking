# Software design

## Architecture overview

Stubs is a React single-page application backed by a FastAPI service and PostgreSQL. The browser controls navigation and presentation. The API owns identity, authorization, booking rules, and inventory changes.

```mermaid
flowchart LR
    UI["React pages and dialogs"] --> Client["AuthSession and API clients"]
    Client -->|"HTTP and JSON"| Router["FastAPI routers"]
    Router <-->|"Validate and serialize"| Schema["Pydantic schemas"]
    Router --> Auth["Authentication and role dependencies"]
    Router --> Service["Application services"]
    Auth --> ORM["SQLAlchemy session and models"]
    Service --> ORM
    ORM --> DB[("PostgreSQL")]
    Alembic["Alembic migrations"] --> DB
```

Vite serves and builds the frontend. During development it proxies `/api` to FastAPI. A deployed SPA needs history fallback for client routes and an API routing arrangement. The backend does not configure cross-origin middleware, so the repository's default uses a same-origin proxy.

## Technology rationale

| Technology | Role in this project |
| --- | --- |
| React, React Router, Vite, and Tailwind CSS | Compose views and dialogs, enforce client route guards, build the SPA, and share visual styles. |
| FastAPI and Pydantic | Declare typed HTTP contracts, validate inputs, and serialize responses. |
| SQLAlchemy and PostgreSQL | Model relational data and use database constraints and row locks to protect inventory. |
| Alembic | Apply schema changes and check for model-to-schema drift. |
| Pytest, HTTPX, Playwright, and Axe | Exercise API behavior, PostgreSQL transactions, browser flows, and automated accessibility. |

## Project structure and responsibilities

| Path | Responsibility |
| --- | --- |
| `frontend/src/main.jsx`, `frontend/src/pages/` | Declare routes and render landing, auth, customer, and admin views. |
| `frontend/src/components/` | Share customer navigation, event search, ticket layout, and action dialogs. |
| `frontend/src/lib/` | Manage the browser session and map API requests and responses. |
| `backend/app/main.py`, `backend/app/database.py` | Register routers and manage engine and request-session lifecycles. |
| `backend/app/core/` | Configure settings, hash passwords, and issue and validate tokens. |
| `backend/app/routers/`, `backend/app/schemas/` | Handle HTTP, auth dependencies, input validation, and response types. |
| `backend/app/services/` | Apply business rules and control database transactions. |
| `backend/app/models/`, `backend/alembic/` | Declare persistence mappings and database migrations. |
| `backend/tests/`, `frontend/tests/` | Exercise the API and browser behavior. |

## Database design

```mermaid
erDiagram
    USERS ||--o{ BOOKINGS : owns
    EVENTS ||--o{ BOOKINGS : reserves
    USERS {
        int id PK
        string name
        string email UK
        string password_hash
        enum role
        timestamptz created_at
    }
    EVENTS {
        int id PK
        string event_code UK
        string name
        string venue
        string category
        timestamptz event_datetime
        decimal ticket_price
        int seats_available
        timestamptz created_at
    }
    BOOKINGS {
        int id PK
        int user_id FK
        int event_id FK
        int tickets
        decimal total_price
        timestamptz booked_at
        enum status
    }
```

The two booking foreign keys are indexed and restrict deletion of referenced users and events. The roles are `customer` and `admin`. Booking statuses are `confirmed` and `cancelled`. Prices use PostgreSQL `NUMERIC(12,2)` and Python `Decimal`. The database requires nonnegative prices and seat counts and strictly positive booking quantities. The booking total is stored separately from the current event price.

## API design

The [requirements](REQUIREMENTS.md#api-requirements) list each route and its access policy. FastAPI serves generated documentation at `/docs` and `/openapi.json`. A request session is available through `get_db`. Services commit successful writes, and session cleanup rolls back any open transaction.

An unauthenticated or expired bearer token receives 401 on protected routes. Role and booking ownership failures receive 403. Missing resources receive 404 where applicable. Duplicate email or event code, inventory conflicts, and deletion restrictions use 409. Input validation uses 422.

`GET /api/events` lists upcoming events. Both dashboards send a single `q` term to `GET /api/events/search`, which matches the event name or venue. The customer dashboard sends `upcoming_only=true`, and the admin dashboard searches past and upcoming events. Results are ordered by start time and ID. `GET /api/bookings/me` joins the related event into the booking query with SQLAlchemy `joinedload`. The API returns the event name, venue, category, and start time alongside each booking, including past events.

## Authentication and security

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as FastAPI
    participant P as PostgreSQL
    B->>A: POST /api/auth/login
    A->>P: Load account by email
    P-->>A: Account and password hash
    A->>A: Verify Argon2 hash and sign JWT
    A-->>B: Bearer token
    B->>A: GET /api/auth/me with token
    A->>A: Verify signature and expiration
    A->>P: Load account by token subject
    P-->>A: Current identity and role
    A-->>B: Identity and role
    B->>B: Route using verified role
```

Registration creates customer accounts and stores an Argon2 hash. Admin provisioning uses the local interactive CLI. The JWT holds the subject, issued-at time, and expiry. FastAPI validates the signature with the configured algorithm and reads the current role from PostgreSQL. Client route guards control navigation. The API enforces permission checks on each request.

The browser holds the bearer token in `sessionStorage` and rechecks identity after reload. Expiry or a protected HTTP 401 clears the session. Sign-out clears browser state. A previously issued JWT remains valid until its expiry. Auth validation errors avoid echoing rejected credential values. Live secrets belong in environment configuration, outside Git.

## Booking and cancellation

```mermaid
sequenceDiagram
    participant B as Customer browser
    participant A as FastAPI
    participant S as Booking service
    participant P as PostgreSQL
    B->>A: POST /api/events/{id}/book
    A->>S: Verified user and ticket quantity
    S->>P: Lock event row
    S->>S: Check start time, inventory, and total
    S->>P: Deduct seats and insert confirmed booking
    S->>P: Commit both changes
    S-->>A: Booking snapshot
    A-->>B: 201 with confirmed booking
    B->>A: POST /api/bookings/{id}/cancel
    A->>S: Verified user and booking ID
    S->>P: Read booking event reference
    S->>P: Lock event row, then booking row
    S->>S: Recheck ownership, status, and start time
    S->>P: Restore seats and mark booking cancelled
    S->>P: Commit both changes
    S-->>A: Cancelled booking snapshot
    A-->>B: 200 with cancelled booking
```

The sequence shows successful requests. Validation or write failures roll back the booking transaction. Row locks serialize changes for the same event across booking, cancellation, seat additions, edits, and deletion. Cancellation acquires the event lock before the booking lock, then checks the latest state. A second cancellation cannot restore seats again. The frontend refreshes data after successful writes.

## Testing architecture

Backend tests require explicit application and test database URLs. Fixtures verify distinct database names before writing and run Alembic in disposable schemas. Ordinary API tests use request sessions attached to a shared test transaction through savepoints. Concurrency tests use independent connections and committed fixture data inside a disposable schema, which allows real lock contention.

The Playwright suite runs desktop and emulated mobile projects. Browser API mocks exercise UI states and payloads. A separate live audit exercised the real FastAPI routes and PostgreSQL. See the [test report](TEST_REPORT.md) for counts and evidence.

## Decisions, trade-offs, and limitations

| Decision or limitation | Consequence |
| --- | --- |
| PostgreSQL row locking | Inventory and booking state commit together. Competing writes for the same event wait for its lock. |
| Full-record admin updates | The existing PUT API has no version check. A stale edit can overwrite intervening changes, including available seats. |
| JWTs in tab-scoped storage | Reload can restore a session. Browser scripts can access the token, and sign-out does not revoke an issued token on the server. |
| No application-level login rate limiting | Any rate limiting depends on the deployment layer. |
| Quantity-based seats and decimal prices | The application has no seat assignments, currency field, or payment workflow. |
| Event details in list cards and booking summaries | This satisfies the confirmed assessment scope for event details. |
