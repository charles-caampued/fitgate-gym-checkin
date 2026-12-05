import * as membershipService from '../services/membershipService.js';
import * as memberService from '../services/memberService.js';
import notificationService from '../services/notificationService.js';
import * as publicService from '../services/publicService.js';
import * as paymentsRepository from '../repositories/paymentsRepository.js';
import * as provider from '../services/payments/provider.js';

function dashboard(req, res) {
  const now = new Date();
  notificationService.runExpiryAlerts(now); // cheap and idempotent: alerts are never late
  const { member } = memberService.detail(req.user.id, now);
  const plans = publicService.getPublicPlans();
  const wanted = plans.find((p) => p.code === req.query.plan) || null;
  res.render('member/dashboard', {
    pageTitle: 'My membership',
    member,
    status: membershipService.getStatus(req.user.id, now),
    notifications: notificationService.listForUser(req.user.id, { limit: 6 }),
    payments: paymentsRepository.listForMember(req.user.id, 5),
    plans,
    wantedPlan: wanted,
    gcashEnabled: Boolean(provider.getProvider()),
    gcashNote: provider.describe(),
  });
}

function markNotificationsRead(req, res) {
  notificationService.markAllRead(req.user.id);
  res.redirect(303, '/member');
}

export { dashboard, markNotificationsRead };
