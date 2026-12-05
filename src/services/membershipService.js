import { getDb } from '../db/connection.js';
import * as membershipsRepository from '../repositories/membershipsRepository.js';
import * as paymentsRepository from '../repositories/paymentsRepository.js';
import { computeNewPeriod, daysLeft, endsTodayManila } from '../utils/membershipDates.js';
import { formatManilaDateTime, formatManilaDate } from '../utils/time.js';
import { HttpError } from '../utils/errors.js';

const EXPIRING_SOON_DAYS = 7;

/**
 * Membership status for one member, computed from periods at `now`.
 * Never stored: correct even if no background job has run.
 */
function getStatus(memberId, now = new Date()) {
  const nowIso = new Date(now).toISOString();
  const periods = membershipsRepository.listForMember(memberId).filter((p) => p.status === 'active');
  const current = periods.find((p) => p.starts_at <= nowIso && p.ends_at > nowIso) || null;
  const upcoming = periods.filter((p) => p.starts_at > nowIso).sort((a, b) => (a.starts_at < b.starts_at ? -1 : 1));
  const accessUntil = periods.length ? periods.reduce((max, p) => (p.ends_at > max ? p.ends_at : max), '') : null;
  const lastEnded = periods.filter((p) => p.ends_at <= nowIso).sort((a, b) => (a.ends_at < b.ends_at ? 1 : -1))[0];

  let state = 'none';
  if (current) state = 'active';
  else if (upcoming.length) state = 'scheduled';
  else if (periods.length) state = 'expired';

  const left = current ? daysLeft(accessUntil, now) : 0;
  return {
    state,
    isActive: state === 'active',
    currentPlan: current ? current.plan_name : null,
    accessUntil: state === 'active' || state === 'scheduled' ? accessUntil : null,
    accessUntilLabel: accessUntil && state !== 'expired' ? formatManilaDateTime(accessUntil) : null,
    startsAt: state === 'scheduled' ? upcoming[0].starts_at : null,
    startsAtLabel: state === 'scheduled' ? formatManilaDateTime(upcoming[0].starts_at) : null,
    expiredAt: state === 'expired' && lastEnded ? lastEnded.ends_at : null,
    expiredAtLabel: state === 'expired' && lastEnded ? formatManilaDate(lastEnded.ends_at) : null,
    daysLeft: left,
    endsToday: current ? endsTodayManila(accessUntil, now) : false,
    expiringSoon: current ? left <= EXPIRING_SOON_DAYS : false,
    queuedPeriods: current ? upcoming.length : 0,
  };
}

/**
 * Turn a verified (status = paid) payment into access, exactly once.
 * Safe to call repeatedly: a payment that already created a period returns it
 * (and membership_periods.payment_id is UNIQUE as a second line of defence).
 * Must run inside the caller's transaction when combined with other writes.
 */
function applyPaidPayment(paymentId) {
  const existing = membershipsRepository.findByPayment(paymentId);
  if (existing) return { period: existing, created: false };

  const payment = paymentsRepository.findById(paymentId);
  if (!payment) throw new HttpError(404, 'Payment not found.', { code: 'not_found' });
  if (payment.status !== 'paid' || !payment.paid_at) {
    throw new HttpError(409, 'Only a verified payment can start a membership.', { code: 'payment_not_paid' });
  }

  const { startsAt, endsAt, queued } = computeNewPeriod(
    { unit: payment.duration_unit_snapshot, count: payment.duration_count_snapshot },
    payment.paid_at,
    membershipsRepository.latestEnd(payment.member_user_id),
  );
  const id = membershipsRepository.insert({
    memberId: payment.member_user_id,
    planId: payment.plan_id,
    paymentId: payment.id,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
  });
  return {
    period: { id, starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(), payment_id: payment.id },
    created: true,
    queued,
  };
}

/** Wraps applyPaidPayment in its own transaction for standalone callers. */
function applyPaidPaymentTx(paymentId) {
  return getDb().transaction(() => applyPaidPayment(paymentId))();
}

export { getStatus, applyPaidPayment, applyPaidPaymentTx, EXPIRING_SOON_DAYS };
