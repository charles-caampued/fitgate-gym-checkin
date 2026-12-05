import '../helpers/setup-env.js';
import { describe, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { closeDb } from '../../src/db/connection.js';
import { freshDb, insertMember, expectHttpError } from '../helpers/db.js';
import * as membershipService from '../../src/services/membershipService.js';
import notificationService from '../../src/services/notificationService.js';
import * as paymentsRepository from '../../src/repositories/paymentsRepository.js';
import * as plansRepository from '../../src/repositories/plansRepository.js';
import { manilaToUtc } from '../../src/utils/time.js';

const mnl = (y, m, d, h = 0, min = 0) => manilaToUtc(y, m, d, h, min);
let seq = 0;

function pay(member, code, paidAt, status = 'paid') {
  seq += 1;
  const plan = plansRepository.findByCode(code);
  return paymentsRepository.insert({
    reference: `T-${seq}`,
    memberId: member,
    plan: { ...plan, id: plan.id },
    method: 'cash',
    status,
    paidAt: status === 'paid' ? paidAt.toISOString() : null,
  });
}

describe('membership status and activation', () => {
  let db;
  let member;
  beforeEach(() => {
    db = freshDb();
    member = insertMember(db);
  });
  afterEach(() => closeDb());

  test('no payments: state none', () => {
    assert.equal(membershipService.getStatus(member, mnl(2026, 12, 2, 9)).state, 'none');
  });

  test('a paid monthly makes the member active with exact end and days left', () => {
    membershipService.applyPaidPaymentTx(pay(member, 'monthly', mnl(2026, 12, 2, 9)));
    const s = membershipService.getStatus(member, mnl(2026, 12, 20, 9));
    assert.equal(s.state, 'active');
    assert.equal(s.accessUntil, mnl(2027, 1, 2, 9).toISOString());
    assert.equal(s.daysLeft, 13);
    assert.equal(s.expiringSoon, false);
  });

  test('exact expiry instant is expired', () => {
    membershipService.applyPaidPaymentTx(pay(member, 'monthly', mnl(2026, 12, 2, 9)));
    assert.equal(membershipService.getStatus(member, mnl(2027, 1, 2, 8, 59)).state, 'active');
    const s = membershipService.getStatus(member, mnl(2027, 1, 2, 9));
    assert.equal(s.state, 'expired');
    assert.equal(s.daysLeft, 0);
  });

  test('applying the same payment twice extends access only once', () => {
    const id = pay(member, 'monthly', mnl(2026, 12, 2, 9));
    assert.equal(membershipService.applyPaidPaymentTx(id).created, true);
    assert.equal(membershipService.applyPaidPaymentTx(id).created, false);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM membership_periods').get().n, 1);
  });

  test('pending or failed payments never grant access', async () => {
    await expectHttpError(() => membershipService.applyPaidPaymentTx(pay(member, 'monthly', mnl(2026, 12, 2), 'pending')), 409);
    await expectHttpError(() => membershipService.applyPaidPaymentTx(pay(member, 'monthly', mnl(2026, 12, 2), 'failed')), 409);
    assert.equal(membershipService.getStatus(member, mnl(2026, 12, 3)).state, 'none');
  });

  test('early renewal is queued after the current period (active renewal)', () => {
    membershipService.applyPaidPaymentTx(pay(member, 'monthly', mnl(2026, 12, 2, 9)));
    const r = membershipService.applyPaidPaymentTx(pay(member, 'monthly', mnl(2026, 12, 28, 18)));
    assert.equal(r.queued, true);
    assert.equal(r.period.starts_at, mnl(2027, 1, 2, 9).toISOString());
    const s = membershipService.getStatus(member, mnl(2026, 12, 29));
    assert.equal(s.accessUntil, mnl(2027, 2, 2, 9).toISOString());
    assert.equal(s.queuedPeriods, 1);
  });

  test('renewal after expiry starts at payment time (expired renewal)', () => {
    membershipService.applyPaidPaymentTx(pay(member, 'monthly', mnl(2026, 11, 1, 9)));
    const r = membershipService.applyPaidPaymentTx(pay(member, 'monthly', mnl(2026, 12, 10, 15)));
    assert.equal(r.queued, false);
    assert.equal(r.period.starts_at, mnl(2026, 12, 10, 15).toISOString());
  });

  test('status labels: ending soon and ending today', () => {
    membershipService.applyPaidPaymentTx(pay(member, 'daily', mnl(2026, 12, 2, 7)));
    const s = membershipService.getStatus(member, mnl(2026, 12, 2, 20));
    assert.equal(s.state, 'active');
    assert.equal(s.endsToday, true);
    assert.equal(s.expiringSoon, true);
  });

  test('expiry alerts fire once per membership end and include a staff digest', () => {
    membershipService.applyPaidPaymentTx(pay(member, 'monthly', mnl(2026, 12, 2, 9)));
    const now = mnl(2026, 12, 28, 9); // 5 days before the end
    assert.equal(notificationService.runExpiryAlerts(now).created, 2); // member + staff digest
    assert.equal(notificationService.runExpiryAlerts(now).created, 0); // deduplicated
    const mine = notificationService.listForUser(member);
    assert.equal(mine[0].type, 'expiring_soon');

    assert.equal(notificationService.runExpiryAlerts(mnl(2027, 1, 2, 6)).created, 2); // today + new digest day
    assert.equal(notificationService.runExpiryAlerts(mnl(2027, 1, 3, 9)).created, 1); // expired
    assert.deepEqual(notificationService.listForUser(member).map((n) => n.type), ['expired', 'expiring_today', 'expiring_soon']);
    notificationService.markAllRead(member);
    assert.equal(notificationService.listForUser(member, { unreadOnly: true }).length, 0);
  });
});
