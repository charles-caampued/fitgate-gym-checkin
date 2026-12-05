# Security, privacy and accessibility review

Reviewed on 2 Dec 2026 against the master prompt §9 (Stage 5) and again in the pre-GitHub audit against the official ELEC3 guide (v1.1.0). Status: ✅ in place · ⚠️ accepted limitation.

## Authentication and sessions

| Control | Where | Status |
|---|---|---|
| Passwords hashed with bcrypt (cost 12); 10–72 characters | `passwordService.js`, `utils/validate.js` | ✅ |
| Same message and timing for wrong password and unknown email | `authService.login`, dummy hash compare | ✅ |
| Session id regenerated at login; destroyed at logout | `authController.signIn` / `logout` | ✅ |
| Cookie `HttpOnly`, `SameSite=Lax`, `Secure` in production; 8-hour rolling idle timeout | `middleware/session.js` | ✅ |
| `trust proxy` = 1 hop on Render so `Secure` cookies and `req.ip` are correct | `app.js` | ✅ |
| Suspended/deactivated accounts lose access on their next request | `middleware/auth.js loadUser` | ✅ |
| Rate limit login, registration and password change per IP | `middleware/rateLimit.js` | ✅ |
| No public owner/staff sign-up; owner via CLI; staff temporary passwords must be changed | `scripts/create-owner.js`, `enforcePasswordChange` | ✅ |
| No default credentials; demo accounts only with `DEMO_MODE` + your own passwords | `database/demoSeed.js` | ✅ |
| Registration reveals whether an email already has an account | `authService.registerMember` | ⚠️ accepted (usability; rate-limited) |

## Authorization and data exposure

| Control | Status |
|---|---|
| Every protected route has a server-side role check (`requireRole`); hidden buttons are cosmetic | ✅ |
| Members can read only their own records; others' ids answer 404 | ✅ (`apiMembersController.show`, `paymentService.viewableBy`) |
| Role never read from input; prices never read from input | ✅ |
| API responses exclude password hashes and QR tokens (`publicMember`, `publicPayment`) | ✅ (tested) |
| Public crowd endpoint returns counts only | ✅ (tested) |
| Financial and attendance history never deleted; accounts deactivated instead | ✅ (FK `RESTRICT`) |
| Member delete (`DELETE /api/members/:id`) only for records with no payments, plans or visits; staff/owner only; audited | ✅ (`memberService.deleteMember`, 409 otherwise) |
| Member edit (`PUT`): staff/owner any member, a member only their own record (others → 404); email not editable | ✅ |
| Cancelling a GCash payment keeps the record (`cancelled`); a later Xendit capture still settles it | ✅ |

## Input, output and browser security

| Control | Status |
|---|---|
| All SQL through prepared statements; the only dynamic column list is a whitelist | ✅ |
| EJS escapes by default; the 4 raw outputs are constants, escaped JSON and server-generated SVG | ✅ |
| CSRF synchronizer token on every state-changing request (forms and API) | ✅ |
| Strict CSP: `script-src 'self'`, `style-src 'self'`, no `unsafe-inline`, `frame-ancestors 'none'`, `form-action 'self'` | ✅ |
| `Permissions-Policy`: camera for this site only; microphone, geolocation, payment off | ✅ |
| Open-redirect protection on `?next=` | ✅ |
| CSV formula-injection escaping; contact details exported only when ticked; exports audited | ✅ |
| No file uploads (member photos use initials) → no upload or path-traversal surface | ✅ |
| External APIs (goQR, QuickChart) called from the server only, keyless, with timeouts, status and content-type checks, caches and friendly fallbacks | ✅ |
| goQR receives the member's opaque check-in token in a POST body (not the URL); goQR states it logs IP/referrer but not QR contents. Set `QR_PROVIDER=local` to keep tokens fully in-house | ⚠️ accepted (documented trade-off) |
| Third-party images are PNG data URIs (no third-party markup or scripts in pages); QuickChart receives counts only | ✅ |
| Production errors are generic; stacks logged server-side only; request bodies never logged | ✅ |

## Payments

| Control | Status |
|---|---|
| Xendit secret key only in env, sent only server-to-server, never logged or sent to the browser | ✅ |
| Live keys refused unless `ALLOW_LIVE_PAYMENTS=true` | ✅ |
| Webhook token compared in constant time; fails closed when unset | ✅ |
| Amount, currency, reference and request id checked before activation; mismatches flagged to staff | ✅ |
| Exactly-once activation (`membership_periods.payment_id` UNIQUE + stored events) | ✅ |
| A paid payment is never downgraded | ✅ |
| Simulator only with `PAYMENT_PROVIDER=mock` in development, or in production with `DEMO_MODE` **and** `ALLOW_PAYMENT_SIMULATOR`; labelled on every screen | ✅ |
| Webhook has no timestamp signature (Xendit design), so replays are possible | ⚠️ mitigated by idempotency |

## Accessibility

| Check | Result |
|---|---|
| Automated audit of all 36 rendered pages (labels, button/link names, one `h1`, table headers, duplicate ids, `lang`, `main`) | 0 issues after fixing duplicate ids on the plans page |
| Visible focus ring (volt, 2px) on every interactive element | ✅ |
| Skip link; landmarks; form errors linked with `aria-describedby`; first invalid field focused | ✅ |
| Status changes announced (`aria-live`) for the hero, payment status and check-in results | ✅ |
| Colour never the only signal (status pills have text; charts have data tables) | ✅ |
| `prefers-reduced-motion`: hero crossfades, no particles, no smooth scroll | ✅ |
| Keyboard: hero CTA, Skip (Esc), Start over, forms and desk actions all reachable | ✅ |
| Text contrast: off-white on onyx ≈ 18:1; steel `#888` on onyx ≈ 5.6:1; onyx on volt ≈ 18:1 | ✅ (WCAG AA) |
| Responsive 360 / 390 / 768 / 1024 / 1440 px with no horizontal scrolling | ✅ (all pages swept) |

## Performance

| Item | Status |
|---|---|
| gzip for HTML/CSS/JS/JSON (`compression`) | ✅ |
| Static assets cached 7 days in production with versioned URLs (CSS/JS `?v=` commit, videos `?v=` file time) | ✅ |
| Hero: poster preloaded; idle and transition clips preload, reveal loads metadata only; videos and particles pause off-screen; animations use transform/opacity only | ✅ |
| Dashboards load no GSAP, video or fonts beyond the base; Chart.js and the scanner load only on their pages | ✅ |
| Indexed queries for search, attendance ranges, payments and audit | ✅ |

## Known limitations

- The AI-slop files in `ai-slop/` are not served (Express serves only `public/`) and contain no secrets.
- Free Render hosting wipes the SQLite database (and sessions) on restart, redeploy or after 15 idle minutes. Use Option B (paid disk) for real data.
- In-memory rate limiting assumes one instance.
- No email/SMS; alerts are in-app.
- Refunds not supported.
- Receipts are acknowledgements, not BIR official receipts or invoices.
