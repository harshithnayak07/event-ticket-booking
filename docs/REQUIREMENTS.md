# Software requirements

## Introduction

Stubs lets customers find events, reserve tickets, and manage their bookings. Administrators manage the event catalogue and seat inventory.

The recorded Incubyte assessment scope comprises 11 API operations and six pages. The original brief was verified separately, and the project owner confirmed that a standalone event detail page or API is outside the required scope. The functional and API requirements below describe the recorded scope. API-12 and the listed project decisions describe implementation choices.

## Scope and user roles

| Role | Access |
| --- | --- |
| Visitor | View the landing page, register as a customer, and sign in. |
| Customer | Browse and search events, book available tickets, and view or cancel their own eligible bookings. |
| Administrator | Search the event catalogue and create, edit, delete, or add seats to events. Admin accounts are provisioned through a local CLI. |

## Functional requirements and acceptance criteria

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| FR-01 | Provide a public entry point. | `/` displays the landing page and links to customer registration. |
| FR-02 | Create customer accounts. | `/register` submits a name, email, and password. A valid request creates a customer. An existing email returns a conflict. Public registration rejects role fields. |
| FR-03 | Authenticate and route users by role. | `/login` returns a signed bearer token through the API. The client verifies identity using the protected identity endpoint and routes customers to `/events` and administrators to `/admin`. Sign-out clears the browser session. |
| FR-04 | List and search events. | `/events` shows upcoming events and their venue, category, time, price, and available seats. Both catalogues offer a single name-or-venue search field. The admin catalogue also includes past events. |
| FR-05 | Reserve tickets. | The customer selects a positive whole number of tickets. The server records the booking and reduces inventory atomically. Invalid quantities, started events, and insufficient inventory do not create a booking. |
| FR-06 | Show a customer's booking history. | `/my-bookings` displays owned confirmed and cancelled bookings, including past event details, ticket quantity, booking time, and the original total. |
| FR-07 | Cancel eligible bookings. | The owner confirms cancellation before the event starts. The server marks the booking cancelled and restores seats once. The page refreshes the booking list after success. |
| FR-08 | Manage events. | `/admin` supports event creation, full record edits, deletion with confirmation, and positive seat increments. Duplicate codes and deletion of events with bookings return conflicts. Successful changes refresh the current results. |

## Business rules

| ID | Rule | Acceptance check |
| --- | --- | --- |
| BR-01 | Tickets use general-admission quantities. Available seats and event prices are nonnegative. | Zero available seats blocks booking. PostgreSQL rejects negative inventory and prices. |
| BR-02 | The total uses the event price when the booking is made. | Later price edits and cancellation preserve the stored booking total. |
| BR-03 | Booking and cancellation require the event start time to be in the future. | Server-side checks reject both operations at or after the start. Only the owner can cancel a confirmed booking. |
| BR-04 | Event codes are unique, and an event with booking history cannot be deleted. | Duplicate codes and foreign key deletion conflicts return HTTP 409. |
| BR-05 | The shared search matches either the name or venue. | The `q` parameter matches a case-insensitive substring in either field. The API still accepts explicit filters, combines them with AND, and applies inclusive price and UTC date bounds. The customer UI requests upcoming results only. |

## API requirements

These are the 11 assessment operations recorded in the project. Protected routes require a bearer token. The admin operations also require the current database role to be `admin`.

| ID | Method and path | Access | Success |
| --- | --- | --- | --- |
| API-01 | `POST /api/auth/register` | Public | 201 · Customer identity |
| API-02 | `POST /api/auth/login` | Public | 200 · Bearer token |
| API-03 | `GET /api/events` | Authenticated | 200 · Upcoming events |
| API-04 | `GET /api/events/search` | Authenticated | 200 · Matching events |
| API-05 | `POST /api/events` | Admin | 201 · Created event |
| API-06 | `PUT /api/events/{event_id}` | Admin | 200 · Updated event |
| API-07 | `DELETE /api/events/{event_id}` | Admin | 204 · No response body |
| API-08 | `POST /api/events/{event_id}/book` | Authenticated | 201 · Confirmed booking |
| API-09 | `POST /api/events/{event_id}/add-seats` | Admin | 200 · Updated event |
| API-10 | `GET /api/bookings/me` | Authenticated | 200 · Owned bookings with event summaries |
| API-11 | `POST /api/bookings/{booking_id}/cancel` | Owner | 200 · Cancelled booking |

**API-12** is a project addition. `GET /api/auth/me` returns the current authenticated user's identity and role. It sets `Cache-Control: no-store`.

## Non-functional requirements

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| NFR-01 | Protect credentials and enforce access at the API. | Use Argon2, validate JWT signatures and expiry, reject unauthorized writes, and exclude password hashes from responses. Keep actual credentials outside tracked files. |
| NFR-02 | Preserve booking and inventory integrity under contention. | One of two competing requests can take the last seat. Failed writes roll back, and concurrent cancellations restore seats once. |
| NFR-03 | Support desktop and mobile use and keyboard interaction. | Browser tests exercise all six pages at desktop and mobile viewport sizes. Axe checks the pages and key dialogs. |
| NFR-04 | Keep test data isolated. | Tests verify distinct application and test databases before schema writes and isolate data in disposable PostgreSQL schemas. |
| NFR-05 | Provide reproducible development and verification commands. | Setup, migrations, tests, and the production build are documented. |

## Constraints and project decisions

| ID | Project decision |
| --- | --- |
| DEC-01 | Use FastAPI, PostgreSQL, SQLAlchemy, Alembic, and Pydantic. Use React, Vite, React Router, and Tailwind CSS on the frontend. |
| DEC-02 | Use tab-scoped browser sessions with signed JWTs and database-backed role checks. |
| DEC-03 | Display event times in the browser's time zone and prices without a currency symbol because the API has no currency field. |
| DEC-04 | Keep customer and admin views separate. Protected API access follows the server rules in the API table, independent of frontend navigation. |

## Out of scope

Payment processing, refunds, assigned seating, temporary holds, and confirmation emails are outside the implemented scope. Event details appear in event cards and booking summaries. The assessment does not require a dedicated detail page or API.

See the [architecture](ARCHITECTURE.md) and [test report](TEST_REPORT.md) for implementation and verification evidence.
