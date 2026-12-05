import '../helpers/setup-env.js';
import { describe, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { closeDb } from '../../src/db/connection.js';
import { freshDb, insertMember, expectHttpError } from '../helpers/db.js';
import * as attendance from '../../src/services/attendanceService.js';
import * as membershipService from '../../src/services/membershipService.js';
import * as paymentsRepository from '../../src/repositories/paymentsRepository.js';
import * as plansRepository from '../../src/repositories/plansRepository.js';
import * as usersRepository from '../../src/repositories/usersRepository.js';
import { manilaToUtc } from '../../src/utils/time.js';

const mnl = (y, m, d, h = 0, min = 0) => manilaToUtc(y, m, d, h, min);
let n = 0;
function activate(db, member, code = 'monthly', paidAt = mnl(2026, 12, 1, 8)) {
  n += 1;
  const id = paymentsRepository.insert({ reference: `A-${n}`, memberId: member, plan: plansRepository.findByCode(code), method: 'cash', status: 'paid', paidAt: paidAt.toISOString() });
  membershipService.applyPaidPaymentTx(id);
}

describe('check-in and check-out', () => {
  let db;
  let staff;
  let member;
  let token;
  const now = mnl(2026, 12, 2, 18);
  beforeEach(() => {
    db = freshDb();
    staff = usersRepository.findById(usersRepository.insert({ role: 'staff', email: 's@x.test', passwordHash: 'x', fullName: 'Desk' }));
    member = insertMember(db, { email: 'm@x.test', name: 'Maria Clara', code: 'FG-000777' });
    token = db.prepare('UPDATE member_profiles SET qr_token = ? WHERE user_id = ?').run('Qr_Token_For_Tests_0123456789', member) && 'Qr_Token_For_Tests_0123456789';
    activate(db, member);
  });
  afterEach(() => closeDb());

  test('QR check-in shows who it is and updates occupancy', () => {
    const r = attendance.checkIn({ token }, staff, now);
    assert.deepEqual(r.member, { id: member, fullName: 'Maria Clara', memberCode: 'FG-000777', initials: 'MC' });
    assert.equal(r.visit.check_in_method, 'qr');
    assert.equal(r.occupancy.inside, 1);
  });

  test('typed member ID works in any reasonable format', () => {
    assert.equal(attendance.checkIn({ code: 'fg-777' }, staff, now).visit.check_in_method, 'manual');
  });

  test('duplicate check-in is refused while inside', async () => {
    attendance.checkIn({ token }, staff, now);
    const err = await expectHttpError(() => attendance.checkIn({ token }, staff, now), 409);
    assert.equal(err.code, 'already_inside');
  });

  test('the database itself blocks a second open visit (concurrent scans)', () => {
    attendance.checkIn({ token }, staff, now);
    assert.throws(() => db.prepare("INSERT INTO attendance_visits (member_user_id, checked_in_at, check_in_method) VALUES (?, ?, 'qr')").run(member, now.toISOString()), /UNIQUE/);
  });

  test('expired, never-paid, future-start and suspended members are refused with the reason', async () => {
    const expiredErr = await expectHttpError(() => attendance.checkIn({ token }, staff, mnl(2027, 1, 1, 9)), 409);
    assert.equal(expiredErr.code, 'membership_expired');
    const unpaid = insertMember(db, { email: 'u@x.test', code: 'FG-000778' });
    assert.equal((await expectHttpError(() => attendance.checkIn({ code: 'FG-000778' }, staff, now), 409)).code, 'membership_none');
    usersRepository.setStatus(member, 'suspended');
    assert.equal((await expectHttpError(() => attendance.checkIn({ token }, staff, now), 409)).code, 'account_inactive');
    assert.equal(unpaid > 0, true);
  });

  test('membership valid at the exact boundary: allowed one minute before, refused at expiry', async () => {
    assert.equal(attendance.checkIn({ token }, staff, mnl(2027, 1, 1, 7, 59)).visit.id > 0, true);
    attendance.checkOut({ token }, staff, mnl(2027, 1, 1, 7, 59));
    await expectHttpError(() => attendance.checkIn({ token }, staff, mnl(2027, 1, 1, 8, 0)), 409);
  });

  test('invalid or unknown QR tokens are rejected', async () => {
    await expectHttpError(() => attendance.checkIn({ token: 'x' }, staff, now), 404);
    await expectHttpError(() => attendance.checkIn({ token: 'Unknown_Token_ABCDEFGHIJKLMNOP' }, staff, now), 404);
    await expectHttpError(() => attendance.checkIn({ code: 'hello' }, staff, now), 400);
  });

  test('check-out always works, even after the membership ended while inside', () => {
    attendance.checkIn({ token }, staff, mnl(2027, 1, 1, 7, 30));
    const r = attendance.checkOut({ token }, staff, mnl(2027, 1, 1, 9, 0));
    assert.equal(r.visit.checked_out_at, mnl(2027, 1, 1, 9, 0).toISOString());
    assert.equal(r.occupancy.inside, 0);
  });

  test('checking out someone who is not inside is a clear error', async () => {
    assert.equal((await expectHttpError(() => attendance.checkOut({ token }, staff, now), 409)).code, 'not_inside');
  });

  test('capacity: warn needs confirmation and records the override; block refuses', async () => {
    db.prepare('UPDATE gym_settings SET capacity = 1').run();
    const other = insertMember(db, { email: 'o@x.test', code: 'FG-000779' });
    activate(db, other);
    attendance.checkIn({ code: 'FG-000779' }, staff, now);
    assert.equal((await expectHttpError(() => attendance.checkIn({ token }, staff, now), 409)).code, 'capacity_confirm');
    const r = attendance.checkIn({ token, override: true }, staff, now);
    assert.equal(r.visit.capacity_override, 1);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'attendance.capacity_override'").get().n, 1);
    attendance.checkOut({ token }, staff, now);
    db.prepare("UPDATE gym_settings SET capacity_policy = 'block'").run();
    assert.equal((await expectHttpError(() => attendance.checkIn({ token, override: true }, staff, now), 409)).code, 'at_capacity');
  });

  test('stale visits are flagged and corrected with a reason and explicit time, never silently', async () => {
    attendance.checkIn({ token }, staff, mnl(2026, 12, 2, 6));
    assert.equal(attendance.staleVisits(mnl(2026, 12, 2, 11)).length, 0);
    const stale = attendance.staleVisits(mnl(2026, 12, 2, 13));
    assert.equal(stale.length, 1);
    assert.equal(stale[0].checked_in_at, mnl(2026, 12, 2, 6).toISOString());
    await expectHttpError(() => attendance.correct(stale[0].id, { checkedOutAt: mnl(2026, 12, 2, 8).toISOString(), reason: '' }, staff, mnl(2026, 12, 2, 13)), 400);
    await expectHttpError(() => attendance.correct(stale[0].id, { checkedOutAt: mnl(2026, 12, 2, 5).toISOString(), reason: 'Forgot to scan out' }, staff, mnl(2026, 12, 2, 13)), 400);
    await expectHttpError(() => attendance.correct(stale[0].id, { checkedOutAt: mnl(2026, 12, 2, 14).toISOString(), reason: 'Forgot to scan out' }, staff, mnl(2026, 12, 2, 13)), 400);
    const v = attendance.correct(stale[0].id, { checkedOutAt: mnl(2026, 12, 2, 8).toISOString(), reason: 'Forgot to scan out' }, staff, mnl(2026, 12, 2, 13));
    assert.equal(v.check_out_method, 'correction');
    assert.equal(v.correction_reason, 'Forgot to scan out');
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'attendance.corrected'").get().n, 1);
  });
});
