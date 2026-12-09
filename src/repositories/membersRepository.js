import { getDb } from '../db/connection.js';
import { fold, memberCodeFrom, parseSearch } from '../utils/searchQuery.js';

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

const escapeLike = (text) => text.replace(/[%_\\]/g, (c) => `\\${c}`);

/**
 * fold() inside SQL: SQLite's LIKE ignores case only for A–Z and never ignores accents, so we
 * register the same JavaScript fold() used for the search text (once per connection).
 */
const withFold = new WeakSet();
function db() {
  const conn = getDb();
  if (!withFold.has(conn)) {
    conn.function('fold', { deterministic: true }, (v) => fold(v));
    withFold.add(conn);
  }
  return conn;
}

// Searchable forms of each column. Walk-ins without email have a hidden placeholder address,
// which must never match ("walk" should not find every walk-in). Phones are compared in the
// 09XXXXXXXXX form people see, not the stored +639XXXXXXXXX.
const NAME = 'fold(full_name)';
const EMAIL = "CASE WHEN email LIKE '%@no-login.invalid' THEN '' ELSE fold(email) END";
const CODE = 'lower(member_code)';
const PHONE = "CASE WHEN phone LIKE '+63%' THEN '0' || substr(phone, 4) ELSE IFNULL(phone, '') END";

/**
 * Directory search with filters and pagination.
 * Every word must match the name, email, member ID or phone (any order, any part).
 * Best matches first: exact member ID or phone, then exact name, then names that start with
 * the text, then names with a word that starts with it, then the rest, each by name.
 * status = active|expiring|expired|none|scheduled|all
 */
function search({ q = '', status = 'all', page = 1, pageSize = 20, now = new Date().toISOString(), soonUntil }) {
  const where = [];
  const params = { now };
  let rankParams = null;
  const parsed = parseSearch(q);
  if (parsed) {
    parsed.words.forEach((word, i) => {
      params[`w${i}`] = `%${escapeLike(word)}%`;
      const code = memberCodeFrom(word);
      if (code) params[`c${i}`] = code;
      where.push(`(${NAME} LIKE @w${i} ESCAPE '\\' OR ${EMAIL} LIKE @w${i} ESCAPE '\\'
                   OR ${CODE} LIKE @w${i} ESCAPE '\\' OR ${PHONE} LIKE @w${i} ESCAPE '\\'
                   ${code ? `OR member_code = @c${i}` : ''})`);
    });
    rankParams = {
      exactCode: parsed.exactCode,
      exactPhone: parsed.phone,
      phrase: parsed.phrase,
      phraseStart: `${escapeLike(parsed.phrase)}%`,
      wordStart: `% ${escapeLike(parsed.words[0])}%`,
    };
  }
  if (status === 'expiring') {
    params.soonUntil = soonUntil || now;
    where.push(`membership_state = 'active' AND access_until <= @soonUntil`);
  } else if (['active', 'expired', 'none', 'scheduled'].includes(status)) {
    params.status = status;
    where.push('membership_state = @status');
  }
  const filtered = `SELECT * FROM (${BASE_SELECT}) ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`;
  const rank = `CASE
      WHEN member_code = @exactCode OR ${PHONE} = @exactPhone THEN 0
      WHEN ${NAME} = @phrase THEN 1
      WHEN ${NAME} LIKE @phraseStart ESCAPE '\\' THEN 2
      WHEN (' ' || ${NAME}) LIKE @wordStart ESCAPE '\\' THEN 3
      ELSE 4 END`;
  const total = db().prepare(`SELECT COUNT(*) AS n FROM (${filtered})`).get(params).n;
  const rows = db()
    .prepare(`${filtered} ORDER BY ${rankParams ? `${rank}, ` : ''}full_name COLLATE NOCASE, id LIMIT @limit OFFSET @offset`)
    .all({ ...params, ...rankParams, limit: pageSize, offset: (page - 1) * pageSize });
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
