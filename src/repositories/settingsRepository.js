import { getDb } from '../db/connection.js';

function get() {
  const row = getDb().prepare('SELECT * FROM gym_settings WHERE id = 1').get();
  if (!row) {
    throw new Error('gym_settings row is missing. Run "npm run seed" after "npm run migrate".');
  }
  return row;
}

const EDITABLE = [
  'gym_name', 'tagline', 'address', 'contact_phone', 'contact_email', 'opens_at', 'closes_at', 'open_days',
  'capacity', 'quiet_below_pct', 'busy_from_pct', 'capacity_policy', 'stale_visit_hours', 'show_public_crowd',
];

function update(values, updatedBy) {
  const cols = EDITABLE.filter((c) => values[c] !== undefined);
  const sets = cols.map((c) => `${c} = @${c}`).join(', ');
  getDb()
    .prepare(`UPDATE gym_settings SET ${sets}, updated_by = @updated_by, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = 1`)
    .run({ ...Object.fromEntries(cols.map((c) => [c, values[c]])), updated_by: updatedBy });
}

export { get, update, EDITABLE };
