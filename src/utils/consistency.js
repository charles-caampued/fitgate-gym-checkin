/**
 * Membership consistency: on how many of the days a member paid for did they
 * actually check in? Pure functions only (no database), so they are unit-tested.
 *
 * Days are Manila calendar dates (YYYY-MM-DD). A day counts as "covered" when an
 * active membership period includes the start of that Manila day, and only days
 * up to today count, so future days never lower anyone's score.
 */

const MANILA_OFFSET = '+08:00';

/** Consistency band from a percentage. Thresholds are a reporting convention. */
function bandFor(percent) {
  if (percent === null) return 'No paid days';
  if (percent === 0) return 'Never came';
  if (percent >= 70) return 'Regular';
  if (percent >= 30) return 'Irregular';
  return 'Rare';
}

/** Every calendar date from fromDate to toDate inclusive, as YYYY-MM-DD. */
function dateStrings(fromDate, toDate) {
  const out = [];
  const end = Date.parse(`${toDate}T00:00:00Z`);
  for (let t = Date.parse(`${fromDate}T00:00:00Z`); t <= end; t += 864e5) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

/**
 * @param {object} input
 * @param {Array<{memberId:number, memberName:string, memberCode:string, startsAt:string, endsAt:string}>} input.periods
 *   Active membership periods that overlap the range (starts inclusive, ends exclusive, ISO strings).
 * @param {Array<{memberId:number, day:string}>} input.visitDays
 *   Distinct check-in days per member (Manila YYYY-MM-DD).
 * @param {string} input.fromDate first day of the range (YYYY-MM-DD)
 * @param {string} input.toDate last day of the range (YYYY-MM-DD)
 * @param {string} input.todayDate today in Manila (YYYY-MM-DD); later days are ignored
 * @returns {{members: Array, totals: {members:number, coveredDays:number, attendedDays:number, percent:number|null, neverCame:number}}}
 */
function consistencyByMember({ periods, visitDays, fromDate, toDate, todayDate }) {
  const lastDay = toDate < todayDate ? toDate : todayDate;
  const days = lastDay < fromDate ? [] : dateStrings(fromDate, lastDay);
  const memberMeta = new Map();
  const periodsByMember = new Map();
  for (const p of periods) {
    memberMeta.set(p.memberId, { name: p.memberName, code: p.memberCode });
    if (!periodsByMember.has(p.memberId)) periodsByMember.set(p.memberId, []);
    periodsByMember.get(p.memberId).push({ start: Date.parse(p.startsAt), end: Date.parse(p.endsAt) });
  }
  const visitsByMember = new Map();
  for (const v of visitDays) {
    if (!visitsByMember.has(v.memberId)) visitsByMember.set(v.memberId, new Set());
    visitsByMember.get(v.memberId).add(v.day);
  }

  const members = [];
  for (const [memberId, spans] of periodsByMember) {
    const visited = visitsByMember.get(memberId) || new Set();
    let coveredDays = 0;
    let attendedDays = 0;
    for (const day of days) {
      const dayStart = Date.parse(`${day}T00:00:00${MANILA_OFFSET}`);
      if (!spans.some((s) => s.start <= dayStart && dayStart < s.end)) continue;
      coveredDays += 1;
      if (visited.has(day)) attendedDays += 1;
    }
    if (coveredDays === 0) continue;
    const percent = Math.round((attendedDays / coveredDays) * 100);
    const meta = memberMeta.get(memberId);
    members.push({ memberId, name: meta.name, code: meta.code, coveredDays, attendedDays, percent, band: bandFor(percent) });
  }

  // Least consistent first, so paying members who do not come in appear at the top.
  members.sort((a, b) => a.percent - b.percent || a.name.localeCompare(b.name));

  const coveredTotal = members.reduce((sum, m) => sum + m.coveredDays, 0);
  const attendedTotal = members.reduce((sum, m) => sum + m.attendedDays, 0);
  return {
    members,
    totals: {
      members: members.length,
      coveredDays: coveredTotal,
      attendedDays: attendedTotal,
      percent: coveredTotal ? Math.round((attendedTotal / coveredTotal) * 100) : null,
      neverCame: members.filter((m) => m.attendedDays === 0).length,
    },
  };
}

export { consistencyByMember, bandFor, dateStrings };
