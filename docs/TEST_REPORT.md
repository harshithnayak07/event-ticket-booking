# Test report

## Scope and environment

The final audit exercised application commit `8b01965bc7343127e438e67c323adff8fd76d915`. Documentation and screenshots were added later without application changes. The audit ran on Windows with Python 3.10.10, PostgreSQL, Node.js 24, and Microsoft Edge through Playwright. The browser projects used 1440 × 900 desktop and 375 × 812 touch-enabled mobile viewports.

Backend tests used the configured test database and disposable schemas. The live HTTP smoke test used a loopback FastAPI server and an isolated PostgreSQL schema. Browser tests used mocked responses for controlled failure paths and UI state. Separate live browser checks exercised the booking, cancellation, and admin flows.

## Results

| Check | Result | Evidence |
| --- | --- | --- |
| Backend suite | PASS | 147 passed. Application line coverage 98.65% (586/594), branch coverage 93.06% (67/72), combined coverage 98.05%. |
| Frontend browser suite | PASS | 84 passed across desktop and mobile, 42 per project. |
| Production build | PASS | Vite build completed successfully. |
| Live assessment API scope | PASS | All 11 recorded operations passed over HTTP. The additional identity endpoint also passed. |
| Database migration drift | PASS | `python -m alembic -x database=test check` reported no new upgrade operations. |
| Automated accessibility | PASS | Axe checks passed on tested pages and dialogs at the two configured viewports. |
| Repository hygiene | PASS | The audited working tree was clean. The tracked environment example contained placeholders, and generated build and browser-test outputs were ignored. |

Coverage applies to `backend/app`, including routers, services, schemas, models, and the admin CLI. The backend suite emitted two dependency deprecation warnings. Coverage is an execution measure and does not establish that every behavior has been tested.

## Requirement traceability

| Requirement IDs | Verified scenarios | Result |
| --- | --- | --- |
| FR-01, NFR-03 | Landing navigation, narrow-screen layout, keyboard category navigation, reduced motion, and responsive pages and dialogs. | PASS |
| FR-02, FR-03, API-01, API-02, API-12, NFR-01 | Registration and duplicate email handling, Argon2 hashing, login failure and success, identity and role checks, expired JWT rejection, and browser session clearing. | PASS |
| FR-04, API-03, API-04, BR-05 | Upcoming list, filtered results, combined filters, and UTC date boundaries. | PASS |
| FR-05, FR-06, FR-07, API-08, API-10, API-11, BR-01–BR-03 | Valid and invalid booking quantities, owner history with past-event details, original totals, cancellation eligibility, and seat restoration. Live inventory moved from 7 to 5 on booking and back to 7 on cancellation. | PASS |
| FR-08, API-05–API-07, API-09, BR-04 | Admin creation, editing, deletion, and seat increments. Duplicate codes and events with bookings return conflicts. Customer credentials received 403 on all four admin writes. | PASS |
| NFR-02, NFR-04 | Rollback on failure, two requests competing for the last seat, concurrent cancellations restoring inventory once, and booking concurrent with adding seats. | PASS |
| NFR-05 | Local setup, migrations, test commands, and successful production build. | PASS |
| Recorded assessment scope | Verified the 11 API operations and six pages. The project owner separately confirmed that a standalone event detail page or API is outside the assessment scope. | PASS |

## Test-first evidence

Git contains separate test-first commits for authentication (`81e7617`), events (`faad6fb`), booking (`45e5a4e`), and admin provisioning (`18cd105`). Later features include tests and implementation in the same commit, with Red–Green runs recorded in the conversation. For example, the My Bookings backend test failed because the response lacked the event summary, then passed after the schema and query changes.

## Limitations and submission checks

- Physical devices, manual screen-reader testing, and cross-browser compatibility beyond the verified Edge runs were not assessed.
- The existing admin update API replaces the full record without a version check. Transaction tests cover booking, cancellation, and seat additions, but a stale edit can still overwrite a more recent value.
- The [transcript folder](../prompts/) contains one preserved transcript and a placeholder file. Its opening note explicitly identifies unavailable earlier verbatim exchanges and redacted workspace information. Committed history shows earlier backend work, but it cannot substitute for those exchanges. The transcript folder was reviewed without edits.
