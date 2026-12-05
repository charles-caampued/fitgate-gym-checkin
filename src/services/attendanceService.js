/**
 * Check-in and check-out at the front desk (docs/STAGE0_SPEC.md §8.3).
 *
 *  - Identify by the opaque QR token or the typed member ID (FG-000123).
 *  - Check-in requires: active account, a membership period covering *now*
 *    (validated here, every time — no scheduled job needed), and no open visit.
 *  - The database allows one open visit per member (partial unique index), so two
 *    simultaneous scans cannot both succeed.
 *  - Capacity: "warn" asks staff to confirm and records the override; "block" refuses.
 *  - Check-out is always allowed, even if the membership ended while they trained.
 *  - Forgotten check-outs are closed by staff as a "correction" with a reason and an
 *    explicit time; the system never invents exit times by itself.
 */
import { getDb } from '../db/connection.js';
import * as attendanceRepository from '../repositories/attendanceRepository.js';
import * as membersRepository from '../repositories/membersRepository.js';
import * as settingsRepository from '../repositories/settingsRepository.js';
import * as membershipService from './membershipService.js';
import audit from './auditService.js';
import { crowdLevel } from '../utils/crowd.js';
import { normalizeMemberCode } from '../utils/validate.js';
import { HttpError, badRequest, notFound } from '../utils/errors.js';

function deny(code, message, member = null) {
  return new HttpError(409, message, { code, details: member ? { member: identity(member) } : undefined });
}

/** What the desk sees: enough to match the face, nothing more. */
function identity(m) {
  return {
    id: m.id,
    fullName: m.full_name,
    memberCode: m.member_code,
    initials: m.full_name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase(),
  };
}

/** Resolve a scan or typed ID to a member. */
function resolve({ token, code }) {
  if (token) {
    const t = String(token).trim();
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(t)) throw notFound('This QR code is not a FITGATE member card.');
    const row = getDb().prepare('SELECT user_id FROM member_profiles WHERE qr_token = ?').get(t);
    if (!row) throw notFound('This QR code is not valid. It may be an old card: ask the member to open their current card.');
    return { member: membersRepository.findById(row.user_id), method: 'qr' };
  }
  const normalized = normalizeMemberCode(code);
  if (!normalized) throw badRequest('Enter a member ID like FG-000123, or scan their QR code.');
  const member = membersRepository.findByCode(normalized);
  if (!member) throw notFound(`No member with ID ${normalized}.`);
  return { member, method: 'manual' };
}

function occupancy() {
  const s = settingsRepository.get();
  return { settings: s, ...crowdLevel(attendanceRepository.countOpenVisits(), s.capacity, { quietBelowPct: s.quiet_below_pct, busyFromPct: s.busy_from_pct }) };
}

/**
 * @param {{token?:string, code?:string, override?:boolean}} input
 * @returns {{visit, member, status, occupancy}}
 */
function checkIn(input, staff, now = new Date()) {
  const { member, method } = resolve(input);
  if (member.account_status !== 'active') {
    throw deny('account_inactive', `${member.full_name}'s account is ${member.account_status}. They cannot check in.`, member);
  }
  const status = membershipService.getStatus(member.id, now);
  if (status.state !== 'active') {
    const why = {
      expired: `Membership ended on ${status.expiredAtLabel}. Renew before entry.`,
      scheduled: `Membership starts ${status.startsAtLabel}.`,
      none: 'No paid plan yet. Take a payment first.',
    }[status.state];
    throw deny(`membership_${status.state}`, why, member);
  }

  return getDb().transaction(() => {
    const open = attendanceRepository.findOpenVisit(member.id);
    if (open) throw deny('already_inside', `${member.full_name} is already checked in (since ${new Date(open.checked_in_at).toLocaleTimeString('en-PH', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' })}). Check them out first.`, member);

    const occ = occupancy();
    let override = false;
    if (occ.inside >= occ.capacity) {
      if (occ.settings.capacity_policy === 'block') throw deny('at_capacity', `The gym is full (${occ.inside} of ${occ.capacity}). Ask them to wait.`, member);
      if (!input.override) throw deny('capacity_confirm', `The gym is at capacity (${occ.inside} of ${occ.capacity}). Confirm to let them in anyway.`, member);
      override = true;
    }

    let visitId;
    try {
      visitId = attendanceRepository.insertCheckIn({ memberId: member.id, at: now.toISOString(), method, staffId: staff.id, capacityOverride: override });
    } catch (err) {
      if (/UNIQUE/.test(err.message)) throw deny('already_inside', `${member.full_name} is already checked in.`, member);
      throw err;
    }
    if (override) audit.record(staff.id, 'attendance.capacity_override', 'attendance_visit', visitId, { inside: occ.inside, capacity: occ.capacity });
    return { visit: attendanceRepository.findById(visitId), member: identity(member), status, occupancy: occupancy() };
  })();
}

function checkOut(input, staff, now = new Date()) {
  let member;
  let visit;
  if (input.visitId) {
    visit = attendanceRepository.findById(Number(input.visitId));
    if (!visit) throw notFound('No such visit.');
    member = membersRepository.findById(visit.member_user_id);
  } else {
    member = resolve(input).member;
    visit = attendanceRepository.findOpenVisit(member.id);
  }
  if (!visit || visit.checked_out_at) throw deny('not_inside', `${member.full_name} is not checked in.`, member);
  const changed = attendanceRepository.close(visit.id, { at: now.toISOString(), method: input.token ? 'qr' : 'manual', staffId: staff.id });
  if (!changed) throw deny('not_inside', `${member.full_name} was already checked out.`, member);
  return { visit: attendanceRepository.findById(visit.id), member: identity(member), occupancy: occupancy() };
}

/** Open visits longer than the configured limit (probably forgot to check out). */
function staleVisits(now = new Date()) {
  const hours = settingsRepository.get().stale_visit_hours;
  const cutoff = new Date(now.getTime() - hours * 3600 * 1000).toISOString();
  return attendanceRepository.listOpen().filter((v) => v.checked_in_at < cutoff);
}

/**
 * Staff close a forgotten visit with an explicit time and a reason (audited).
 * `checkedOutAt` must be after check-in and not in the future.
 */
function correct(visitId, { checkedOutAt, reason }, staff, now = new Date()) {
  const visit = attendanceRepository.findById(Number(visitId));
  if (!visit) throw notFound('No such visit.');
  if (visit.checked_out_at) throw new HttpError(409, 'This visit is already closed.', { code: 'already_closed' });
  const text = String(reason || '').trim();
  if (text.length < 5) throw badRequest('Say why you are correcting this visit (at least 5 characters).', { reason: 'Give a short reason.' });
  const at = new Date(checkedOutAt);
  if (Number.isNaN(at.getTime())) throw badRequest('Enter the time they most likely left.', { checked_out_at: 'Enter a valid time.' });
  if (at.toISOString() < visit.checked_in_at) throw badRequest('Check-out cannot be before check-in.', { checked_out_at: 'Must be after check-in.' });
  if (at > now) throw badRequest('Check-out cannot be in the future.', { checked_out_at: 'Must not be in the future.' });
  return getDb().transaction(() => {
    attendanceRepository.close(visit.id, { at: at.toISOString(), method: 'correction', staffId: staff.id, reason: text.slice(0, 300) });
    audit.record(staff.id, 'attendance.corrected', 'attendance_visit', visit.id, { checked_out_at: at.toISOString(), reason: text.slice(0, 300) });
    return attendanceRepository.findById(visit.id);
  })();
}

export { checkIn, checkOut, staleVisits, correct, occupancy, identity, resolve };
