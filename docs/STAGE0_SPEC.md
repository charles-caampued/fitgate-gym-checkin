# FITGATE — Stage 0: Specification and Architecture

Case CS-19 · Gym Membership and Check-in System · ELEC3 (Node.js)
Status: **v1.1.0, reconciled with the official ELEC3 Node.js Case Study Project: Requirements and Guides (SY 2026–2027)** in the pre-GitHub audit (`docs/PRE_GITHUB_AUDIT_REPORT.md`). Sections below that predate the audit are kept as the design record; where they differ, the audit and README win.

---

## 1. Assumptions (labelled defaults, change any of them)

| # | Assumption | Why | Impact if wrong |
|---|---|---|---|
| A1 | One gym, one branch, PHP, Asia/Manila | Case says "local gyms" | Multi-branch would need a `branches` table |
| A2 | Brand "FITGATE" is provisional; renamed in `src/config/brand.js` and gym settings | Prompt | None |
| A3 | Plan prices seeded as **demo** values: Day ₱100, Monthly ₱1,200, Annual ₱12,000 (`is_demo_price = 1`, labelled on site) | No real prices given | Owner edits in dashboard (Stage 2) |
| A4 | Members self-register online **and** staff can register walk-ins | Prompt | — |
| A5 | No public owner/staff sign-up. First owner account is created by a CLI script (`npm run create-owner`, Stage 2); demo accounts only when `DEMO_MODE=true` | Security | — |
| A6 | Online payment = GCash through Xendit **test mode** only; cash recorded by staff. No cards anywhere | Prompt | — |
| A7 | Capacity policy defaults to **warn** (staff can override with an audited flag); owner can switch to **block** | Prompt asks us to decide | Setting, no code change |
| A8 | Email notifications are out of scope unless SMTP is configured; in-app notifications only | Prompt: "no fake sending" | — |
| A9 | Member photo is optional; avatar initials fallback. On Render free tier uploads are lost on restart, so photo upload is disabled there unless a persistent disk exists | Ephemeral disk | — |
| A10 | Node.js 22 LTS. SQLite via `better-sqlite3` (synchronous → simple atomic transactions) | Prompt suggests it | — |

## 2. Blocking questions

None block Stage 1–2. Needed before Stage 3 sandbox testing:

1. **Xendit test account**: do you (or the professor) have a Xendit test-mode secret key and webhook verification token? Code can be written without them; live sandbox tests stay "pending" until supplied.
2. **Professor's rubric/architecture doc**: when you attach it, I will diff it against the traceability matrix below.

## 3. Requirements traceability matrix

| ID | Requirement (source) | Implementation (planned file/function) | Stage | Test / demo evidence |
|---|---|---|---|---|
| R1 | Member registration (case) | `authService.registerMember` ✅, `memberService.createWalkIn` ✅, `views/auth/register.ejs` ✅, `views/members/new.ejs` ✅ | 2 ✅ | `test/services/auth.test.js`, `test/api/auth.test.js` |
| R2 | Plans daily/monthly/annual (case) | `membership_plans` ✅, `planService.updatePlan` ✅, `/admin/plans` ✅ | ✅ | `/api/plans`, plan tests ✅ |
| R3 | Payment records (case) | `paymentService` ✅ (cash, GCash, receipts), `/admin/payments` ✅ | 3 ✅ | `test/services/payments.test.js` ✅ |
| R4 | Expiry computation (case, syllabus: dates) | `utils/membershipDates.js` ✅, `membershipService.getStatus` / `applyPaidPayment` ✅ | 2 ✅ | `test/unit/membershipDates.test.js`, `test/services/membership.test.js` |
| R5 | Check-in by member ID or QR (case) | `attendanceService.checkIn/checkOut` ✅, `memberCardService` (qrcode) ✅, `public/js/scanner.js` (html5-qrcode) ✅, typed-ID form ✅ | 4 ✅ | `test/services/attendance.test.js` ✅ |
| R6 | Expired-member alerts (case) | `notificationService.runExpiryAlerts` ✅ (startup, hourly, member dashboard), dedupe keys | 2 ✅ | dedupe test ✅ |
| R7 | Peak-hour attendance chart (case) | `analyticsRepository.checkInsByHour` ✅, Chart.js on `/admin/analytics` ✅ | 4 ✅ | Manila-hour and range-boundary tests ✅ |
| R8 | Live occupancy / "how busy" (problem statement) | open visits ✅, capacity policy ✅, desk + public crowd ✅ | ✅ | crowd + capacity tests ✅ |
| R9 | Roles: owner, staff, member (case) | `middleware/auth.js` `requireRole` ✅, ownership check in `apiMembersController.show` ✅ | 2 ✅ | `test/api/auth.test.js` |
| R10 | GCash via Xendit (prompt) | `services/payments/xenditProvider.js` ✅, `/api/webhooks/xendit` ✅ | 3 ✅ | mocked-provider tests ✅; sandbox run pending test keys |
| R11 | Reports + CSV export (prompt) | `reportsController.csv` ✅, `utils/csv.js` ✅ | 4 ✅ | CSV escaping test ✅ |
| R12 | Audit log (prompt) | `audit_logs` ✅, `auditService.record` ✅, `/admin/audit` ✅ | 2 ✅ / 3–4 | asserted in plan/password tests ✅ |
| R13 | Gym settings (prompt) | `settingsService` ✅, `/admin/settings` ✅ | 4 ✅ | settings validation test ✅ |
| R14 | Cinematic landing (prompt) | `views/public/home.ejs` ✅, `public/js/hero.js` ✅, rendered clips ✅ | 1 ✅ | Playwright QA ✅ (docs/TESTING.md) |
| R15 | Deploy on Render (case) | `render.yaml` ✅, `/healthz` ✅, README walkthrough ✅ | 5 ✅ | docs/SUBMISSION_CHECKLIST.md |
| R16 | Unit tests: Node.js built-in runner `node:test` (ELEC3 §4) | `test/` ✅ (unit, services, api with `fetch`) | ✅ v1.1 | `npm test`; docs/test-evidence |
| R17 | External free APIs (ELEC3 §6; CS-19: goQR, QuickChart) | `qrCodeService` ✅, `chartImageService` ✅ | ✅ v1.1 | `test/services/externalApis.test.js` (mocked) |
| R18 | Edit and delete records (ELEC3 §14 live test) | `PUT/DELETE /api/members/:id`, `DELETE /api/payments/:id` ✅ | ✅ v1.1 | `memberEditDelete.test.js`, `crud-and-external.test.js` |
| R19 | AI slop vs engineered, architecture page (ELEC3 §8, §10) | `ai-slop/` ✅, `docs/architecture.html` + `/architecture` ✅ | ✅ v1.1 | `npm run test:slop` |

### Syllabus topic map (Stage 1 snapshot — the final, complete mapping is in README → Academic mapping)

| Topic | Where it is visible now |
|---|---|
| Date computations | `src/utils/time.js` — `manilaParts`, `manilaToUtc`, `isOpenAt` (cross-midnight hours); Stage 2 adds calendar-month expiry with month-end clamping |
| Conditionals | `src/utils/crowd.js` `crowdLevel` (quiet/moderate/busy/full); `isOpenAt` branches; hero state machine guards in `public/js/hero.js` |
| Objects | Service view models (`publicService.getLandingViewModel`), config objects, `Hero` class state |
| npm packages | express, ejs, better-sqlite3, helmet, dotenv, gsap, fontsource, tailwindcss |
| REST API | `GET /api/plans`, `GET /api/public/crowd`, `GET /healthz`, consistent JSON errors |
| Middleware | `middleware/security.js` (Helmet CSP), `locals.js`, `errorHandler.js` (404 + error JSON/HTML) |

## 4. Page map

| Area | Pages | Stage |
|---|---|---|
| Public | `/` (hero, about, facilities, plans, how it works, live crowd, FAQ, contact), `/login`, `/register`, 404/500 | 1 ✅ (forms wired in 2) |
| Member | `/member` dashboard (status, days left), `/member/card` (ID + QR), `/member/plans` (buy/renew), `/member/payments` + receipt, `/member/visits`, `/member/notifications`, `/member/profile` | 2–4 |
| Staff | `/staff` desk dashboard, `/staff/check-in` (scanner + manual), `/staff/members` search + detail, `/staff/members/new` walk-in, `/staff/payments/new` (cash / start GCash), receipts | 2–4 |
| Owner | `/admin` overview, members directory/detail, plans & pricing, payments & receipts, attendance & occupancy, analytics, reports/exports, notifications, staff accounts, audit log, gym settings | 2–4 |

## 5. Role permissions (enforced server-side; hidden buttons are cosmetic only)

| Action | Public | Member | Staff | Owner |
|---|:-:|:-:|:-:|:-:|
| View plans, crowd count | ✓ | ✓ | ✓ | ✓ |
| Self-register | ✓ | — | — | — |
| View own profile/card/payments/visits | — | ✓ own only | — | — |
| Start own GCash payment | — | ✓ | — | — |
| Search members, view eligibility | — | — | ✓ | ✓ |
| Register walk-in | — | — | ✓ | ✓ |
| Record cash payment | — | — | ✓ (audited) | ✓ (audited) |
| Check in / out | — | — | ✓ | ✓ |
| Correct forgotten check-out | — | — | ✓ (reason required, audited) | ✓ |
| Change prices / plans | — | — | — | ✓ |
| Staff accounts, audit log, settings | — | — | — | ✓ |
| Revenue analytics, exports | — | — | today's desk totals only | ✓ |
| Deactivate account (never delete financial history) | — | — | — | ✓ |

## 6. Data model

Implemented in `src/db/migrations/001_initial_schema.sql` (all stages' tables created now so later stages need no destructive migrations).

```mermaid
erDiagram
  users ||--o| member_profiles : "has (role=member)"
  users ||--o{ payments : "pays"
  membership_plans ||--o{ payments : "snapshotted in"
  payments ||--o| membership_periods : "grants exactly once"
  users ||--o{ membership_periods : "holds"
  users ||--o{ attendance_visits : "visits"
  users ||--o{ notifications : "receives"
  users ||--o{ audit_logs : "acts"
  payments ||--o{ payment_events : "reference"
  users {
    int id PK
    text role "owner|staff|member"
    text email UK
    text password_hash
    text account_status "active|suspended|deactivated"
  }
  member_profiles {
    int user_id PK,FK
    text member_code UK "FG-000123"
    text qr_token UK "opaque random"
  }
  membership_plans {
    int id PK
    text code UK "daily|monthly|annual"
    text duration_unit
    int duration_count
    int price_centavos
    int is_active
  }
  payments {
    int id PK
    text reference UK
    int amount_centavos
    text method "gcash|cash"
    text status "pending|paid|failed|expired|cancelled|refunded"
    text provider_payment_request_id UK
    text paid_at
  }
  payment_events {
    int id PK
    text provider_event_id "UNIQUE(provider, id)"
    text processing_result
  }
  membership_periods {
    int id PK
    int payment_id UK,FK
    text starts_at "inclusive"
    text ends_at "exclusive"
  }
  attendance_visits {
    int id PK
    text checked_in_at
    text checked_out_at "NULL = inside"
    text check_out_method "qr|manual|correction"
  }
  gym_settings {
    int id PK "always 1"
    int capacity
    text capacity_policy "warn|block"
  }
```

Key integrity rules (all enforced by the database, covered by `test/unit/schema.test.js`):

- Money is `INTEGER` centavos with `CHECK (amount > 0)`; currency is `CHECK (currency = 'PHP')`; method cannot be `card`.
- `membership_periods.payment_id UNIQUE` → a payment can activate/extend a membership **once**, even if a webhook is replayed.
- Partial unique index `uq_visits_one_open_per_member` → at most one open visit per member, safe under simultaneous scans.
- `payment_events UNIQUE(provider, provider_event_id)` → duplicate callbacks are stored once.
- `paid` requires `paid_at`; check-out cannot precede check-in; a `correction` check-out needs a reason.
- Foreign keys `ON DELETE RESTRICT`; accounts are deactivated, never deleted.
- Timestamps: UTC ISO-8601 text. Membership "expired" is **computed** (`ends_at <= now`), never stored, so it is correct even if no scheduled job ran.

## 7. REST API (planned; ✅ = implemented)

All JSON errors: `{ "error": { "code": "...", "message": "...", "details"?: ... } }`. State-changing routes require a session and CSRF token, except the webhook (authenticated by the provider token instead).

| Method | Path | Who | Stage |
|---|---|---|---|
| GET | `/healthz` | public | ✅ 1 |
| GET | `/api/plans` | public | ✅ 1 |
| GET | `/api/public/crowd` | public (counts only) | ✅ 1 |
| GET | `/api/auth/csrf` · `/api/auth/me` | any / signed in | ✅ 2 |
| POST | `/api/auth/register` · `/api/auth/login` · `/api/auth/logout` · `/api/auth/password` | public / any | ✅ 2 |
| GET/POST | `/api/members` (search, paginate / walk-in) | staff, owner | ✅ 2 |
| GET | `/api/members/:id` | self, staff, owner | ✅ 2 |
| PATCH | `/api/members/:id/status` | owner | ✅ 2 |
| GET | `/api/memberships/me` | member | ✅ 2 |
| PATCH | `/api/plans/:id` | owner | ✅ 2 |
| POST | `/api/payments/cash` | staff, owner | ✅ 3 |
| POST | `/api/payments/gcash` | member (self), staff (for member) | ✅ 3 |
| GET | `/api/payments/:id` | owner of payment, staff, owner | ✅ 3 |
| POST | `/api/webhooks/xendit` | Xendit (token-verified) | ✅ 3 |
| POST | `/api/attendance/check-in` · `/check-out` | staff, owner | ✅ 4 |
| POST | `/api/attendance/:id/correct` | staff, owner (reason) | ✅ 4 |
| GET | `/api/analytics/attendance` · `/revenue` | owner | ✅ 4 |
| GET | `/api/reports/:type.csv` | owner | ✅ 4 |
| GET/PATCH | `/api/notifications` | self (staff: desk notes) | ✅ 4 |

## 8. Policies

### 8.1 Membership dates (Asia/Manila, calendar-based)

- Daily = one Manila calendar day: starts at payment time, ends at the **next Manila midnight** (a day pass bought at 8 PM is valid until 12:00 AM). *Alternative if you prefer: 24 hours from payment. Tell me.*
- Monthly = same local date/time next month; Annual = same local date/time next year.
- Start inclusive, end exclusive. Month-end clamping: Jan 31 + 1 month → Feb 28 (Feb 29 in leap years). Feb 29 + 1 year → Feb 28.
- **Active renewal** (current period still running): new period starts at current `ends_at` → no lost days, no overlap.
- **Expired renewal**: starts at the verified payment time (`paid_at`), never at checkout-creation time.
- Plan change while active (e.g. monthly → annual): queued after the current period, same rule as renewal. No proration in this build.
- Pending/failed/expired payments grant nothing. Only the transition to `paid` (cash recorded, or verified webhook) creates a period, inside one SQLite transaction.
- Display: exact end date and time plus "N days left" (ceil of remaining days in Manila), identical on member card, staff view and admin.
- Alerts: expiring in 7 days, expiring today, expired. Dedupe key `type:user:endsDate` so each fires once.

### 8.2 Payments

- Server snapshots plan code/name/duration/amount when the payment row is created; client prices and roles are ignored.
- Xendit details were **verified against https://docs.xendit.co/ in Stage 3**; the verified table, sources and remaining unknowns are in `docs/PAYMENTS.md`. A clearly labelled `mock` simulator exists only for tests and explicit demo configuration.
- Webhook processing order: verify token → store event (UNIQUE) → load payment by our reference → check amount, currency, status → if already `paid`, ignore (never downgrade) → else mark paid + create period + receipt + notification in one transaction.
- Refunds/reversals: **not supported in the demo**; documented as a limitation.

### 8.3 Attendance and occupancy

- QR encodes only the opaque `qr_token`. Desk can also type `FG-000123`.
- Check-in requires: account active, a period where `starts_at <= now < ends_at`, no open visit. Feedback names the exact reason.
- Check-out is always allowed, even after expiry.
- Occupancy = count of open visits. Peak-hour chart = check-ins grouped by Manila hour (entries, not occupancy).
- Capacity: `warn` (default) shows a warning; staff may override and the visit is flagged `capacity_override = 1`. `block` refuses.
- Stale visits (open > `stale_visit_hours`, default 6) are flagged for staff; closing them is a `correction` with a reason. The system never invents exit times on its own.

## 8.4 Stage 2 decisions

- **Walk-ins without email**: the schema requires a unique email, so the desk stores an internal `@no-login.invalid` placeholder (never displayed) and password `!` (can never match). Walk-ins with a real email can claim online access later at `/register` with email + member ID.
- **CSRF and session store are small in-house modules** (`middleware/csrf.js`, `database/sessionStore.js`) instead of extra packages: the deprecated `csurf` is avoided, and sessions live in the same SQLite file under `DB_PATH`.
- **Rate limiting** uses `express-rate-limit` in memory (single Render instance).
- **Staff temporary passwords** are shown once on the response that created them (`Cache-Control: no-store`), never stored in plain text or flashed.

## 9. Dependencies

| Package | Role | Note |
|---|---|---|
| express 4 | HTTP, routing | Stable with EJS; app/server split so tests can start the app on a random port |
| ejs | Server-rendered views | |
| better-sqlite3 | SQLite driver | Prebuilt binaries for Node 22 on Windows/Linux |
| helmet | Security headers, strict CSP | No `unsafe-inline` |
| dotenv | Local env vars | |
| gsap (+ScrollTrigger) | Hero transitions, heading reveals | Served from `/vendor` |
| @fontsource-variable/archivo, big-shoulders-display | Self-hosted OFL fonts | Copied to `/vendor/fonts` |
| tailwindcss 3 (dev) | CSS build, tokens | |
| node:test, node:assert (built in) | Tests | Required by ELEC3 §4; no test packages |
| express-session, bcryptjs, express-rate-limit | Sessions, password hashing, brute-force limit | Stage 2; CSRF, session store and validation are in-house (see 8.4) |
| qrcode, html5-qrcode, chart.js, compression | QR card, desk scanner, analytics charts, gzip | Stages 4–5 |
| **Not used:** Lenis | Native smooth scroll keeps anchors and keyboard behaviour intact; no scroll hijacking | |

## 10. Hero media

See `docs/ASSET_MANIFEST.md`. The hero ships with three original rendered clips of a realistic barbell (`tools/hero-render/`, GLSL raymarcher run in headless Chromium). Filmed or Google Flow footage can replace them by file name. If the videos are missing, an SVG fallback scene runs the same state machine.

## 11. Deployment constraints (verified against Render docs, Dec 2026)

- Free web services have an **ephemeral filesystem** and **spin down after 15 minutes idle**; local file changes are lost on spin-down, restart and redeploy. Persistent disks require a **paid** instance.
- Option A (default, free): demo instance; database rebuilt from migrations + seed at every boot; explicit data-loss notice.
- Option B (persistent): paid instance + disk mounted at e.g. `/var/data`, `DB_PATH=/var/data/fitgate.sqlite`. Only with your approval (it costs money).
- Webhook URL must be the public HTTPS Render URL; cold starts mean the first callback may hit a sleeping service, so Xendit's retry behaviour (to be verified in Stage 3) plus our idempotency matter.

## 12. Staged acceptance criteria

| Stage | Done when |
|---|---|
| 1 | `npm start` (or `npm run dev`) serves `/` with the working hero (opening → reveal → reset, skip, reduced motion, no-JS links), real DB prices, live crowd count; `/healthz` ok; `npm test` green; no inline scripts/styles; responsive 360–1440 |
| 2 | Register (online + desk), login/logout with secure sessions + CSRF, role-guarded dashboards, owner edits prices, membership period computation with full date test suite, member status page with exact end time |
| 3 | Cash payment end to end (audited, atomic); GCash pending → webhook → active, idempotent under duplicates; receipts; notifications; mocked-provider tests; sandbox run if credentials provided |
| 4 | QR + manual check-in/out with all rejection reasons, occupancy, stale-visit correction, peak-hour + revenue charts from SQL, CSV exports with formula-injection escaping, settings, audit log |
| 5 | Security/a11y/performance review, README syllabus map, ERD, API docs, demo script, deployment walkthrough, submission checklist |
