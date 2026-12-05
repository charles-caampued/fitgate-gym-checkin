# Architecture

One Express application serves the server-rendered pages (EJS) and the JSON REST API from the same SQLite database. Business rules live in services; routes and controllers stay thin. The ELEC3 architecture page (layers, statuses, pipeline, runtime flows, AI-slop comparison) is [`docs/architecture.html`](architecture.html), also served at `/architecture`.

```mermaid
flowchart LR
  subgraph B["Browser"]
    P[Public site<br/>hero, plans, crowd]
    M[Member portal<br/>status, QR card, GCash]
    D[Front desk<br/>scanner, check-in, cash]
    O[Owner<br/>analytics, reports, settings]
  end
  subgraph A["Express app (src/app.js)"]
    MW[Middleware<br/>helmet CSP · compression · session · CSRF · rate limit · loadUser · requireRole]
    C[Controllers<br/>pages + /api]
    S[Services<br/>auth · members · memberships · payments · attendance · analytics · notifications · audit · events]
    R[Repositories<br/>prepared SQL]
  end
  DB[(SQLite<br/>DB_PATH)]
  subgraph E["External services (HTTPS, called from the server only)"]
    X[Xendit Payments API v3<br/>GCash, test mode]
    Q[goQR<br/>member-card QR PNG]
    K[QuickChart<br/>peak-hour chart PNG]
  end
  P & M & D & O --> MW --> C --> S --> R --> DB
  S --> X & Q & K
  X -. webhook, X-CALLBACK-TOKEN .-> C
```

## Layers

| Layer | Folder | Responsibility |
|---|---|---|
| Entry | `src/server.js` | migrate, seed, sample data, hourly jobs (expiry alerts, stale GCash), event log listeners, listen on `0.0.0.0:$PORT` |
| App | `src/app.js` | middleware order, routers, `/architecture`; no port (tests start it with `app.listen(0)`) |
| Middleware | `src/middleware/` | security headers, sessions, CSRF, auth/roles, flash, rate limit, template locals, errors |
| Controllers | `src/controllers/` | parse request → call a service → render or JSON |
| Services | `src/services/` | all business rules; throw `HttpError` with user-safe messages |
| Repositories | `src/repositories/` | SQL only, prepared statements |
| Utilities | `src/utils/` | money (centavos), Manila time, membership dates, crowd levels, validation, CSV |
| Views | `views/` | EJS; escaped by default; no inline scripts or styles |
| Client JS | `public/js/` | hero state machine, chalk particles, scanner, charts; progressive enhancement only |

## Middleware order

`helmet (CSP, Permissions-Policy)` → `compression` → `static files` → `template locals` → `/healthz` → `/architecture` → **`POST /api/webhooks/xendit`** (before sessions and CSRF; token-authenticated) → `session` → `json/urlencoded` → `CSRF` → `flash` → `loadUser` (re-reads the account each request) → `forced password change` → routes → `404` → `error handler`.

## Data model (ERD)

```mermaid
erDiagram
  users ||--o| member_profiles : "member has"
  users ||--o{ payments : "pays"
  users ||--o{ payments : "records (staff)"
  membership_plans ||--o{ payments : "snapshotted in"
  payments ||--o| membership_periods : "activates once"
  membership_plans ||--o{ membership_periods : "of plan"
  users ||--o{ membership_periods : "holds"
  users ||--o{ attendance_visits : "visits"
  users ||--o{ notifications : "receives"
  users ||--o{ audit_logs : "acts"
  payments ||--o{ payment_events : "by reference"

  users {
    int id PK
    text role "owner|staff|member"
    text email UK "NOCASE"
    text password_hash "bcrypt or ! (no login)"
    text full_name
    text phone "+639XXXXXXXXX"
    text account_status "active|suspended|deactivated"
    int must_change_password
    text last_login_at
  }
  member_profiles {
    int user_id PK,FK
    text member_code UK "FG-000123"
    text qr_token UK "192-bit random"
    text registration_channel "online|front_desk"
    int registered_by_user_id FK
  }
  membership_plans {
    int id PK
    text code UK "daily|monthly|annual"
    text duration_unit "day|month|year"
    int duration_count
    int price_centavos
    int is_active
    int is_demo_price
  }
  payments {
    int id PK
    text reference UK "FGP-..."
    int member_user_id FK
    int plan_id FK
    text plan_name_snapshot
    text duration_unit_snapshot
    int amount_centavos
    text currency "PHP"
    text method "cash|gcash"
    text status "pending|paid|failed|expired|cancelled|refunded"
    text provider "xendit|mock|null"
    text provider_payment_request_id UK
    text receipt_number UK
    text paid_at
  }
  payment_events {
    int id PK
    text provider
    text provider_event_id "UNIQUE with provider"
    text event_type
    text processing_result
  }
  membership_periods {
    int id PK
    int member_user_id FK
    int payment_id UK,FK
    text starts_at "inclusive"
    text ends_at "exclusive"
  }
  attendance_visits {
    int id PK
    int member_user_id FK "one open visit (partial unique index)"
    text checked_in_at
    text check_in_method "qr|manual"
    int capacity_override
    text checked_out_at
    text check_out_method "qr|manual|correction"
    text correction_reason
  }
  notifications {
    int id PK
    int recipient_user_id FK "NULL = staff"
    text audience "user|staff"
    text dedupe_key UK
    text read_at
  }
  audit_logs {
    int id PK
    int actor_user_id FK
    text action
    text entity_type
    text details_json
  }
  gym_settings {
    int id PK "always 1"
    int capacity
    text capacity_policy "warn|block"
    int quiet_below_pct
    int busy_from_pct
    int stale_visit_hours
  }
  sessions {
    text sid PK
    text sess
    int expires_at
  }
```

Migrations: `001_initial_schema.sql` (all business tables), `002_auth_sessions.sql` (sessions, `must_change_password`, indexes). Forward-only; an existing database is backed up with `VACUUM INTO` before any change.

## Key flows

### GCash payment

```mermaid
sequenceDiagram
  actor Mem as Member
  participant App as FITGATE
  participant DB as SQLite
  participant X as Xendit
  Mem->>App: POST /member/payments/gcash (plan, CSRF)
  App->>DB: insert payment pending (snapshot amount)
  App->>X: POST /v3/payment_requests (GCASH, PAY)
  X-->>App: payment_request_id, REDIRECT_CUSTOMER url
  App-->>Mem: "Continue to GCash" page
  Mem->>X: approve in GCash
  X-->>Mem: redirect to /payments/:ref/return
  X->>App: webhook payment.capture (X-CALLBACK-TOKEN)
  App->>DB: store event (unique) · verify ref/amount/currency
  App->>DB: TX: paid + period (once) + receipt + notification + audit
  Mem->>App: return page polls → shows verified "Payment confirmed"
```

### Check-in

```mermaid
sequenceDiagram
  actor Staff
  participant App as FITGATE
  participant DB as SQLite
  Staff->>App: scan QR token (or type FG-000123)
  App->>DB: find member by token / code
  App->>App: account active? membership covers now? capacity?
  App->>DB: TX: insert open visit (unique: one open visit per member)
  App-->>Staff: name + initials + days left, or the exact refusal reason
```

## Hero (public site)

`public/js/hero.js` is an explicit state machine: `opening → transitioning → reveal → resetting → opening`, with a transition lock, Skip, timeout, error fallback, reduced-motion path and no-JS links. Media: three rendered clips in `public/videos` (made by `tools/hero-render/`); if absent, an SVG fallback scene runs the same states. See `docs/ASSET_MANIFEST.md`.
