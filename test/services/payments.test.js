import '../helpers/setup-env.js';
import { describe, test, after, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { assertFields } from '../helpers/assertions.js';
import { closeDb } from '../../src/db/connection.js';
import { freshDb, insertMember, expectHttpError } from '../helpers/db.js';
import config from '../../src/config/index.js';
import * as paymentService from '../../src/services/paymentService.js';
import * as membershipService from '../../src/services/membershipService.js';
import { setProvider } from '../../src/services/payments/provider.js';
import xendit from '../../src/services/payments/xenditProvider.js';
import mockProvider from '../../src/services/payments/mockProvider.js';
import * as paymentsRepository from '../../src/repositories/paymentsRepository.js';
import * as usersRepository from '../../src/repositories/usersRepository.js';

const TOKEN = 'test-webhook-token-123';

function capture(payment, overrides = {}) {
  return {
    event: 'payment.capture',
    business_id: 'biz',
    created: '2026-12-02T03:00:00.000Z',
    data: {
      payment_id: 'py-1',
      reference_id: payment.reference,
      payment_request_id: payment.provider_payment_request_id,
      currency: 'PHP',
      request_amount: payment.amount_centavos / 100,
      status: 'SUCCEEDED',
      captures: [{ capture_timestamp: '2026-12-02T03:00:00.000Z', capture_id: 'cap-1', capture_amount: payment.amount_centavos / 100 }],
      ...overrides,
    },
  };
}

describe('payments', () => {
  let db;
  let member;
  let staff;
  let calls;

  beforeEach(() => {
    db = freshDb();
    member = insertMember(db);
    staff = usersRepository.findById(usersRepository.insert({ role: 'staff', email: 's@x.test', passwordHash: 'x', fullName: 'Desk' }));
    config.payments.xenditWebhookToken = TOKEN;
    calls = [];
    // Mock Xendit's HTTP API (node:test mock.method on the global fetch): records requests and
    // answers like the documented v3 responses, so no test ever reaches the internet.
    mock.method(globalThis, 'fetch', async (url, opts) => {
      calls.push({ url, opts, body: opts.body ? JSON.parse(opts.body) : null });
      if (opts.method === 'POST') {
        return { ok: true, status: 200, json: async () => ({ payment_request_id: 'pr-test-0001', status: 'REQUIRES_ACTION', actions: [{ type: 'REDIRECT_CUSTOMER', descriptor: 'WEB_URL', value: 'https://checkout.example/gcash' }] }) };
      }
      return { ok: true, status: 200, json: async () => ({ payment_request_id: 'pr-test-0001', reference_id: calls[0].body.reference_id, status: 'SUCCEEDED', request_amount: 1200, currency: 'PHP' }) };
    });
    setProvider(xendit);
  });
  afterEach(() => {
    mock.restoreAll();
    setProvider(null);
    closeDb();
  });

  test('cash payment: paid, membership active, receipt number, audit and notification in one go', () => {
    const p = paymentService.recordCash({ memberId: member, planCode: 'monthly' }, staff);
    assert.equal(p.status, 'paid');
    assert.match(p.receipt_number, /^FG-R-\d{4}-\d{6}$/);
    assert.equal(p.recorded_by_user_id, staff.id);
    assert.equal(membershipService.getStatus(member).state, 'active');
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'payment.cash.paid'").get().n, 1);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE type = 'payment_confirmed'").get().n, 1);
  });

  test('cash: members cannot record, inactive accounts and hidden plans are refused', async () => {
    await expectHttpError(() => paymentService.recordCash({ memberId: member, planCode: 'monthly' }, { id: member, role: 'member' }), 403);
    db.prepare("UPDATE membership_plans SET is_active = 0 WHERE code = 'daily'").run();
    await expectHttpError(() => paymentService.recordCash({ memberId: member, planCode: 'daily' }, staff), 400);
    usersRepository.setStatus(member, 'suspended');
    await expectHttpError(() => paymentService.recordCash({ memberId: member, planCode: 'monthly' }, staff), 409);
  });

  test('GCash start sends the documented v3 request with an exact peso amount and keeps the secret server-side', async () => {
    const p = await paymentService.startGcash({ memberId: member, planCode: 'monthly' }, { id: member, role: 'member' });
    assert.equal(p.status, 'pending');
    assert.equal(p.provider_checkout_url, 'https://checkout.example/gcash');
    const req = calls[0];
    assert.equal(req.url, 'https://api.xendit.co/v3/payment_requests');
    assert.equal(req.opts.headers['api-version'], '2024-11-11');
    assert.equal(req.opts.headers.Authorization.startsWith('Basic '), true);
    assertFields(req.body, { type: 'PAY', country: 'PH', currency: 'PHP', request_amount: 1200, capture_method: 'AUTOMATIC', channel_code: 'GCASH' });
    assert.equal(req.body.reference_id, p.reference);
    assert.equal(membershipService.getStatus(member).state, 'none'); // pending grants nothing
  });

  test('a member cannot start a payment for someone else; clicking twice reuses the checkout', async () => {
    const other = insertMember(db, { email: 'o@x.test', code: 'FG-000099' });
    await expectHttpError(paymentService.startGcash({ memberId: other, planCode: 'monthly' }, { id: member, role: 'member' }), 403);
    const a = await paymentService.startGcash({ memberId: member, planCode: 'monthly' }, { id: member, role: 'member' });
    const b = await paymentService.startGcash({ memberId: member, planCode: 'monthly' }, { id: member, role: 'member' });
    assert.equal(b.id, a.id);
    assert.equal(calls.length, 1);
  });

  test('provider errors mark the payment failed and give a clear message', async () => {
    mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 503, json: async () => ({ error_code: 'SERVER_ERROR' }) }));
    const err = await expectHttpError(paymentService.startGcash({ memberId: member, planCode: 'monthly' }, { id: member, role: 'member' }), 502);
    assert.match(err.message, /front desk/);
    assert.equal(db.prepare("SELECT status FROM payments").get().status, 'failed');
  });

  test('no provider configured: GCash refuses with 503', async () => {
    setProvider(null);
    config.payments.provider = 'none';
    await expectHttpError(paymentService.startGcash({ memberId: member, planCode: 'monthly' }, { id: member, role: 'member' }), 503);
  });

  test('webhook with the right token activates the membership exactly once', async () => {
    const p = await paymentService.startGcash({ memberId: member, planCode: 'monthly' }, { id: member, role: 'member' });
    const body = capture(p);
    assert.deepEqual(paymentService.handleXenditWebhook({ 'x-callback-token': TOKEN }, body), { result: 'applied', note: 'activated' });
    assert.deepEqual(paymentService.handleXenditWebhook({ 'x-callback-token': TOKEN }, body), { result: 'ignored', note: 'duplicate event' });
    const after = paymentsRepository.findById(p.id);
    assert.equal(after.status, 'paid');
    assert.equal(after.provider_payment_id, 'py-1');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM membership_periods').get().n, 1);
    assert.equal(membershipService.getStatus(member).state, 'active');
  });

  test('webhook with a wrong or missing token is refused and changes nothing', async () => {
    const p = await paymentService.startGcash({ memberId: member, planCode: 'monthly' }, { id: member, role: 'member' });
    await expectHttpError(() => paymentService.handleXenditWebhook({ 'x-callback-token': 'nope' }, capture(p)), 401);
    await expectHttpError(() => paymentService.handleXenditWebhook({}, capture(p)), 401);
    config.payments.xenditWebhookToken = '';
    await expectHttpError(() => paymentService.handleXenditWebhook({ 'x-callback-token': '' }, capture(p)), 401); // fail closed
    assert.equal(paymentsRepository.findById(p.id).status, 'pending');
  });

  test('mismatched amount or currency is rejected and flagged for staff', async () => {
    const p = await paymentService.startGcash({ memberId: member, planCode: 'monthly' }, { id: member, role: 'member' });
    const wrongAmount = capture(p, { request_amount: 1, captures: [{ capture_amount: 1, capture_timestamp: 'x', capture_id: 'c' }] });
    assert.equal(paymentService.handleXenditWebhook({ 'x-callback-token': TOKEN }, wrongAmount).note, 'amount mismatch');
    const wrongCurrency = capture(p, { currency: 'USD', payment_id: 'py-2' });
    assert.equal(paymentService.handleXenditWebhook({ 'x-callback-token': TOKEN }, wrongCurrency).note, 'currency mismatch');
    assert.equal(paymentsRepository.findById(p.id).status, 'pending');
    assert.equal(membershipService.getStatus(member).state, 'none');
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE type = 'payment_mismatch'").get().n, 1);
  });

  test('failure marks pending as failed; a stale failure never downgrades a paid payment', async () => {
    const p = await paymentService.startGcash({ memberId: member, planCode: 'monthly' }, { id: member, role: 'member' });
    paymentService.handleXenditWebhook({ 'x-callback-token': TOKEN }, capture(p));
    const failure = { event: 'payment.failure', data: { reference_id: p.reference, payment_request_id: p.provider_payment_request_id, payment_id: 'py-9', status: 'FAILED', failure_code: 'USER_DECLINED' } };
    assert.equal(paymentService.handleXenditWebhook({ 'x-callback-token': TOKEN }, failure).result, 'ignored');
    assert.equal(paymentsRepository.findById(p.id).status, 'paid');
  });

  test('failure before success: marked failed, member notified, no access', async () => {
    const p = await paymentService.startGcash({ memberId: member, planCode: 'daily' }, { id: member, role: 'member' });
    const failure = { event: 'payment.failure', data: { reference_id: p.reference, payment_request_id: p.provider_payment_request_id, status: 'FAILED', failure_code: 'USER_DECLINED' } };
    assert.deepEqual(paymentService.handleXenditWebhook({ 'x-callback-token': TOKEN }, failure), { result: 'applied', note: 'failed' });
    const row = paymentsRepository.findById(p.id);
    assert.equal(row.status, 'failed');
    assert.equal(row.failure_reason, 'USER_DECLINED');
    assert.equal(membershipService.getStatus(member).state, 'none');
  });

  test('a capture that arrives after we expired the payment still settles it (money moved)', async () => {
    const p = await paymentService.startGcash({ memberId: member, planCode: 'monthly' }, { id: member, role: 'member' });
    db.prepare("UPDATE payments SET created_at = '2020-01-01T00:00:00.000Z' WHERE id = ?").run(p.id);
    assert.equal(paymentService.expireStalePending(), 1);
    assert.equal(paymentService.handleXenditWebhook({ 'x-callback-token': TOKEN }, capture(p)).note, 'activated');
    assert.equal(paymentsRepository.findById(p.id).status, 'paid');
  });

  test('unknown payment references are rejected without side effects', () => {
    const body = { event: 'payment.capture', data: { reference_id: 'FGP-NOPE', payment_request_id: 'pr-x', currency: 'PHP', request_amount: 1, status: 'SUCCEEDED' } };
    assert.equal(paymentService.handleXenditWebhook({ 'x-callback-token': TOKEN }, body).note, 'unknown payment');
  });

  test('status check against the provider settles a payment whose webhook never arrived', async () => {
    const p = await paymentService.startGcash({ memberId: member, planCode: 'monthly' }, { id: member, role: 'member' });
    const after = await paymentService.refreshFromProvider(p);
    assert.equal(calls[1].url, 'https://api.xendit.co/v3/payment_requests/pr-test-0001');
    assert.equal(after.status, 'paid');
    assert.equal(membershipService.getStatus(member).state, 'active');
  });

  test('mock simulator follows the same verified path and cannot impersonate Xendit', async () => {
    setProvider(mockProvider);
    const p = await paymentService.startGcash({ memberId: member, planCode: 'monthly' }, { id: member, role: 'member' });
    assert.equal(p.provider, 'mock');
    const spoof = paymentService.applyProviderEvent({ provider: 'xendit', eventId: 'e1', type: 'payment.capture', reference: p.reference, status: 'paid', amountMajor: 1200, currency: 'PHP' });
    assert.equal(spoof.note, 'provider mismatch');
    const ok = paymentService.applyProviderEvent({ provider: 'mock', eventId: 'e2', type: 'mock.success', reference: p.reference, status: 'paid', amountMajor: 1200, currency: 'PHP' });
    assert.equal(ok.note, 'activated');
  });

  test('a member can view only their own payments', async () => {
    const p = paymentService.recordCash({ memberId: member, planCode: 'monthly' }, staff);
    assert.equal(paymentService.viewableBy(p.id, { id: member, role: 'member' }).id, p.id);
    await expectHttpError(() => paymentService.viewableBy(p.id, { id: member + 1000, role: 'member' }), 404);
    assert.equal(paymentService.viewableBy(p.id, staff).id, p.id);
  });
});
