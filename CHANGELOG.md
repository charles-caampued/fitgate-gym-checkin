# Changelog

## [Unreleased] — Installable app (PWA)

### Added
- FitGate can be installed as an app (Progressive Web App): `public/manifest.webmanifest` (name, theme colours, start page `/login?source=app`, shortcuts to Member card and Check in), icons (192, 512, maskable 512, Apple touch 180) made from the FitGate barbell mark, and the iPhone home-screen meta tags in `views/partials/head.ejs`.
- Service worker `public/sw.js`, registered by `public/js/pwa.js` from `app.js` and `site.js`: pages are always fetched from the network first; only when the network fails is the stored `public/offline.html` shown. Nothing else is cached, so live data and deploys are never stale.
- Tests in `test/api/public.test.js` for the manifest, icons, manifest links, `sw.js` and the offline page. The manifest is served as `application/manifest+json` with `no-cache`.

### Fixed (PR #10)
- QR scanning with a laptop webcam: the member-card QR is back to error correction M (L failed at the defense) and the scanner is back to the settings that worked (`fps: 10`, a 240-px box, no experimental decoder). The Member ID box is still filled in after a scan.

## [Unreleased] — Easier QR scanning and better member search (2026-12-08)

### Changed
- Member card QR is bigger (up to 19rem) and less dense: error correction L gives 25×25 squares instead of 29×29 for the same token, with the standard 4-square quiet zone. The 3D tilt and highlight are off on the live card so nothing moves or shines over the code.
- Check-in scanner reads QR codes only, uses the browser's built-in BarcodeDetector where available, asks the camera for a sharper picture (up to 1280×720) with continuous focus, scans 15 times a second, and uses a scan square that is 70% of the video instead of a fixed 240px. If a webcam refuses those settings it falls back to its defaults.
- After a scan, the member's ID is filled into the Member ID box, so its Check in / Check out buttons work on that person without typing.

### Improved: member search
- Every word must match the name, email, member ID or phone, in any order: `andrea reyes`, `reyes andrea`, `andrea 4567`.
- Accents and case are ignored (`pena` finds Peña), using the same fold() in JavaScript and in SQLite.
- Member ID however it is typed: `41`, `fg41`, `FG-41`, `FG-000041`.
- Phone in any format or any part of it: `0917 123 4567`, `0917-123-4567`, `+63 917 …`, `0917`, `4567`. Phones are stored as +639…, so the old search found nothing unless you typed the digits after the 0.
- Best matches first: exact member ID or phone, then exact name, then names that start with the text.
- The hidden placeholder email of walk-ins without email no longer matches searches.
- The Members page updates while you type, highlights the matching text, keeps the search in the URL, and has keys: `/` to search, Esc to clear, Enter to open the only match. Without JavaScript the form works as before.
- New `src/utils/searchQuery.js` with unit tests; more search tests in `test/services/members.test.js`.

## [1.4.0] — Moving scenes inside the app, more equipment (2026-12-03)

### Added
- Three new rendered loops (8 s, slow camera, motion blur, no floor flecks or knurling so nothing shimmers): a row of kettlebells, a flat bench with a medicine ball and kettlebells, and the hex dumbbells in a wide frame. New kettlebell and bench geometry in `tools/hero-render/scene.html` (scenes 4 and 5).
- Inside the app the scene behind each heading moves again: Overview and member pages show the athlete's deadlift loop, Check in and Front desk the athlete chalking up (plays once), Members the kettlebells, Payments and Settings the bench, Analytics and Reports the dumbbells. Lazy-loaded, paused off-screen, still images with reduced motion; each falls back to a still render.

## [1.3.2] — Fix: videos frozen on the home, login and Join pages (2026-12-03)

### Fixed
- 1.3.0 overwrote `public/js/motion.js` (the hero's animation adapter) with the in-app motion code, so `hero.js` and `site.js` failed to load and no scene video started. The original file is restored and the in-app code now lives in `public/js/app-motion.js`.

### Added
- `test/unit/clientImports.test.js`: every named import between browser scripts must point at an export that exists (it fails on the 1.3.1 files).

## [1.3.1] — Calmer scenes, filmed athlete on login (2026-12-03)

### Added
- Login page: an AI-generated clip of a fictional athlete doing a slow deadlift in the same dark gym with the lime rim light (Creative Claw: Nano Banana 2 key frame, MiniMax H3 Max video). Used when `athlete-login.mp4` and `athlete-login.jpg` are present; otherwise the rendered loop. Join page: the same athlete chalks up and sets up over the bar (MiniMax H3 Max Turbo), ending on the login clip's first frame. A scene in `media.js` can now list versions, best first.

### Removed
- The moving 3D bands on the home page (Facilities, Plans, How it works, Live crowd, FAQ) and their five videos. The fine detail (knurling, thin bars) shimmered while moving and was hard on the eyes. The hero, login and join scenes stay.

### Changed
- Inside the app the scene behind each section heading is a still render, never a video. The motion inside the app is the page's own: load sequence, count-up figures, capacity meter.

## [1.3.0] — Motion inside the app (2026-12-03, superseded by 1.3.1 before release)

### Added
- Every signed-in section has its own rendered 3D scene behind the page heading, from the same gym: Overview the station row, Members the crowd row, Payments the plate stack, Analytics and Reports the station row, Settings the dumbbells, front desk and member pages the barbell. Lazy-loaded, fades as you scroll down to the work.
- One load sequence per page (heading, then stats, then panels and rows), written in CSS so pages never wait on JavaScript to appear.
- Figures count up from zero once (stats, analytics totals, days left); the exact server text is restored at the end.
- "Inside now" gets a capacity meter and a live pulse; stats get a volt bar on hover; table rows get a volt edge on hover.
- Reduced motion: no video, no count-up, no entrance; values and meters are set at once.
- `public/js/app-motion.js` (named `motion.js` in 1.3.0/1.3.1 by mistake; see 1.3.2); tests in `test/api/appMotion.test.js` (scene per section, lazy video, meter without inline styles under the CSP).

## [1.2.0] — 3D across the site (2026-12-03)

### Added
- Rendered 3D scenes from the same scene as the hero (same floor, spotlight, chalked steel), with three new objects in that gym: a plate stack, a row of barbell stations and hex dumbbells (`tools/hero-render/scene.html`, `shots.js`).
- Login: looping close shot of the plates and collar. Join: a spring collar slides along the sleeve and locks (plays once, holds the last frame). Both replace the old flat SVG drawing (kept as the fallback when the clips are missing).
- Home: full-width station row under Facilities, plate stack above Plans (one plate per plan), knurl macro in How it works, the station row behind the live crowd count, dumbbells beside the FAQ. Lazy-loaded when near the viewport, paused off-screen, GSAP scroll parallax, posters only with reduced motion or without JavaScript.
- Inside the app: rendered plate drops onto a successful check-in; still renders on empty states (nobody inside, no visits, no plans, no payments, no notifications, no matching members); the member card tilts in 3D toward the pointer.
- `mediaService.getSceneMedia()` (only files that exist are referenced); tests for it and for lazy scene markup on home, login and join.
- Renderer: clip registry with per-clip size, output names and end posters; `--all`, `--only a,b`, `--start`.

## [1.1.0] — Pre-GitHub audit against the official ELEC3 guide (2026-12-02)

### Changed (approved in the audit)
- ES Modules everywhere (`"type": "module"`); `server.js` → `src/server.js`; `src/database/` → `src/db/`; scripts exactly as ELEC3 §3 (`prestart`, `start`, `dev` with `--watch --env-file`, `test: node --test`, `seed: node src/db/seed.js`). `postinstall` runs `scripts/build.js` (vendor files + Tailwind).
- Tests moved from Jest + Supertest to `node:test` + `node:assert` in `test/`; API tests call the app on a random port with `fetch`; Xendit calls mocked with `mock.method(globalThis, 'fetch')`.
- Xendit client `call()` is now a `.then().catch().finally()` Promise chain.
- Hero renderer ported from Python to Node.js (Chrome DevTools protocol, no packages); Python files removed.
- Render build command `npm ci --include=dev` (Tailwind is a devDependency and NODE_ENV=production would skip it).
- better-sqlite3 `^12.10.0`: 11.x has no prebuilt binaries for Node 24/26 and would need C++ build tools on Windows.

### Added
- goQR member-card QR (POST body, timeout, cache, local fallback) and QuickChart peak-hour chart PNG on Reports (`GET /api/reports/peak-hours.png`), both server-side and mocked in tests.
- `PUT /api/members/:id`, `DELETE /api/members/:id` (only without history), `DELETE /api/payments/:id` (cancel pending), `GET /api/members/me/card`, with page forms (edit, delete, cancel) and confirmation.
- Domain events (`EventEmitter`: `payment:settled`, `member:deleted`) logged by the server.
- Sample data: 20 owners, 20 staff, 24 members; every main table 20+ rows; payments seeded through `settle()`; fictional `0900 000` phone numbers.
- `/architecture` page and `docs/architecture.html` (layers, statuses, pipeline, two runtime flows, compare section, light/dark, phone).
- `ai-slop/` (unreviewed main screen and expiry feature), `npm run test:slop` (engineered 11/11, slop 2/11), screenshots in `docs/screenshots/`.
- README rewritten in the 16 required sections; `docs/fitgate.http` (REST Client); pre-GitHub audit report, repository setup checklist and local verification commands.

## [1.0.0] — Stage 5: review, documentation, submission (2026-12-02)

### Security, accessibility, performance
- `Permissions-Policy` header (camera for this site only); gzip via `compression`; hero videos cache-busted by file time.
- Accessibility audit of 36 rendered pages: fixed duplicate form ids on the plans page; 0 remaining issues.
- Removed dead Stage 1 controller code that would have crashed if routed.
- GCash simulator can be enabled on a deployed demo only with `DEMO_MODE` **and** `ALLOW_PAYMENT_SIMULATOR` (labelled everywhere).
- Owner navigation trimmed to seven sections; settings sub-navigation.

### Documentation
- `docs/API.md`, `docs/ARCHITECTURE.md` (architecture, ERD, sequences; PNGs in `docs/diagrams/`), `docs/SECURITY.md`, `docs/TESTING.md`, `docs/DEMO_SCRIPT.md`, `docs/SUBMISSION_CHECKLIST.md`, test evidence, final README.

## [0.4.0] — Stage 4: check-in, occupancy, analytics, reports, settings (2026-12-02)

### Added
- Member QR card (`/member/card`): server-generated SVG QR of the opaque token; members or staff can replace it (old copies stop working).
- Desk check-in (`/staff/check-in`): camera scanner (html5-qrcode, HTTPS or localhost) plus typed member ID that works without JavaScript. Shows name and initials to match the face.
- Check-in rules: active account, membership valid at that moment, one open visit per member (database-enforced), capacity warn (audited override) or block; check-out always allowed.
- Live occupancy and "inside now" with one-click check-out; stale visits flagged after N hours and closed only by staff with a time and reason (audited).
- Analytics (`/admin/analytics`): peak-hour chart grouped by Manila hour, visits vs unique members per day, average session, frequent members, revenue by day (cash vs GCash, completed only), pending/unsuccessful counts, 7/30/90-day and custom ranges, data table under every chart.
- Reports (`/admin/reports`): CSV for members, attendance and payments; formula-injection escaping; contact details only when ticked; every export audited.
- Gym settings (`/admin/settings`): details, hours, capacity, crowd thresholds, capacity policy, stale limit, public crowd toggle; audited.
- Notification center (`/notifications`) and `/api/notifications`.
- API: `/api/attendance/{check-in,check-out,open,:id/correct}`, `/api/analytics/{attendance,revenue}`, `/api/reports/:type.csv`.
- Demo data: 4 weeks of plausible visits, people inside now, one stale visit.
- Tests: attendance (11) and analytics/CSV/settings (6) executed here; HTTP suite for Stage 4 routes.

### Changed
- Owner navigation grouped: Settings holds Gym details, Plans, Staff and Audit log.

## [0.3.0] — Stage 3: payments, receipts, notifications (2026-12-02)

### Added
- Cash payments recorded by staff: payment, membership period, receipt number, notification and audit entry in one SQLite transaction.
- GCash through Xendit Payments API v3 (`POST /v3/payment_requests`, `api-version: 2024-11-11`, Basic auth with the secret key), verified against Xendit's documentation (docs/PAYMENTS.md).
- Webhook `POST /api/webhooks/xendit`: `X-CALLBACK-TOKEN` check (constant time, fails closed), stored and deduplicated events, reference / request id / provider / currency / amount checks, exactly-once activation, never downgrades a paid payment, late captures still settle.
- Status check against Xendit on the return page and `GET /api/payments/:id`, so a missed webhook does not leave members stuck.
- "Continue to GCash" page (keeps CSP `form-action 'self'`), return page that shows only server-verified status, printable receipts, owner payments list with filters and totals.
- Local GCash simulator (`PAYMENT_PROVIDER=mock`, refused in production) running the same verification code.
- Live Xendit keys refused unless `ALLOW_LIVE_PAYMENTS=true`; unconfirmed GCash payments expire after 60 minutes.
- Tests: 16 payment service tests (executed here), HTTP payment tests (Supertest).

### Not yet verified
- Real Xendit sandbox run (needs test keys) — checklist in docs/PAYMENTS.md.

## [0.2.0] — Stage 2: accounts, roles, registration, plans, expiry (2026-12-02)

### Added
- Migration `002_auth_sessions.sql` (additive): `sessions` table, `users.must_change_password`, search indexes.
- Sessions stored in SQLite (`src/database/sessionStore.js`), HttpOnly + SameSite=Lax cookies (Secure in production), 8-hour rolling idle timeout, session id regenerated at login.
- CSRF synchronizer tokens on every state-changing request (forms: `_csrf`; API: `X-CSRF-Token`).
- Rate limiting on login, registration and password change (10 per IP per 15 min by default).
- Role guards (`requireRole`), per-record ownership in the API (another member's record returns 404), suspended accounts lose access mid-session, forced password change for temporary passwords.
- Member self-registration, front-desk walk-in registration (email optional), and "claim online access" with email + member ID.
- Member IDs `FG-000123` and opaque 192-bit QR tokens (no personal data) generated at registration.
- Membership engine: Manila calendar periods, month-end and leap-year clamping, queued early renewals, late renewals from payment time, exactly-once activation per payment.
- Expiry alerts (ending within 7 days, ending today, ended) with dedupe keys; hourly run plus on dashboard load; daily staff digest.
- Pages: member dashboard, front desk, member directory (search, filters, paging), member detail, walk-in form, owner overview, plans and prices, staff accounts, audit log, change password.
- JSON API: `/api/auth/{csrf,register,login,logout,me,password}`, `/api/members`, `/api/members/:id`, `/api/members/:id/status`, `/api/memberships/me`, `PATCH /api/plans/:id`.
- `npm run create-owner`; opt-in demo data (no default credentials).
- Tests: membership dates (22), services (auth, members/staff/plans, membership + alerts), HTTP suite (CSRF, cookies, roles, privacy, rate limit, forms).

### Changed
- Login and registration pages are live (were design-only in 0.1.x).
- Public header shows "My dashboard" when signed in.

### Verification notes
- Executed here: 77 unit and service tests (Node's built-in SQLite through a better-sqlite3-compatible shim; bcrypt replaced by a scrypt stand-in in the harness only). All 13 Stage 2 pages rendered through the real controllers and checked in headless Chromium at 360–1440 px with no horizontal overflow.
- Not executed here (no network to install Express): `tests/api/*.test.js` (Supertest). Run `npm test` locally.

## [0.1.1] — Realistic hero barbell (2026-12-02)

### Added
- `tools/hero-render/`: GLSL raymarching renderer + camera/animation script; renders the hero clips in headless Chromium and encodes them with ffmpeg.
- `public/videos/hero-idle.mp4`, `hero-transition.mp4`, `hero-reveal.mp4` and posters `public/images/hero-opening.webp`, `hero-reveal.webp`. The site switches to video mode automatically.

### Changed
- Video mode crossfades into the transition clip (0.3 s) instead of a hard cut, hiding the idle loop's drift.
- The flat SVG plate is now only a fallback when the videos are missing.

## [0.1.0] — Stage 1: foundation and cinematic public site (2026-12-02)

### Added
- Express app split from server startup (`src/app.js` / `server.js`) for Supertest.
- Full SQLite schema for all stages (`001_initial_schema.sql`): users, member profiles, plans, payments, payment events, membership periods, attendance visits, notifications, audit logs, gym settings. Integrity enforced in the database (centavos, one open visit per member, one period per payment, unique provider events).
- Forward-only migration runner with automatic backup (`VACUUM INTO`) before changing an existing database; idempotent seed (settings + demo-priced plans).
- Public site: two-state cinematic hero with explicit state machine (opening → transitioning → reveal → resetting), skip, transition lock, error fallback, reduced-motion path, video mode with timeout/autoplay/error handling, and an original SVG placeholder scene with chalk particles until footage arrives.
- Sections: about, facilities, plans (prices from DB, computed annual saving), how it works, live crowd (aggregate count, polled every minute), FAQ, contact, footer. Login and registration pages in final design, clearly marked "not open yet".
- `GET /healthz`, `GET /api/plans`, `GET /api/public/crowd`; consistent JSON errors; HTML 404/500.
- Helmet with strict CSP (no inline scripts or styles), self-hosted GSAP and fonts.
- Tests: money, Manila time, crowd levels, schema integrity, public API/pages.
- Docs: Stage 0 spec, asset manifest; Render blueprint (free demo option).

### Verification notes
- Unit + schema tests (30) executed in the authoring sandbox against Node 22's built-in SQLite through a better-sqlite3-compatible shim (no network there to install packages). Supertest suite **not yet run**: run `npm test` locally.
- Real templates rendered through the real controllers and checked in headless Chromium at 360, 390, 768, 1024 and 1440 px: no horizontal overflow, full opening → reveal → reset cycle, skip, transition lock, keyboard-only activation with focus moved to the new heading, reduced motion, mobile menu with Escape. GSAP path and real fonts not exercised there (vendor files come from `npm install`); the Web Animations fallback path was.
