# Event Ticket Booking System requirements

## Purpose and status

This document records what the system must do and the conditions that will demonstrate that it works. The current milestone is the project scaffold. The product behaviors below are a proposed baseline pending the Incubyte assessment brief or user confirmation.

## Confirmed constraints

- Use FastAPI, PostgreSQL, SQLAlchemy, Alembic, Pydantic, JWT, and Argon2 for the backend. Use Pytest and HTTPX for backend verification.
- Use React, Vite, and Tailwind CSS for the frontend.
- Deliver the scaffold and developer documentation first. Implementation, functional tests, dependency installation, and frontend initialization require a subsequent approved step.
- Preserve the AI conversation record in `prompts/` and follow the development and Git rules in `AGENTS.md`.

## Proposed functional requirements

| ID | Behavior | Acceptance criteria |
| --- | --- | --- |
| FR-01 | An attendee can browse events and view an event's details. | The event list shows available events. An existing event's detail view identifies the event and shows its scheduled time and ticket availability. An unknown event produces a clear unavailable response. |
| FR-02 | An attendee can authenticate and access their account. | Registration stores an Argon2 password hash. Valid credentials return a JWT. Protected requests reject absent, invalid, or expired tokens. |
| FR-03 | An authenticated attendee can book tickets for an event. | With sufficient inventory, a valid request records a booking for that attendee and updates inventory in one transaction. Invalid quantities, unknown events, and insufficient inventory produce errors without persisting a booking or changing inventory. |
| FR-04 | An attendee can view their own bookings. | An authenticated attendee can see their booking records. Requests by another attendee cannot expose those records. |

## Proposed quality requirements

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| QR-01 | Preserve inventory under concurrent booking requests. | With one ticket remaining and two concurrent requests for one ticket each, exactly one booking succeeds and the remaining inventory is zero. |
| QR-02 | Keep credentials and tokens out of exposed data. | Passwords and password hashes are absent from API responses. Passwords, tokens, signing secrets, and database credentials are absent from application logs and version-controlled configuration. |
| QR-03 | Verify changes against an isolated database. | Persistence tests use an explicit test PostgreSQL database, reject application database targets before writes, and can be rerun without leftover state affecting results. |

## Decisions awaiting confirmation

- Who creates and manages events, and whether the assessment requires attendee roles beyond an authenticated customer.
- Whether tickets use general admission quantities, ticket types, or assigned seats.
- Whether payment, temporary holds, cancellation, refunds, or confirmation messages are required.
- Which event fields, booking limits, user journeys, and API conventions the assessment specifies.
