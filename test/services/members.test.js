import '../helpers/setup-env.js';
import { describe, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { closeDb } from '../../src/db/connection.js';
import { freshDb, expectHttpError } from '../helpers/db.js';
import * as memberService from '../../src/services/memberService.js';
import * as staffService from '../../src/services/staffService.js';
import * as planService from '../../src/services/planService.js';
import * as authService from '../../src/services/authService.js';
import * as usersRepository from '../../src/repositories/usersRepository.js';

function makeUser(role, email) {
  const id = usersRepository.insert({ role, email, passwordHash: 'x', fullName: `${role} person` });
  return usersRepository.findById(id);
}

describe('members, staff and plans', () => {
  let db;
  let owner;
  let staff;
  beforeEach(() => {
    db = freshDb();
    owner = makeUser('owner', 'owner@x.test');
    staff = makeUser('staff', 'staff@x.test');
  });
  afterEach(() => closeDb());

  test('walk-in without email gets a non-login placeholder that is never shown', () => {
    const { id } = memberService.createWalkIn({ full_name: 'Juan Tamad', phone: '09181234567' }, staff);
    const { member } = memberService.detail(id);
    assert.equal(member.email, null);
    assert.equal(member.hasOnlineAccess, false);
    assert.equal(member.registrationChannel, 'front_desk');
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'member.registered'").get().n, 1);
  });

  test('public member view never contains password hash or QR token', () => {
    const { id } = memberService.createWalkIn({ full_name: 'Juan Tamad' }, staff);
    const json = JSON.stringify(memberService.detail(id));
    assert.doesNotMatch(json, /password|qr_token|qrToken/);
  });

  test('directory search by name, member code and phone, with paging', async () => {
    for (let i = 0; i < 25; i++) memberService.createWalkIn({ full_name: `Member Number ${String.fromCharCode(65 + i)}` }, staff);
    const { id } = memberService.createWalkIn({ full_name: 'Zeta Unique', phone: '09991112222' }, staff);
    assert.equal(memberService.directory({ q: 'zeta' }).total, 1);
    assert.equal(memberService.directory({ q: `FG-${String(id).padStart(6, '0')}` }).rows[0].id, id);
    assert.equal(memberService.directory({ q: '9991112222' }).total, 1);
    const page2 = memberService.directory({ page: '2' });
    assert.equal(page2.total, 26);
    assert.equal(page2.rows.length, 6);
    assert.equal(page2.pages, 2);
    assert.equal(memberService.directory({ q: '%' }).total, 0); // LIKE wildcards are escaped
    assert.equal(memberService.directory({ status: 'none' }).total, 26);
    assert.equal(memberService.directory({ status: 'bogus' }).status, 'all');
  });

  test('only the owner can change member account status; history is kept', async () => {
    const { id } = memberService.createWalkIn({ full_name: 'Status Test' }, staff);
    await expectHttpError(() => memberService.setAccountStatus(id, 'suspended', staff), 403);
    assert.equal(memberService.setAccountStatus(id, 'deactivated', owner).account_status, 'deactivated');
    assert.equal(memberService.detail(id).member.accountStatus, 'deactivated'); // row still exists
    await expectHttpError(() => memberService.setAccountStatus(id, 'deleted', owner), 400);
  });

  test('owner creates staff with a one-time temporary password that must be changed', async () => {
    const { id, temporaryPassword } = await staffService.createStaff({ full_name: 'New Staff', email: 'new@x.test' }, owner);
    const user = usersRepository.findById(id);
    assert.equal(user.role, 'staff');
    assert.equal(user.must_change_password, 1);
    const loggedIn = await authService.login({ email: 'new@x.test', password: temporaryPassword });
    assert.equal(loggedIn.must_change_password, 1);
    await expectHttpError(staffService.createStaff({ full_name: 'Sneaky', email: 'x@x.test' }, staff), 403);
  });

  test('staff status changes are owner-only and cannot target members or owners', async () => {
    const member = makeUser('member', 'm@x.test');
    await expectHttpError(() => staffService.setStatus(staff.id, 'suspended', staff), 403);
    await expectHttpError(() => staffService.setStatus(member.id, 'suspended', owner), 404);
    await expectHttpError(() => staffService.setStatus(owner.id, 'suspended', owner), 404);
    assert.equal(staffService.setStatus(staff.id, 'suspended', owner).account_status, 'suspended');
  });

  test('owner edits a plan price in pesos; stored as centavos, demo flag cleared, change audited', () => {
    const monthly = db.prepare("SELECT id FROM membership_plans WHERE code = 'monthly'").get();
    const p = planService.updatePlan(monthly.id, { name: 'Monthly', description: 'One month', price: '1,350.50', is_active: 'on' }, owner);
    assert.equal(p.price_centavos, 135050);
    assert.equal(p.is_demo_price, 0);
    const log = db.prepare("SELECT details_json FROM audit_logs WHERE action = 'plan.updated'").get();
    assert.equal(JSON.parse(log.details_json).to.price_centavos, 135050);
  });

  test('plan validation rejects nonsense prices and can deactivate a plan', async () => {
    const daily = db.prepare("SELECT id FROM membership_plans WHERE code = 'daily'").get();
    await expectHttpError(() => planService.updatePlan(daily.id, { name: 'Day', price: '12.345' }, owner), 400);
    await expectHttpError(() => planService.updatePlan(daily.id, { name: 'Day', price: '0' }, owner), 400);
    await expectHttpError(() => planService.updatePlan(daily.id, { name: 'Day', price: '-5' }, owner), 400);
    assert.equal(planService.updatePlan(daily.id, { name: 'Day pass', price: '100' }, owner).is_active, 0);
  });
});
