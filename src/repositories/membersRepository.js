import { getDb } from '../db/connection.js';

/**
 * Membership state is computed in SQL from membership_periods at query time:
 *   active    : a period covers `now`
 *   scheduled : only future periods (paid, not started yet)
 *   expired   : had periods, none current or future
 *   none      : never paid
 */
const STATE_SQL = `
  CASE
    WHEN EXISTS (SELECT 1 FROM membership_periods mp WHERE mp.member_user_id = u.id AND mp.status = 'active'
                 AND mp.starts_at <= @now AND mp.ends_at > @now) THEN 'active'
    WHEN EXISTS (SELECT 1 FROM membership_periods mp WHERE mp.member_user_id = u.id AND mp.status = 'active'
                 AND mp.starts_at > @now) THEN 'scheduled'
    WHEN EXISTS (SELECT 1 FROM membership_periods mp WHERE mp.member_user_id = u.id AND mp.status = 'active') THEN 'expired'
    ELSE 'none'
  END`;

const ACCESS_UNTIL_SQL = `(SELECT MAX(mp.ends_at) FROM membership_periods mp
  WHERE mp.member_user_id = u.id AND mp.status = 'active')`;

const BASE_SELECT = `
  SELECT u.id, u.email, u.full_name, u.phone, u.account_status, u.created_at, u.last_login_at,
         (u.password_hash <> '!') AS has_online_access,
         m.member_code, m.registration_channel, m.registered_by_user_id, m.emergency_contact_name,
         m.emergency_contact_phone,
         ${STATE_SQL} AS membership_state,
         ${ACCESS_UNTIL_SQL} AS access_until
  FROM users u
  JOIN member_profiles m ON m.user_id = u.id
  WHERE u.role = 'member'`;

function insertProfile({ userId, memberCode, qrToken, channel, registeredBy = null }) {
  getDb()
    .prepare(
      `INSERT INTO member_profiles (user_id, member_code, qr_token, registration_channel, registered_by_user_id)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(userId, memberCode, qrToken, channel, registeredBy);
}

function findById(userId, now = new Date().toISOString()) {
  return getDb().prepare(`${BASE_SELECT} AND u.id = @id`).get({ id: userId, now }) || null;
}

function findByCode(code, now = new Date().toISOString()) {
  return getDb().prepare(`${BASE_SELECT} AND m.member_code = @code`).get({ code, now }) || null;
}

/** Unclaimed front-desk member (no online password yet) for the claim-your-account flow. */
function findUnclaimedByEmail(email) {
  return (
    getDb()
      .prepare(
        `SELECT u.id, u.email, m.member_code FROM users u JOIN member_profiles m ON m.user_id = u.id
         WHERE u.role = 'member' AND u.email = ? AND u.password_hash = '!'`,
      )
      .get(email) || null
  );
}

/**
 * Directory search with filters and pagination.
 * q matches name, email, member code or phone. status = active|expiring|expired|none|scheduled|all
 */
function search({ q = '', status = 'all', page = 1, pageSize = 20, now = new Date().toISOString(), soonUntil }) {
  const where = [];
  const params = { now };
  if (q) {
    params.q = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    where.push(`(full_name LIKE @q ESCAPE '\\' OR email LIKE @q ESCAPE '\\' OR member_code LIKE @q ESCAPE '\\'
                 OR IFNULL(phone, '') LIKE @q ESCAPE '\\')`);
  }
  if (status === 'expiring') {
    params.soonUntil = soonUntil || now;
    where.push(`membership_state = 'active' AND access_until <= @soonUntil`);
  } else if (['active', 'expired', 'none', 'scheduled'].includes(status)) {
    params.status = status;
    where.push('membership_state = @status');
  }
  const filtered = `SELECT * FROM (${BASE_SELECT}) ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`;
  const total = getDb().prepare(`SELECT COUNT(*) AS n FROM (${filtered})`).get(params).n;
  const rows = getDb()
    .prepare(`${filtered} ORDER BY full_name COLLATE NOCASE, id LIMIT @limit OFFSET @offset`)
    .all({ ...params, limit: pageSize, offset: (page - 1) * pageSize });
  return { rows, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) };
}

function counts(now = new Date().toISOString(), soonUntil = now) {
  return getDb()
    .prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(membership_state = 'active') AS active,
         SUM(membership_state = 'expired') AS expired,
         SUM(membership_state = 'none') AS never_paid,
         SUM(membership_state = 'scheduled') AS scheduled,
         SUM(membership_state = 'active' AND access_until <= @soonUntil) AS expiring_soon
       FROM (${BASE_SELECT} AND u.account_status <> 'deactivated')`,
    )
    .get({ now, soonUntil });
}

function recentRegistrations(limit = 8, now = new Date().toISOString()) {
  return getDb().prepare(`${BASE_SELECT} ORDER BY u.created_at DESC, u.id DESC LIMIT @limit`).all({ limit, now });
}

export { insertProfile, findById, findByCode, findUnclaimedByEmail, search, counts, recentRegistrations };
