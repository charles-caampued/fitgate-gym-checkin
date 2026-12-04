import { getDb } from '../db/connection.js';
import * as usersRepository from '../repositories/usersRepository.js';
import * as passwordService from './passwordService.js';
import audit from './auditService.js';
import { validate } from '../utils/validate.js';
import { conflict, notFound, badRequest, forbidden } from '../utils/errors.js';

function list() {
  return usersRepository.listByRole(['owner', 'staff']);
}

/**
 * Owner creates a staff account. A temporary password is returned ONCE so the
 * owner can hand it over; the staff member must change it at first login.
 * There is no public staff/owner sign-up.
 */
async function createStaff(input, owner) {
  if (owner.role !== 'owner') throw forbidden();
  const values = validate(input).name('full_name').email('email').phone('phone').assert();
  if (usersRepository.emailExists(values.email)) throw conflict('An account with this email already exists.', 'email_taken');
  const temporaryPassword = passwordService.temporaryPassword();
  const passwordHash = await passwordService.hash(temporaryPassword);
  const id = getDb().transaction(() => {
    const newId = usersRepository.insert({
      role: 'staff',
      email: values.email,
      passwordHash,
      fullName: values.full_name,
      phone: values.phone,
      mustChangePassword: 1,
    });
    audit.record(owner.id, 'staff.created', 'user', newId);
    return newId;
  })();
  return { id, temporaryPassword };
}

function setStatus(staffId, status, owner) {
  if (owner.role !== 'owner') throw forbidden();
  if (!['active', 'suspended', 'deactivated'].includes(status)) throw badRequest('Choose a valid account status.');
  const user = usersRepository.findById(staffId);
  if (!user || user.role !== 'staff') throw notFound('No staff account with that ID.');
  if (user.account_status === status) return user;
  getDb().transaction(() => {
    usersRepository.setStatus(staffId, status);
    audit.record(owner.id, `staff.account.${status}`, 'user', staffId, { from: user.account_status });
  })();
  return usersRepository.findById(staffId);
}

export { list, createStaff, setStatus };
