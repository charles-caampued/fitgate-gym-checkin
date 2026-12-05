import '../helpers/setup-env.js';
import { describe, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { closeDb } from '../../src/db/connection.js';
import { freshDb, insertMember, expectHttpError } from '../helpers/db.js';
import * as memberService from '../../src/services/memberService.js';
import * as paymentService from '../../src/services/paymentService.js';
import * as paymentsRepository from '../../src/repositories/paymentsRepository.js';
import * as plansRepository from '../../src/repositories/plansRepository.js';
import * as usersRepository from '../../src/repositories/usersRepository.js';
import events from '../../src/services/events.js';

describe('edit and delete members, cancel pending payments', () => {
  let db;
  let staff;
  let owner;
  beforeEach(() => {
    db = freshDb();
    staff = usersRepository.findById(usersRepository.insert({ role: 'staff', email: 's@x.test', passwordHash: 'x', fullName: 'Desk' }));
    owner = usersRepository.findById(usersRepository.insert({ role: 'owner', email: 'o@x.test', passwordHash: 'x', fullName: 'Owner' }));
  });
  afterEach(() => closeDb());

  test('staff can edit a member; the change is audited', () => {
    const id = insertMember(db);
    const m = memberService.updateDetails(id, { full_name: 'Juan Dela Cruz', phone: '0917 123 4567', emergency_contact_name: 'Maria' }, staff);
    assert.equal(m.fullName, 'Juan Dela Cruz');
    assert.equal(m.phone, '+639171234567');
    assert.equal(m.emergencyContactName, 'Maria');
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'member.updated'").get().n, 1);
  });

  test('edit validates input (400) and a member cannot edit someone else (404)', () => {
    const id = insertMember(db);
    const other = insertMember(db, { email: 'o2@x.test', code: 'FG-000002' });
    assert.throws(() => memberService.updateDetails(id, { full_name: '' }, staff), { status: 400 });
    assert.throws(() => memberService.updateDetails(id, { full_name: 'Valid Name', phone: '12' }, staff), { status: 400 });
    assert.throws(() => memberService.updateDetails(id, { full_name: 'Valid Name' }, { id: other, role: 'member' }), { status: 404 });
    assert.equal(memberService.updateDetails(id, { full_name: 'Own Edit' }, { id, role: 'member' }).fullName, 'Own Edit');
  });

  test('a member without history can be deleted; the audit log keeps a record and an event fires', () => {
    const id = insertMember(db);
    let fired = null;
    events.once('member:deleted', (e) => (fired = e));
    memberService.deleteMember(id, staff);
    assert.equal(usersRepository.findById(id), null);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM member_profiles WHERE user_id = ?').get(id).n, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'member.deleted' AND entity_id = ?").get(String(id)).n, 1);
    assert.deepEqual(fired, { memberId: id, by: staff.id });
  });

  test('boundary: one payment of history is enough to refuse deletion with 409', () => {
    const id = insertMember(db);
    paymentService.recordCash({ memberId: id, planCode: 'daily' }, staff);
    assert.throws(() => memberService.deleteMember(id, owner), { status: 409, code: 'member_has_history' });
    assert.notEqual(usersRepository.findById(id), null);
  });

  test('delete: unknown id is 404 and members cannot delete (403)', () => {
    const id = insertMember(db);
    assert.throws(() => memberService.deleteMember(99999, staff), { status: 404 });
    assert.throws(() => memberService.deleteMember(id, { id, role: 'member' }), { status: 403 });
    assert.throws(() => memberService.deleteMember(staff.id, owner), { status: 404 }, 'staff accounts are not members');
  });

  test('cancel: a pending payment becomes cancelled and the record is kept', () => {
    const id = insertMember(db);
    const plan = plansRepository.listAll().find((p) => p.code === 'monthly');
    const pid = paymentsRepository.insert({ reference: 'FGP-TEST-1', memberId: id, plan, method: 'gcash', status: 'pending' });
    const p = paymentService.cancelPending(pid, { id, role: 'member' });
    assert.equal(p.status, 'cancelled');
    assert.equal(paymentsRepository.findById(pid).status, 'cancelled');
  });

  test('cancel: a paid payment cannot be cancelled (409) and another member gets 404', async () => {
    const id = insertMember(db);
    const other = insertMember(db, { email: 'o3@x.test', code: 'FG-000003' });
    const paid = paymentService.recordCash({ memberId: id, planCode: 'daily' }, staff);
    assert.throws(() => paymentService.cancelPending(paid.id, staff), { status: 409, code: 'not_pending' });
    await expectHttpError(() => paymentService.cancelPending(paid.id, { id: other, role: 'member' }), 404);
  });
});
