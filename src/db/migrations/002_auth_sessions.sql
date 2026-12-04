-- Stage 2: sessions and account housekeeping (additive only)

-- express-session store (src/db/sessionStore.js)
CREATE TABLE sessions (
  sid         TEXT PRIMARY KEY,
  sess        TEXT    NOT NULL,              -- JSON
  expires_at  INTEGER NOT NULL               -- epoch milliseconds
);
CREATE INDEX idx_sessions_expires ON sessions (expires_at);

-- Staff accounts created by the owner start with a temporary password that must be changed.
ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0
  CHECK (must_change_password IN (0, 1));

-- Front-desk members without online access have password_hash = '!' (can never match).
-- They can claim online access later with their email + member ID.

-- Directory search
CREATE INDEX idx_users_full_name ON users (full_name COLLATE NOCASE);
CREATE INDEX idx_member_profiles_created ON member_profiles (created_at);
