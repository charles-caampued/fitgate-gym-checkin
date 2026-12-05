import { getDb } from '../db/connection.js';

function findById(id) {
  return getDb().prepare('SELECT * FROM payments WHERE id = ?').get(id) || null;
}

function listForMember(memberId, limit = 50) {
  return getDb()
    .prepare(
      `SELECT id, reference, plan_name_snapshot, amount_centavos, method, status, paid_at, created_at, receipt_number
       FROM payments WHERE member_user_id = ? ORDER BY COALESCE(paid_at, created_at) DESC, id DESC LIMIT ?`,
    )
    .all(memberId, limit);
}

/** Insert a payment with an immutable plan snapshot. Stage 3 builds cash/GCash flows on this. */
function insert({ reference, memberId, plan, method, status, recordedBy = null, paidAt = null, provider = null }) {
  const { lastInsertRowid } = getDb()
    .prepare(
      `INSERT INTO payments (reference, member_user_id, plan_id, plan_code_snapshot, plan_name_snapshot,
         duration_unit_snapshot, duration_count_snapshot, amount_centavos, method, status, provider,
         recorded_by_user_id, paid_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      reference,
      memberId,
      plan.id,
      plan.code,
      plan.name,
      plan.duration_unit,
      plan.duration_count,
      plan.price_centavos,
      method,
      status,
      provider,
      recordedBy,
      paidAt,
    );
  return Number(lastInsertRowid);
}

export { findById, listForMember, insert };

function findByReference(reference) {
  return getDb().prepare('SELECT * FROM payments WHERE reference = ?').get(reference) || null;
}

function findByProviderRequestId(id) {
  return getDb().prepare('SELECT * FROM payments WHERE provider_payment_request_id = ?').get(id) || null;
}

function setProviderRequest(id, { providerRequestId, checkoutUrl }) {
  getDb()
    .prepare(
      `UPDATE payments SET provider_payment_request_id = ?, provider_checkout_url = ?,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`,
    )
    .run(providerRequestId, checkoutUrl, id);
}

function markPaid(id, { paidAt, providerPaymentId = null, receiptNumber }) {
  getDb()
    .prepare(
      `UPDATE payments SET status = 'paid', paid_at = ?, provider_payment_id = COALESCE(?, provider_payment_id),
         receipt_number = ?, failure_reason = NULL, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ? AND status <> 'paid'`,
    )
    .run(paidAt, providerPaymentId, receiptNumber, id);
}

/** Move a non-paid payment to failed/expired/cancelled. A paid payment is never downgraded. */
function markUnsuccessful(id, status, reason = null) {
  return getDb()
    .prepare(
      `UPDATE payments SET status = ?, failure_reason = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ? AND status = 'pending'`,
    )
    .run(status, reason, id).changes;
}

function pendingOlderThan(iso) {
  return getDb().prepare("SELECT * FROM payments WHERE status = 'pending' AND created_at < ?").all(iso);
}

function recentPendingFor(memberId, planId, sinceIso) {
  return (
    getDb()
      .prepare(
        `SELECT * FROM payments WHERE member_user_id = ? AND plan_id = ? AND method = 'gcash' AND status = 'pending'
           AND provider_checkout_url IS NOT NULL AND created_at >= ? ORDER BY created_at DESC LIMIT 1`,
      )
      .get(memberId, planId, sinceIso) || null
  );
}

/** Owner list with filters. */
function list({ status = 'all', method = 'all', from = null, to = null, limit = 50, offset = 0 } = {}) {
  const where = [];
  const p = {};
  if (status !== 'all') {
    where.push('p.status = @status');
    p.status = status;
  }
  if (method !== 'all') {
    where.push('p.method = @method');
    p.method = method;
  }
  if (from) {
    where.push('COALESCE(p.paid_at, p.created_at) >= @from');
    p.from = from;
  }
  if (to) {
    where.push('COALESCE(p.paid_at, p.created_at) < @to');
    p.to = to;
  }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = getDb()
    .prepare(
      `SELECT p.id, p.reference, p.plan_name_snapshot, p.amount_centavos, p.method, p.status, p.paid_at, p.created_at,
              p.receipt_number, p.failure_reason, u.full_name AS member_name, u.id AS member_id, m.member_code,
              r.full_name AS recorded_by_name
       FROM payments p JOIN users u ON u.id = p.member_user_id
       LEFT JOIN member_profiles m ON m.user_id = u.id
       LEFT JOIN users r ON r.id = p.recorded_by_user_id
       ${w} ORDER BY COALESCE(p.paid_at, p.created_at) DESC, p.id DESC LIMIT @limit OFFSET @offset`,
    )
    .all({ ...p, limit, offset });
  const totals = getDb()
    .prepare(
      `SELECT COUNT(*) AS n, COALESCE(SUM(CASE WHEN p.status = 'paid' THEN p.amount_centavos END), 0) AS paid_total
       FROM payments p ${w}`,
    )
    .get(p);
  return { rows, total: totals.n, paidTotal: totals.paid_total };
}

function insertEvent({ provider, providerEventId, eventType, reference, payload }) {
  const r = getDb()
    .prepare(
      `INSERT INTO payment_events (provider, provider_event_id, event_type, payment_reference, payload_json)
       VALUES (?, ?, ?, ?, ?) ON CONFLICT (provider, provider_event_id) DO NOTHING`,
    )
    .run(provider, providerEventId, eventType, reference, JSON.stringify(payload));
  return r.changes > 0 ? Number(r.lastInsertRowid) : null;
}

function finishEvent(id, result, note = null) {
  getDb()
    .prepare(
      `UPDATE payment_events SET processing_result = ?, processing_note = ?,
         processed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`,
    )
    .run(result, note, id);
}

function deleteEvent(id) {
  getDb().prepare('DELETE FROM payment_events WHERE id = ?').run(id);
}

export { deleteEvent, findByReference, findByProviderRequestId, setProviderRequest, markPaid, markUnsuccessful, pendingOlderThan, recentPendingFor, list, insertEvent, finishEvent };
