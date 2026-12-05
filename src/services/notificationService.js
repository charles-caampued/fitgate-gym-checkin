import * as membershipsRepository from '../repositories/membershipsRepository.js';
import * as notificationsRepository from '../repositories/notificationsRepository.js';
import { addManilaDays, manilaDateKey, MS_PER_DAY } from '../utils/membershipDates.js';
import { formatManilaDateTime } from '../utils/time.js';

/**
 * Expiry alerts. Safe to run as often as you like: every alert has a dedupe key
 * (type + member + access end date), so each fires once per membership end.
 * Runs at startup, hourly, and when a member opens their dashboard.
 *
 *   expiring_soon  : access ends after today but within 7 days
 *   expiring_today : access ends before the coming Manila midnight
 *   expired        : access ended within the last 7 days (older ones are not re-announced)
 *   staff digest   : one note per Manila day with how many memberships end within 7 days
 */
function runExpiryAlerts(now = new Date()) {
  const nowIso = now.toISOString();
  const endOfToday = addManilaDays(now, 1).toISOString();
  const inSevenDays = new Date(now.getTime() + 7 * MS_PER_DAY).toISOString();
  const weekAgo = new Date(now.getTime() - 7 * MS_PER_DAY).toISOString();
  let created = 0;

  const notify = (member, type, title, body) => {
    const ok = notificationsRepository.insertOnce({
      recipientId: member.member_id,
      audience: 'user',
      type,
      title,
      body,
      link: '/member',
      dedupeKey: `${type}:${member.member_id}:${member.access_until}`,
    });
    if (ok) created += 1;
  };

  for (const m of membershipsRepository.accessEndingBetween(nowIso, endOfToday)) {
    notify(m, 'expiring_today', 'Your membership ends today', `Access ends ${formatManilaDateTime(m.access_until)}. Renew to keep training.`);
  }
  const soon = membershipsRepository.accessEndingBetween(endOfToday, inSevenDays);
  for (const m of soon) {
    notify(m, 'expiring_soon', 'Your membership ends soon', `Access ends ${formatManilaDateTime(m.access_until)}.`);
  }
  for (const m of membershipsRepository.accessEndingBetween(weekAgo, nowIso)) {
    notify(m, 'expired', 'Your membership has ended', `It ended ${formatManilaDateTime(m.access_until)}. Renew at the front desk or online.`);
  }

  const endingThisWeek = membershipsRepository.accessEndingBetween(nowIso, inSevenDays).length;
  if (endingThisWeek > 0) {
    const ok = notificationsRepository.insertOnce({
      audience: 'staff',
      type: 'expiring_digest',
      title: `${endingThisWeek} membership${endingThisWeek === 1 ? '' : 's'} end within 7 days`,
      body: 'Remind these members at the desk.',
      link: '/members?status=expiring',
      dedupeKey: `expiring_digest:${manilaDateKey(now)}`,
    });
    if (ok) created += 1;
  }
  return { created };
}

export default {
  runExpiryAlerts,
  listForUser: notificationsRepository.listForUser,
  listForStaff: notificationsRepository.listForStaff,
  markAllRead: notificationsRepository.markAllRead,
};
