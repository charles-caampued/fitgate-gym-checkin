import * as paymentService from '../services/paymentService.js';
import * as paymentsRepository from '../repositories/paymentsRepository.js';

function publicPayment(p) {
  return {
    id: p.id,
    reference: p.reference,
    memberId: p.member_user_id,
    plan: p.plan_name_snapshot,
    amountCentavos: p.amount_centavos,
    currency: p.currency,
    method: p.method,
    status: p.status,
    paidAt: p.paid_at,
    receiptNumber: p.receipt_number,
    checkoutUrl: p.status === 'pending' ? p.provider_checkout_url : null,
    createdAt: p.created_at,
  };
}

/** POST /api/payments/cash { memberId, plan } (staff, owner) */
function cash(req, res) {
  const p = paymentService.recordCash({ memberId: Number(req.body.memberId), planCode: req.body.plan }, req.user);
  res.status(201).json({ data: publicPayment(p) });
}

/** POST /api/payments/gcash { plan, memberId? } — members pay for themselves */
async function gcash(req, res) {
  const memberId = req.user.role === 'member' ? req.user.id : Number(req.body.memberId);
  const p = await paymentService.startGcash({ memberId, planCode: req.body.plan }, req.user);
  res.status(201).json({ data: publicPayment(p) });
}

/** GET /api/payments/:id — owner of the payment, staff, owner. Pending GCash is re-checked with the provider. */
async function show(req, res) {
  let p = paymentService.viewableBy(Number(req.params.id), req.user);
  p = await paymentService.refreshFromProvider(p);
  res.set('Cache-Control', 'no-store').json({ data: publicPayment(p) });
}

/** DELETE /api/payments/:id — cancel a pending GCash payment (its member, staff, owner). The record is kept. */
function cancel(req, res) {
  paymentService.cancelPending(Number(req.params.id), req.user);
  res.status(204).end();
}

/** GET /api/payments?status=&method= (owner) */
function list(req, res) {
  const r = paymentsRepository.list({ status: req.query.status || 'all', method: req.query.method || 'all', limit: 100 });
  res.json({ data: r.rows.map((x) => ({ ...x, amountCentavos: x.amount_centavos })), meta: { total: r.total, paidTotalCentavos: r.paidTotal } });
}

export { cash, gcash, show, cancel, list, publicPayment };
