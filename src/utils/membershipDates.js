/**
 * Membership date rules (docs/STAGE0_SPEC.md §8.1), all on the Asia/Manila calendar.
 *
 *   day   : access until the next Manila midnight after the start
 *   month : same local date and time N months later (clamped to month end)
 *   year  : same local date and time N years later (Feb 29 -> Feb 28)
 *
 * Periods are [startsAt, endsAt): start inclusive, end exclusive.
 * A renewal bought while access is still running starts when that access ends,
 * so no day is lost and periods never overlap. A renewal after expiry starts at
 * the moment the payment is verified.
 */
import { manilaParts, manilaToUtc } from './time.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function toDate(value) {
  const d = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (Number.isNaN(d.getTime())) throw new TypeError(`Invalid date: ${value}`);
  return d;
}

function daysInMonth(year, month) {
  // month is 1–12; day 0 of the next month is the last day of this one
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Add calendar months on the Manila wall clock, keeping time of day, clamping the day. */
function addManilaMonths(start, months) {
  const s = toDate(start);
  const p = manilaParts(s);
  const wallMinute = manilaToUtc(p.year, p.month, p.day, p.hour, p.minute).getTime();
  const subMinuteMs = s.getTime() - wallMinute; // seconds + milliseconds survive the trip

  const index = p.year * 12 + (p.month - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const day = Math.min(p.day, daysInMonth(year, month));
  return new Date(manilaToUtc(year, month, day, p.hour, p.minute).getTime() + subMinuteMs);
}

/** The first Manila midnight strictly after `start`, plus (count - 1) more days. */
function addManilaDays(start, count) {
  const p = manilaParts(toDate(start));
  return manilaToUtc(p.year, p.month, p.day + count, 0, 0); // Date.UTC rolls over month/year ends
}

/** End of a period of `count` `unit`s starting at `start`. */
function periodEnd(start, unit, count = 1) {
  if (!Number.isInteger(count) || count < 1) throw new TypeError('count must be a positive integer');
  switch (unit) {
    case 'day':
      return addManilaDays(start, count);
    case 'month':
      return addManilaMonths(start, count);
    case 'year':
      return addManilaMonths(start, count * 12);
    default:
      throw new TypeError(`Unknown duration unit: ${unit}`);
  }
}

/**
 * Where a newly paid period starts and ends.
 * @param {{unit:string,count:number}} duration  snapshot from the payment
 * @param {Date|string} paidAt                   when the payment was verified
 * @param {Date|string|null} accessUntil         latest end of existing periods (null if none)
 */
function computeNewPeriod(duration, paidAt, accessUntil = null) {
  const paid = toDate(paidAt);
  const until = accessUntil ? toDate(accessUntil) : null;
  const startsAt = until && until > paid ? until : paid;
  const endsAt = periodEnd(startsAt, duration.unit, duration.count);
  return { startsAt, endsAt, queued: startsAt > paid };
}

/** Whole days left, rounded up ("ends in 3 hours" counts as 1 day). 0 when ended. */
function daysLeft(endsAt, now = new Date()) {
  const ms = toDate(endsAt).getTime() - toDate(now).getTime();
  return ms <= 0 ? 0 : Math.ceil(ms / MS_PER_DAY);
}

/** True when `endsAt` falls on the same Manila calendar day as `now` (or the stroke of the next midnight). */
function endsTodayManila(endsAt, now = new Date()) {
  const end = toDate(endsAt);
  const n = toDate(now);
  if (end <= n) return false;
  const nextMidnight = addManilaDays(n, 1);
  return end <= nextMidnight;
}

/** "2026-12-02" for a Manila calendar date (used in dedupe keys). */
function manilaDateKey(value) {
  const p = manilaParts(toDate(value));
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export { MS_PER_DAY, daysInMonth, addManilaMonths, addManilaDays, periodEnd, computeNewPeriod, daysLeft, endsTodayManila, manilaDateKey };
