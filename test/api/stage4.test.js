import '../helpers/setup-env.js';
import { describe, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { request } from '../helpers/http.js';
import { closeDb } from '../../src/db/connection.js';
import { freshDb } from '../helpers/db.js';
import { createUser, loggedInAgent } from '../helpers/http.js';
import { createApp } from '../../src/app.js';
import * as paymentService from '../../src/services/paymentService.js';
import * as usersRepository from '../../src/repositories/usersRepository.js';

describe('attendance, reports and settings over HTTP', () => {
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
    };
    paymentService.recordCash({ memberId: ids.member, planCode: 'monthly' }, usersRepository.findById(ids.staff));
  });
  afterEach(() => closeDb());

  test('staff check a member in by QR token and out again; occupancy follows', async () => {
    const token = db.prepare('SELECT qr_token FROM member_profiles WHERE user_id = ?').get(ids.member).qr_token;
    const staff = await loggedInAgent(app, 'staff@t.test');
    const inRes = await staff.post('/api/attendance/check-in').set('X-CSRF-Token', staff.csrf).send({ token });
    assert.equal(inRes.status, 201);
    assert.equal(inRes.body.data.member.fullName, 'member member');
    assert.equal(inRes.body.data.occupancy.inside, 1);
    const again = await staff.post('/api/attendance/check-in').set('X-CSRF-Token', staff.csrf).send({ token });
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, 'already_inside');
    const outRes = await staff.post('/api/attendance/check-out').set('X-CSRF-Token', staff.csrf).send({ token });
    assert.equal(outRes.status, 200);
    assert.equal(outRes.body.data.occupancy.inside, 0);
  });

  test('members cannot check people in or read analytics', async () => {
    const member = await loggedInAgent(app, 'member@t.test');
    assert.equal((await member.post('/api/attendance/check-in').set('X-CSRF-Token', member.csrf).send({ code: 'FG-000003' })).status, 403);
    assert.equal((await member.get('/api/analytics/attendance')).status, 403);
    assert.equal((await member.get('/admin/reports/members.csv')).status, 403);
  });

  test('staff cannot export reports or change settings', async () => {
    const staff = await loggedInAgent(app, 'staff@t.test');
    assert.equal((await staff.get('/admin/reports/payments.csv')).status, 403);
    assert.equal((await staff.get('/admin/settings')).status, 403);
  });

  test('owner CSV export: attachment, formula-safe, contacts only when asked, audited', async () => {
    db.prepare("UPDATE users SET full_name = '=cmd|calc' WHERE id = ?").run(ids.member);
    const owner = await loggedInAgent(app, 'owner@t.test');
    const res = await owner.get('/admin/reports/members.csv');
    assert.equal(res.status, 200);
    assert.match(res.headers['content-type'], /text\/csv/);
    assert.match(res.headers['content-disposition'], /attachment; filename="fitgate-members-/);
    assert.ok((res.text).includes("'=cmd|calc"), "expected to contain \"'=cmd|calc\"");
    assert.ok(!(res.text).includes('member@t.test'), "expected not to contain 'member@t.test'");
    const withContacts = await owner.get('/admin/reports/members.csv?include_contacts=1');
    assert.ok((withContacts.text).includes('member@t.test'), "expected to contain 'member@t.test'");
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'report.exported'").get().n, 2);
  });

  test('analytics API returns 24 hourly buckets for the range', async () => {
    const owner = await loggedInAgent(app, 'owner@t.test');
    const res = await owner.get('/api/analytics/attendance?range=7d');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.byHour.length, 24);
    assert.equal(res.body.data.byDay.length, 7);
  });

  test('settings form saves and the public site shows the new hours', async () => {
    const owner = await loggedInAgent(app, 'owner@t.test');
    const page = await owner.get('/admin/settings');
    const token = /name="_csrf" value="([^"]+)"/.exec(page.text)[1];
    const res = await owner.post('/admin/settings').type('form').send({
      _csrf: token, gym_name: 'FITGATE Bolinao', open_days: 'Mon–Sat', opens_at: '05:30', closes_at: '21:00', capacity: '50',
      quiet_below_pct: '40', busy_from_pct: '75', stale_visit_hours: '6', capacity_policy: 'warn', show_public_crowd: 'on',
    });
    assert.equal(res.status, 303);
    const home = await request(app).get('/');
    assert.ok((home.text).includes('5:30 AM to 9:00 PM'), "expected to contain '5:30 AM to 9:00 PM'");
  });

  test('member card shows a QR image and is never cached', async () => {
    const member = await loggedInAgent(app, 'member@t.test');
    const res = await member.get('/member/card');
    assert.equal(res.status, 200);
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.match(res.text, /<img src="data:image\/png;base64,[^"]+" alt="QR code for checking in"/);
  });
});
