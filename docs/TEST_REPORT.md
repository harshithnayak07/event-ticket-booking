# Test report

## Scope and environment

The final audit exercised application commit `a511f7c1ddb396af7028add655548083b023bc79`. Submission documentation, transcripts, and screenshots were added later without application changes. The audit ran on Windows with Python 3.10.10, PostgreSQL, Node.js 24, and Microsoft Edge through Playwright. The browser projects used 1440 × 900 desktop and 375 × 812 touch-enabled mobile viewports.

Backend tests used the configured test database and disposable schemas. The live HTTP smoke test used a loopback FastAPI server and an isolated PostgreSQL schema. Browser tests used mocked responses for controlled failure paths and UI state. Separate live browser checks exercised the booking, cancellation, and admin flows.

## Results

| Check | Result | Evidence |
| --- | --- | --- |
| Backend suite | PASS | 148 passed. Application line coverage 98.67% (592/600); 71 of 76 branches fully covered with 5 partial; pytest-cov reported 98% overall. |
| Frontend browser suite | PASS | 84 passed across desktop and mobile, 42 per project. |
| Production build | PASS | Vite build completed successfully: 307.21 kB JavaScript (96.01 kB gzip) and 28.24 kB CSS (9.73 kB gzip). |
| Latest search behavior | PASS | Backend tests cover name-or-venue matching, upcoming-only filtering, literal wildcard handling, and retained explicit filters. Browser tests cover the shared search request, empty results, clearing, and admin search. |
| Live assessment API scope | PASS | All 11 recorded operations passed over HTTP. The additional identity endpoint also passed. |
| Database migration drift | PASS | `python -m alembic -x database=test check` reported no new upgrade operations. |
| Automated accessibility | PASS | Axe checks passed on tested pages and dialogs at the two configured viewports. |
| Repository hygiene | PASS | The staged submission contained no credentials or generated outputs. Generated build and browser-test outputs were ignored, and the tracked environment example contained placeholders. |

Coverage applies to `backend/app`, including routers, services, schemas, models, and the admin CLI. The backend suite emitted two dependency deprecation warnings. Coverage is an execution measure and does not establish that every behavior has been tested.

## Requirement traceability

| Requirement IDs | Verified scenarios | Result |
| --- | --- | --- |
| FR-01, NFR-03 | Landing navigation, narrow-screen layout, keyboard category navigation, reduced motion, and responsive pages and dialogs. | PASS |
| FR-02, FR-03, API-01, API-02, API-12, NFR-01 | Registration and duplicate email handling, Argon2 hashing, login failure and success, identity and role checks, expired JWT rejection, and browser session clearing. | PASS |
| FR-04, API-03, API-04, BR-05 | Upcoming list, shared name-or-venue search, admin catalogue including past events, retained explicit filters, and UTC date boundaries. | PASS |
| FR-05, FR-06, FR-07, API-08, API-10, API-11, BR-01–BR-03 | Valid and invalid booking quantities, owner history with past-event details, original totals, cancellation eligibility, and seat restoration. Live inventory moved from 7 to 5 on booking and back to 7 on cancellation. | PASS |
| FR-08, API-05–API-07, API-09, BR-04 | Admin creation, editing, deletion, and seat increments. Duplicate codes and events with bookings return conflicts. Customer credentials received 403 on all four admin writes. | PASS |
| NFR-02, NFR-04 | Rollback on failure, two requests competing for the last seat, concurrent cancellations restoring inventory once, and booking concurrent with adding seats. | PASS |
| NFR-05 | Local setup, migrations, test commands, and successful production build. | PASS |
| Recorded assessment scope | Verified the 11 API operations and six pages. The project owner separately confirmed that a standalone event detail page or API is outside the assessment scope. | PASS |

## Test-first evidence

Git contains separate test-first commits for authentication (`81e7617`), events (`faad6fb`), booking (`45e5a4e`), and admin provisioning (`18cd105`). Later features include tests and implementation in the same commit, with Red–Green runs recorded in the conversation. For example, the My Bookings backend test failed because the response lacked the event summary, then passed after the schema and query changes. The final shared-search API test covers name-or-venue matching, upcoming-only filtering, and wildcard escaping, and the browser suite exercises the customer and admin search request shapes.

## Limitations and submission checks

- Physical devices, manual screen-reader testing, and cross-browser compatibility beyond the verified Edge runs were not assessed.
- The existing admin update API replaces the full record without a version check. Transaction tests cover booking, cancellation, and seat additions, but a stale edit can still overwrite a more recent value.
- The [transcript folder](../prompts/) contains the recovered Codex session archive with a verification snapshot, the OpenCode Markdown transcript, and the earlier landing-page transcript. The OpenCode file preserves all user prompts and assistant text responses but omits tool calls and command output. Where the source text contained local account paths, credentials, tokens, or personal email addresses, those values are redacted. The landing-page transcript identifies earlier exchanges with no exact recovered text.
