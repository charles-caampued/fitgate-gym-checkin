import { getDb } from '../db/connection.js';
import * as settingsRepository from '../repositories/settingsRepository.js';
import audit from './auditService.js';
import { validate } from '../utils/validate.js';

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Owner edits gym details, hours, capacity and crowd thresholds (audited). */
function update(input, owner) {
  const v = validate(input);
  v.text('gym_name', { label: 'the gym name', required: true, min: 2, max: 60 });
  v.text('tagline', { label: 'the tagline', max: 80 });
  v.text('address', { label: 'the address', max: 200 });
  v.text('contact_phone', { label: 'the phone number', max: 40 });
  v.email('contact_email', { required: false });
  v.text('open_days', { label: 'the open days', required: true, max: 40 });
  for (const f of ['opens_at', 'closes_at']) {
    if (!CLOCK.test(String(input[f] || ''))) v.fail(f, 'Use 24-hour time like 06:00 or 22:30.');
    else v.values[f] = input[f];
  }
  v.positiveInt('capacity', { label: 'capacity', max: 2000 });
  v.positiveInt('quiet_below_pct', { label: 'the quiet threshold', max: 99 });
  v.positiveInt('busy_from_pct', { label: 'the busy threshold', max: 100 });
  v.positiveInt('stale_visit_hours', { label: 'the stale visit limit', max: 24 });
  v.oneOf('capacity_policy', ['warn', 'block'], { label: 'what happens at capacity' });
  if (v.values.quiet_below_pct && v.values.busy_from_pct && v.values.quiet_below_pct >= v.values.busy_from_pct) {
    v.fail('busy_from_pct', '"Busy from" must be higher than "quiet below".');
  }
  const values = v.assert();
  values.show_public_crowd = ['1', 'on', 'true'].includes(String(input.show_public_crowd || '')) ? 1 : 0;
  values.tagline = values.tagline || '';
  values.address = values.address || '';
  values.contact_phone = values.contact_phone || '';
  values.contact_email = values.contact_email || '';

  const before = settingsRepository.get();
  getDb().transaction(() => {
    settingsRepository.update(values, owner.id);
    const changed = Object.fromEntries(Object.keys(values).filter((k) => String(before[k]) !== String(values[k])).map((k) => [k, { from: before[k], to: values[k] }]));
    audit.record(owner.id, 'settings.updated', 'gym_settings', 1, changed);
  })();
  return settingsRepository.get();
}

export default { update, get: settingsRepository.get };
