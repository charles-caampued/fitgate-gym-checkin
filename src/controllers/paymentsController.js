import * as membershipsRepository from '../repositories/membershipsRepository.js';
import * as paymentService from '../services/paymentService.js';
import * as paymentsRepository from '../repositories/paymentsRepository.js';
import * as membersRepository from '../repositories/membersRepository.js';
import { getProvider } from '../services/payments/provider.js';
import { HttpError, notFound } from '../utils/errors.js';

function byReference(reference, user) {
  const p = paymentsRepository.findByReference(String(reference || ''));
  if (!p) throw notFound('No such payment.');
  return paymentService.viewableBy(p.id, user);
}

function memberCodeOf(memberId) {
  const m = membersRepository.findById(memberId);
  return m ? { name: m.full_name, code: m.member_code } : { name: '—', code: '—' };
}

/** Run a payment action; user-facing failures go back to `back` as a flash message. */
async function withFlash(req, res, next, back, action) {
  try {
    return await action();
  } catch (err) {
    if (err && err.status && err.status < 500 || (err && [502, 503].includes(err.status))) {
      req.flash('error', err.message);
      return res.redirect(303, back);
    }
    return next(err);
  }
}

/** Member: start a GCash checkout for one of their plans. */
function memberStartGcash(req, res, next) {
  return withFlash(req, res, next, '/member', async () => {
    const p = await paymentService.startGcash({ memberId: req.user.id, planCode: req.body.plan }, req.user);
    res.redirect(303, `/payments/${p.reference}/pay`);
  });
}

/** Staff: start GCash on behalf of a member at the desk. */
function deskStartGcash(req, res, next) {
  return withFlash(req, res, next, `/members/${Number(req.params.id)}`, async () => {
    const p = await paymentService.startGcash({ memberId: Number(req.params.id), planCode: req.body.plan }, req.user);
    res.redirect(303, `/payments/${p.reference}/pay`);
  });
}

/** Staff: record cash. */
function deskRecordCash(req, res, next) {
  return withFlash(req, res, next, `/members/${Number(req.params.id)}`, async () => {
    const p = paymentService.recordCash({ memberId: Number(req.params.id), planCode: req.body.plan }, req.user);
    req.flash('success', `Cash payment recorded. Receipt ${p.receipt_number}.`);
    res.redirect(303, `/payments/${p.id}/receipt`);
  });
}

/**
 * "Continue to GCash" page. We link to the provider instead of redirecting the
 * form POST, so the CSP form-action stays 'self' and the visitor sees what happens next.
 */
function payPage(req, res) {
  const payment = byReference(req.params.reference, req.user);
  if (payment.status !== 'pending') return res.redirect(303, `/payments/${payment.reference}/return`);
  return res.render('payments/pay', { pageTitle: 'Pay with GCash', payment, member: memberCodeOf(payment.member_user_id) });
}

/** Where GCash sends the visitor back. Shows OUR verified status, never trusts the query string. */
async function returnPage(req, res) {
  let payment = byReference(req.params.reference, req.user);
  payment = await paymentService.refreshFromProvider(payment);
  res.set('Cache-Control', 'no-store');
  res.render('payments/status', {
    pageTitle: 'Payment status',
    payment,
    member: memberCodeOf(payment.member_user_id),
    claimedResult: req.query.result === 'success' ? 'success' : req.query.result === 'failure' ? 'failure' : null,
  });
}

/** POST /payments/:reference/cancel — the page form for DELETE /api/payments/:id */
function cancel(req, res) {
  const payment = byReference(req.params.reference, req.user);
  paymentService.cancelPending(payment.id, req.user);
  req.flash('success', 'Payment cancelled. No money was taken and no membership time was added.');
  res.redirect(303, `/payments/${payment.reference}/return`);
}

function receipt(req, res) {
  const payment = paymentService.viewableBy(Number(req.params.id), req.user);
  if (payment.status !== 'paid') throw new HttpError(409, 'A receipt exists only for completed payments.', { code: 'not_paid' });
  const period = membershipsRepository.findByPayment(payment.id);
  res.render('payments/receipt', { pageTitle: `Receipt ${payment.receipt_number}`, payment, period, member: memberCodeOf(payment.member_user_id) });
}

/* ---------------- local simulator (PAYMENT_PROVIDER=mock, never production) ---------------- */

function requireMock() {
  const p = getProvider();
  if (!p || p.name !== 'mock') throw notFound('Not found.');
}

function mockPage(req, res) {
  requireMock();
  const payment = byReference(req.params.reference, req.user);
  res.render('payments/mock', { pageTitle: 'GCash simulator', payment, member: memberCodeOf(payment.member_user_id) });
}

function mockComplete(req, res) {
  requireMock();
  const payment = byReference(req.params.reference, req.user);
  const success = req.body.outcome === 'success';
  paymentService.applyProviderEvent({
    provider: 'mock',
    eventId: `mock:${payment.reference}:${success ? 'paid' : 'failed'}`,
    type: success ? 'mock.success' : 'mock.failure',
    reference: payment.reference,
    status: success ? 'paid' : 'failed',
    amountMajor: payment.amount_centavos / 100,
    currency: 'PHP',
    failureCode: success ? null : 'SIMULATED_DECLINE',
    raw: { simulated: true, outcome: success ? 'success' : 'failure' },
  });
  res.redirect(303, `/payments/${payment.reference}/return?result=${success ? 'success' : 'failure'}`);
}

/* ---------------- owner list ---------------- */

function adminList(req, res) {
  const statuses = ['all', 'paid', 'pending', 'failed', 'expired', 'cancelled'];
  const methods = ['all', 'cash', 'gcash'];
  const status = statuses.includes(req.query.status) ? req.query.status : 'all';
  const method = methods.includes(req.query.method) ? req.query.method : 'all';
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const result = paymentsRepository.list({ status, method, limit: 50, offset: (page - 1) * 50 });
  res.render('admin/payments', { pageTitle: 'Payments', result, status, method, statuses, methods, page, pages: Math.max(1, Math.ceil(result.total / 50)) });
}

export { memberStartGcash, deskStartGcash, deskRecordCash, payPage, returnPage, receipt, mockPage, mockComplete, adminList, cancel };
