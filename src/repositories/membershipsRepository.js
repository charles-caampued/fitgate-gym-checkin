import { getDb } from '../db/connection.js';

function listForMember(memberId) {
  return getDb()
    .prepare(
      `SELECT mp.id, mp.starts_at, mp.ends_at, mp.status, mp.payment_id, p.name AS plan_name, p.code AS plan_code,
              pay.method AS payment_method, pay.amount_centavos
       FROM membership_periods mp
       JOIN membership_plans p ON p.id = mp.plan_id
       JOIN payments pay ON pay.id = mp.payment_id
       WHERE mp.member_user_id = ?
       ORDER BY mp.starts_at DESC`,
    )
    .all(memberId);
}

function latestEnd(memberId) {
  const row = getDb()
    .prepare("SELECT MAX(ends_at) AS ends_at FROM membership_periods WHERE member_user_id = ? AND status = 'active'")
    .get(memberId);
  return row && row.ends_at ? row.ends_at : null;
}

function findByPayment(paymentId) {
  return getDb().prepare('SELECT * FROM membership_periods WHERE payment_id = ?').get(paymentId) || null;
}

function insert({ memberId, planId, paymentId, startsAt, endsAt }) {
  const { lastInsertRowid } = getDb()
    .prepare(
      `INSERT INTO membership_periods (member_user_id, plan_id, payment_id, starts_at, ends_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(memberId, planId, paymentId, startsAt, endsAt);
  return Number(lastInsertRowid);
}

/** Members whose access ends in [from, to). Used by expiry alerts. */
function accessEndingBetween(fromIso, toIso) {
  return getDb()
    .prepare(
      `SELECT u.id AS member_id, u.full_name, t.access_until
       FROM (SELECT member_user_id, MAX(ends_at) AS access_until FROM membership_periods
             WHERE status = 'active' GROUP BY member_user_id) t
       JOIN users u ON u.id = t.member_user_id
       WHERE u.account_status = 'active' AND t.access_until >= ? AND t.access_until < ?`,
    )
    .all(fromIso, toIso);
}

export { listForMember, latestEnd, findByPayment, insert, accessEndingBetween };
