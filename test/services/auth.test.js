import '../helpers/setup-env.js';
import { describe, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { closeDb } from '../../src/db/connection.js';
import { freshDb, expectHttpError } from '../helpers/db.js';
import * as authService from '../../src/services/authService.js';
import * as memberService from '../../src/services/memberService.js';
import * as usersRepository from '../../src/repositories/usersRepository.js';

const good = { full_name: 'Maria Clara', email: 'Maria@Example.Test', phone: '0917 123 4567', password: 'correct horse 1' };

describe('authentication and registration', () => {
  let db;
  beforeEach(() => {
    db = freshDb();
  });
  afterEach(() => closeDb());

  test('online registration creates a member with ID and opaque QR token; email is normalised', async () => {
    const { userId } = await authService.registerMember(good);
    const row = db.prepare('SELECT u.role, u.email, u.phone, u.password_hash, m.member_code, m.qr_token, m.registration_channel FROM users u JOIN member_profiles m ON m.user_id = u.id WHERE u.id = ?').get(userId);
    assert.equal(row.role, 'member');
    assert.equal(row.email, 'maria@example.test');
    assert.equal(row.phone, '+639171234567');
    assert.equal(row.member_code, `FG-${String(userId).padStart(6, '0')}`);
    assert.equal(row.qr_token.length >= 32, true);
    assert.equal(row.qr_token.includes('maria'), false);
    assert.equal(row.password_hash === good.password, false); // hashed, never stored in plain text
    assert.equal(row.registration_channel, 'online');
  });

  test('role in the request body is ignored: registration is always a member', async () => {
    const { userId } = await authService.registerMember({ ...good, role: 'owner' });
    assert.equal(usersRepository.findById(userId).role, 'member');
  });

  test('validation reports every bad field', async () => {
    const err = await expectHttpError(authService.registerMember({ full_name: '', email: 'nope', phone: '12345', password: 'short' }), 400);
    assert.deepEqual(Object.keys(err.details).sort(), ['email', 'full_name', 'password', 'phone']);
  });

  test('duplicate email is a conflict', async () => {
    await authService.registerMember(good);
    await expectHttpError(authService.registerMember({ ...good, email: 'MARIA@example.test' }), 409);
  });

  test('login works with the right password and fails generically otherwise', async () => {
    await authService.registerMember(good);
    const user = await authService.login({ email: 'maria@example.test', password: good.password });
    assert.equal(user.email, 'maria@example.test');
    assert.equal(user.password_hash, undefined);
    const wrong = await expectHttpError(authService.login({ email: 'maria@example.test', password: 'wrong password!' }), 401);
    const missing = await expectHttpError(authService.login({ email: 'nobody@example.test', password: 'whatever123' }), 401);
    assert.equal(wrong.message, missing.message); // does not reveal which emails exist
  });

  test('suspended and deactivated accounts cannot log in', async () => {
    const { userId } = await authService.registerMember(good);
    for (const status of ['suspended', 'deactivated']) {
      usersRepository.setStatus(userId, status);
      await expectHttpError(authService.login({ email: good.email, password: good.password }), 403);
    }
  });

  test('front-desk members cannot log in until they claim online access with their member ID', async () => {
    const staff = { id: usersRepository.insert({ role: 'staff', email: 's@x.test', passwordHash: 'x', fullName: 'Desk Staff' }), role: 'staff' };
    const { id, memberCode } = memberService.createWalkIn({ full_name: 'Walk In', email: 'walk@example.test' }, staff);
    await expectHttpError(authService.login({ email: 'walk@example.test', password: '!' }), 401);

    await expectHttpError(authService.registerMember({ ...good, email: 'walk@example.test' }), 400); // needs member ID
    await expectHttpError(authService.registerMember({ ...good, email: 'walk@example.test', member_code: 'FG-999999' }), 400);
    const claimed = await authService.registerMember({ ...good, email: 'walk@example.test', member_code: memberCode.toLowerCase() });
    assert.deepEqual(claimed, { userId: id, claimed: true });
    assert.equal((await authService.login({ email: 'walk@example.test', password: good.password })).id, id);
  });

  test('password change requires the current password and a new, different one', async () => {
    const { userId } = await authService.registerMember(good);
    await expectHttpError(authService.changePassword(userId, { current_password: 'nope', new_password: 'brand new pass 2', confirm_password: 'brand new pass 2' }), 400);
    await expectHttpError(authService.changePassword(userId, { current_password: good.password, new_password: 'brand new pass 2', confirm_password: 'different' }), 400);
    await expectHttpError(authService.changePassword(userId, { current_password: good.password, new_password: good.password, confirm_password: good.password }), 400);
    await authService.changePassword(userId, { current_password: good.password, new_password: 'brand new pass 2', confirm_password: 'brand new pass 2' });
    assert.equal((await authService.login({ email: good.email, password: 'brand new pass 2' })).id, userId);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'user.password.changed'").get().n, 1);
  });
});
