/**
 * Crowd level from live occupancy (open visits), not from total check-ins today.
 * Thresholds are percentages of capacity stored in gym_settings.
 *   quiet:    below quiet_below_pct
 *   busy:     at or above busy_from_pct
 *   moderate: in between
 *   full:     at or above capacity
 */
function crowdLevel(inside, capacity, { quietBelowPct = 40, busyFromPct = 75 } = {}) {
  if (!Number.isInteger(inside) || inside < 0) throw new TypeError('inside must be a non-negative integer');
  if (!Number.isInteger(capacity) || capacity <= 0) throw new TypeError('capacity must be a positive integer');

  const pct = Math.round((inside / capacity) * 100);
  let level;
  if (inside >= capacity) level = 'full';
  else if (pct >= busyFromPct) level = 'busy';
  else if (pct >= quietBelowPct) level = 'moderate';
  else level = 'quiet';

  const labels = { quiet: 'Quiet', moderate: 'Moderate', busy: 'Busy', full: 'At capacity' };
  return {
    inside,
    capacity,
    available: Math.max(capacity - inside, 0),
    percent: Math.min(pct, 100),
    level,
    label: labels[level],
  };
}

export { crowdLevel };
