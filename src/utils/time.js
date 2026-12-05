/**
 * Time helpers for Asia/Manila.
 *
 * Storage: UTC ISO strings. Business boundaries (opening hours, "today",
 * peak hour buckets, membership expiry) use Manila local time.
 * The Philippines has observed no daylight saving time since 1978, so Manila
 * is a constant UTC+08:00; arithmetic uses that fixed offset and display uses Intl.
 */

const TIMEZONE = 'Asia/Manila';
const MANILA_OFFSET_MINUTES = 8 * 60;
const MS_PER_MINUTE = 60 * 1000;

function toDate(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) throw new TypeError(`Invalid date: ${value}`);
  return d;
}

function nowIso() {
  return new Date().toISOString();
}

/** Calendar fields of an instant as seen on a Manila wall clock. */
function manilaParts(value = new Date()) {
  const shifted = new Date(toDate(value).getTime() + MANILA_OFFSET_MINUTES * MS_PER_MINUTE);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1, // 1–12
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    weekday: shifted.getUTCDay(), // 0 = Sunday
  };
}

/** Convert a Manila wall-clock time to a UTC Date. Month is 1–12. */
function manilaToUtc(year, month, day, hour = 0, minute = 0) {
  return new Date(Date.UTC(year, month - 1, day, hour, minute) - MANILA_OFFSET_MINUTES * MS_PER_MINUTE);
}

/** Minutes since Manila midnight for "HH:MM". */
function parseClock(hhmm) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm));
  if (!match) throw new TypeError(`Invalid clock time: ${hhmm}`);
  return Number(match[1]) * 60 + Number(match[2]);
}

/** "06:00" -> "6:00 AM" */
function formatClock(hhmm) {
  const total = parseClock(hhmm);
  const h24 = Math.floor(total / 60);
  const m = total % 60;
  const suffix = h24 < 12 ? 'AM' : 'PM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/**
 * Is the gym open at `now`? Supports hours that cross midnight (e.g. 18:00–02:00).
 * opens === closes is treated as open 24 hours.
 */
function isOpenAt(opensAt, closesAt, now = new Date()) {
  const open = parseClock(opensAt);
  const close = parseClock(closesAt);
  const { hour, minute } = manilaParts(now);
  const t = hour * 60 + minute;
  if (open === close) return true;
  if (open < close) return t >= open && t < close;
  return t >= open || t < close;
}

const dateFormatter = new Intl.DateTimeFormat('en-PH', {
  timeZone: TIMEZONE,
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});
const dateTimeFormatter = new Intl.DateTimeFormat('en-PH', {
  timeZone: TIMEZONE,
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

function formatManilaDate(value) {
  return dateFormatter.format(toDate(value));
}

function formatManilaDateTime(value) {
  return dateTimeFormatter.format(toDate(value));
}

export { TIMEZONE, MANILA_OFFSET_MINUTES, nowIso, manilaParts, manilaToUtc, parseClock, formatClock, isOpenAt, formatManilaDate, formatManilaDateTime };
