import '../helpers/setup-env.js';
import { describe, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { request } from '../helpers/http.js';
import { closeDb } from '../../src/db/connection.js';
import { freshDb } from '../helpers/db.js';
import { createUser, loggedInAgent } from '../helpers/http.js';
import { createApp } from '../../src/app.js';
import config from '../../src/config/index.js';
import { setProvider } from '../../src/services/payments/provider.js';
import mockProvider from '../../src/services/payments/mockProvider.js';
import * as paymentsRepository from '../../src/repositories/paymentsRepository.js';

describe('payments over HTTP', () => {
  let app;
  let ids;
  beforeEach(async () => {
    freshDb();
    config.payments.xenditWebhookToken = 'hook-token';
    setProvider(mockProvider);
    app = createApp({ authRateLimit: 1000 });
    ids = {
      staff: await createUser('staff', 'staff@t.test'),
      member: await createUser('member', 'member@t.test'),
      other: await createUser('member', 'other@t.test'),
    };
  });
  afterEach(() => {
    setProvider(null);
    closeDb();
  });

  test('webhook route needs no session or CSRF but rejects a bad token', async () => {
    const res = await request(app).post('/api/webhooks/xendit').set('x-callback-token', 'wrong').send({ event: 'payment.capture', data: {} });
    assert.equal(res.status, 401);
  });

  test('webhook with a valid token answers 200 even for unknown payments (no pointless retries)', async () => {
    const res = await request(app)
      .post('/api/webhooks/xendit')
      .set('x-callback-token', 'hook-token')
      .send({ event: 'payment.capture', data: { reference_id: 'FGP-NONE', payment_request_id: 'pr-none', currency: 'PHP', request_amount: 1 } });
    assert.equal(res.status, 200);
    assert.equal(res.body.result, 'rejected');
  });

  test('staff record cash; members cannot', async () => {
    const staff = await loggedInAgent(app, 'staff@t.test');
    const ok = await staff.post('/api/payments/cash').set('X-CSRF-Token', staff.csrf).send({ memberId: ids.member, plan: 'monthly' });
    assert.equal(ok.status, 201);
    assert.equal(ok.body.data.status, 'paid');
    assert.match(ok.body.data.receiptNumber, /^FG-R-/);
    const member = await loggedInAgent(app, 'member@t.test');
    const no = await member.post('/api/payments/cash').set('X-CSRF-Token', member.csrf).send({ memberId: ids.member, plan: 'monthly' });
    assert.equal(no.status, 403);
  });

  test('a member pays for themself only; the client cannot choose the price', async () => {
    const member = await loggedInAgent(app, 'member@t.test');
    const res = await member.post('/api/payments/gcash').set('X-CSRF-Token', member.csrf).send({ plan: 'monthly', memberId: ids.other, amountCentavos: 1 });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.memberId, ids.member); // memberId in the body is ignored for members
    assert.equal(res.body.data.amountCentavos, 120000); // price from the database
    assert.equal(res.body.data.status, 'pending');
  });

  test('another member cannot see my payment or receipt', async () => {
    const staff = await loggedInAgent(app, 'staff@t.test');
    const paid = (await staff.post('/api/payments/cash').set('X-CSRF-Token', staff.csrf).send({ memberId: ids.member, plan: 'daily' })).body.data;
    const other = await loggedInAgent(app, 'other@t.test');
    assert.equal((await other.get(`/api/payments/${paid.id}`)).status, 404);
    assert.equal((await other.get(`/payments/${paid.id}/receipt`)).status, 404);
    const me = await loggedInAgent(app, 'member@t.test');
    assert.equal((await me.get(`/payments/${paid.id}/receipt`)).status, 200);
  });

  test('the success return URL alone does not activate anything', async () => {
    const member = await loggedInAgent(app, 'member@t.test');
    const p = (await member.post('/api/payments/gcash').set('X-CSRF-Token', member.csrf).send({ plan: 'monthly' })).body.data;
    const page = await member.get(`/payments/${p.reference}/return?result=success`);
    assert.equal(page.status, 200);
    assert.ok((page.text).includes('Confirming your payment'), "expected to contain 'Confirming your payment'");
    assert.equal(paymentsRepository.findById(p.id).status, 'pending');
  });

  test('simulator flow: pending -> approved -> paid with receipt (mock provider only)', async () => {
    const member = await loggedInAgent(app, 'member@t.test');
    const p = (await member.post('/api/payments/gcash').set('X-CSRF-Token', member.csrf).send({ plan: 'monthly' })).body.data;
    const page = await member.get(`/payments/mock/${p.reference}`);
    const token = /name="_csrf" value="([^"]+)"/.exec(page.text)[1];
    const done = await member.post(`/payments/mock/${p.reference}`).type('form').send({ _csrf: token, outcome: 'success' });
    assert.equal(done.status, 303);
    assert.equal(paymentsRepository.findById(p.id).status, 'paid');

    setProvider(null);
    config.payments.provider = 'none';
    assert.equal((await member.get(`/payments/mock/${p.reference}`)).status, 404); // simulator gone when not enabled
  });
});
