# FitGate: Gym Membership and Check-in System

A web system for a local gym: members register and pay (cash or GCash), check in with a QR card or member ID, and the system refuses expired members and shows the owner peak hours and revenue.

**Live URL:** https://fitgate-oiwv.onrender.com

ELEC3 Node.js Case Study · Case **CS-19** · Pangasinan State University · SY 2026–2027 · Version 1.4.0

---

## 1. Project

| | |
|---|---|
| Name | FitGate: Gym Membership and Check-in System |
| One line | Memberships, payments, QR check-in, expiry alerts and peak-hour attendance for a local gym |
| Live URL | https://fitgate-oiwv.onrender.com |
| Architecture page | `/architecture` on the live site · [`docs/architecture.html`](docs/architecture.html) in this repository |

## 2. Problem, objectives and users

**Problem.** Local gyms track memberships on paper cards. Staff cannot tell at the door whether a member has expired, renewals are computed by hand, and the owner cannot see how busy the gym is or when the peak hours are.

**Objectives**
1. Register members online or at the front desk, with daily, monthly and annual plans.
2. Record every payment (cash at the desk, GCash through Xendit in test mode) and compute each membership's exact expiry on the Manila calendar.
3. Check members in by QR code or member ID in seconds, refusing expired, unpaid or suspended members and anyone already inside.
4. Alert members and staff before and when memberships expire.
5. Show live occupancy, a peak-hour attendance chart, revenue and exportable reports.

**Intended users**

| Role | What they do |
|---|---|
| Owner | Sets prices, manages staff accounts and gym settings, sees analytics, revenue, reports and the audit log |
| Front-desk staff | Check members in and out, register walk-ins, take cash, edit or delete member records, correct forgotten check-outs |
| Member | Registers, pays with GCash, shows the QR member card, sees days left, visits and notifications |
| Visitor | Sees plans, prices and how busy the gym is right now |

## 3. Features

| Feature | Where | Screenshot |
|---|---|---|
| Cinematic public site with a two-state hero (rendered 3D barbell), plans from the database and a live crowd count | `/` | [desktop](docs/screenshots/home-desktop.png) · [phone](docs/screenshots/home-phone.png) |
| Member registration with validation messages (online and walk-in) | `/register`, `/members/new` | [validation](docs/screenshots/register-validation-desktop.png) |
| Member dashboard: status, exact end date, days left | `/member` | [desktop](docs/screenshots/member-dashboard-desktop.png) · [phone](docs/screenshots/member-dashboard-phone.png) |
| QR member card (QR image from goQR, local fallback); member can replace the code | `/member/card` | [desktop](docs/screenshots/member-card-desktop.png) · [phone](docs/screenshots/member-card-phone.png) |
| Front-desk check-in by camera QR scan or typed member ID; expired members refused with the reason | `/staff/check-in` | [checked in](docs/screenshots/desk-checkin-ok-desktop.png) · [expired](docs/screenshots/desk-checkin-expired-desktop.png) · [phone](docs/screenshots/desk-checkin-ok-phone.png) |
| Front-desk dashboard: inside now, ending soon, expired, stale visits | `/staff` | [desktop](docs/screenshots/desk-dashboard-desktop.png) |
| Member directory with live search (name, member ID, email or phone in any format; words in any order; accents ignored; best match first), filters and paging; edit and delete member records | `/members`, `/members/:id` | [directory](docs/screenshots/members-directory-desktop.png) |
| Payments: cash with printable receipt; GCash via Xendit (test mode) confirmed only by the verified webhook | `/members/:id`, `/payments/...` | [receipt](docs/screenshots/payment-receipt-desktop.png) · [owner list](docs/screenshots/owner-payments-desktop.png) |
| Owner analytics: peak-hour chart (Manila hours), visits vs members, revenue by day and method | `/admin/analytics` | [desktop](docs/screenshots/owner-analytics-desktop.png) |
| Reports: CSV exports and a peak-hour chart image from QuickChart | `/admin/reports` | — |
| Expiry alerts (7 days, today, ended), audit log, gym settings, staff accounts | various | — |
| Installable app (PWA): add FitGate to a phone's home screen or install it on a laptop; opens in its own window at the right dashboard; a friendly offline page instead of the browser error | any page (browser menu → *Install app* / *Add to Home screen*) | [offline page](docs/screenshots/pwa-offline.png) |
| Rendered 3D: login and join scenes, check-in plate animation, 3D tilting member card, renders on empty states; inside the app a still 3D render behind every section heading, count-up figures, a live capacity meter and a load sequence per page | `/login`, `/register`, `/`, `/admin`, `/members`, `/admin/payments`, desk, member card | [login](docs/screenshots/login-desktop.png) · [join](docs/screenshots/join-desktop.png) · [overview](docs/screenshots/app-overview-desktop.png) |

The screenshots were captured in the authoring environment from the real templates with sample data. Retake them from the live site after deployment, and add the PalengkePay-style payment proof (see section 8).

### Installable app (PWA)

FitGate is a Progressive Web App, so it can be installed like an app from the live site (HTTPS):

- **Android (Chrome):** menu ⋮ → *Install app* (or *Add to Home screen*). **iPhone (Safari):** Share → *Add to Home Screen*. **Laptop (Chrome/Edge):** the install icon at the right of the address bar.
- It opens in its own window without the browser bar, at `/login?source=app`, which sends a signed-in member, staff or owner straight to their dashboard. Long-pressing the icon offers shortcuts to *Member card* and *Check in*.
- Files: [`public/manifest.webmanifest`](public/manifest.webmanifest) (name, colours, icons, start page, shortcuts), [`public/sw.js`](public/sw.js) (service worker), [`public/offline.html`](public/offline.html), icons in `public/images/icons/`, registration in [`public/js/pwa.js`](public/js/pwa.js) (imported by `app.js` and `site.js`), manifest links in `views/partials/head.ejs`.
- **No stale data by design:** the service worker sends every page to the network first and only shows the stored offline page when the network fails. Memberships, check-ins, payments and the API are never served from a cache, and scripts keep the server's `no-cache` rule, so a deploy still reaches everyone at once.
- Tests: `test/api/public.test.js` checks the manifest (type, fields, 192/512 and maskable icons), the manifest link on every page, `sw.js` (no-cache, network-first) and the offline page. Chrome's installability check reported no errors.

## 4. Tech stack

| Part | Choice |
|---|---|
| Language and runtime | JavaScript (ES Modules), Node.js 22 LTS or newer (tested on 26) |
| Framework | Express 4 |
| Database | SQLite through better-sqlite3 (file in `DB_PATH`) |
| Views and frontend | EJS server-rendered pages, Tailwind CSS 3, GSAP (hero, scroll parallax), Chart.js 4 (analytics), html5-qrcode (camera scanner), self-hosted Archivo and Big Shoulders Display fonts, rendered 3D video scenes (made offline with `tools/hero-render/`, a GLSL renderer) |
| npm packages | express, ejs, better-sqlite3, express-session, express-rate-limit, helmet, compression, bcryptjs, qrcode, dotenv, gsap, chart.js, html5-qrcode, @fontsource-variable/*; dev: tailwindcss |
| External APIs | goQR, QuickChart, Xendit (test mode) |
| Testing | Node.js built-in test runner (`node:test`, `node:assert`), `fetch` against the app on a random port |
| Hosting | Render (free web service) with `render.yaml` |

## 5. System architecture

The full architecture page, with users, hosting, frontend, backend, data and external layers, statuses, the deployment pipeline, two runtime flows and the AI-slop comparison, is at **`/architecture`** in the running app and in [`docs/architecture.html`](docs/architecture.html). Details: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

![FitGate architecture overview: six layers with status](docs/diagrams/architecture-layers.svg)

```
src/
  server.js         starts the app: migrate, seed, sample data, hourly jobs, listen on $PORT
  app.js            Express app: middleware, routes, /architecture (no port, so tests can start it)
  config/           environment, brand copy, site content, hero media
  routes/           publicRoutes, appRoutes (pages), apiRoutes (REST under /api)
  controllers/      request handling (pages and API)
  services/         business logic and external API calls (goQR, QuickChart, Xendit), domain events
  repositories/     database access (prepared SQL)
  middleware/       security headers, session, CSRF, auth and role checks, rate limit, flash, errors
  db/               connection, migrations, seed.js (npm run seed), sample data, session store
  utils/            money, Manila time, membership dates, validation, CSV, errors
views/              EJS templates          public/   CSS, client JS, images, hero videos
test/               *.test.js (unit, services, api) and helpers
docs/               architecture.html, screenshots, diagrams, API, payments, security, testing, audit
ai-slop/            unreviewed AI versions kept for the comparison (never served or deployed)
tools/hero-render/  Node.js renderer that produced the hero videos (offline tool)
```

## 6. Course topics map

| Syllabus topic | Where it is used (file → function) |
|---|---|
| JavaScript fundamentals (variables, constants, types, operators, conditionals, loops, arrays, objects) | `src/utils/crowd.js` → `crowdLevel` (thresholds, conditionals); `src/services/analyticsService.js` → `report` (loops over hours, peak and quiet hours, totals); `src/utils/money.js` → `parsePesoToCentavos`; `src/services/attendanceService.js` → `checkIn` (rule chain) |
| Functions and methods (parameters, return values, arrow functions, string/array/object methods) | `src/utils/membershipDates.js` → `periodEnd`, `computeNewPeriod`, `daysLeft`; `src/utils/validate.js` → `Validator.text/email/phone` (`trim`, `toLowerCase`, `replace`); `src/services/memberService.js` → `publicMember`; `Object.fromEntries`/`Object.entries` in `src/services/mediaService.js` → `getHeroMedia` |
| Callback functions (array callbacks, event handlers, Node.js callback API) | Array callbacks: `analyticsService.report` (`map`, `filter`); browser event handlers: `public/js/app.js`, `public/js/scanner.js`; **EventEmitter listeners:** `src/services/events.js` + `src/server.js` (`events.on('payment:settled', …)`, `events.on('member:deleted', …)`); `server.close(callback)` in `src/server.js` → `shutdown` |
| Synchronous vs asynchronous, blocking vs non-blocking | Async: `src/services/passwordService.js` → `hash`/`verify` (bcrypt), `src/services/qrCodeService.js` → `qrImageFor`, `src/services/chartImageService.js` → `renderPng`, `src/services/payments/xenditProvider.js` → `call`. Sync helper (justified): `membershipDates.periodEnd` (pure computation); better-sqlite3 queries are synchronous by design (in-process, microseconds, atomic transactions, no network round trip). Startup-only sync file reads in `src/db/migrate.js`. |
| Promises (`.then()`, `.catch()`, `.finally()`, async/await) | **`.then().catch().finally()` chain:** `src/services/payments/xenditProvider.js` → `call` (network errors → `ProviderError`, non-2xx → reject, `finally` clears the timeout). async/await: `paymentService.startGcash`, `qrCodeService.fetchFromGoQr`, `chartImageService.renderPng`; `Promise.all` in `src/db/demoSeed.js` → `seedDemoData` |
| Error handling (throw, try…catch…finally, async errors, error middleware) | `src/utils/errors.js` → `HttpError`, `badRequest`, `notFound`, `conflict`; try/catch/finally in `src/db/seed.js` (CLI) and `src/server.js`; async failures in `qrCodeService.fetchFromGoQr` (rethrow as `ExternalApiError`, fallback) and `chartImageService.renderPng` (503); `src/utils/asyncHandler.js` forwards rejected promises; `src/middleware/errorHandler.js` → `errorHandler` returns `{ "error": { "code", "message" } }` |
| Modules (ES Modules, CommonJS awareness) | `"type": "module"`, `import`/`export` in every file; CommonJS packages (bcryptjs, better-sqlite3, qrcode, express-session) imported with default imports, e.g. `src/services/passwordService.js`; `import.meta.dirname` instead of CommonJS `__dirname` in `src/config/index.js` |
| npm and package.json | `package.json`: dependencies, devDependencies (tailwindcss), scripts `prestart`, `start`, `dev`, `test`, `seed`, `postinstall` (builds assets with `scripts/build.js`), `test:slop` |
| Built-in modules (fs, path, events, crypto, url, child_process) | fs: `src/db/migrate.js`, `src/db/connection.js`, `scripts/build.js`; path: `src/config/index.js`; events: `src/services/events.js`; crypto: `src/services/memberIdentity.js` → `newQrToken` (`randomBytes`), `src/middleware/csrf.js` and `paymentService.verifyXenditToken` (`timingSafeEqual`), `chartImageService.renderPng` (SHA-256 cache key); url: `tools/hero-render/render.js` (`pathToFileURL`); child_process: `scripts/build.js` |
| Web server, HTTP methods, REST, JSON | `src/routes/apiRoutes.js`: GET, POST, PUT, PATCH, DELETE under `/api` (section 7); `src/app.js` → `createApp` |
| Middleware (built-in, custom, third-party, error handling) | Built-in: `express.json`, `express.urlencoded`, `express.static` (`src/app.js`); custom: `src/middleware/auth.js` → `requireRole`, `loadUser`; `csrf.js` → `csrfProtection`; `flash.js`; third-party: helmet (`security.js`), express-session, express-rate-limit, compression; error handling: `src/middleware/errorHandler.js` |
| Git and GitHub | Group repository [`charles-caampued/fitgate-gym-checkin`](https://github.com/charles-caampued/fitgate-gym-checkin): one feature branch per change, merged through pull requests reviewed by another member (PRs #1–#3: the three members' parts; #4: contributors docs; #5–#8: member search, QR scanning, script caching), merged branches deleted (see `docs/REPOSITORY_SETUP_CHECKLIST.md`) |

## 7. RESTful API

Base path `/api`. JSON in and out. State-changing requests need the session cookie and an `X-CSRF-Token` header from `GET /api/auth/csrf` (the Xendit webhook uses its own token instead). Errors always look like `{ "error": { "code": "validation_failed", "message": "Check the highlighted fields.", "details": { "full_name": "Enter the full name." } } }`. Status codes: 200, 201, 204, 400, 401, 403, 404, 409, 429, 500, 502/503. Full reference: [`docs/API.md`](docs/API.md). Manual testing: [`docs/fitgate.http`](docs/fitgate.http) (VS Code REST Client).

| Method | Path | Description | Request body | Sample response | Role |
|---|---|---|---|---|---|
| GET | `/healthz` | Health check | – | `200 {"status":"ok","database":"ok"}` | public |
| GET | `/api/plans` | Active plans and prices | – | `200 {"data":[{"code":"monthly","name":"Monthly","priceCentavos":120000}]}` | public |
| GET | `/api/public/crowd` | How busy the gym is (counts only) | – | `200 {"data":{"inside":5,"capacity":40,"level":"quiet"}}` | public |
| GET | `/api/auth/csrf` | CSRF token for this session | – | `200 {"data":{"csrfToken":"…"}}` | public |
| POST | `/api/auth/register` | Member self-registration | `{full_name,email,password,phone?}` | `201 {"data":{"member":{…},"claimed":false}}` · `400` · `409` | public |
| POST | `/api/auth/login` | Log in | `{email,password}` | `200 {"data":{"user":{"id":3,"role":"member"}}}` · `401` | public |
| POST | `/api/auth/logout` | Log out | – | `204` | signed in |
| GET | `/api/auth/me` | Current user | – | `200 {"data":{"user":{…}}}` · `401` | signed in |
| POST | `/api/auth/password` | Change password | `{current_password,new_password,confirm_password}` | `204` · `400` | signed in |
| GET | `/api/members?q=&status=&page=` | Search members | – | `200 {"data":[…],"meta":{"page":1,"total":24}}` | staff, owner |
| POST | `/api/members` | Register a walk-in | `{full_name,phone?,email?,emergency_contact_name?,emergency_contact_phone?}` | `201 {"data":{"id":40,"memberCode":"FG-000025"}}` · `400` · `409` | staff, owner |
| GET | `/api/members/me/card` | Own member card with QR image | – | `200 {"data":{"memberCode":"FG-000001","qr":{"src":"data:image/png;base64,…","source":"goqr"}}}` | member |
| GET | `/api/members/:id` | One member with membership and periods | – | `200 {"data":{"member":{…},"membership":{"state":"active","daysLeft":12}}}` · `404` | self, staff, owner |
| PUT | `/api/members/:id` | Edit contact details | `{full_name,phone?,emergency_contact_name?,emergency_contact_phone?}` | `200 {"data":{"fullName":"Juan Dela Cruz",…}}` · `400` · `404` | self, staff, owner |
| DELETE | `/api/members/:id` | Delete a member registered by mistake (no history) | – | `204` · `409 member_has_history` · `404` | staff, owner |
| PATCH | `/api/members/:id/status` | Suspend, deactivate or reactivate | `{status}` | `200 {"data":{"id":5,"accountStatus":"suspended"}}` · `400` | owner |
| GET | `/api/memberships/me` | Own membership status | – | `200 {"data":{"state":"active","accessUntil":"2026-12-31T16:00:00.000Z","daysLeft":29}}` | member |
| PATCH | `/api/plans/:id` | Change a plan or price | `{name,description?,price,is_active}` | `200 {"data":{"code":"monthly","priceCentavos":130000}}` · `400` | owner |
| GET | `/api/payments?status=&method=` | All payments | – | `200 {"data":[…],"meta":{"total":24,"paidTotalCentavos":2400000}}` | owner |
| POST | `/api/payments/cash` | Record a cash payment | `{memberId,plan}` | `201 {"data":{"reference":"FGP-…","status":"paid","receiptNumber":"FG-R-2026-000025"}}` | staff, owner |
| POST | `/api/payments/gcash` | Start a GCash payment (Xendit test mode) | `{plan,memberId?}` | `201 {"data":{"status":"pending","checkoutUrl":"https://…"}}` · `503` | member, staff, owner |
| GET | `/api/payments/:id` | One payment (pending GCash re-checked with Xendit) | – | `200 {"data":{"status":"paid","receiptNumber":"…"}}` · `404` | its member, staff, owner |
| DELETE | `/api/payments/:id` | Cancel a pending GCash payment (record kept as cancelled) | – | `204` · `409 not_pending` · `404` | its member, staff, owner |
| POST | `/api/webhooks/xendit` | Xendit payment events | Xendit event JSON + `X-CALLBACK-TOKEN` header | `200 {"received":true,"result":"applied"}` · `401` | Xendit |
| POST | `/api/attendance/check-in` | Check a member in | `{token}` (QR) or `{code:"FG-000003"}`, `override?` | `201 {"data":{"visitId":91,"member":{"fullName":"…"},"daysLeft":12,"occupancy":{"inside":6}}}` · `409 membership_expired` | staff, owner |
| POST | `/api/attendance/check-out` | Check a member out | `{token}`, `{code}` or `{visitId}` | `200 {"data":{"visitId":91,"checkedOutAt":"…"}}` · `409` | staff, owner |
| POST | `/api/attendance/:id/correct` | Close a forgotten visit | `{checkedOutAt,reason}` | `200 {"data":{"visitId":88,"method":"correction"}}` · `400` | staff, owner |
| GET | `/api/attendance/open` | People inside now | – | `200 {"data":[…],"meta":{"inside":5,"capacity":40,"level":"quiet"}}` | staff, owner |
| GET | `/api/analytics/attendance?from=&to=` | Check-ins by Manila hour and day | – | `200 {"data":{"byHour":[…24],"peakHours":["6:00 PM"]}}` | owner |
| GET | `/api/analytics/revenue?from=&to=` | Revenue by day and method | – | `200 {"data":{"totals":{"paid":2400000,"cash":…}}}` | owner |
| GET | `/api/reports/peak-hours.png?from=&to=` | Peak-hour chart image (QuickChart) | – | `200 image/png` · `503 chart_service_unavailable` | owner |
| GET | `/api/reports/{members,attendance,payments}.csv` | CSV exports (formula-safe) | – | `200 text/csv` | owner |
| GET | `/api/notifications` | Notifications (members) or desk notes (staff) | – | `200 {"data":[…]}` | signed in |
| PATCH | `/api/notifications` | Mark all read | – | `204` | signed in |

## 8. External APIs and payment provider

| API | Link | What FitGate uses it for | Key needed |
|---|---|---|---|
| goQR (QR code API) | https://goqr.me/api/ | Member-card QR image (`src/services/qrCodeService.js`). POST to `api.qrserver.com` (the token is not put in the URL), PNG embedded as a data URI, 5 s timeout, in-memory cache, local `qrcode` fallback so the card always works | No |
| QuickChart | https://quickchart.io/ | Peak-hour chart image on Reports (`src/services/chartImageService.js`, `GET /api/reports/peak-hours.png`). Sends counts only, 10 s timeout, 10-minute cache, friendly 503 and error state when unavailable or rate limited | No (free Community tier is rate limited) |
| Xendit Payments API v3 | https://docs.xendit.co/ | GCash payments in **test mode only** (`src/services/payments/xenditProvider.js`); hosted checkout, verified webhook (`X-CALLBACK-TOKEN`), amount from the database. Details: [`docs/PAYMENTS.md`](docs/PAYMENTS.md) | Yes: test secret key and webhook token in `.env` / Render, never in the browser or the repository |

All three are called from the server only. Tests replace them with `mock.method(globalThis, 'fetch', …)` and never reach the internet.

**Payment proof (required by the course).** A Monthly GCash payment of ₱1,200 on the live site, Xendit **test mode** (no real money), 9 December 2026, member Andrea Reyes (FG-000041), reference `FGP-20261209-76ED1239`, receipt `FG-R-2026-000026`:

| Step | Screenshot |
|---|---|
| 1. Pay page with the test-mode note | ![Pay with GCash, test-mode note](docs/screenshots/payment-1-pay-test-note.png) |
| 2. Xendit's hosted test checkout (GCash details never reach FitGate) | ![Xendit eWallet test payment](docs/screenshots/payment-2-xendit-checkout.png) |
| 3. Paid record with reference and receipt number (marked paid by the verified webhook, not by the redirect) | ![Payment confirmed](docs/screenshots/payment-3-confirmed.png) ![Receipt](docs/screenshots/payment-3b-receipt.png) |
| 4. `GET /api/payments/26` on the live site: `"status": "paid"`, reference, receipt number | ![GET /api/payments/26](docs/screenshots/payment-4-api-payment.png) |

The same reference appears in the Xendit test dashboard under Transactions as a successful PH GCASH payment of PHP 1,200. Because Render's free plan resets the database on every restart, this record is gone from the live site after the next restart; the screenshots are the evidence.

## 9. Installation and run

Requires Node.js 22 LTS or newer (`node -v`).

```powershell
git clone https://github.com/<owner>/<repo>.git
cd <repo>
copy .env.example .env        # Git Bash: cp .env.example .env ; then set the three DEMO_*_PASSWORD values
npm start                     # installs every dependency (prestart), builds CSS and vendor files, starts on http://localhost:3000
npm run dev                   # development: watches files and reloads, reads .env
npm test                      # Node.js built-in test runner
npm run seed                  # create or update the database and load the sample data
```

Log in with the test accounts in section 11. With `PAYMENT_PROVIDER=mock` (the `.env.example` default) GCash runs through a clearly labelled local simulator. Other scripts: `npm run migrate`, `npm run db:reset` (local only), `npm run create-owner`, `npm run media:check`, `npm run test:slop` (section 14).

## 10. Environment variables

These match `.env.example`. Never commit `.env`.

| Variable | Example / default | Purpose |
|---|---|---|
| `NODE_ENV` | `development` | `production` on Render (set by `render.yaml`; do not copy `development` there) |
| `PORT` | `3000` | Port to listen on (Render sets its own) |
| `HOST` | `0.0.0.0` | Interface to listen on |
| `TRUST_PROXY` | (empty) | Empty = automatic (on in production behind Render's proxy, off locally) |
| `APP_BASE_URL` | `http://localhost:3000` | Public URL, used for GCash return links |
| `DB_PATH` | `./data/fitgate.sqlite` | SQLite file |
| `DEMO_MODE` | `true` | Shows demo labels; allows the sample data |
| `SESSION_SECRET` | (long random string) | Signs the session cookie; random per start if empty in development |
| `SESSION_TTL_HOURS` | `8` | Idle session timeout |
| `AUTH_RATE_LIMIT` | `10` | Login and registration attempts per IP per 15 minutes |
| `BCRYPT_ROUNDS` | `12` | Password hashing cost |
| `DEMO_OWNER_PASSWORD`, `DEMO_STAFF_PASSWORD`, `DEMO_MEMBER_PASSWORD` | (your own) | Passwords of the sample accounts of each role; no sample data without all three |
| `PAYMENT_PROVIDER` | `mock` | `xendit`, `mock` (local simulator) or `none` |
| `XENDIT_SECRET_KEY` | (empty) | Xendit **test** secret key (`xnd_development_…`) |
| `XENDIT_WEBHOOK_TOKEN` | (empty) | Xendit webhook verification token |
| `XENDIT_API_BASE` | `https://api.xendit.co` | Xendit API host (leave as is) |
| `ALLOW_LIVE_PAYMENTS` | `false` | Live keys are refused unless true; keep false |
| `ALLOW_PAYMENT_SIMULATOR` | `false` | Allows the labelled simulator on a deployed demo (with `DEMO_MODE`) |
| `PAYMENT_PENDING_TIMEOUT_MINUTES` | `60` | Unconfirmed GCash payments expire after this |
| `QR_PROVIDER` | `goqr` | `goqr` (goQR with local fallback) or `local` |
| `EXTERNAL_API_TIMEOUT_MS` | `5000` | Timeout for goQR (QuickChart gets twice this) |
| `OWNER_PASSWORD` | (empty) | Optional password for `npm run create-owner` |
| `RENDER_GIT_COMMIT` | (empty) | Set by Render automatically; versions CSS/JS URLs |

## 11. Database setup and sample data

Schema: `src/db/migrations/*.sql` (applied automatically with a backup first). ERD: [`docs/diagrams/erd.png`](docs/diagrams/erd.png) and [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

```bash
npm run seed      # node src/db/seed.js: migrations, base rows, then sample data (needs DEMO_MODE=true and the three DEMO_*_PASSWORD values)
```

The server also seeds automatically at start when the database is empty, so a free Render instance (no permanent disk) always comes back with the sample data. Running the seed again adds nothing.

| User role | Sample accounts |
|---|---:|
| Owner | 20 |
| Staff | 20 |
| Member | 24 |

| Main table | Records after seeding |
|---|---:|
| `users` | 64 |
| `member_profiles` | 24 |
| `payments` | 24 |
| `membership_periods` | 24 |
| `attendance_visits` | about 160 (generated for the last 28 days) |
| `notifications` | 24 (plus expiry alerts created at start) |
| `audit_logs` | 36 |

Counts are from running `node src/db/seed.js` on an empty database in the authoring environment (`test/services/sampleData.test.js` checks the 20+ rule). Reference and system tables (`membership_plans` 3, `gym_settings` 1, `payment_events`, `sessions`) are not main tables. **The live database must show these counts on presentation day: check them after deploying.**

All names are made up, emails use the reserved `.test` domain, phone numbers use the unassigned `0900 000` prefix, and passwords are stored only as bcrypt hashes.

**Test login accounts (test data only):**

| Role | Email | Password |
|---|---|---|
| Owner | `owner@fitgate.test` | value of `DEMO_OWNER_PASSWORD` |
| Staff | `staff@fitgate.test` | value of `DEMO_STAFF_PASSWORD` |
| Member | `member@fitgate.test` | value of `DEMO_MEMBER_PASSWORD` |

Every other sample account of a role (for example `adrian.abad@example.test`, owner; `adrian.umali@example.test`, staff; `mara.ocampo@example.test`, member) uses the same role password. The passwords are set as environment variables in Render and are given to the panel privately on presentation day; they are never written in the repository.

## 12. Testing

```bash
npm test                               # node --test: every test/**/*.test.js
npm test > docs/test-results.txt       # save the output for the documentation
```

| Suite | Tests | Covers |
|---|---:|---|
| `test/unit/` | 57 | Money in centavos, Manila time, membership dates (month end, leap years, renewals, exact boundaries), crowd levels, database constraints, search-text parsing (`searchQuery.js`) |
| `test/services/` | 90 | Registration and login, members (edit, delete rules, search: words in any order, phone formats, member ID, accents, ranking), memberships, payments (cash, GCash, webhook token, duplicates, amount mismatch, late capture, cancel), attendance (duplicate, expired, capacity, correction), analytics and CSV, external APIs (goQR and QuickChart mocked with `mock.method`, success, cache, timeout, 429, fallback), sample-data rules |
| `test/api/` | 54 | Endpoints over HTTP with `fetch` on `app.listen(0)`: 200/201/204, 400 validation, 401/403 roles and CSRF, 404, 409, webhook, PUT/DELETE, PNG chart, `/architecture`, script caching headers |

**Why `node:test` and not Jest + Supertest.** The CS-19 case card suggests Jest + Supertest. The ELEC3 requirements guide (SY 2026–2027) names Node's built-in `node:test` and `node:assert` as the test framework, so FitGate follows the guide: the same kinds of tests (unit, service, HTTP endpoint), with no extra test packages. HTTP tests call the running app with `fetch` instead of Supertest.

Every business rule has positive, negative and boundary cases; async functions have resolved and rejected Promise tests; external calls are mocked.

**Evidence.** `npm test` on Windows 11 with Node.js 26 on `main` after PR #8 (9 Dec 2026): **205 passed, 0 failed**. The runner lists 205 entries because it also counts the 4 helper files in `test/helpers/`; the project has 201 tests.

![npm test: 205 passed, 0 failed](docs/screenshots/npm-test-pass.png)

Full text output of the same day's run on the PR #5 branch (one test fewer, before PR #7): [`docs/test-results.txt`](docs/test-results.txt). Earlier authoring-environment run: [`docs/test-evidence/sandbox-run.txt`](docs/test-evidence/sandbox-run.txt).

## 13. Deployment

Platform: **Render** free web service, configured by [`render.yaml`](render.yaml). **Status: deployed** at **https://fitgate-oiwv.onrender.com** (Blueprint, auto-deploy on every merge to `main`; payments with Xendit in test mode, webhooks verified).

1. Push the repository to GitHub (with `package-lock.json`).
2. Render → **New → Blueprint** → select the repository.
3. Fill in the values Render asks for: `APP_BASE_URL`, the three `DEMO_*_PASSWORD`, and either Xendit test keys (`XENDIT_SECRET_KEY`, `XENDIT_WEBHOOK_TOKEN`) or `PAYMENT_PROVIDER=mock` with `ALLOW_PAYMENT_SIMULATOR=true`.
4. Build command `npm ci --include=dev` (also builds CSS and vendor files) · start command `npm start` · health check `/healthz`.
5. In Xendit test mode, set the payment webhook URL to `https://<service>.onrender.com/api/webhooks/xendit`.
6. On the live URL: log in with each role, run a check-in, open Reports (QuickChart) and the member card (goQR), make a test payment, and open `/architecture`.

Free-tier limits that apply (Render docs, checked November 2026): the service sleeps after 15 minutes without traffic and takes about a minute to wake, and there is no permanent disk, so the SQLite file is rebuilt and reseeded at every restart or redeploy. Open the site a few minutes before presenting.

What we actually ran into after deploying (December 2026):

- **Sleep and wake-up:** after 15 idle minutes the first request took roughly 30–60 seconds while the service started.
- **Data resets on every restart or deploy:** test payments and check-ins made during a rehearsal were gone the next day, and every merge to `main` logged everyone out (sessions live in the same SQLite file). The server reseeds the sample data automatically, so the system is always usable; we keep screenshots as evidence instead.
- **Old scripts in the browser after a deploy:** scripts loaded by `app.js` (for example `member-search.js`) were cached for 7 days, so a fix did not show until the cache expired. Fixed in PR #7: our own scripts are sent with `Cache-Control: no-cache` (a quick 304 when unchanged); images, videos, fonts and vendor files keep the long cache.
- **Camera check-in needs HTTPS:** works on the Render URL (HTTPS) and on `localhost`, not on a LAN IP.

## 14. AI Slop vs engineered comparison

The unreviewed AI versions are in [`ai-slop/`](ai-slop/) (prompts, dates and findings in [`ai-slop/README.md`](ai-slop/README.md)). They are not served by the app or deployed. The Compare section of the architecture page shows the screenshots side by side.

| Main screen (front-desk check-in) | AI slop | Engineered |
|---|---|---|
| Desktop 1440×900 | ![slop desktop](docs/screenshots/slop-checkin-desktop.png) | ![engineered desktop](docs/screenshots/desk-checkin-ok-desktop.png) |
| Phone 390×844 | ![slop phone](docs/screenshots/slop-checkin-phone.png) | ![engineered phone](docs/screenshots/desk-checkin-ok-phone.png) |

**One feature, tested on both versions:** membership expiry and check-in decisions. `npm run test:slop` runs the same 11 cases against both: **engineered 11/11, slop 2/11** ([`docs/slop-test-results.txt`](docs/slop-test-results.txt)).

| Aspect | AI slop | Engineered FitGate |
|---|---|---|
| Code structure | One HTML file with inline CSS and JS; logic and data mixed into the page | Routes, controllers, services, repositories, utilities and views in separate modules |
| Readability | Generic names (`checkIn`, `members`), magic numbers (30 days) | Named rules (`periodEnd`, `computeNewPeriod`, `crowdLevel`), comments that say why |
| Validation | None; any text is looked up | Server-side validation on every POST and PUT with field messages; database constraints |
| Error handling | One "not found" message; no loading or error states | `HttpError` codes, JSON error middleware, friendly messages, error states for external APIs |
| Security | Member data in the browser, `innerHTML`, inline handlers, no login | Server-side roles, sessions, CSRF, bcrypt, strict CSP, parameterized SQL, verified payment webhook |
| Accessibility | Unlabelled input, no `<main>`, results not announced | Labelled fields, landmarks, live region for results, keyboard and focus support, reduced motion |
| Responsiveness | Fixed 600px card that shrinks; works but cramped | Tested at 360–1440 px with no horizontal scrolling |
| Performance | Fine for 3 hard-coded members; nothing real to load | Indexed queries, gzip, cached assets, external API caching, scripts loaded only where needed |
| Tests | None; fails 9 of 11 shared cases | 184 tests (`node:test`), including the 11 shared cases |
| Documentation | None | README, API reference, architecture page, security and testing notes |

## 15. AI usage disclosure

| Tool | Used for |
|---|---|
| Claude (Anthropic), in claude.ai | Generating most of the application code stage by stage (specification, backend, frontend, payments, check-in, analytics), the Node.js hero-video renderer and the rendered clips, tests, documentation, the pre-GitHub audit and fixes, and the unreviewed AI-slop versions in `ai-slop/` |
| Claude skills: frontend-design | Visual direction of the public site and dashboards |
| Creative Claw (Nano Banana 2 image model, MiniMax H3 Max video model) | The AI-generated login and Join clips of a fictional athlete (`athlete-login.mp4`, `athlete-join.mp4`) and their posters |
| Claude, with Claude in Chrome | Guiding the Render deployment and Xendit test-mode setup (webhook URLs, payment channels, environment variable names; the secret key and webhook token were entered by the group), the live GCash test payment and its screenshots, the member-search improvements and QR scanning fixes (PRs #5–#8), and the user guide and defense reviewer |
| ChatGPT (OpenAI) | Talking through the CS-19 case card and the requirements before development |


The group reviewed, ran and tested the generated code. Every member must be able to explain it in their own words (ELEC3 section 8).

## 16. Contributors

| Name | GitHub username | Role |
|---|---|---|
| Charles Caampued | `charles-caampued` | Project setup, database and data layer, login, sessions and security, public site and 3D hero, Express app wiring |
| Samantha Ondoy | `samixieeee` | Member registration and membership dates, QR and member ID check-in with live crowd count, member portal, QR card and notifications |
| Harold Canilang | `canilang0909-source` | Cash and GCash (Xendit test mode) payments, owner overview, prices, staff and settings, analytics, peak-hour chart and CSV reports, README and docs |

Each member commits their own work from their own GitHub account through feature branches and pull requests (see [`docs/REPOSITORY_SETUP_CHECKLIST.md`](docs/REPOSITORY_SETUP_CHECKLIST.md)).

---

Other documents: [`docs/STAGE0_SPEC.md`](docs/STAGE0_SPEC.md) (requirements and policies) · [`docs/PAYMENTS.md`](docs/PAYMENTS.md) · [`docs/SECURITY.md`](docs/SECURITY.md) · [`docs/TESTING.md`](docs/TESTING.md) · [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md) · [`docs/PRE_GITHUB_AUDIT_REPORT.md`](docs/PRE_GITHUB_AUDIT_REPORT.md) · [`CHANGELOG.md`](CHANGELOG.md). Fonts: Archivo and Big Shoulders Display (SIL OFL). Hero clips: original, rendered with `tools/hero-render/`.
