# Stubs · Event Ticket Booking

Stubs is an event booking application built with React, FastAPI, and PostgreSQL. Customers can register, search events, book tickets, and cancel eligible bookings. Administrators manage events and seat inventory.

[Requirements](docs/REQUIREMENTS.md) · [Architecture](docs/ARCHITECTURE.md) · [Test report](docs/TEST_REPORT.md)

## What you can do

| Area | Features |
| --- | --- |
| Public | Landing page, customer registration, and sign-in. |
| Customer | Upcoming events, name-or-venue search, available seats, booking confirmation, and booking history with cancellation before the event starts. |
| Admin | Name-or-venue event search including past events, creation, editing, deletion, and seat additions. Deletion is blocked when an event has booking history. |

## Screenshots

Captured from the running application at 1440 × 960 in Microsoft Edge. The authenticated screens show synthetic demo accounts and records loaded through FastAPI and an isolated PostgreSQL schema. Select an image to view it at full size.

| Landing | Register | Sign in |
| --- | --- | --- |
| [![Stubs landing page](docs/screenshots/landing.jpg)](docs/screenshots/landing.jpg) | [![Customer registration](docs/screenshots/register.jpg)](docs/screenshots/register.jpg) | [![Sign-in form](docs/screenshots/login.jpg)](docs/screenshots/login.jpg) |
| **Events** | **My Bookings** | **Admin** |
| [![Event search and ticket cards](docs/screenshots/events.jpg)](docs/screenshots/events.jpg) | [![Confirmed and cancelled booking tickets](docs/screenshots/my-bookings.jpg)](docs/screenshots/my-bookings.jpg) | [![Admin event management](docs/screenshots/admin.jpg)](docs/screenshots/admin.jpg) |

Photo attribution is recorded in [CREDITS.md](frontend/public/photos/CREDITS.md).

## Technology stack

- Frontend · React, React Router, Vite, Tailwind CSS, Radix Slot, and Lucide
- Backend · FastAPI, Pydantic, SQLAlchemy, PostgreSQL, and Alembic
- Authentication · Argon2 password hashing and signed bearer JWTs
- Tests · Pytest, HTTPX, Playwright, and Axe

## Local setup

The verified environment used Python 3.10, Node.js 24, and PostgreSQL. The commands below use PowerShell and assume Git, Python, Node.js, and a running PostgreSQL instance are available.

### 1. Prepare the backend

Run these commands from the repository root.

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Create two distinct PostgreSQL databases, one for the application and one for tests. The following commands require the PostgreSQL CLI and permission to create databases.

```powershell
createdb stubs
createdb stubs_test
```

Use an application database role that can apply migrations. The test role must be able to create schemas in the test database. Backend tests also need to connect to the application database to confirm that the two database names differ.

### 2. Configure environment variables

Edit `backend/.env`. The values below are placeholders. Use local credentials and URL-encode any special characters in the database password.

| Variable | Local configuration |
| --- | --- |
| `DATABASE_URL` | `postgresql+psycopg://USER:PASSWORD@localhost:5432/stubs` |
| `TEST_DATABASE_URL` | A connection URL for `stubs_test`, using a separate database from `DATABASE_URL`. |
| `JWT_SECRET_KEY` | A private signing secret with at least 32 characters. |
| `JWT_ALGORITHM` | `HS256` is the supported signing algorithm. |
| `JWT_ACCESS_TOKEN_EXPIRE_MINUTES` | `30` by default. |

Generate a signing secret locally with `python -c "import secrets; print(secrets.token_urlsafe(32))"`. Keep the resulting value in the ignored `.env` file.

### 3. Apply migrations and start the API

Run these commands from `backend/` with the virtual environment active.

```powershell
python -m alembic upgrade head
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

FastAPI serves its local API documentation at [`/docs`](http://127.0.0.1:8000/docs). The backend test fixtures apply migrations to disposable schemas automatically. To check a previously migrated test database for drift, run `python -m alembic -x database=test check`.

### 4. Start the frontend

Run these commands from `frontend/` in a second terminal.

```powershell
npm ci
npm run dev
```

Open [Stubs locally](http://localhost:5173). Vite proxies `/api` to `http://127.0.0.1:8000`. Set `VITE_API_PROXY` in the frontend process environment if FastAPI runs elsewhere. The optional `VITE_API_BASE_URL` changes the client API origin at build time. The default local setup keeps requests same-origin through the proxy.

For a production build, run `npm run build`. Use `npm run preview` to inspect the output locally. When hosting `frontend/dist`, configure SPA fallback routing for direct page visits and forward `/api` to FastAPI.

### 5. Provision an administrator

In a separate interactive terminal, activate the backend virtual environment and run this command from `backend/` after applying the application migrations:

```powershell
python -m app.scripts.create_admin
```

Enter the requested name, email, and password. Password input is hidden. The command leaves existing accounts and roles intact if the email is already registered. Public registration is for customers. Sign in with the provisioned admin account to open the dashboard and create an event.

## Run the tests

**Backend** — Run from `backend/` with both database URLs set.

```powershell
python -m pytest --cov=app --cov-branch --cov-report=term-missing
```

**Frontend** — Run from `frontend/`.

```powershell
npx playwright install chromium
npm test
npm run build
```

To use an installed Microsoft Edge browser, set `$env:PLAYWRIGHT_CHANNEL = 'msedge'` before running `npm test`. The suite starts its own Vite test server and mocks browser API responses where needed. The [test report](docs/TEST_REPORT.md) records the separate live API checks and coverage results.

## My AI Usage

I supplied the product direction, scope decisions, and design feedback, and I approved each commit and push.

**Codex** helped implement the application and tests, review changes against the backend contracts, prepare the first documentation pass, and recover the original session history.

**OpenCode** inspected the codebase, implemented and refined the customer-facing pages, diagnosed the event-visibility and stale-search problems, exercised the booking and cancellation flows in the browser, and completed the final submission pass: cleaning temporary artifacts, running the backend and browser suites and the production build, updating the documentation and AI-use record, and preserving the session transcripts.

The verification results are documented in the [test report](docs/TEST_REPORT.md). The [recorded AI exchanges](prompts/) are available in the repository: the recovered Codex session log is under [`prompts/Codex/`](prompts/Codex/), and [`prompts/2026-12-13-opencode-session.md`](prompts/2026-12-13-opencode-session.md) preserves the OpenCode prompts and responses. Local account paths, credentials, tokens, and personal email addresses are redacted where they appeared.
