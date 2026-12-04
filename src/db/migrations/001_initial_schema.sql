-- FITGATE initial schema (covers Stages 1–4 so later stages add no destructive changes)
-- Conventions
--   * Timestamps are UTC ISO-8601 strings: 2026-12-02T01:23:45.678Z
--     Business boundaries (days, hours, expiry) are computed in Asia/Manila by src/utils/time.js.
--   * Money is INTEGER centavos. PHP 1,200.00 = 120000. Never REAL.
--   * Financial and attendance rows are never hard-deleted. Accounts are deactivated.

-- (foreign_keys is switched on per connection in src/db/connection.js)

-- ---------------------------------------------------------------- users
CREATE TABLE users (
  id               INTEGER PRIMARY KEY,
  role             TEXT    NOT NULL CHECK (role IN ('owner', 'staff', 'member')),
  email            TEXT    NOT NULL COLLATE NOCASE UNIQUE,
  password_hash    TEXT    NOT NULL,
  full_name        TEXT    NOT NULL CHECK (length(full_name) BETWEEN 2 AND 120),
  phone            TEXT,
  account_status   TEXT    NOT NULL DEFAULT 'active'
                           CHECK (account_status IN ('active', 'suspended', 'deactivated')),
  last_login_at    TEXT,
  created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_users_role_status ON users (role, account_status);

-- ---------------------------------------------------------------- member_profiles
-- member_code: human-readable ID typed at the desk (FG-000123)
-- qr_token:    opaque random token encoded in the QR; contains no personal data; rotatable
CREATE TABLE member_profiles (
  user_id                  INTEGER PRIMARY KEY REFERENCES users (id) ON DELETE RESTRICT,
  member_code              TEXT    NOT NULL UNIQUE,
  qr_token                 TEXT    NOT NULL UNIQUE,
  qr_token_rotated_at      TEXT,
  emergency_contact_name   TEXT,
  emergency_contact_phone  TEXT,
  photo_path               TEXT,
  registration_channel     TEXT    NOT NULL CHECK (registration_channel IN ('online', 'front_desk')),
  registered_by_user_id    INTEGER REFERENCES users (id) ON DELETE RESTRICT,
  created_at               TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- ---------------------------------------------------------------- membership_plans
CREATE TABLE membership_plans (
  id              INTEGER PRIMARY KEY,
  code            TEXT    NOT NULL UNIQUE CHECK (code IN ('daily', 'monthly', 'annual')),
  name            TEXT    NOT NULL,
  description     TEXT    NOT NULL DEFAULT '',
  duration_unit   TEXT    NOT NULL CHECK (duration_unit IN ('day', 'month', 'year')),
  duration_count  INTEGER NOT NULL CHECK (duration_count > 0),
  price_centavos  INTEGER NOT NULL CHECK (price_centavos >= 0),
  is_active       INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  is_demo_price   INTEGER NOT NULL DEFAULT 1 CHECK (is_demo_price IN (0, 1)),
  sort_order      INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- ---------------------------------------------------------------- payments
-- Plan name/duration/amount are snapshotted at creation and never change afterwards.
CREATE TABLE payments (
  id                           INTEGER PRIMARY KEY,
  reference                    TEXT    NOT NULL UNIQUE,          -- our reference, sent to Xendit
  member_user_id               INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  plan_id                      INTEGER NOT NULL REFERENCES membership_plans (id) ON DELETE RESTRICT,
  plan_code_snapshot           TEXT    NOT NULL,
  plan_name_snapshot           TEXT    NOT NULL,
  duration_unit_snapshot       TEXT    NOT NULL CHECK (duration_unit_snapshot IN ('day', 'month', 'year')),
  duration_count_snapshot      INTEGER NOT NULL CHECK (duration_count_snapshot > 0),
  amount_centavos              INTEGER NOT NULL CHECK (amount_centavos > 0),
  currency                     TEXT    NOT NULL DEFAULT 'PHP' CHECK (currency = 'PHP'),
  method                       TEXT    NOT NULL CHECK (method IN ('gcash', 'cash')),
  status                       TEXT    NOT NULL DEFAULT 'pending'
                                       CHECK (status IN ('pending', 'paid', 'failed', 'expired', 'cancelled', 'refunded')),
  provider                     TEXT    CHECK (provider IN ('xendit', 'mock')),
  provider_payment_request_id  TEXT    UNIQUE,
  provider_payment_id          TEXT,
  provider_checkout_url        TEXT,
  failure_reason               TEXT,
  recorded_by_user_id          INTEGER REFERENCES users (id) ON DELETE RESTRICT, -- staff for cash
  receipt_number               TEXT    UNIQUE,
  paid_at                      TEXT,
  created_at                   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at                   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (method = 'gcash' OR provider IS NULL),
  CHECK (status <> 'paid' OR paid_at IS NOT NULL)
);
CREATE INDEX idx_payments_member ON payments (member_user_id, created_at);
CREATE INDEX idx_payments_status_paid_at ON payments (status, paid_at);

-- ---------------------------------------------------------------- payment_events
-- Every provider callback is stored before processing; UNIQUE makes replays harmless.
CREATE TABLE payment_events (
  id                 INTEGER PRIMARY KEY,
  provider           TEXT    NOT NULL CHECK (provider IN ('xendit', 'mock')),
  provider_event_id  TEXT    NOT NULL,
  event_type         TEXT    NOT NULL,
  payment_reference  TEXT,
  payload_json       TEXT    NOT NULL,
  processing_result  TEXT    NOT NULL DEFAULT 'received'
                             CHECK (processing_result IN ('received', 'applied', 'ignored', 'rejected', 'error')),
  processing_note    TEXT,
  received_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  processed_at       TEXT,
  UNIQUE (provider, provider_event_id)
);
CREATE INDEX idx_payment_events_reference ON payment_events (payment_reference);

-- ---------------------------------------------------------------- membership_periods
-- One row per verified payment. payment_id UNIQUE = a payment can extend access exactly once.
-- starts_at inclusive, ends_at exclusive. "Expired" is computed (ends_at <= now), never stored.
CREATE TABLE membership_periods (
  id               INTEGER PRIMARY KEY,
  member_user_id   INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  plan_id          INTEGER NOT NULL REFERENCES membership_plans (id) ON DELETE RESTRICT,
  payment_id       INTEGER NOT NULL UNIQUE REFERENCES payments (id) ON DELETE RESTRICT,
  starts_at        TEXT    NOT NULL,
  ends_at          TEXT    NOT NULL,
  status           TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'voided')),
  created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (ends_at > starts_at)
);
CREATE INDEX idx_periods_member_ends ON membership_periods (member_user_id, ends_at);

-- ---------------------------------------------------------------- attendance_visits
CREATE TABLE attendance_visits (
  id                  INTEGER PRIMARY KEY,
  member_user_id      INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  checked_in_at       TEXT    NOT NULL,
  check_in_method     TEXT    NOT NULL CHECK (check_in_method IN ('qr', 'manual')),
  checked_in_by       INTEGER REFERENCES users (id) ON DELETE RESTRICT,
  capacity_override   INTEGER NOT NULL DEFAULT 0 CHECK (capacity_override IN (0, 1)),
  checked_out_at      TEXT,
  check_out_method    TEXT    CHECK (check_out_method IN ('qr', 'manual', 'correction')),
  checked_out_by      INTEGER REFERENCES users (id) ON DELETE RESTRICT,
  correction_reason   TEXT,
  created_at          TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (checked_out_at IS NULL OR checked_out_at >= checked_in_at),
  CHECK (check_out_method <> 'correction' OR correction_reason IS NOT NULL)
);
-- At most one open visit per member, enforced by the database (safe under concurrent scans).
CREATE UNIQUE INDEX uq_visits_one_open_per_member
  ON attendance_visits (member_user_id) WHERE checked_out_at IS NULL;
CREATE INDEX idx_visits_checked_in_at ON attendance_visits (checked_in_at);
CREATE INDEX idx_visits_member ON attendance_visits (member_user_id, checked_in_at);

-- ---------------------------------------------------------------- notifications
CREATE TABLE notifications (
  id                 INTEGER PRIMARY KEY,
  recipient_user_id  INTEGER REFERENCES users (id) ON DELETE RESTRICT,  -- NULL = all staff/owner
  audience           TEXT    NOT NULL CHECK (audience IN ('user', 'staff')),
  type               TEXT    NOT NULL,
  title              TEXT    NOT NULL,
  body               TEXT    NOT NULL DEFAULT '',
  link               TEXT,
  dedupe_key         TEXT    UNIQUE,  -- e.g. expiring-soon:user42:2026-12-09
  read_at            TEXT,
  created_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (audience = 'staff' OR recipient_user_id IS NOT NULL)
);
CREATE INDEX idx_notifications_recipient ON notifications (recipient_user_id, read_at);

-- ---------------------------------------------------------------- audit_logs
CREATE TABLE audit_logs (
  id              INTEGER PRIMARY KEY,
  actor_user_id   INTEGER REFERENCES users (id) ON DELETE RESTRICT,  -- NULL = system/provider
  action          TEXT    NOT NULL,          -- e.g. payment.cash.recorded
  entity_type     TEXT    NOT NULL,
  entity_id       TEXT,
  details_json    TEXT    NOT NULL DEFAULT '{}',
  created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_audit_created ON audit_logs (created_at);
CREATE INDEX idx_audit_entity ON audit_logs (entity_type, entity_id);

-- ---------------------------------------------------------------- gym_settings (single row)
CREATE TABLE gym_settings (
  id                   INTEGER PRIMARY KEY CHECK (id = 1),
  gym_name             TEXT    NOT NULL,
  tagline              TEXT    NOT NULL DEFAULT '',
  address              TEXT    NOT NULL DEFAULT '',
  contact_phone        TEXT    NOT NULL DEFAULT '',
  contact_email        TEXT    NOT NULL DEFAULT '',
  opens_at             TEXT    NOT NULL DEFAULT '06:00' CHECK (opens_at GLOB '[0-2][0-9]:[0-5][0-9]'),
  closes_at            TEXT    NOT NULL DEFAULT '22:00' CHECK (closes_at GLOB '[0-2][0-9]:[0-5][0-9]'),
  open_days            TEXT    NOT NULL DEFAULT 'Mon–Sun',
  capacity             INTEGER NOT NULL DEFAULT 40 CHECK (capacity > 0),
  quiet_below_pct      INTEGER NOT NULL DEFAULT 40 CHECK (quiet_below_pct BETWEEN 1 AND 99),
  busy_from_pct        INTEGER NOT NULL DEFAULT 75 CHECK (busy_from_pct BETWEEN 1 AND 100),
  capacity_policy      TEXT    NOT NULL DEFAULT 'warn' CHECK (capacity_policy IN ('warn', 'block')),
  stale_visit_hours    INTEGER NOT NULL DEFAULT 6 CHECK (stale_visit_hours BETWEEN 1 AND 24),
  show_public_crowd    INTEGER NOT NULL DEFAULT 1 CHECK (show_public_crowd IN (0, 1)),
  logo_path            TEXT,
  updated_by           INTEGER REFERENCES users (id) ON DELETE RESTRICT,
  updated_at           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (quiet_below_pct < busy_from_pct)
);
-- Session table is created by the session store in Stage 2 (same SQLite file).
