import '../helpers/setup-env.js';
import { describe, test, before, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { request } from '../helpers/http.js';
import { closeDb } from '../../src/db/connection.js';
import { freshDb } from '../helpers/db.js';
import { PASSWORD, createUser, agentWithCsrf, loggedInAgent } from '../helpers/http.js';
import { createApp } from '../../src/app.js';
import * as usersRepository from '../../src/repositories/usersRepository.js';

describe('sessions, CSRF and roles over HTTP', () => {
  let db;
  let app;
  let ids;

  beforeEach(async () => {
    db = freshDb();
    app = createApp({ authRateLimit: 1000 });
    ids = {
      owner: await createUser('owner', 'owner@t.test'),
      staff: await createUser('staff', 'staff@t.test'),
      member: await createUser('member', 'member@t.test'),
      other: await createUser('member', 'other@t.test'),
    };
  });
  afterEach(() => closeDb());

  test('state-changing requests without a CSRF token are refused', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'member@t.test', password: PASSWORD });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'csrf_failed');
  });

  test('login sets a fresh HttpOnly SameSite session cookie; logout ends it', async () => {
    const agent = await agentWithCsrf(app);
    const before = (await agent.get('/api/auth/csrf')).headers['set-cookie'] || [];
    const res = await agent.post('/api/auth/login').set('X-CSRF-Token', agent.csrf).send({ email: 'member@t.test', password: PASSWORD });
    assert.equal(res.status, 200);
    const cookie = res.headers['set-cookie'].join(';');
    assert.match(cookie, /fitgate\.sid=/);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    assert.equal(cookie === before.join(';'), false); // session id regenerated on login
    assert.deepEqual(res.body.data.user, { id: ids.member, role: 'member', email: 'member@t.test', fullName: 'member member', mustChangePassword: false });

    const csrf = (await agent.get('/api/auth/csrf')).body.data.csrfToken;
    assert.equal((await agent.post('/api/auth/logout').set('X-CSRF-Token', csrf)).status, 204);
    assert.equal((await agent.get('/api/auth/me')).status, 401);
  });

  test('wrong password and unknown email get the same 401 message', async () => {
    const agent = await agentWithCsrf(app);
    const a = await agent.post('/api/auth/login').set('X-CSRF-Token', agent.csrf).send({ email: 'member@t.test', password: 'nope nope nope' });
    const b = await agent.post('/api/auth/login').set('X-CSRF-Token', agent.csrf).send({ email: 'ghost@t.test', password: 'nope nope nope' });
    assert.equal(a.status, 401);
    assert.equal(b.status, 401);
    assert.equal(a.body.error.message, b.body.error.message);
  });

  test('a member cannot read another member, list members, or edit plans', async () => {
    const agent = await loggedInAgent(app, 'member@t.test');
    assert.equal((await agent.get(`/api/members/${ids.member}`)).status, 200);
    assert.equal((await agent.get(`/api/members/${ids.other}`)).status, 404);
    assert.equal((await agent.get('/api/members')).status, 403);
    assert.equal((await agent.patch('/api/plans/1').set('X-CSRF-Token', agent.csrf).send({ name: 'X', price: '1' })).status, 403);
    assert.equal((await agent.get('/admin')).status, 403);
    assert.equal((await agent.get('/staff')).status, 403);
  });

  test('staff can search and register members but cannot change prices or staff', async () => {
    const agent = await loggedInAgent(app, 'staff@t.test');
    assert.equal((await agent.get('/api/members?q=other')).body.meta.total, 1);
    const created = await agent.post('/api/members').set('X-CSRF-Token', agent.csrf).send({ full_name: 'Walk In Person' });
    assert.equal(created.status, 201);
    assert.match(created.body.data.memberCode, /^FG-\d{6}$/);
    assert.equal((await agent.patch('/api/plans/1').set('X-CSRF-Token', agent.csrf).send({ name: 'Day', price: '1' })).status, 403);
    assert.equal((await agent.get('/admin/staff')).status, 403);
    assert.equal((await agent.patch(`/api/members/${ids.member}/status`).set('X-CSRF-Token', agent.csrf).send({ status: 'suspended' })).status, 403);
  });

  test('owner can change prices; the public API shows the new price', async () => {
    const agent = await loggedInAgent(app, 'owner@t.test');
    const res = await agent.patch('/api/plans/2').set('X-CSRF-Token', agent.csrf).send({ name: 'Monthly', price: '1,500', is_active: true });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.priceCentavos, 150000);
    const pub = await request(app).get('/api/plans');
    assert.equal(pub.body.data.find((p) => p.code === 'monthly').priceCentavos, 150000);
  });

  test('suspending an account cuts off an existing session immediately', async () => {
    const member = await loggedInAgent(app, 'member@t.test');
    assert.equal((await member.get('/api/auth/me')).status, 200);
    usersRepository.setStatus(ids.member, 'suspended');
    assert.equal((await member.get('/api/auth/me')).status, 401);
  });

  test('API responses never contain password hashes or QR tokens', async () => {
    const agent = await loggedInAgent(app, 'owner@t.test');
    const list = await agent.get('/api/members');
    const one = await agent.get(`/api/members/${ids.member}`);
    assert.doesNotMatch(JSON.stringify([list.body, one.body]), /password|qr_token|qrToken|\$2[aby]\$/);
  });

  test('pages: anonymous users are sent to log in, with a safe return path', async () => {
    const res = await request(app).get('/members?q=x');
    assert.equal(res.status, 303);
    assert.equal(res.headers.location, '/login?next=%2Fmembers%3Fq%3Dx');
  });

  test('form login redirects by role and ignores off-site "next" values', async () => {
    const agent = request.agent(app);
    const page = await agent.get('/login');
    const token = /name="_csrf" value="([^"]+)"/.exec(page.text)[1];
    const res = await agent.post('/login').type('form').send({ _csrf: token, email: 'staff@t.test', password: PASSWORD, next: '//evil.example' });
    assert.equal(res.status, 303);
    assert.equal(res.headers.location, '/staff');
  });

  test('staff with a temporary password must change it before anything else', async () => {
    db.prepare('UPDATE users SET must_change_password = 1 WHERE id = ?').run(ids.staff);
    const agent = await loggedInAgent(app, 'staff@t.test');
    const res = await agent.get('/staff');
    assert.equal(res.status, 303);
    assert.equal(res.headers.location, '/account/password');
    assert.equal((await agent.get('/api/members')).status, 403);
  });

  test('form registration creates a member, logs them in and lands on their dashboard', async () => {
    const agent = request.agent(app);
    const page = await agent.get('/register?plan=annual');
    const token = /name="_csrf" value="([^"]+)"/.exec(page.text)[1];
    const res = await agent.post('/register').type('form').send({
      _csrf: token, full_name: 'Bagong Member', email: 'bago@t.test', password: 'a good long password', plan: 'annual',
    });
    assert.equal(res.status, 303);
    assert.equal(res.headers.location, '/member?plan=annual');
    const dash = await agent.get('/member?plan=annual');
    assert.equal(dash.status, 200);
    assert.match(dash.text, /FG-\d{6}/);
    assert.ok((dash.text).includes('No plan yet'), "expected to contain 'No plan yet'");
  });

  test('registration errors re-render the form with messages and keep safe values', async () => {
    const agent = request.agent(app);
    const page = await agent.get('/register');
    const token = /name="_csrf" value="([^"]+)"/.exec(page.text)[1];
    const res = await agent.post('/register').type('form').send({ _csrf: token, full_name: 'Ok Name', email: 'bad', password: 'short' });
    assert.equal(res.status, 422);
    assert.ok((res.text).includes('Enter an email address like name@example.com.'), "expected to contain 'Enter an email address like name@example.com.'");
    assert.ok((res.text).includes('value="Ok Name"'), "expected to contain 'value=\"Ok Name\"'");
    assert.ok(!(res.text).includes('value="short"'), "expected not to contain 'value=\"short\"'");
  });
});

describe('brute-force protection', () => {
  afterEach(() => closeDb());

  test('login is rate limited per IP', async () => {
    freshDb();
    const app = createApp({ authRateLimit: 3 });
    const agent = await agentWithCsrf(app);
    const statuses = [];
    for (let i = 0; i < 4; i++) {
      statuses.push((await agent.post('/api/auth/login').set('X-CSRF-Token', agent.csrf).send({ email: 'x@t.test', password: 'wrong wrong' })).status);
    }
    assert.deepEqual(statuses, [401, 401, 401, 429]);
  });
});
