/**
 * Reporting queries. Timestamps are stored in UTC; '+8 hours' converts to the
 * Manila wall clock (the Philippines has no daylight saving time), so hours and
 * dates are grouped the way the gym experiences them.
 * Ranges are half-open: [fromIso, toIso).
 */
import { getDb } from '../db/connection.js';

const MNL = "'+8 hours'";

/** Check-ins per Manila hour of day (entries, not occupancy). Always 24 rows. */
function checkInsByHour(fromIso, toIso) {
  const rows = getDb()
    .prepare(
      `SELECT CAST(strftime('%H', checked_in_at, ${MNL}) AS INTEGER) AS hour, COUNT(*) AS visits
       FROM attendance_visits WHERE checked_in_at >= ? AND checked_in_at < ? GROUP BY hour`,
    )
    .all(fromIso, toIso);
  const byHour = new Map(rows.map((r) => [r.hour, r.visits]));
  return Array.from({ length: 24 }, (_, hour) => ({ hour, visits: byHour.get(hour) || 0 }));
}

/** Visits and unique visitors per Manila date. */
function checkInsByDay(fromIso, toIso) {
  return getDb()
    .prepare(
      `SELECT date(checked_in_at, ${MNL}) AS day, COUNT(*) AS visits, COUNT(DISTINCT member_user_id) AS visitors
       FROM attendance_visits WHERE checked_in_at >= ? AND checked_in_at < ? GROUP BY day ORDER BY day`,
    )
    .all(fromIso, toIso);
}

function attendanceTotals(fromIso, toIso) {
  return getDb()
    .prepare(
      `SELECT COUNT(*) AS visits, COUNT(DISTINCT member_user_id) AS visitors,
              ROUND(AVG(CASE WHEN checked_out_at IS NOT NULL AND check_out_method <> 'correction'
                THEN (julianday(checked_out_at) - julianday(checked_in_at)) * 1440 END)) AS avg_minutes
       FROM attendance_visits WHERE checked_in_at >= ? AND checked_in_at < ?`,
    )
    .get(fromIso, toIso);
}

function frequentVisitors(fromIso, toIso, limit = 10) {
  return getDb()
    .prepare(
      `SELECT u.id, u.full_name, m.member_code, COUNT(*) AS visits
       FROM attendance_visits v JOIN users u ON u.id = v.member_user_id JOIN member_profiles m ON m.user_id = u.id
       WHERE v.checked_in_at >= ? AND v.checked_in_at < ?
       GROUP BY u.id ORDER BY visits DESC, u.full_name LIMIT ?`,
    )
    .all(fromIso, toIso, limit);
}

/** Completed revenue per Manila date and method (paid payments only, by paid_at). */
function revenueByDay(fromIso, toIso) {
  return getDb()
    .prepare(
      `SELECT date(paid_at, ${MNL}) AS day,
              SUM(CASE WHEN method = 'cash' THEN amount_centavos ELSE 0 END) AS cash,
              SUM(CASE WHEN method = 'gcash' THEN amount_centavos ELSE 0 END) AS gcash
       FROM payments WHERE status = 'paid' AND paid_at >= ? AND paid_at < ? GROUP BY day ORDER BY day`,
    )
    .all(fromIso, toIso);
}

/** Completed vs not-completed, kept apart so pending money is never counted as revenue. */
function paymentTotals(fromIso, toIso) {
  return getDb()
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN status = 'paid' AND paid_at >= @f AND paid_at < @t THEN amount_centavos END), 0) AS paid_centavos,
         COUNT(CASE WHEN status = 'paid' AND paid_at >= @f AND paid_at < @t THEN 1 END) AS paid_count,
         COALESCE(SUM(CASE WHEN status = 'paid' AND method = 'cash' AND paid_at >= @f AND paid_at < @t THEN amount_centavos END), 0) AS cash_centavos,
         COALESCE(SUM(CASE WHEN status = 'paid' AND method = 'gcash' AND paid_at >= @f AND paid_at < @t THEN amount_centavos END), 0) AS gcash_centavos,
         COUNT(CASE WHEN status = 'pending' AND created_at >= @f AND created_at < @t THEN 1 END) AS pending_count,
         COUNT(CASE WHEN status IN ('failed', 'expired', 'cancelled') AND created_at >= @f AND created_at < @t THEN 1 END) AS unsuccessful_count
       FROM payments`,
    )
    .get({ f: fromIso, t: toIso });
}

/** Active membership periods that overlap the range, for members only. */
function membershipPeriodsInRange(fromIso, toIso) {
  return getDb()
    .prepare(
      `SELECT mp.member_user_id AS memberId, u.full_name AS memberName, m.member_code AS memberCode,
              mp.starts_at AS startsAt, mp.ends_at AS endsAt
       FROM membership_periods mp JOIN users u ON u.id = mp.member_user_id JOIN member_profiles m ON m.user_id = u.id
       WHERE u.role = 'member' AND mp.status = 'active' AND mp.starts_at < ? AND mp.ends_at > ?`,
    )
    .all(toIso, fromIso);
}

/** Distinct Manila check-in days per member in the range. */
function visitDaysInRange(fromIso, toIso) {
  return getDb()
    .prepare(
      `SELECT DISTINCT member_user_id AS memberId, date(checked_in_at, ${MNL}) AS day
       FROM attendance_visits WHERE checked_in_at >= ? AND checked_in_at < ?`,
    )
    .all(fromIso, toIso);
}

/* ---- exports ---- */

function exportMembers(nowIso) {
  return getDb()
    .prepare(
      `SELECT m.member_code, u.full_name, u.email, u.phone, u.account_status, m.registration_channel, u.created_at,
         (SELECT MAX(ends_at) FROM membership_periods mp WHERE mp.member_user_id = u.id AND mp.status = 'active') AS access_until,
         EXISTS (SELECT 1 FROM membership_periods mp WHERE mp.member_user_id = u.id AND mp.status = 'active'
                 AND mp.starts_at <= @now AND mp.ends_at > @now) AS is_active
       FROM users u JOIN member_profiles m ON m.user_id = u.id WHERE u.role = 'member' ORDER BY m.member_code`,
    )
    .all({ now: nowIso });
}

function exportAttendance(fromIso, toIso) {
  return getDb()
    .prepare(
      `SELECT v.id, m.member_code, u.full_name, v.checked_in_at, v.checked_out_at, v.check_in_method, v.check_out_method,
              v.capacity_override, v.correction_reason
       FROM attendance_visits v JOIN users u ON u.id = v.member_user_id JOIN member_profiles m ON m.user_id = u.id
       WHERE v.checked_in_at >= ? AND v.checked_in_at < ? ORDER BY v.checked_in_at`,
    )
    .all(fromIso, toIso);
}

function exportPayments(fromIso, toIso) {
  return getDb()
    .prepare(
      `SELECT p.reference, p.receipt_number, m.member_code, u.full_name, p.plan_name_snapshot, p.amount_centavos,
              p.currency, p.method, p.status, p.created_at, p.paid_at
       FROM payments p JOIN users u ON u.id = p.member_user_id JOIN member_profiles m ON m.user_id = u.id
       WHERE COALESCE(p.paid_at, p.created_at) >= ? AND COALESCE(p.paid_at, p.created_at) < ?
       ORDER BY COALESCE(p.paid_at, p.created_at)`,
    )
    .all(fromIso, toIso);
}

export { checkInsByHour, checkInsByDay, attendanceTotals, frequentVisitors, membershipPeriodsInRange, visitDaysInRange, revenueByDay, paymentTotals, exportMembers, exportAttendance, exportPayments };
