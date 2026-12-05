/**
 * Payments: cash at the desk and GCash online (Xendit Payments API v3).
 *
 * Rules (docs/PAYMENTS.md):
 *  - Amount, currency and plan are snapshotted on our side when the payment row is
 *    created. Prices or roles sent by the browser are never trusted.
 *  - Only a VERIFIED success grants access: cash recorded by staff, an authenticated
 *    webhook, or an authenticated status check against Xendit. A browser redirect
 *    to the "success" page proves nothing.
 *  - Activation runs in one SQLite transaction: payment -> paid, membership period
 *    (exactly once), receipt number, notification, audit entry.
 *  - Events are stored before processing and deduplicated; a paid payment is never
 *    downgraded by a late or duplicate "failed/expired" event.
 *  - Refunds are not supported in this academic build.
 */
import crypto from 'node:crypto';
import config from '../config/index.js';
import { getDb } from '../db/connection.js';
import * as paymentsRepository from '../repositories/paymentsRepository.js';
import * as plansRepository from '../repositories/plansRepository.js';
import * as usersRepository from '../repositories/usersRepository.js';
import * as notificationsRepository from '../repositories/notificationsRepository.js';
import * as membershipService from './membershipService.js';
import audit from './auditService.js';
import events from './events.js';
import { getProvider } from './payments/provider.js';
import { formatPeso, centavosToMajorUnits } from '../utils/money.js';
import { formatManilaDateTime } from '../utils/time.js';
import { HttpError, badRequest, notFound, forbidden } from '../utils/errors.js';

const GCASH_MIN_CENTAVOS = 100; // ₱1 (Xendit GCash minimum)
const GCASH_MAX_CENTAVOS = 10_000_000; // ₱100,000 (Xendit GCash maximum)

function newReference() {
  const d = new Date();
  const ymd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  return `FGP-${ymd}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function receiptNumberFor(payment, paidAtIso) {
  return `FG-R-${paidAtIso.slice(0, 4)}-${String(payment.id).padStart(6, '0')}`;
}

function activeMember(memberId) {
  const user = usersRepository.findById(memberId);
  if (!user || user.role !== 'member') throw notFound('No member with that ID.');
  if (user.account_status !== 'active') {
    throw new HttpError(409, 'This member account is not active. Reactivate it before taking payment.', { code: 'account_inactive' });
  }
  return user;
}

function sellablePlan(planCode) {
  const plan = plansRepository.findByCode(String(planCode || ''));
  if (!plan) throw badRequest('Choose a plan.', { plan: 'Choose a plan.' });
  if (!plan.is_active) throw badRequest('That plan is not on sale.', { plan: 'That plan is not on sale.' });
  return plan;
}

/**
 * The single place where a payment becomes "paid" and access is granted.
 * Call inside a transaction. Idempotent: an already-paid payment returns early.
 */
function settle(payment, { paidAt, providerPaymentId = null, actorId = null, via }) {
  const fresh = paymentsRepository.findById(payment.id);
  if (fresh.status === 'paid') return { alreadyPaid: true, payment: fresh };
  const receiptNumber = receiptNumberFor(fresh, paidAt);
  paymentsRepository.markPaid(fresh.id, { paidAt, providerPaymentId, receiptNumber });
  const { period, queued } = membershipService.applyPaidPayment(fresh.id);
  notificationsRepository.insertOnce({
    recipientId: fresh.member_user_id,
    audience: 'user',
    type: 'payment_confirmed',
    title: `Payment received: ${formatPeso(fresh.amount_centavos)}`,
    body: `${fresh.plan_name_snapshot} ${queued ? 'starts' : 'is active'} ${queued ? formatManilaDateTime(period.starts_at) : 'now'} and runs until ${formatManilaDateTime(period.ends_at)}. Receipt ${receiptNumber}.`,
    link: `/payments/${fresh.id}/receipt`,
    dedupeKey: `payment_confirmed:${fresh.id}`,
  });
  audit.record(actorId, `payment.${fresh.method}.paid`, 'payment', fresh.id, {
    via,
    amount_centavos: fresh.amount_centavos,
    receipt: receiptNumber,
  });
  events.emit('payment:settled', { paymentId: fresh.id, reference: fresh.reference, method: fresh.method, amountCentavos: fresh.amount_centavos, via });
  return { alreadyPaid: false, payment: paymentsRepository.findById(fresh.id), period };
}

/* ------------------------------------------------------------------ cash */

/** Staff record a cash payment: paid, activated, receipted and audited in one transaction. */
function recordCash({ memberId, planCode }, staffUser) {
  if (!['staff', 'owner'].includes(staffUser.role)) throw forbidden();
  activeMember(memberId);
  const plan = sellablePlan(planCode);
  return getDb().transaction(() => {
    const now = new Date().toISOString();
    const id = paymentsRepository.insert({
      reference: newReference(),
      memberId,
      plan,
      method: 'cash',
      status: 'pending',
      recordedBy: staffUser.id,
    });
    const result = settle(paymentsRepository.findById(id), { paidAt: now, actorId: staffUser.id, via: 'desk' });
    return result.payment;
  })();
}

/* ------------------------------------------------------------------ GCash */

/**
 * Start a GCash payment. Members pay for themselves; staff can start one for a member.
 * Returns the payment row; the caller sends the customer to provider_checkout_url.
 */
async function startGcash({ memberId, planCode }, actor) {
  const provider = getProvider();
  if (!provider) throw new HttpError(503, 'GCash payments are switched off right now. Pay at the front desk.', { code: 'gcash_unavailable' });
  if (actor.role === 'member' && actor.id !== memberId) throw forbidden();
  activeMember(memberId);
  const plan = sellablePlan(planCode);
  if (plan.price_centavos < GCASH_MIN_CENTAVOS || plan.price_centavos > GCASH_MAX_CENTAVOS) {
    throw badRequest('GCash accepts ₱1 to ₱100,000 per payment. Pay this plan at the front desk.');
  }

  // Double-click / refresh protection: reuse a checkout started in the last 10 minutes.
  const recent = paymentsRepository.recentPendingFor(memberId, plan.id, new Date(Date.now() - 10 * 60 * 1000).toISOString());
  if (recent) return recent;

  const reference = newReference();
  const id = getDb().transaction(() => {
    const newId = paymentsRepository.insert({
      reference,
      memberId,
      plan,
      method: 'gcash',
      status: 'pending',
      provider: provider.name,
      recordedBy: actor.role === 'member' ? null : actor.id,
    });
    audit.record(actor.id, 'payment.gcash.started', 'payment', newId, { amount_centavos: plan.price_centavos, provider: provider.name });
    return newId;
  })();

  const base = config.appBaseUrl.replace(/\/$/, '');
  try {
    const created = await provider.createGcashPayment({
      reference,
      amountCentavos: plan.price_centavos,
      description: `${plan.name} membership`,
      successUrl: `${base}/payments/${reference}/return?result=success`,
      failureUrl: `${base}/payments/${reference}/return?result=failure`,
      metadata: { payment_id: String(id) }, // no personal data sent to the provider beyond what it needs
    });
    paymentsRepository.setProviderRequest(id, created);
  } catch (err) {
    getDb().transaction(() => {
      paymentsRepository.markUnsuccessful(id, 'failed', `provider_error:${err.providerCode || err.message}`.slice(0, 200));
      audit.record(actor.id, 'payment.gcash.provider_error', 'payment', id, { code: err.providerCode || null, status: err.providerStatus || null });
    })();
    throw new HttpError(502, 'GCash is not responding right now. Try again in a minute or pay at the front desk.', { code: 'provider_unavailable' });
  }
  return paymentsRepository.findById(id);
}

/* ------------------------------------------------------------------ provider events */

/**
 * Apply one provider event. Shared by the Xendit webhook, the status check and
 * the local simulator. Returns { result: applied|ignored|rejected, note }.
 *
 * event = { provider, eventId, type, reference, providerRequestId, providerPaymentId,
 *           status: paid|failed|expired|cancelled|pending, amountMajor, currency, occurredAt, raw }
 */
function applyProviderEvent(event) {
  const eventRowId = paymentsRepository.insertEvent({
    provider: event.provider,
    providerEventId: event.eventId,
    eventType: event.type,
    reference: event.reference || null,
    payload: event.raw || {},
  });
  if (eventRowId === null) return { result: 'ignored', note: 'duplicate event' };

  let outcome;
  try {
    outcome = getDb().transaction(() => {
      const payment =
        (event.reference && paymentsRepository.findByReference(event.reference)) ||
        (event.providerRequestId && paymentsRepository.findByProviderRequestId(event.providerRequestId));
      if (!payment) return { result: 'rejected', note: 'unknown payment' };
      if (payment.method !== 'gcash' || payment.provider !== event.provider) return { result: 'rejected', note: 'provider mismatch' };
      if (event.providerRequestId && payment.provider_payment_request_id && payment.provider_payment_request_id !== event.providerRequestId) {
        return { result: 'rejected', note: 'payment request id mismatch' };
      }

      if (event.status === 'paid') {
        // Verify money before granting access.
        if (event.currency && event.currency !== payment.currency) {
          audit.record(null, 'payment.gcash.mismatch', 'payment', payment.id, { field: 'currency', got: event.currency });
          return { result: 'rejected', note: 'currency mismatch' };
        }
        if (event.amountMajor !== undefined && event.amountMajor !== null &&
            Number(event.amountMajor) !== centavosToMajorUnits(payment.amount_centavos)) {
          audit.record(null, 'payment.gcash.mismatch', 'payment', payment.id, { field: 'amount', got: event.amountMajor, expected_centavos: payment.amount_centavos });
          notificationsRepository.insertOnce({
            audience: 'staff',
            type: 'payment_mismatch',
            title: `GCash amount mismatch on ${payment.reference}`,
            body: 'The provider reported a different amount. The membership was not activated. Check the Xendit dashboard.',
            link: '/admin/payments',
            dedupeKey: `payment_mismatch:${payment.id}`,
          });
          return { result: 'rejected', note: 'amount mismatch' };
        }
        // A late capture after we marked the payment expired/failed still counts: money moved.
        const r = settle(payment, {
          paidAt: event.occurredAt || new Date().toISOString(),
          providerPaymentId: event.providerPaymentId,
          via: `${event.provider}:${event.type}`,
        });
        return { result: r.alreadyPaid ? 'ignored' : 'applied', note: r.alreadyPaid ? 'already paid' : 'activated' };
      }

      if (['failed', 'expired', 'cancelled'].includes(event.status)) {
        const changed = paymentsRepository.markUnsuccessful(payment.id, event.status, event.failureCode || event.type);
        if (!changed) return { result: 'ignored', note: `payment is ${payment.status}; not downgraded` };
        audit.record(null, `payment.gcash.${event.status}`, 'payment', payment.id, { code: event.failureCode || null });
        notificationsRepository.insertOnce({
          recipientId: payment.member_user_id,
          audience: 'user',
          type: 'payment_unsuccessful',
          title: 'GCash payment not completed',
          body: `Your ${payment.plan_name_snapshot} payment ${event.status === 'expired' ? 'timed out' : 'did not go through'}. You were not charged by us; you can try again.`,
          link: '/member',
          dedupeKey: `payment_unsuccessful:${payment.id}`,
        });
        return { result: 'applied', note: event.status };
      }
      return { result: 'ignored', note: `status ${event.status}` };
    })();
  } catch (err) {
    // Forget the event so the provider's retry is processed instead of being dropped as a duplicate.
    paymentsRepository.deleteEvent(eventRowId);
    throw err;
  }
  paymentsRepository.finishEvent(eventRowId, outcome.result, outcome.note);
  return outcome;
}

/** Constant-time comparison of the X-CALLBACK-TOKEN header with our configured token. */
function verifyXenditToken(received) {
  const expected = config.payments.xenditWebhookToken;
  if (!expected) return false; // fail closed when not configured
  const a = crypto.createHash('sha256').update(String(received || '')).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * Translate a Xendit Payments API webhook body into our event shape.
 * Documented events: payment.capture (success), payment.failure, payment_request.expiry.
 * Xendit documents no event id field, so the dedupe key is built from the event name,
 * the payment/request ids and the status.
 */
function eventFromXenditWebhook(body) {
  const type = String((body && body.event) || '');
  const d = (body && body.data) || {};
  let status = 'pending';
  if (type === 'payment.capture') status = 'paid';
  else if (type === 'payment.failure') status = 'failed';
  else if (type === 'payment_request.expiry') status = 'expired';
  const capture = Array.isArray(d.captures) && d.captures[0] ? d.captures[0] : null;
  return {
    provider: 'xendit',
    eventId: `${type}:${d.payment_id || ''}:${d.payment_request_id || ''}:${d.status || ''}`,
    type,
    reference: d.reference_id || null,
    providerRequestId: d.payment_request_id || null,
    providerPaymentId: d.payment_id || null,
    status,
    amountMajor: capture && capture.capture_amount !== undefined ? capture.capture_amount : d.request_amount,
    currency: d.currency || null,
    failureCode: d.failure_code || null,
    occurredAt: (capture && capture.capture_timestamp) || d.updated || body.created || null,
    raw: body,
  };
}

function handleXenditWebhook(headers, body) {
  if (!verifyXenditToken(headers['x-callback-token'])) {
    throw new HttpError(401, 'Invalid webhook token.', { code: 'invalid_webhook_token' });
  }
  const event = eventFromXenditWebhook(body);
  if (!event.type) throw badRequest('Missing event name.');
  if (!event.reference && !event.providerRequestId) throw badRequest('Missing payment identifiers.');
  return applyProviderEvent(event);
}

/**
 * Ask the provider for the authoritative status (used on the return page and by staff),
 * so access is granted even if a webhook was delayed or never reached localhost.
 */
async function refreshFromProvider(payment) {
  if (payment.status !== 'pending' || payment.method !== 'gcash' || !payment.provider_payment_request_id) return payment;
  const provider = getProvider();
  if (!provider || provider.name !== payment.provider) return payment;
  let remote;
  try {
    remote = await provider.getPayment(payment.provider_payment_request_id);
  } catch (_) {
    return payment; // keep showing "pending"; the webhook will still arrive
  }
  if (!remote || remote.status === 'pending') return payment;
  applyProviderEvent({
    provider: payment.provider,
    eventId: `status-check:${payment.provider_payment_request_id}:${remote.rawStatus}`,
    type: 'status_check',
    reference: payment.reference,
    providerRequestId: payment.provider_payment_request_id,
    status: remote.status,
    amountMajor: remote.amountMajor,
    currency: remote.currency,
    raw: { status: remote.rawStatus },
  });
  return paymentsRepository.findById(payment.id);
}

/**
 * Cancel a GCash payment that is still pending (DELETE /api/payments/:id). The member who owns
 * it, staff or the owner may cancel. The record is kept with status "cancelled" (payments are
 * never deleted). If GCash confirms it later anyway, settle() still activates it: money moved.
 */
function cancelPending(paymentId, actor) {
  const payment = viewableBy(paymentId, actor);
  if (payment.status !== 'pending') {
    throw new HttpError(409, `Only a pending payment can be cancelled; this one is ${payment.status}.`, { code: 'not_pending' });
  }
  const changed = paymentsRepository.markUnsuccessful(payment.id, 'cancelled', 'cancelled_by_user');
  if (!changed) throw new HttpError(409, 'The payment changed while you were cancelling it. Refresh and check its status.', { code: 'not_pending' });
  audit.record(actor.id, 'payment.cancelled', 'payment', payment.id, { method: payment.method });
  return paymentsRepository.findById(payment.id);
}

/** Pending online payments older than the timeout become "expired" (a late capture can still settle them). */
function expireStalePending(now = new Date()) {
  const cutoff = new Date(now.getTime() - config.payments.pendingTimeoutMinutes * 60 * 1000).toISOString();
  let n = 0;
  for (const p of paymentsRepository.pendingOlderThan(cutoff)) {
    if (p.method !== 'gcash') continue;
    n += paymentsRepository.markUnsuccessful(p.id, 'expired', 'timed out without confirmation');
  }
  return n;
}

/** Who may view a payment/receipt: the member it belongs to, staff, owner. */
function viewableBy(paymentId, user) {
  const p = paymentsRepository.findById(paymentId);
  if (!p) throw notFound('No such payment.');
  if (user.role === 'member' && p.member_user_id !== user.id) throw notFound('No such payment.');
  return p;
}

export { settle, cancelPending, recordCash, startGcash, applyProviderEvent, handleXenditWebhook, eventFromXenditWebhook, verifyXenditToken, refreshFromProvider, expireStalePending, viewableBy, newReference };
