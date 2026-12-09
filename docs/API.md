# FITGATE REST API

Base URL: your site (e.g. `http://localhost:3000`). All bodies are JSON unless noted. Times are UTC ISO-8601; money is integer **centavos** (`120000` = ₱1,200.00).

## Conventions

| Topic | Rule |
|---|---|
| Authentication | Session cookie `fitgate.sid` (HttpOnly, SameSite=Lax, Secure in production) set by `POST /api/auth/login` |
| CSRF | Every `POST`/`PUT`/`PATCH`/`DELETE` needs header `X-CSRF-Token` with the token from `GET /api/auth/csrf` (same cookie jar). Exception: the Xendit webhook. |
| Roles | `owner`, `staff`, `member`. Enforced on the server for every route. |
| Errors | `{ "error": { "code": "…", "message": "…", "details"?: {…} } }` |
| Status codes | `200` OK · `201` created · `204` no content (logout, delete, cancel) · `400` validation · `401` not logged in / bad webhook token · `403` role not allowed or CSRF failed · `404` not found (also used for other members' records) · `409` business rule refused · `422` form re-render (HTML) · `429` rate limited · `502/503` payment provider unavailable |
| Rate limits | Login, registration, password change: 10 per IP per 15 minutes (`AUTH_RATE_LIMIT`) |

Validation errors list every field: `{"error":{"code":"validation_failed","message":"Check the highlighted fields.","details":{"email":"Enter an email address like name@example.com."}}}`

## Public

| Method | Path | Response |
|---|---|---|
| GET | `/healthz` | `{ status: "ok", database: "ok", time }` (Render health check) |
| GET | `/architecture` | System architecture page (HTML; same file as `docs/architecture.html`) |
| GET | `/api/plans` | `{ data: [{ code, name, description, priceCentavos, currency, per, isDemoPrice }] }` active plans only |
| GET | `/api/public/crowd` | `{ data: { open, inside, capacity, available, percent, level, label } }` counts only; 404 if the owner turned it off |

## Auth

| Method | Path | Who | Body → Response |
|---|---|---|---|
| GET | `/api/auth/csrf` | anyone | → `{ data: { csrfToken } }` |
| POST | `/api/auth/register` | anyone | `{ full_name, email, password, phone?, member_code? }` → `201 { data: { member, claimed:false } }`, or `200 … claimed:true` when a front-desk member sets up online access with their member ID. Role is always `member`. |
| POST | `/api/auth/login` | anyone | `{ email, password }` → `{ data: { user: { id, role, email, fullName, mustChangePassword } } }`; `401` same message for wrong password and unknown email; `403` inactive account |
| POST | `/api/auth/logout` | signed in | → `204` |
| GET | `/api/auth/me` | signed in | → `{ data: { user } }` |
| POST | `/api/auth/password` | signed in | `{ current_password, new_password, confirm_password }` → `204` |

## Members and memberships

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/api/members?q=&status=&page=` | staff, owner | `q`: every word must match the name, email, member ID or phone, in any order; accents and case ignored; member ID as `41`, `fg41` or `FG-000041`; phone in any format or any part (`0917 123 4567`, `+63 917…`, `4567`); best matches first (exact ID or phone, then names starting with `q`). `status`: `all, active, expiring, expired, scheduled, none`; 20 per page; `meta: { page, pageSize, total, pages }` |
| POST | `/api/members` | staff, owner | Walk-in `{ full_name, phone?, email?, emergency_contact_name?, emergency_contact_phone? }` → `201` + `Location` |
| GET | `/api/members/me/card` | member | `{ data: { memberCode, membership, qr: { src: "data:image/png;base64,…", source: "goqr" \| "local" } } }`. QR image from goQR, drawn locally if goQR is unreachable. |
| GET | `/api/members/:id` | self, staff, owner | `{ data: { member, membership, periods } }`. Another member's id → `404`. Never contains password hashes or QR tokens. |
| PUT | `/api/members/:id` | self, staff, owner | Replace the editable details `{ full_name, phone?, emergency_contact_name?, emergency_contact_phone? }` → `200 { data: member }`; `400 validation_failed`; `404` unknown or someone else's record. Email (the login name) is not editable here. Audited. |
| DELETE | `/api/members/:id` | staff, owner | Only for a member with **no** payments, plans or visits (registered by mistake) → `204`. Otherwise `409 member_has_history` (deactivate instead). Notifications go with them; the audit log keeps `member.deleted`. |
| PATCH | `/api/members/:id/status` | owner | `{ status: "active" \| "suspended" \| "deactivated" }` (no deletes) |
| GET | `/api/memberships/me` | member | `{ data: { state, accessUntil, accessUntilLabel, daysLeft, endsToday, expiringSoon, queuedPeriods, … } }` |

## Plans

| Method | Path | Who | Notes |
|---|---|---|---|
| PATCH | `/api/plans/:id` | owner | `{ name, description?, price: "1,500.00", is_active }`; price in pesos text → centavos; audited; past payments keep their snapshot |

## Payments

| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/api/payments/cash` | staff, owner | `{ memberId, plan }` → `201`, status `paid`, receipt number, membership updated (one transaction) |
| POST | `/api/payments/gcash` | member (self), staff, owner (`memberId`) | `{ plan, memberId? }` → `201 { data: { status: "pending", checkoutUrl, … } }`. Price always from the database; a member's `memberId` is ignored. `503` when GCash is off. |
| GET | `/api/payments/:id` | payment's member, staff, owner | Pending GCash is re-checked with Xendit before answering |
| DELETE | `/api/payments/:id` | payment's member, staff, owner | Cancel a **pending** GCash payment → `204`; the record is kept with status `cancelled`. `409 not_pending` for anything else. If Xendit later confirms it anyway, it is still settled (money moved). |
| GET | `/api/payments?status=&method=` | owner | list + `meta.paidTotalCentavos` |
| POST | `/api/webhooks/xendit` | Xendit | Header `X-CALLBACK-TOKEN` must equal `XENDIT_WEBHOOK_TOKEN`. No session or CSRF. `200 { received, result }` for applied / duplicate / rejected, `401` bad token, `500` retryable error. See [PAYMENTS.md](PAYMENTS.md). |

## Attendance

| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/api/attendance/check-in` | staff, owner | `{ token }` (QR) or `{ code: "FG-000123" }`, optional `override: true` when at capacity under the "warn" policy → `201 { data: { visitId, member: { fullName, memberCode, initials }, daysLeft, accessUntil, occupancy } }`. `409` codes: `already_inside`, `membership_expired`, `membership_none`, `membership_scheduled`, `account_inactive`, `capacity_confirm`, `at_capacity` (with `details.member` so the desk can see who it was). |
| POST | `/api/attendance/check-out` | staff, owner | `{ token }`, `{ code }` or `{ visitId }`; always allowed for an open visit; `409 not_inside` |
| POST | `/api/attendance/:id/correct` | staff, owner | `{ checkedOutAt (ISO), reason }` for forgotten check-outs; audited |
| GET | `/api/attendance/open` | staff, owner | people inside now + occupancy |

## Analytics and reports (owner)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/analytics/attendance?range=7d\|30d\|90d` or `?from=YYYY-MM-DD&to=YYYY-MM-DD` | `byHour` (24 Manila hours, check-ins), `byDay` (visits, visitors), `totals`, `peakHours`, `quietestHours`, `frequent` |
| GET | `/api/analytics/revenue?…` | `byDay` (cash, gcash centavos), `totals` (paid, cash, gcash, pendingCount, unsuccessfulCount) |
| GET | `/api/reports/peak-hours.png?from=&to=` | PNG chart of check-ins per Manila hour, drawn by **QuickChart** (counts only; 10-minute cache). `503 chart_service_unavailable` with a friendly message when QuickChart is down, slow or rate limited. |
| GET | `/api/reports/members.csv[?include_contacts=1]` | CSV, formula-safe; contact columns only when asked; audited |
| GET | `/api/reports/attendance.csv?from=&to=` | CSV |
| GET | `/api/reports/payments.csv?from=&to=` | CSV |

## Notifications

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/api/notifications` | signed in | members: their own; staff/owner: desk notes |
| PATCH | `/api/notifications` | member | mark all read → `204` |

## Manual testing

Open [`fitgate.http`](fitgate.http) in VS Code with the REST Client extension (or copy the requests into Postman / Thunder Client). It logs in, checks a member in, edits and deletes a member, cancels a payment and fetches the QuickChart image.

## Example session (curl)

```bash
B=http://localhost:3000; J=cookies.txt
T=$(curl -s -c $J $B/api/auth/csrf | node -pe 'JSON.parse(require("fs").readFileSync(0)).data.csrfToken')
curl -s -b $J -c $J -H "X-CSRF-Token: $T" -H 'Content-Type: application/json' \
  -d '{"email":"staff@fitgate.test","password":"<your DEMO_STAFF_PASSWORD>"}' $B/api/auth/login
T=$(curl -s -b $J -c $J $B/api/auth/csrf | node -pe 'JSON.parse(require("fs").readFileSync(0)).data.csrfToken')
curl -s -b $J -H "X-CSRF-Token: $T" -H 'Content-Type: application/json' -d '{"code":"FG-000003"}' $B/api/attendance/check-in
```
