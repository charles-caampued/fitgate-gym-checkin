# FitGate pre-GitHub audit report

Date: 2 December 2026 · Project root: `fitgate/` (one coherent application) · Version after the audit: **1.1.0**
Git: **not initialized**. No repository created, nothing committed, pushed or deployed.

Audited against the official **ELEC3 Node.js Case Study Project: Requirements and Guides (SY 2026–2027)** (24-page PDF, attached by the student during the audit) and the pre-GitHub audit prompt.

## Update, 3 December 2026

On the student's laptop (Windows 11, Node.js 26.13.1, npm 11.20): `npm install` succeeded after raising better-sqlite3 to `^12.10.0` (11.x has no Node 26 binary and does not compile against Node 26 headers), and **`npm test` passed 188/188** (184 tests + 4 helper files listed by the runner), including the 50 API tests not runnable in the authoring environment. Conditions 1–3 below are met.

## Overall status

**READY FOR REPOSITORY CREATION: YES, with conditions.** All code, structure and documentation requirements that can be met before a repository exists are in place. Three things must happen on your machine before or right after the first commit:

1. Run `npm install` to create `package-lock.json`.
2. Run `npm test` and confirm that all 184 tests pass. The 50 API tests could not run here.
3. Save the test output to `docs/test-results.txt`.

Deployment, the Xendit sandbox run and contributor history are later steps and are marked PENDING throughout.

## How the audit ran

| Step | What happened |
|---|---|
| Part 1 (before fixes) | Inventory and traceability matrix against the requirements quoted in the audit prompt. Findings: C1–C2 critical, H1–H8 high, M1–M5 medium, L1–L3 low. |
| Official PDF | Attached by the student mid-audit; it confirmed every quoted requirement and settled: 20 accounts for **each** role (owners included); `{ "error": … }` is only an example format; the live test includes "edit and delete a record". |
| Approvals (student) | Convert to ES Modules + `node:test` + required scripts; add **both** goQR and QuickChart; **port** the Python renderer to Node; **generate a labelled** AI-slop version. |
| Backup | The working CommonJS version was copied outside the project before the conversion (authoring environment only; not part of the repository). |

## Checks executed here, with real results

| Check | Result |
|---|---|
| Node / npm | v22.23.5 / 10.9.9 |
| `npm install` | **NOT EXECUTED**: no npm registry access here |
| `node --check` on all 122 `.js` files | Pass |
| ESM import of every module that does not need Express | Pass (all load; Express-dependent modules checked by syntax and by reading) |
| `node --test` unit + service suites (134 tests) | **134 passed, 0 failed**, with the real Node test runner; stand-ins for better-sqlite3 (`node:sqlite`), bcryptjs and qrcode (`docs/test-evidence/sandbox-run.txt`) |
| `node --test` API suites (50 tests) | **NOT EXECUTED** (`Cannot find package 'express'`) |
| `npm run test:slop` | Engineered 11/11 pass, slop 2/11 pass (9 fail, intended) (`docs/slop-test-results.txt`) |
| `node src/db/seed.js` on an empty scratch database, twice | Run 1: owner 20, staff 20, member 24; main tables 24–159 rows. Run 2: "skipped (already seeded)" |
| Page rendering through the real controllers (changed templates) | Member page (with and without history, 422 edit errors), card, reports, pay, pending status: rendered; no page errors; no overflow at 390 px |
| Architecture page in headless Chrome | Light and dark at 1440 px, phone at 390 px: no overflow; comparison images load |
| Renderer port smoke test | `render.js --only reveal --limit 1 --no-encode` renders the same frame as the committed poster |
| Secret scan (keys, private keys) | Clean |
| Python files | None |
| `.env.example` vs `process.env` in code | Every variable listed; README table matches |
| Relative links in README, docs and ai-slop | No broken links |

## Requirement traceability (final)

Status: PASS · PARTIAL · FAIL · PENDING (cannot exist before repository or deployment) · NV (not verifiable here).

### Official CS-19 features

| Requirement | Status | Evidence |
|---|---|---|
| Member registration | PASS | `authService.registerMember`, `memberService.createWalkIn`; tests in `test/services/auth.test.js`, `members.test.js` |
| Daily / monthly / annual plans | PASS | `membership_plans`, `planService.updatePlan`, `/admin/plans` |
| Payment records | PASS | `paymentService` (cash, GCash, receipts, cancel), `/admin/payments` |
| Correct expiry computation | PASS | `utils/membershipDates.js`; 22 unit tests; 11 shared cases vs slop |
| Check-in by member ID | PASS | `attendanceService.checkIn`; desk form |
| Check-in by QR | PASS (code), camera NV | goQR card image, `public/js/scanner.js` |
| Expired-member alerts | PASS | `notificationService.runExpiryAlerts` |
| Peak-hour attendance chart | PASS | `analyticsRepository.checkInsByHour`, Chart.js page, QuickChart PNG |

### ELEC3 sections

| § | Requirement | Status | Evidence / what remains |
|---|---|---|---|
| 2 | Every syllabus topic in working code, mapped in README | PASS | README §6. Added: `.then().catch().finally()` in `xenditProvider.call`; EventEmitter (`src/services/events.js` + listeners in `src/server.js`); DELETE and PUT endpoints |
| 3 | Node 22+, `"type": "module"`, exact scripts, `process.env.PORT` | PASS | `package.json` (`prestart`, `start: node src/server.js`, `dev: node --watch --env-file=.env src/server.js`, `test: node --test`, `seed: node src/db/seed.js`); `postinstall` builds assets |
| 3 | Folder structure (src/server.js, app.js, routes, controllers, services, middleware, db, utils, public, test, docs/architecture.html) | PASS | Matches; plus `repositories/`, `views/` |
| 3 | 20+ users per role, 20+ records per main table, seed script, fictional data, hashed passwords | PASS (local) · PENDING (live) | Measured counts in README §11; `test/services/sampleData.test.js`. Live database must be checked after deployment. |
| 4 | `node:test` + `node:assert`, `test/*.test.js`, positive/negative/boundary, resolved/rejected Promises, endpoint tests with `fetch` (200/400/404), external calls mocked with `mock.fn`/`mock.method` | PASS (code) · NV (API suites) | 184 tests; `mock.method(globalThis, 'fetch')` in payments and external API tests |
| 4 | `docs/test-results.txt` and screenshot | PENDING | Must come from your real `npm test` run |
| 5 | Resource URLs under `/api`, JSON, status codes, validation on every POST/PUT, one error format, endpoint table, Postman/REST Client | PASS | 32 API routes + webhook; README §7 table with sample responses; `docs/fitgate.http` |
| 6 | Free external API from the server, timeout, friendly failure, caching, listed in README, mocked tests | PASS (code) · NV (live calls) | goQR (`qrCodeService`), QuickChart (`chartImageService`); README §8 |
| 7 | Payment in test mode, amount from DB, hosted checkout, verified webhook, status + reference stored, success/failure/cancel tested, page labelled as test | PASS (code) · PENDING (sandbox proof) | Xendit v3; cancel added; test-mode notices added to the pay and status pages. Needs test keys and the four proof screenshots |
| 8 | AI slop: main screen + one feature unreviewed in `ai-slop/`, screenshots desktop/phone, comparison table (10 rows), tests on both, Compare page, never deployed | PASS | `ai-slop/`, README §14, `/architecture` Compare section. Honest note: regenerated on 2 Dec 2026 (the original first draft was not kept) |
| 10 | Architecture page in app and `docs/architecture.html`: legend, layers with connectors, pipeline, 2 flows, colour legend, not-built note, phone, light/dark | PASS | `/architecture`; statuses truthful (GitHub and live URL Planned, Render and Xendit Inactive). Update after deployment |
| 11 | Repository, collaborators, real commits, branches/PRs, no secrets | PENDING | `docs/REPOSITORY_SETUP_CHECKLIST.md`; `.gitignore` verified |
| 12 | README 16 sections in order | PASS (structure) · PENDING items | Live URL, contributors, AI tools, test screenshot, payment proof, demo passwords marked PENDING |
| 13 | Free-tier deployment, `npm start`, env vars from `.env.example` | PENDING | `render.yaml` fixed (`npm ci --include=dev`); README §13 |

## Findings and what happened to them

| ID | Severity | Finding | Outcome |
|---|---|---|---|
| C1 | Critical | Official PDF not attached | **Resolved**: attached and used |
| C2 | Critical | No `package-lock.json` | **Open (yours)**: run `npm install` before the first commit |
| H1 | High | CommonJS, not ES Modules | **Fixed**: all server, script and test files converted; `"type": "module"` |
| H2 | High | Jest + Supertest instead of `node:test` | **Fixed**: `test/` with `node:test`, `node:assert`, `fetch`, `mock.method` |
| H3 | High | No goQR/QuickChart | **Fixed**: both added with timeouts, caches, fallbacks and mocked tests |
| H4 | High | Sample data below 20 per role/table | **Fixed**: 20 owners, 20 staff, 24 members; all main tables 20+ |
| H5 | High | No AI-slop comparison | **Fixed**: `ai-slop/`, tests on both, screenshots, table, Compare section |
| H6 | High | No architecture page | **Fixed**: `docs/architecture.html` + `/architecture` |
| H7 | High | Python in `tools/hero-render/` | **Fixed**: ported to `render.js`/`shots.js` (verified), `.py` files removed |
| H8 | High | Scripts and paths differ from §3 | **Fixed**: `src/server.js`, `src/db/seed.js`, exact scripts |
| M1 | Medium | No DELETE endpoint | **Fixed**: DELETE member (only without history), DELETE payment (cancel); PUT member; page forms with confirmation |
| M2 | Medium | No `.then/.catch/.finally`; weak callback API | **Fixed**: `xenditProvider.call` chain; EventEmitter events |
| M3 | Medium | README order | **Fixed**: 16 sections |
| M4 | Medium | API docs without sample responses, no REST Client file | **Fixed**: README §7 table, `docs/API.md`, `docs/fitgate.http` |
| M5 | Medium | `test-results.txt` and screenshot | **Open (yours)**: needs a real run |
| L1 | Low | Seed phone numbers used a real carrier prefix | **Fixed**: `0900 000` prefix |
| L2 | Low | `engines` capped below Node 23 | **Fixed**: `>=22.12.0` |
| L3 | Low | Error shape vs `{ "error": "…" }` example | **Kept**: the PDF gives it only as an example; FitGate's format is consistent everywhere |
| N1 | High (found during fixes) | Render build `npm ci && npm run build` would skip Tailwind under `NODE_ENV=production` and fail | **Fixed**: `npm ci --include=dev`; `scripts/build.js` keeps an existing `app.css` on production installs |
| N2 | Medium (found during fixes) | Xendit payment pages not labelled as test payments (§7) | **Fixed**: notices on the pay and pending-status pages |
| N3 | Low | `.env.example` missed HOST, TRUST_PROXY, XENDIT_API_BASE, OWNER_PASSWORD, RENDER_GIT_COMMIT | **Fixed**: added; `TRUST_PROXY` left empty (automatic) so copying it to Render cannot break cookies |

## Files changed in the audit (summary)

| Area | Files | Why | Risk | Tested |
|---|---|---|---|---|
| Module system | all `src/`, `scripts/`, `test/` `.js` files; `package.json` | ELEC3 §2/§3 ES Modules | Medium (every import changed) | Syntax + import sweep + 134 tests run; Express-dependent files not executed here |
| Layout | `server.js` → `src/server.js`; `src/database/` → `src/db/`; `tests/` → `test/`; `scripts/seed.js` merged into `src/db/seed.js` | ELEC3 §3 paths | Low | Seed CLI run twice |
| Build | `scripts/build.js` (new), `render.yaml`, `package.json` scripts | Required scripts must still build CSS | Medium | Logic reviewed; Tailwind not installable here (NV) |
| Tests | `test/helpers/http.js` (fetch, random port), `assertions.js`, all test files converted; new `externalApis`, `memberEditDelete`, `sampleData`, `crud-and-external` tests | ELEC3 §4 | Low | Unit/service run; API NV |
| Features | `qrCodeService.js`, `chartImageService.js`, `events.js`; `memberService` (update, delete), `paymentService` (cancel, events), controllers, routes, views (member page, card, reports, pay/status), `public/js/app.js`, CSS | ELEC3 §5–7, live test | Medium | Service tests + template renders |
| Data | `src/db/demoSeed.js` | 20+ per role/table; seeded payments via `settle()` | Low | `sampleData.test.js`, seed CLI |
| Payments | `xenditProvider.js` (`.then/.catch/.finally`, global fetch) | Syllabus Promise chain; mockable | Low | 16 payment tests |
| Tooling | `tools/hero-render/render.js`, `shots.js`, `scene.html` (in-page averaging); `.py` removed | No Python (§0) | Low (offline tool) | Frame smoke test matches the poster |
| Docs | README (rewritten), `docs/architecture.html/.css`, `API.md`, `ARCHITECTURE.md` + diagram, `TESTING.md`, `SECURITY.md`, `DEMO_SCRIPT.md`, `STAGE0_SPEC.md`, `ASSET_MANIFEST.md`, `SUBMISSION_CHECKLIST.md`, `fitgate.http`, this report, `REPOSITORY_SETUP_CHECKLIST.md`, `LOCAL_VERIFICATION_COMMANDS.md`, `CHANGELOG.md` | §10–12 | None | Link check |
| Config | `.env.example`, `.gitignore` (editor/OS/temp files) | §3, hygiene | None | Env cross-check |
| Comparison | `ai-slop/` (new), `docs/screenshots/` (new), `docs/slop-test-results.txt` | §8 | None (not served) | `test:slop` run |

## Still unverified, and why

- **API test suites (50), Express runtime, Tailwind build, real better-sqlite3/bcryptjs/qrcode, Chart.js and scanner in a browser with real vendor files:** npm packages could not be installed here.
- **goQR and QuickChart live responses:** the code follows their documentation (goQR: POST, `format=png`; QuickChart: POST `/chart`, `version: '4'`); no live call was made from here. Check them on your machine and on the live URL.
- **Xendit sandbox payment and webhook:** needs your test keys.
- **Deployment, live database counts, GitHub contributors:** not done yet, by design.

## Remaining actions before and after creating the repository

1. `npm install` → commit `package-lock.json`.
2. `npm test` → all 184 pass → `npm test > docs/test-results.txt` + screenshot (README §12). If any API test fails, send me the output.
3. Quick manual pass: `docs/LOCAL_VERIFICATION_COMMANDS.md` section A.
4. Create the repository: `docs/REPOSITORY_SETUP_CHECKLIST.md`. **Only after you approve.**
5. Deploy, add Xendit test keys, take the payment-proof screenshots, fill in the README PENDING items, update the architecture page statuses.
