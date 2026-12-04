import '../helpers/setup-env.js';
import { describe, test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { closeDb } from '../../src/db/connection.js';
import { freshDb, insertMember } from '../helpers/db.js';
import { request, createUser, loggedInAgent } from '../helpers/http.js';
import { createApp } from '../../src/app.js';
import { clearCache } from '../../src/services/chartImageService.js';
import * as paymentService from '../../src/services/paymentService.js';
import * as paymentsRepository from '../../src/repositories/paymentsRepository.js';
import * as plansRepository from '../../src/repositories/plansRepository.js';
import * as usersRepository from '../../src/repositories/usersRepository.js';

describe('PUT/DELETE members, DELETE payments, external-API endpoints over HTTP', () => {
  let db;
  let app;
  let ids;
  beforeEach(async () => {
    db = freshDb();
    clearCache();
    app = createApp({ authRateLimit: 1000 });
    ids = {
      owner: await createUser('owner', 'owner@t.test'),
      staff: await createUser('staff', 'staff@t.test'),
      member: await createUser('member', 'member@t.test'),
    };
  });
  afterEach(() => {
    mock.restoreAll();
    closeDb();
  });

  test('PUT /api/members/:id updates (200), validates (400) and answers 404 for unknown ids', async () => {
    const staff = await loggedInAgent(app, 'staff@t.test');
    const ok = await staff.put(`/api/members/${ids.member}`).set('X-CSRF-Token', staff.csrf).send({ full_name: 'Edited Name', phone: '0917 123 4567' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.fullName, 'Edited Name');
    const bad = await staff.put(`/api/members/${ids.member}`).set('X-CSRF-Token', staff.csrf).send({ full_name: '' });
    assert.equal(bad.status, 400);
    assert.equal(bad.body.error.code, 'validation_failed');
    const missing = await staff.put('/api/members/99999').set('X-CSRF-Token', staff.csrf).send({ full_name: 'Someone' });
    assert.equal(missing.status, 404);
  });

  test('PUT needs the CSRF token (403) and a member cannot edit another member (404)', async () => {
    const other = insertMember(db, { email: 'x@t.test', code: 'FG-000777' });
    const member = await loggedInAgent(app, 'member@t.test');
    assert.equal((await member.put(`/api/members/${ids.member}`).send({ full_name: 'No Token' })).status, 403);
    assert.equal((await member.put(`/api/members/${other}`).set('X-CSRF-Token', member.csrf).send({ full_name: 'Not Mine' })).status, 404);
  });

  test('DELETE /api/members/:id: 204 without history, 409 with history, 403 for members', async () => {
    const fresh = insertMember(db, { email: 'mistake@t.test', code: 'FG-000888' });
    const staff = await loggedInAgent(app, 'staff@t.test');
    assert.equal((await staff.delete(`/api/members/${fresh}`).set('X-CSRF-Token', staff.csrf)).status, 204);
    assert.equal((await staff.get(`/api/members/${fresh}`)).status, 404);
    paymentService.recordCash({ memberId: ids.member, planCode: 'daily' }, usersRepository.findById(ids.staff));
    const kept = await staff.delete(`/api/members/${ids.member}`).set('X-CSRF-Token', staff.csrf);
    assert.equal(kept.status, 409);
    assert.equal(kept.body.error.code, 'member_has_history');
    const member = await loggedInAgent(app, 'member@t.test');
    assert.equal((await member.delete(`/api/members/${ids.member}`).set('X-CSRF-Token', member.csrf)).status, 403);
  });

  test('DELETE /api/payments/:id cancels a pending payment (204), then 409; unknown is 404', async () => {
    const plan = plansRepository.listAll().find((p) => p.code === 'monthly');
    const pid = paymentsRepository.insert({ reference: 'FGP-HTTP-1', memberId: ids.member, plan, method: 'gcash', status: 'pending' });
    const member = await loggedInAgent(app, 'member@t.test');
    assert.equal((await member.delete(`/api/payments/${pid}`).set('X-CSRF-Token', member.csrf)).status, 204);
    assert.equal(paymentsRepository.findById(pid).status, 'cancelled');
    assert.equal((await member.delete(`/api/payments/${pid}`).set('X-CSRF-Token', member.csrf)).status, 409);
    assert.equal((await member.delete('/api/payments/99999').set('X-CSRF-Token', member.csrf)).status, 404);
  });

  test('GET /api/reports/peak-hours.png returns the QuickChart PNG (fetch mocked)', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2]);
    const fetchMock = mock.method(globalThis, 'fetch', async () => new Response(png, { status: 200, headers: { 'content-type': 'image/png' } }));
    const owner = await loggedInAgent(app, 'owner@t.test');
    const res = await owner.get('/api/reports/peak-hours.png?from=2026-11-01&to=2026-11-30');
    assert.equal(res.status, 200);
    assert.match(res.headers['content-type'], /^image\/png/);
    assert.equal(fetchMock.mock.callCount(), 1);
    assert.equal(fetchMock.mock.calls[0].arguments[0], 'https://quickchart.io/chart');
  });

  test('peak-hours.png answers 503 JSON with a friendly message when QuickChart is down; staff get 403', async () => {
    mock.method(globalThis, 'fetch', async () => new Response('oops', { status: 500 }));
    const owner = await loggedInAgent(app, 'owner@t.test');
    const res = await owner.get('/api/reports/peak-hours.png');
    assert.equal(res.status, 503);
    assert.equal(res.body.error.code, 'chart_service_unavailable');
    const staff = await loggedInAgent(app, 'staff@t.test');
    assert.equal((await staff.get('/api/reports/peak-hours.png')).status, 403);
  });

  test('GET /api/members/me/card returns the QR as a data URI; anonymous is 401', async () => {
    const member = await loggedInAgent(app, 'member@t.test');
    const res = await member.get('/api/members/me/card');
    assert.equal(res.status, 200);
    assert.match(res.body.data.qr.src, /^data:image\/png;base64,/);
    assert.equal(res.body.data.qr.source, 'local');
    assert.equal((await request(app).get('/api/members/me/card')).status, 401);
  });
});
