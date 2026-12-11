import * as analyticsRepository from '../repositories/analyticsRepository.js';
import { manilaParts, manilaToUtc } from '../utils/time.js';
import { formatPeso } from '../utils/money.js';
import { consistencyByMember } from '../utils/consistency.js';

const RANGES = { '7d': 7, '30d': 30, '90d': 90 };

/**
 * Turn query params into a Manila-calendar date range.
 * range=7d|30d|90d (ending today, inclusive) or from=YYYY-MM-DD&to=YYYY-MM-DD (both inclusive).
 */
function parseRange(query = {}, now = new Date()) {
  const today = manilaParts(now);
  const iso = (y, m, d) => manilaToUtc(y, m, d).toISOString();
  const dateRe = /^(\d{4})-(\d{2})-(\d{2})$/;
  const f = dateRe.exec(String(query.from || ''));
  const t = dateRe.exec(String(query.to || ''));
  if (f && t) {
    const fromIso = iso(+f[1], +f[2], +f[3]);
    const toIso = iso(+t[1], +t[2], +t[3] + 1); // inclusive end date
    if (fromIso < toIso && (new Date(toIso) - new Date(fromIso)) / 864e5 <= 366) {
      return { key: 'custom', fromIso, toIso, fromDate: query.from, toDate: query.to, days: Math.round((new Date(toIso) - new Date(fromIso)) / 864e5) };
    }
  }
  const key = RANGES[query.range] ? query.range : '30d';
  const days = RANGES[key];
  const toIso = iso(today.year, today.month, today.day + 1);
  const fromIso = iso(today.year, today.month, today.day + 1 - days);
  const asDate = (i) => new Date(new Date(i).getTime() + 8 * 3600e3).toISOString().slice(0, 10);
  return { key, fromIso, toIso, fromDate: asDate(fromIso), toDate: asDate(new Date(new Date(toIso).getTime() - 1).toISOString()), days };
}

function hourLabel(h) {
  const suffix = h < 12 ? 'AM' : 'PM';
  return `${h % 12 === 0 ? 12 : h % 12} ${suffix}`;
}

/** Fill missing dates so charts show quiet days as zero instead of skipping them. */
function fillDays(rows, range, empty) {
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const out = [];
  for (let i = 0; i < range.days; i += 1) {
    const day = new Date(new Date(range.fromIso).getTime() + 8 * 3600e3 + i * 864e5).toISOString().slice(0, 10);
    out.push({ day, ...empty, ...(byDay.get(day) || {}) });
  }
  return out;
}

function report(query, now = new Date()) {
  const range = parseRange(query, now);
  const byHour = analyticsRepository.checkInsByHour(range.fromIso, range.toIso).map((r) => ({ ...r, label: hourLabel(r.hour) }));
  const totals = analyticsRepository.attendanceTotals(range.fromIso, range.toIso);
  const withVisits = byHour.filter((h) => h.visits > 0);
  const max = Math.max(0, ...byHour.map((h) => h.visits));
  const peak = max > 0 ? byHour.filter((h) => h.visits === max) : [];
  const minNonZero = withVisits.length ? Math.min(...withVisits.map((h) => h.visits)) : 0;
  const quiet = withVisits.filter((h) => h.visits === minNonZero);
  const pay = analyticsRepository.paymentTotals(range.fromIso, range.toIso);
  const todayDate = new Date(now.getTime() + 8 * 3600e3).toISOString().slice(0, 10);
  return {
    range,
    consistency: consistencyByMember({
      periods: analyticsRepository.membershipPeriodsInRange(range.fromIso, range.toIso),
      visitDays: analyticsRepository.visitDaysInRange(range.fromIso, range.toIso),
      fromDate: range.fromDate,
      toDate: range.toDate,
      todayDate,
    }),
    attendance: {
      byHour,
      byDay: fillDays(analyticsRepository.checkInsByDay(range.fromIso, range.toIso), range, { visits: 0, visitors: 0 }),
      totals: { visits: totals.visits, visitors: totals.visitors, avgMinutes: totals.avg_minutes },
      peakHours: peak.map((h) => h.label),
      quietestHours: quiet.map((h) => h.label),
      frequent: analyticsRepository.frequentVisitors(range.fromIso, range.toIso),
    },
    revenue: {
      byDay: fillDays(analyticsRepository.revenueByDay(range.fromIso, range.toIso), range, { cash: 0, gcash: 0 }),
      totals: {
        paid: pay.paid_centavos,
        paidLabel: formatPeso(pay.paid_centavos),
        paidCount: pay.paid_count,
        cash: pay.cash_centavos,
        gcash: pay.gcash_centavos,
        pendingCount: pay.pending_count,
        unsuccessfulCount: pay.unsuccessful_count,
      },
    },
  };
}

export { report, parseRange, hourLabel };
