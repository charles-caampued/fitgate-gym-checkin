# Payments: cash and GCash (Xendit)

FITGATE accepts two payment methods: **cash** recorded by staff at the desk, and **GCash online** through Xendit's Payments API v3 in **test mode**. There are no card payments, card forms or card data anywhere in the system.

## What was verified (official Xendit documentation, 2 Dec 2026)

| Topic | Verified detail | Source |
|---|---|---|
| Endpoint | `POST https://api.xendit.co/v3/payment_requests` is the recommended endpoint for payments | docs.xendit.co/docs/how-payments-api-work |
| API version | Header `api-version`, only allowed value `2024-11-11` | docs.xendit.co/apidocs/create-payment-request |
| Authentication | HTTP Basic: secret API key as the username, empty password (`key:`), Base64-encoded | docs.xendit.co/apidocs (Authentication) |
| GCash request | `type: PAY`, `country: PH`, `currency: PHP`, `request_amount`, `capture_method: AUTOMATIC`, `channel_code: GCASH`, `channel_properties.success_return_url` / `failure_return_url` | docs.xendit.co/docs/guest-checkout |
| Response | `payment_request_id` (`pr-…`), `status: REQUIRES_ACTION`, `actions[]` with `type: REDIRECT_CUSTOMER`, `descriptor: WEB_URL`, `value: <url>` | docs.xendit.co/docs/guest-checkout |
| Statuses | `ACCEPTING_PAYMENTS`, `REQUIRES_ACTION`, `AUTHORIZED`, `CANCELED`, `EXPIRED`, `SUCCEEDED`, `FAILED` | create-payment-request spec |
| Webhooks | `payment.capture` (success), `payment.failure`, `payment_request.expiry` | docs.xendit.co/docs/payments-api-webhooks |
| Webhook authenticity | Every webhook carries the verification token in the `X-CALLBACK-TOKEN` header | help.xendit.co (validate webhook), docs.xendit.co/docs/integration-security |
| Status check | `GET /v3/payment_requests/{payment_request_id}` | docs.xendit.co/apidocs/get-payment-request |
| Test simulation | `POST /v3/payment_requests/{id}/simulate` with `{ "amount": … }`; result arrives by webhook | docs.xendit.co/apidocs/simulate-payment-test-mode |
| GCash limits | Min ₱1, max ₱100,000; payment request expiry 0.25 h (15 min); refunds supported by Xendit | docs.xendit.co/docs/gcash |

### Not documented, so not assumed

- **Webhook event id.** The documented payload has no event id. FITGATE deduplicates with `event:payment_id:payment_request_id:status` and, independently, the database allows only one membership period per payment.
- **Amount units for PHP.** Examples show decimal pesos (`10000.01`). FITGATE sends pesos converted exactly from integer centavos (`120000` → `1200`). **Confirm in the sandbox** (first item of the test plan below).
- **Retry schedule.** Not taken from official docs; FITGATE is safe under any number of retries.

## Status mapping

| Xendit | FITGATE `payments.status` | Effect |
|---|---|---|
| `REQUIRES_ACTION`, `PENDING`, `ACCEPTING_PAYMENTS`, `AUTHORIZED` | `pending` | nothing granted |
| `SUCCEEDED` / `payment.capture` | `paid` | period created once, receipt, notification, audit |
| `FAILED` / `payment.failure` | `failed` | member notified; no access |
| `EXPIRED` / `payment_request.expiry` | `expired` | member notified; no access |
| `CANCELED` | `cancelled` | no access |

A `paid` payment is **never** downgraded. A capture that arrives after FITGATE marked a payment `expired` or `failed` still settles it, because money moved.

## Flow

1. Member (or staff for a member) chooses a plan. The server creates `payments` row `pending` with an immutable snapshot of plan, duration and amount (`amount_centavos`), and a unique reference `FGP-YYYYMMDD-XXXXXXXX`.
2. Server calls Xendit with the secret key (server only, never logged, never sent to the browser).
3. Member sees **Continue to GCash** (`/payments/:ref/pay`) and approves in GCash. FITGATE never asks for a GCash PIN or OTP.
4. GCash returns the member to `/payments/:ref/return`. That page shows **our** status; the `?result=success` in the URL changes nothing. While pending, it re-asks Xendit (`GET /v3/payment_requests/{id}`) and refreshes every 5 seconds.
5. Xendit calls `POST /api/webhooks/xendit`. FITGATE:
   - compares `X-CALLBACK-TOKEN` with `XENDIT_WEBHOOK_TOKEN` in constant time (fails closed if unset),
   - stores the event (`payment_events`, unique),
   - finds the payment by our `reference_id`, checks the `payment_request_id`, provider, currency and amount,
   - in one SQLite transaction: payment → `paid`, membership period (exactly once), receipt number `FG-R-YYYY-NNNNNN`, notification, audit entry,
   - answers `200` for applied/duplicate/rejected, `401` for a bad token, `500` on unexpected errors (so Xendit retries; the event is forgotten so the retry is processed).
6. Unconfirmed GCash payments older than `PAYMENT_PENDING_TIMEOUT_MINUTES` (default 60) become `expired` in the hourly job.

Cash: staff choose the plan on the member page → **Record cash payment** → paid, period, receipt and audit in one transaction.

## Configuration

| Variable | Meaning |
|---|---|
| `PAYMENT_PROVIDER` | `xendit` (default when `XENDIT_SECRET_KEY` is set), `mock` (local simulator, refused in production), or `none` |
| `XENDIT_SECRET_KEY` | Test key from Dashboard → Settings → API keys. Live keys are refused unless `ALLOW_LIVE_PAYMENTS=true` |
| `XENDIT_WEBHOOK_TOKEN` | Dashboard → Settings → Webhooks → verification token |
| `APP_BASE_URL` | Public base URL used for the GCash return links (e.g. `https://fitgate.onrender.com`) |
| `PAYMENT_PENDING_TIMEOUT_MINUTES` | Default 60 |

Test mode is free to use, but **live processing is not**: going live needs an activated Xendit account, GCash channel activation and per-transaction fees. FITGATE never needs live keys for the course.

## Setup and test plan (Xendit test mode)

### On Render (recommended: it already has public HTTPS)

1. Deploy (README → Deployment). Set `APP_BASE_URL`, `XENDIT_SECRET_KEY`, `XENDIT_WEBHOOK_TOKEN` in the Render dashboard.
2. In the Xendit dashboard (test mode), set the Payments API webhook URL to `https://<your-service>.onrender.com/api/webhooks/xendit`.
3. Wake the service first (open the site): free instances sleep after 15 idle minutes.

### On localhost

Xendit cannot reach `localhost`. Either rely on the status check (the return page and `GET /api/payments/:id` ask Xendit directly), or expose the app with a tunnel such as `cloudflared tunnel --url http://localhost:3000` and use that HTTPS URL for both `APP_BASE_URL` and the webhook.

### Sandbox checklist (pending until test keys are supplied)

- [ ] Start a Monthly GCash payment; confirm the request is accepted and `request_amount` is shown as ₱1,200.00 in the Xendit dashboard (verifies the amount unit).
- [ ] Simulate payment: `curl -u "$XENDIT_SECRET_KEY:" -H "api-version: 2024-11-11" -H "Content-Type: application/json" -d '{"amount":1200}' https://api.xendit.co/v3/payment_requests/<pr-id>/simulate` → membership active, receipt shown.
- [ ] Resend the same webhook from the dashboard → no second period (check member history).
- [ ] Send a webhook with a wrong token (curl) → `401`, nothing changes.
- [ ] Let a payment request expire (15 min) → status `expired`.

### Without keys: local simulator

Set `PAYMENT_PROVIDER=mock` (development only). "Continue to GCash" opens a page on this site, clearly labelled as a simulator, with **Simulate approved payment** / **Simulate declined payment**. It runs the same verification and activation code as real webhooks.

## Refunds

Not supported in this build. A refund would need the Xendit refund API, a `refunded` status transition, and a rule for shortening or voiding the membership period. The schema already has `payments.status = 'refunded'` and `membership_periods.status = 'voided'` for that future work.
