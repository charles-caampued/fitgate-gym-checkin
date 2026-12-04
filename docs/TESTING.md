# Testing

FitGate uses the **Node.js built-in test runner** (`node:test`, `node:assert`), as the ELEC3 guide requires. No test packages are installed.

```bash
npm test                               # node --test: finds every *.test.js under test/
npm test > docs/test-results.txt       # save the output for the README (then take a screenshot)
npm run test:slop                      # AI-slop comparison (fails on purpose; see ai-slop/README.md)
```

Every test file starts by importing `test/helpers/setup-env.js`, which sets `NODE_ENV=test`, an in-memory SQLite database (`DB_PATH=:memory:`) and `QR_PROVIDER=local`. So tests never touch your real database and never need the internet.

## What is covered

| File | Tests | What it proves |
|---|---:|---|
| `test/unit/money.test.js` | 5 | Integer centavos, formatting, exact peso conversion, parsing (negative and bad input) |
| `test/unit/time.test.js` | 6 | Manila wall clock, opening hours including past midnight |
| `test/unit/membershipDates.test.js` | 22 | Day pass to Manila midnight, month-end clamping, leap years, early and late renewals, exact expiry boundary |
| `test/unit/crowd.test.js` | 10 | Quiet / moderate / busy / full thresholds (each boundary), bad input |
| `test/unit/schema.test.js` | 9 | Database constraints: foreign keys, one open visit, one period per payment, money and status checks, unique events |
| `test/services/auth.test.js` | 8 | Registration, role cannot be chosen, duplicates, same error for wrong password and unknown email, inactive accounts, password change |
| `test/services/members.test.js` | 8 | Walk-ins, no secrets in views, search, paging, owner-only status, staff temporary passwords, plan prices |
| `test/services/memberEditDelete.test.js` | 7 | Edit (200 / 400 / 404), delete only without history (409 boundary: one payment), roles, cancel pending payment (409 when paid) |
| `test/services/membership.test.js` | 9 | Status, exactly-once activation, pending/failed grant nothing, renewals, alert deduplication |
| `test/services/payments.test.js` | 16 | Cash; GCash request shape; Xendit mocked with `mock.method(globalThis, 'fetch')`; webhook token, duplicates, amount mismatch, failure vs success order, late capture, provider errors (rejected Promise), simulator isolation, ownership |
| `test/services/attendance.test.js` | 11 | QR/ID check-in, duplicate, expired / none / suspended, exact boundary, invalid QR, check-out after expiry, capacity warn/block/override, stale correction |
| `test/services/analytics.test.js` | 6 | Manila-hour grouping, inclusive date ranges, revenue only from completed payments, CSV formula escaping, settings validation |
| `test/services/externalApis.test.js` | 13 | goQR: PNG data URI, POST body (token not in URL), cache, 500 / timeout fallback, non-PNG rejection, local mode, text limits. QuickChart: Chart.js config, empty range, PNG, cache, 429 and network failure become a friendly 503 (rejected Promise). All with `mock.method(globalThis, 'fetch')` |
| `test/services/sampleData.test.js` | 4 | 20+ accounts per role and 20+ rows per main table, fictional data and hashed passwords, idempotent seed, no default credentials |
| `test/api/public.test.js` | 15 | Pages, security headers and CSP, media files, plans and crowd APIs, `/architecture` |
| `test/api/auth.test.js` | 14 | CSRF, cookies, session regeneration, roles, privacy, suspension, open redirects, forced password change, rate limit |
| `test/api/payments.test.js` | 7 | Webhook route, cash/GCash permissions, client cannot set the price, receipt privacy, return URL proves nothing, simulator flow |
| `test/api/stage4.test.js` | 7 | Attendance API, role limits, CSV export, analytics API, settings on the public site, QR card |
| `test/api/crud-and-external.test.js` | 7 | PUT member (200/400/404, CSRF 403), DELETE member (204/409/403), DELETE payment (204/409/404), QuickChart PNG endpoint (200 and 503, fetch mocked), member card API |

API tests start the app on a random free port (`app.listen(0)`) and call it with the built-in `fetch` (`test/helpers/http.js`). The helper keeps a reference to the real `fetch`, so tests can mock the global one for external APIs.

## Evidence from the authoring environment

[`test-evidence/sandbox-run.txt`](test-evidence/sandbox-run.txt) is the real `node --test` output of the **134 unit and service tests: all passed**. npm packages could not be installed there, so stand-ins replaced better-sqlite3 (Node's built-in `node:sqlite`, same SQL), bcryptjs and qrcode. The **50 API tests were not run** there because they need Express.

Run the full suite on your machine and save the result:

```bash
npm install
npm test > docs/test-results.txt
```

## Browser checks performed (headless Chrome)

- Hero: opening → reveal → start over, Skip, rapid clicks ignored, keyboard activation, reduced motion, video and SVG fallback modes (Stage 1–5).
- Every page rendered at 360, 390, 768, 1024 and 1440 px with no horizontal overflow; accessibility audit of 36 pages with 0 issues (Stage 5).
- Architecture page in light and dark mode at 1440 px and 390 px: no overflow; comparison images load.
- AI slop vs engineered check-in screen: label, landmark, live-region and inline-script checks (results in `ai-slop/README.md`).

## Manual QA checklist (once locally, once on the live URL)

- [ ] Home on a phone: hero plays, Start over works, plans and crowd load, menu opens and closes with Esc.
- [ ] Register a new member on the spot → log in as that member → member card shows the QR (note says goQR).
- [ ] Desk: scan the QR with the camera (localhost or HTTPS); typed ID works with JavaScript off.
- [ ] Enter invalid data (empty name, bad phone) → field messages appear.
- [ ] Edit a member's details; delete a member registered by mistake; try deleting one with payments (refused, 409 message).
- [ ] Cash payment → receipt prints / saves as PDF.
- [ ] GCash (simulator or Xendit test) → pending → confirmed; cancel a pending one.
- [ ] Expired member refused at check-in with the end date shown.
- [ ] Owner: analytics charts render; Reports → "Show chart" loads the QuickChart image; CSV opens in Excel/Sheets without formulas running.
- [ ] `/architecture` readable on a phone and in dark mode.
- [ ] Log in as sample users of each role and see their records.
- [ ] Turn on "Reduce motion" in the OS: hero crossfades only.
