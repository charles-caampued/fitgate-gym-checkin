import { getDb } from '../db/connection.js';
import * as usersRepository from '../repositories/usersRepository.js';
import * as membersRepository from '../repositories/membersRepository.js';
import * as membershipsRepository from '../repositories/membershipsRepository.js';
import * as paymentsRepository from '../repositories/paymentsRepository.js';
import * as membershipService from './membershipService.js';
import * as memberIdentity from './memberIdentity.js';
import * as passwordService from './passwordService.js';
import audit from './auditService.js';
import { validate } from '../utils/validate.js';
import { conflict, notFound, forbidden, badRequest } from '../utils/errors.js';
import { MS_PER_DAY } from '../utils/membershipDates.js';
import events from './events.js';

const STATUS_FILTERS = ['all', 'active', 'expiring', 'expired', 'scheduled', 'none'];

/**
 * Front-desk registration. Email is optional: walk-ins without one get an
 * internal placeholder address and no online login until they claim it.
 */
function createWalkIn(input, staffUser) {
  const v = validate(input).name('full_name').email('email', { required: false }).phone('phone');
  v.text('emergency_contact_name', { label: 'the emergency contact name', max: 120 });
  v.phone('emergency_contact_phone');
  const values = v.assert();

  if (values.email && usersRepository.emailExists(values.email)) {
    throw conflict('A member with this email already exists. Search the directory instead.', 'email_taken');
  }

  return getDb().transaction(() => {
    const placeholder = `walkin-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}@no-login.invalid`;
    const id = usersRepository.insert({
      role: 'member',
      email: values.email || placeholder,
      passwordHash: passwordService.NO_LOGIN,
      fullName: values.full_name,
      phone: values.phone,
    });
    const memberCode = memberIdentity.createProfile(id, { channel: 'front_desk', registeredBy: staffUser.id });
    if (values.emergency_contact_name || values.emergency_contact_phone) {
      getDb()
        .prepare('UPDATE member_profiles SET emergency_contact_name = ?, emergency_contact_phone = ? WHERE user_id = ?')
        .run(values.emergency_contact_name, values.emergency_contact_phone, id);
    }
    audit.record(staffUser.id, 'member.registered', 'user', id, { channel: 'front_desk' });
    return { id, memberCode, hasEmail: Boolean(values.email) };
  })();
}

function directory(query = {}, now = new Date()) {
  const q = String(query.q || '').trim().slice(0, 80);
  const status = STATUS_FILTERS.includes(query.status) ? query.status : 'all';
  const page = Math.max(1, Math.min(10000, parseInt(query.page, 10) || 1));
  const soonUntil = new Date(now.getTime() + membershipService.EXPIRING_SOON_DAYS * MS_PER_DAY).toISOString();
  const result = membersRepository.search({ q, status, page, now: now.toISOString(), soonUntil });
  return { ...result, q, status, filters: STATUS_FILTERS };
}

function overviewCounts(now = new Date()) {
  const soonUntil = new Date(now.getTime() + membershipService.EXPIRING_SOON_DAYS * MS_PER_DAY).toISOString();
  const c = membersRepository.counts(now.toISOString(), soonUntil);
  return {
    total: c.total || 0,
    active: c.active || 0,
    expired: c.expired || 0,
    neverPaid: c.never_paid || 0,
    scheduled: c.scheduled || 0,
    expiringSoon: c.expiring_soon || 0,
  };
}

/** Everything the member detail page needs. Staff and owner only (enforced by routes). */
function detail(memberId, now = new Date()) {
  const member = membersRepository.findById(memberId, now.toISOString());
  if (!member) throw notFound('No member with that ID.');
  return {
    member: publicMember(member),
    status: membershipService.getStatus(memberId, now),
    periods: membershipsRepository.listForMember(memberId),
    payments: paymentsRepository.listForMember(memberId),
  };
}

/**
 * Edit a member's contact details (PUT: the whole editable set is replaced). Staff and the owner
 * can edit any member; a member can edit only their own details. Email is not editable here
 * because it is the login name.
 */
function updateDetails(memberId, input, actor) {
  const user = usersRepository.findById(memberId);
  if (!user || user.role !== 'member') throw notFound('No member with that ID.');
  if (actor.role === 'member' && actor.id !== memberId) throw notFound('No member with that ID.');
  const v = validate(input).name('full_name').phone('phone');
  v.text('emergency_contact_name', { label: 'the emergency contact name', max: 120 });
  v.phone('emergency_contact_phone');
  const values = v.assert();
  getDb().transaction(() => {
    usersRepository.updateProfile(memberId, { fullName: values.full_name, phone: values.phone });
    getDb()
      .prepare('UPDATE member_profiles SET emergency_contact_name = ?, emergency_contact_phone = ? WHERE user_id = ?')
      .run(values.emergency_contact_name || null, values.emergency_contact_phone || null, memberId);
    audit.record(actor.id, 'member.updated', 'user', memberId, { fields: ['full_name', 'phone', 'emergency_contact'] });
  })();
  return detail(memberId).member;
}

/** How much history a member has. Members with any payment, plan or visit can never be deleted. */
function historyCounts(memberId) {
  const one = (sql) => getDb().prepare(sql).get(memberId).n;
  return {
    payments: one('SELECT COUNT(*) AS n FROM payments WHERE member_user_id = ?'),
    periods: one('SELECT COUNT(*) AS n FROM membership_periods WHERE member_user_id = ?'),
    visits: one('SELECT COUNT(*) AS n FROM attendance_visits WHERE member_user_id = ?'),
  };
}

/**
 * Delete a member registered by mistake (staff, owner). Only possible while they have no
 * payments, plans or visits: financial and attendance history is never deleted (409 instead;
 * deactivate the account). Their notifications go with them; the audit log keeps a record.
 */
function deleteMember(memberId, actor) {
  if (!['staff', 'owner'].includes(actor.role)) throw forbidden();
  const user = usersRepository.findById(memberId);
  if (!user || user.role !== 'member') throw notFound('No member with that ID.');
  const h = historyCounts(memberId);
  if (h.payments || h.periods || h.visits) {
    throw conflict('This member has payment or visit history, so the record must be kept. Deactivate the account instead.', 'member_has_history');
  }
  try {
    getDb().transaction(() => {
      getDb().prepare('DELETE FROM notifications WHERE recipient_user_id = ?').run(memberId);
      getDb().prepare('DELETE FROM member_profiles WHERE user_id = ?').run(memberId);
      getDb().prepare("DELETE FROM users WHERE id = ? AND role = 'member'").run(memberId);
      audit.record(actor.id, 'member.deleted', 'user', memberId, { name: user.full_name });
    })();
  } catch (err) {
    if (/FOREIGN KEY/i.test(err.message)) {
      throw conflict('This member is referenced by other records, so it must be kept. Deactivate the account instead.', 'member_has_history');
    }
    throw err;
  }
  events.emit('member:deleted', { memberId, by: actor.id });
}

/** Owner-only: suspend, deactivate or reactivate. Records are kept; nothing is deleted. */
function setAccountStatus(memberId, status, owner) {
  if (!['active', 'suspended', 'deactivated'].includes(status)) throw badRequest('Choose a valid account status.');
  const user = usersRepository.findById(memberId);
  if (!user || user.role !== 'member') throw notFound('No member with that ID.');
  if (owner.role !== 'owner') throw forbidden();
  if (user.account_status === status) return user;
  getDb().transaction(() => {
    usersRepository.setStatus(memberId, status);
    audit.record(owner.id, `member.account.${status}`, 'user', memberId, { from: user.account_status });
  })();
  return usersRepository.findById(memberId);
}

/** Strip fields that must never leave the server. */
function publicMember(m) {
  const hasEmail = m.email && !m.email.endsWith('@no-login.invalid');
  return {
    id: m.id,
    memberCode: m.member_code,
    fullName: m.full_name,
    email: hasEmail ? m.email : null,
    phone: m.phone,
    accountStatus: m.account_status,
    membershipState: m.membership_state,
    accessUntil: m.access_until,
    hasOnlineAccess: Boolean(m.has_online_access),
    registrationChannel: m.registration_channel,
    emergencyContactName: m.emergency_contact_name || null,
    emergencyContactPhone: m.emergency_contact_phone || null,
    createdAt: m.created_at,
    lastLoginAt: m.last_login_at,
  };
}

export { createWalkIn, directory, overviewCounts, detail, updateDetails, historyCounts, deleteMember, setAccountStatus, publicMember, STATUS_FILTERS };
