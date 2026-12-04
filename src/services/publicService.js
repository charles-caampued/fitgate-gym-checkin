import * as plansRepository from '../repositories/plansRepository.js';
import * as settingsRepository from '../repositories/settingsRepository.js';
import * as attendanceRepository from '../repositories/attendanceRepository.js';
import { formatPeso, formatPesoNumber } from '../utils/money.js';
import { formatClock, isOpenAt } from '../utils/time.js';
import { crowdLevel } from '../utils/crowd.js';
import content from '../config/content.js';

const DURATION_LABEL = {
  day: { one: 'day', many: 'days' },
  month: { one: 'month', many: 'months' },
  year: { one: 'year', many: 'years' },
};

function describeDuration(unit, count) {
  const label = DURATION_LABEL[unit];
  return count === 1 ? `per ${label.one}` : `per ${count} ${label.many}`;
}

/** Plans as the public site needs them. Prices come straight from the database. */
function getPublicPlans() {
  return plansRepository.listActive().map((p) => ({
    code: p.code,
    name: p.name,
    description: p.description,
    priceCentavos: p.price_centavos,
    price: formatPeso(p.price_centavos),
    priceNumber: formatPesoNumber(p.price_centavos),
    per: describeDuration(p.duration_unit, p.duration_count),
    isDemoPrice: p.is_demo_price === 1,
  }));
}

/** Aggregate-only crowd status. Never includes member identities. */
function getPublicCrowd(now = new Date()) {
  const s = settingsRepository.get();
  if (!s.show_public_crowd) return null;
  const open = isOpenAt(s.opens_at, s.closes_at, now);
  const inside = open ? attendanceRepository.countOpenVisits() : 0;
  return {
    open,
    ...crowdLevel(inside, s.capacity, { quietBelowPct: s.quiet_below_pct, busyFromPct: s.busy_from_pct }),
  };
}

function getGymInfo() {
  const s = settingsRepository.get();
  return {
    name: s.gym_name,
    tagline: s.tagline,
    address: s.address,
    phone: s.contact_phone,
    email: s.contact_email,
    openDays: s.open_days,
    opens: formatClock(s.opens_at),
    closes: formatClock(s.closes_at),
    is24h: s.opens_at === s.closes_at,
    hours: s.opens_at === s.closes_at ? 'Open 24 hours' : `${formatClock(s.opens_at)} to ${formatClock(s.closes_at)}`,
    capacity: s.capacity,
  };
}

/**
 * Savings of the annual plan versus paying monthly for 12 months, computed from
 * current database prices. Returns null when there is no saving to show.
 */
function annualSavings(plans) {
  const monthly = plans.find((p) => p.code === 'monthly');
  const annual = plans.find((p) => p.code === 'annual');
  if (!monthly || !annual) return null;
  const diff = monthly.priceCentavos * 12 - annual.priceCentavos;
  return diff > 0 ? formatPeso(diff) : null;
}

function getLandingViewModel(now = new Date()) {
  const plans = getPublicPlans();
  return {
    gym: getGymInfo(),
    plans,
    annualSavings: annualSavings(plans),
    hasDemoPrices: plans.some((p) => p.isDemoPrice),
    crowd: getPublicCrowd(now),
    content,
  };
}

export { getPublicPlans, getPublicCrowd, getGymInfo, getLandingViewModel, describeDuration, annualSavings };
