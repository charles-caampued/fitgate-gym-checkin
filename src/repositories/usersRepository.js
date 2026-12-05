import { getDb } from '../db/connection.js';

// Never select password_hash unless the caller needs to verify a password.
const PUBLIC_COLUMNS = `id, role, email, full_name, phone, account_status, must_change_password,
  last_login_at, created_at, updated_at`;

function findById(id) {
  return getDb().prepare(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = ?`).get(id) || null;
}

function findAuthByEmail(email) {
  return getDb().prepare(`SELECT ${PUBLIC_COLUMNS}, password_hash FROM users WHERE email = ?`).get(email) || null;
}

function findAuthById(id) {
  return getDb().prepare(`SELECT ${PUBLIC_COLUMNS}, password_hash FROM users WHERE id = ?`).get(id) || null;
}

function emailExists(email) {
  return Boolean(getDb().prepare('SELECT 1 FROM users WHERE email = ?').get(email));
}

function insert({ role, email, passwordHash, fullName, phone = null, mustChangePassword = 0 }) {
  const { lastInsertRowid } = getDb()
    .prepare(
      `INSERT INTO users (role, email, password_hash, full_name, phone, must_change_password)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(role, email, passwordHash, fullName, phone, mustChangePassword ? 1 : 0);
  return Number(lastInsertRowid);
}

function updatePassword(id, passwordHash, { mustChangePassword = 0 } = {}) {
  getDb()
    .prepare(
      `UPDATE users SET password_hash = ?, must_change_password = ?,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`,
    )
    .run(passwordHash, mustChangePassword ? 1 : 0, id);
}

function updateProfile(id, { fullName, phone }) {
  getDb()
    .prepare(
      `UPDATE users SET full_name = ?, phone = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`,
    )
    .run(fullName, phone, id);
}

function setStatus(id, status) {
  getDb()
    .prepare(
      `UPDATE users SET account_status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`,
    )
    .run(status, id);
}

function touchLogin(id) {
  getDb().prepare(`UPDATE users SET last_login_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`).run(id);
}

function listByRole(roles) {
  const marks = roles.map(() => '?').join(', ');
  return getDb()
    .prepare(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE role IN (${marks}) ORDER BY role, full_name COLLATE NOCASE`)
    .all(...roles);
}

function countByRole(role) {
  return getDb().prepare("SELECT COUNT(*) AS n FROM users WHERE role = ? AND account_status <> 'deactivated'").get(role).n;
}

export { findById, findAuthByEmail, findAuthById, emailExists, insert, updatePassword, updateProfile, setStatus, touchLogin, listByRole, countByRole };
