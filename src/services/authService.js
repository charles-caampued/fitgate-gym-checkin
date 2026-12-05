import { getDb } from '../db/connection.js';
import * as usersRepository from '../repositories/usersRepository.js';
import * as membersRepository from '../repositories/membersRepository.js';
import * as passwordService from './passwordService.js';
import * as memberIdentity from './memberIdentity.js';
import audit from './auditService.js';
import { validate } from '../utils/validate.js';
import { HttpError, badRequest, conflict } from '../utils/errors.js';

const LOGIN_FAILED = 'Email or password is incorrect.';

/**
 * Online self-registration (always role "member"; the role is never read from input).
 * If the email belongs to a front-desk member who has no online access yet, they can
 * claim the account by also entering the member ID printed on their card.
 */
async function registerMember(input) {
  const v = validate(input).name('full_name').email('email').phone('phone').password('password').memberCode('member_code');
  const values = v.assert();

  const unclaimed = membersRepository.findUnclaimedByEmail(values.email);
  if (unclaimed) {
    if (!values.member_code) {
      throw badRequest('This email was registered at the front desk.', {
        member_code: 'Enter the member ID from the front desk (for example FG-000123) to set up online access.',
      });
    }
    if (values.member_code !== unclaimed.member_code) {
      throw badRequest('That member ID does not match this email.', { member_code: 'Check the member ID on your card.' });
    }
    const passwordHash = await passwordService.hash(values.password);
    getDb().transaction(() => {
      usersRepository.updatePassword(unclaimed.id, passwordHash);
      audit.record(unclaimed.id, 'member.online_access.claimed', 'user', unclaimed.id);
    })();
    return { userId: unclaimed.id, claimed: true };
  }

  if (usersRepository.emailExists(values.email)) {
    throw conflict('An account with this email already exists. Log in instead.', 'email_taken');
  }

  const passwordHash = await passwordService.hash(values.password);
  const userId = getDb().transaction(() => {
    const id = usersRepository.insert({
      role: 'member',
      email: values.email,
      passwordHash,
      fullName: values.full_name,
      phone: values.phone,
    });
    memberIdentity.createProfile(id, { channel: 'online' });
    audit.record(id, 'member.registered', 'user', id, { channel: 'online' });
    return id;
  })();
  return { userId, claimed: false };
}

/** Returns the user (without hash) or throws a generic 401. */
async function login(input) {
  const email = String((input && input.email) || '').trim().toLowerCase();
  const password = String((input && input.password) || '');
  const user = email ? usersRepository.findAuthByEmail(email) : null;
  const ok = await passwordService.verify(password, user ? user.password_hash : null);
  if (!user || !ok) throw new HttpError(401, LOGIN_FAILED, { code: 'invalid_credentials' });
  if (user.account_status !== 'active') {
    // Same wording for suspended and deactivated: tell them who can help, nothing more.
    throw new HttpError(403, 'This account is not active. Ask the front desk for help.', { code: 'account_inactive' });
  }
  usersRepository.touchLogin(user.id);
  const { password_hash: _hash, ...safe } = user;
  return safe;
}

async function changePassword(userId, input) {
  const v = validate(input).password('new_password', { label: 'a new password' });
  if (String(input.new_password || '') !== String(input.confirm_password || '')) {
    v.fail('confirm_password', 'The two new passwords do not match.');
  }
  if (!String(input.current_password || '')) v.fail('current_password', 'Enter your current password.');
  const values = v.assert();

  const user = usersRepository.findAuthById(userId);
  if (!user || !(await passwordService.verify(input.current_password, user.password_hash))) {
    throw badRequest('Your current password is not correct.', { current_password: 'Your current password is not correct.' });
  }
  if (await passwordService.verify(values.new_password, user.password_hash)) {
    throw badRequest('Choose a password you have not used here.', { new_password: 'Use a different password from your current one.' });
  }
  const passwordHash = await passwordService.hash(values.new_password);
  getDb().transaction(() => {
    usersRepository.updatePassword(userId, passwordHash, { mustChangePassword: 0 });
    audit.record(userId, 'user.password.changed', 'user', userId);
  })();
}

export { registerMember, login, changePassword, LOGIN_FAILED };
