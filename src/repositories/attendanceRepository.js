import { getDb } from '../db/connection.js';

/** Live occupancy = visits with no check-out yet. */
function countOpenVisits() {
  return getDb().prepare('SELECT COUNT(*) AS n FROM attendance_visits WHERE checked_out_at IS NULL').get().n;
}

function findOpenVisit(memberId) {
  return getDb().prepare('SELECT * FROM attendance_visits WHERE member_user_id = ? AND checked_out_at IS NULL').get(memberId) || null;
}

function findById(id) {
  return getDb().prepare('SELECT * FROM attendance_visits WHERE id = ?').get(id) || null;
}

function insertCheckIn({ memberId, at, method, staffId, capacityOverride }) {
  const { lastInsertRowid } = getDb()
    .prepare(
      `INSERT INTO attendance_visits (member_user_id, checked_in_at, check_in_method, checked_in_by, capacity_override)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(memberId, at, method, staffId, capacityOverride ? 1 : 0);
  return Number(lastInsertRowid);
}

function close(id, { at, method, staffId, reason = null }) {
  return getDb()
    .prepare(
      `UPDATE attendance_visits SET checked_out_at = ?, check_out_method = ?, checked_out_by = ?, correction_reason = ?
       WHERE id = ? AND checked_out_at IS NULL`,
    )
    .run(at, method, staffId, reason, id).changes;
}

/** Everyone inside now, oldest first, with how long they have been in. */
function listOpen() {
  return getDb()
    .prepare(
      `SELECT v.id, v.member_user_id AS member_id, v.checked_in_at, v.check_in_method, v.capacity_override,
              u.full_name, m.member_code
       FROM attendance_visits v JOIN users u ON u.id = v.member_user_id
       JOIN member_profiles m ON m.user_id = u.id
       WHERE v.checked_out_at IS NULL ORDER BY v.checked_in_at`,
    )
    .all();
}

function listForMember(memberId, limit = 30) {
  return getDb()
    .prepare(
      `SELECT id, checked_in_at, checked_out_at, check_in_method, check_out_method, correction_reason
       FROM attendance_visits WHERE member_user_id = ? ORDER BY checked_in_at DESC LIMIT ?`,
    )
    .all(memberId, limit);
}

function recent(limit = 15) {
  return getDb()
    .prepare(
      `SELECT v.id, v.checked_in_at, v.checked_out_at, v.check_out_method, u.full_name, m.member_code, u.id AS member_id
       FROM attendance_visits v JOIN users u ON u.id = v.member_user_id JOIN member_profiles m ON m.user_id = u.id
       ORDER BY COALESCE(v.checked_out_at, v.checked_in_at) DESC LIMIT ?`,
    )
    .all(limit);
}

export { countOpenVisits, findOpenVisit, findById, insertCheckIn, close, listOpen, listForMember, recent };
