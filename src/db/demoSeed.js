/**
 * Sample data for the academic demo (ELEC3: at least 20 accounts per role and 20 records
 * per main table). Runs only when DEMO_MODE=true AND DEMO_OWNER/STAFF/MEMBER_PASSWORD are
 * set. Idempotent: does nothing if the demo owner already exists.
 *
 * All people are fictional; emails use the reserved .test domain and phone numbers use the
 * unassigned 0900 000 prefix. Every sample account of a role signs in with that role's
 * demo password (hashed once per role, never stored in plain text).
 *
 * Sample members get backdated CASH payments so the dashboards show every membership
 * state: active, ending soon, ending today, expired, queued renewal, never paid. Each
 * payment goes through paymentService.settle, the same code real payments use, so the
 * receipt, membership period, member notification and audit entry are all genuine.
 */
import config from '../config/index.js';
import { getDb } from './connection.js';
import * as usersRepository from '../repositories/usersRepository.js';
import * as plansRepository from '../repositories/plansRepository.js';
import * as paymentsRepository from '../repositories/paymentsRepository.js';
import * as memberIdentity from '../services/memberIdentity.js';
import { settle } from '../services/paymentService.js';
import * as passwordService from '../services/passwordService.js';
import audit from '../services/auditService.js';
import { MS_PER_DAY } from '../utils/membershipDates.js';
import { manilaParts, manilaToUtc } from '../utils/time.js';

const DEMO_OWNER = 'owner@fitgate.test';
const DEMO_STAFF = 'staff@fitgate.test';
const DEMO_MEMBER = 'member@fitgate.test';

// [name, email, phone, [ [planCode, paidDaysAgo, paidAtManilaHour] ... ], hasLogin]
const SAMPLE_MEMBERS = [
  ['Andrea Reyes', DEMO_MEMBER, '09000000001', [['monthly', 10, 9]], true],
  ['Bryan Santos', 'bryan.santos@example.test', '09000000002', [['monthly', 27, 18]], false],
  ['Carla Mendoza', 'carla.mendoza@example.test', '09000000003', [['monthly', 40, 7]], false],
  ['Dominic Cruz', 'dominic.cruz@example.test', '09000000004', [['annual', 100, 17]], false],
  ['Elaine Garcia', 'elaine.garcia@example.test', null, [['daily', 0, 6]], false],
  ['Francis Villanueva', 'francis.v@example.test', '09000000006', [], false],
  ['Gwen Bautista', 'gwen.bautista@example.test', '09000000007', [['monthly', 25, 8], ['monthly', 2, 19]], false],
  ['Hector Ramos', 'hector.ramos@example.test', '09000000008', [['monthly', 31, 6]], false],
  ['Isabel Aquino', 'isabel.aquino@example.test', '09000000009', [['monthly', 5, 20]], false],
  ['Jomar Dela Cruz', 'jomar.dc@example.test', '09000000010', [['daily', 3, 16]], false],
  ['Katrina Lim', 'katrina.lim@example.test', '09000000011', [['annual', 380, 9]], false],
  ['Leo Navarro', 'leo.navarro@example.test', '09000000012', [['monthly', 29, 10]], false],
];

// Extra fictional members (all can sign in) so every main table holds 20+ rows.
// [name, planCode, paidDaysAgo, paidAtManilaHour]
const EXTRA_MEMBERS = [
  ['Mara Ocampo', 'monthly', 3, 7], ['Nestor Pascual', 'monthly', 12, 18], ['Olivia Sarmiento', 'annual', 60, 6],
  ['Paolo Domingo', 'monthly', 21, 19], ['Queenie Manalo', 'daily', 0, 17], ['Rafael Tolentino', 'monthly', 35, 8],
  ['Sheila Castillo', 'monthly', 6, 20], ['Tristan Agustin', 'annual', 150, 12], ['Ursula Morales', 'monthly', 15, 18],
  ['Victor Salazar', 'monthly', 45, 7], ['Wendy Francisco', 'monthly', 1, 19], ['Xavier Panganiban', 'daily', 2, 18],
];

// Additional fictional owner and staff accounts (the demo owner/staff make 20 each).
const FIRST = ['Adrian', 'Bea', 'Carlo', 'Diana', 'Enzo', 'Faye', 'Gino', 'Hazel', 'Ivan', 'Jessa', 'Kevin', 'Lara', 'Marco', 'Nina', 'Oscar', 'Pia', 'Rico', 'Sara', 'Tomas'];
const LAST_OWNER = ['Abad', 'Bernardo', 'Cabrera', 'Dizon', 'Estrada', 'Flores', 'Gomez', 'Hernandez', 'Ilagan', 'Javier', 'Lacson', 'Macaraeg', 'Nolasco', 'Ortega', 'Perez', 'Quiambao', 'Rivera', 'Soriano', 'Tan'];
const LAST_STAFF = ['Umali', 'Valdez', 'Yap', 'Zamora', 'Alonzo', 'Buenaventura', 'Corpuz', 'De Leon', 'Evangelista', 'Fajardo', 'Gatchalian', 'Hidalgo', 'Ignacio', 'Jimenez', 'Lopez', 'Mercado', 'Natividad', 'Padilla', 'Roxas'];
const emailFor = (name, domain = 'example.test') => `${name.toLowerCase().replace(/[^a-z ]/g, '').trim().replace(/\s+/g, '.')}@${domain}`;

function paidAt(daysAgo, manilaHour, now) {
  const d = new Date(now.getTime() - daysAgo * MS_PER_DAY);
  // set Manila wall-clock hour (UTC+8)
  const utcHour = (manilaHour - 8 + 24) % 24;
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), utcHour, 0, 0));
  return t > now ? new Date(now.getTime() - 60 * 60 * 1000) : t;
}

/**
 * Plausible attendance for the last 28 days: only on days the member had access,
 * clustered around early-morning and after-work peaks, 45–110 minute sessions.
 * Deterministic (seeded), so charts look the same on every demo boot. A few members
 * are inside right now and one visit is left open since last night (stale) so the
 * desk can demonstrate the correction flow.
 */
function seedVisits(staffId, now) {
  let seed = 20261202;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const hours = [6, 6, 7, 7, 7, 8, 12, 12, 16, 17, 17, 18, 18, 18, 18, 19, 19, 19, 20, 20, 21];
  const periods = getDb().prepare("SELECT member_user_id, starts_at, ends_at FROM membership_periods WHERE status = 'active'").all();
  const ins = getDb().prepare(
    `INSERT INTO attendance_visits (member_user_id, checked_in_at, check_in_method, checked_in_by, checked_out_at, check_out_method, checked_out_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const today = manilaParts(now);
  const covered = (memberId, iso) => periods.some((p) => p.member_user_id === memberId && p.starts_at <= iso && p.ends_at > iso);
  const members = [...new Set(periods.map((p) => p.member_user_id))];
  for (let back = 28; back >= 1; back -= 1) {
    for (const memberId of members) {
      if (rand() > 0.42) continue;
      const hour = hours[Math.floor(rand() * hours.length)];
      const start = manilaToUtc(today.year, today.month, today.day - back, hour, Math.floor(rand() * 60));
      if (!covered(memberId, start.toISOString())) continue;
      const end = new Date(start.getTime() + (45 + Math.floor(rand() * 65)) * 60000);
      ins.run(memberId, start.toISOString(), rand() < 0.8 ? 'qr' : 'manual', staffId, end.toISOString(), 'qr', staffId);
    }
  }
  // Inside right now, and one stale visit from early this morning.
  const nowActive = members.filter((m) => covered(m, now.toISOString()));
  nowActive.slice(0, 3).forEach((memberId, i) => {
    const start = new Date(now.getTime() - (20 + i * 25) * 60000);
    ins.run(memberId, start.toISOString(), 'qr', staffId, null, null, null);
  });
  // One member checked in last night and never scanned out (stale visit for the correction demo).
  const lastNight = manilaToUtc(today.year, today.month, today.day - 1, 19, 10);
  const staleMember = members.find((m) => !nowActive.slice(0, 3).includes(m) && covered(m, lastNight.toISOString()));
  if (staleMember) ins.run(staleMember, lastNight.toISOString(), 'manual', staffId, null, null, null);
}

async function seedDemoData({ log = () => {}, now = new Date() } = {}) {
  const pw = config.demoPasswords;
  if (!config.demoMode) return { skipped: 'demo mode is off' };
  if (!pw.owner || !pw.staff || !pw.member) {
    log('Demo accounts not created: set DEMO_OWNER_PASSWORD, DEMO_STAFF_PASSWORD and DEMO_MEMBER_PASSWORD.');
    return { skipped: 'passwords not set' };
  }
  if (usersRepository.emailExists(DEMO_OWNER)) return { skipped: 'already seeded' };

  const [ownerHash, staffHash, memberHash] = await Promise.all([
    passwordService.hash(pw.owner),
    passwordService.hash(pw.staff),
    passwordService.hash(pw.member),
  ]);
  const plans = Object.fromEntries(plansRepository.listAll().map((p) => [p.code, p]));

  getDb().transaction(() => {
    const ownerId = usersRepository.insert({ role: 'owner', email: DEMO_OWNER, passwordHash: ownerHash, fullName: 'Owen Demo Owner' });
    const staffId = usersRepository.insert({ role: 'staff', email: DEMO_STAFF, passwordHash: staffHash, fullName: 'Sofia Demo Staff' });
    FIRST.forEach((first, i) => {
      usersRepository.insert({ role: 'owner', email: emailFor(`${first} ${LAST_OWNER[i]}`), passwordHash: ownerHash, fullName: `${first} ${LAST_OWNER[i]}` });
      usersRepository.insert({ role: 'staff', email: emailFor(`${first} ${LAST_STAFF[i]}`), passwordHash: staffHash, fullName: `${first} ${LAST_STAFF[i]}` });
    });
    audit.record(null, 'demo.seeded', 'system', null, { owner: ownerId, staff: staffId });

    let n = 0;
    const pay = (memberId, code, daysAgo, hour) => {
      n += 1;
      const paymentId = paymentsRepository.insert({
        reference: `FGP-DEMO-${String(n).padStart(4, '0')}`,
        memberId,
        plan: plans[code],
        method: 'cash',
        status: 'pending',
        recordedBy: staffId,
      });
      settle(paymentsRepository.findById(paymentId), { paidAt: paidAt(daysAgo, hour, now).toISOString(), actorId: staffId, via: 'desk' });
    };
    const addMember = (name, email, phone, hasLogin) => {
      const id = usersRepository.insert({
        role: 'member',
        email,
        passwordHash: hasLogin ? memberHash : passwordService.NO_LOGIN,
        fullName: name,
        phone: phone ? `+63${phone.slice(1)}` : null,
      });
      memberIdentity.createProfile(id, { channel: hasLogin ? 'online' : 'front_desk', registeredBy: hasLogin ? null : staffId });
      if (!hasLogin) audit.record(staffId, 'member.registered', 'user', id, { channel: 'front_desk' });
      return id;
    };
    for (const [name, email, phone, payments, hasLogin] of SAMPLE_MEMBERS) {
      const id = addMember(name, email, phone, hasLogin);
      for (const [code, daysAgo, hour] of payments) pay(id, code, daysAgo, hour);
    }
    EXTRA_MEMBERS.forEach(([name, code, daysAgo, hour], i) => {
      const id = addMember(name, emailFor(name), `0900000${String(101 + i).padStart(4, '0')}`, true);
      pay(id, code, daysAgo, hour);
    });
    seedVisits(staffId, now);
  })();
  log(`Sample data created: 20 owners, 20 staff, ${SAMPLE_MEMBERS.length + EXTRA_MEMBERS.length} members (demo logins ${DEMO_OWNER}, ${DEMO_STAFF}, ${DEMO_MEMBER}; passwords from env).`);
  return { created: true };
}

export { seedDemoData, DEMO_OWNER, DEMO_STAFF, DEMO_MEMBER, SAMPLE_MEMBERS, EXTRA_MEMBERS };
