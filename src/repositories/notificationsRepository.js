import { getDb } from '../db/connection.js';

/** Insert unless the dedupe key already exists. Returns true when a row was created. */
function insertOnce({ recipientId = null, audience, type, title, body = '', link = null, dedupeKey }) {
  const { changes } = getDb()
    .prepare(
      `INSERT INTO notifications (recipient_user_id, audience, type, title, body, link, dedupe_key)
       VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (dedupe_key) DO NOTHING`,
    )
    .run(recipientId, audience, type, title, body, link, dedupeKey);
  return changes > 0;
}

function listForUser(userId, { unreadOnly = false, limit = 20 } = {}) {
  return getDb()
    .prepare(
      `SELECT id, type, title, body, link, read_at, created_at FROM notifications
       WHERE audience = 'user' AND recipient_user_id = ? ${unreadOnly ? 'AND read_at IS NULL' : ''}
       ORDER BY created_at DESC, id DESC LIMIT ?`,
    )
    .all(userId, limit);
}

function listForStaff({ limit = 20 } = {}) {
  return getDb()
    .prepare(
      `SELECT id, type, title, body, link, read_at, created_at FROM notifications
       WHERE audience = 'staff' ORDER BY created_at DESC, id DESC LIMIT ?`,
    )
    .all(limit);
}

function markAllRead(userId) {
  getDb()
    .prepare(
      `UPDATE notifications SET read_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE audience = 'user' AND recipient_user_id = ? AND read_at IS NULL`,
    )
    .run(userId);
}

export { insertOnce, listForUser, listForStaff, markAllRead };
