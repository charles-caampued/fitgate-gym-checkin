import express from 'express';
import * as publicApi from '../controllers/apiPublicController.js';
import * as authApi from '../controllers/apiAuthController.js';
import * as membersApi from '../controllers/apiMembersController.js';
import * as plansApi from '../controllers/apiPlansController.js';
import * as paymentsApi from '../controllers/apiPaymentsController.js';
import * as attendanceApi from '../controllers/apiAttendanceController.js';
import * as reports from '../controllers/reportsController.js';
import * as cards from '../controllers/cardController.js';
import notificationService from '../services/notificationService.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import asyncHandler from '../utils/asyncHandler.js';

/**
 * JSON API. Same services as the pages. State-changing calls need the session
 * cookie and an X-CSRF-Token header (GET /api/auth/csrf).
 */
function apiRoutes({ limiter }) {
  const router = express.Router();
  const a = asyncHandler;

  // Public, read-only
  router.get('/plans', publicApi.listPlans);
  router.get('/public/crowd', publicApi.crowd);

  // Auth
  router.get('/auth/csrf', authApi.csrf);
  router.post('/auth/register', limiter, a(authApi.register));
  router.post('/auth/login', limiter, a(authApi.login));
  router.post('/auth/logout', requireAuth, authApi.logout);
  router.get('/auth/me', requireAuth, authApi.me);
  router.post('/auth/password', requireAuth, limiter, a(authApi.changePassword));

  // Members
  router.get('/members', requireRole('staff', 'owner'), a(membersApi.list));
  router.post('/members', requireRole('staff', 'owner'), a(membersApi.create));
  router.get('/members/me/card', requireRole('member'), a(cards.cardApi));
  router.get('/members/:id', requireAuth, a(membersApi.show));
  router.put('/members/:id', requireAuth, a(membersApi.update));
  router.delete('/members/:id', requireRole('staff', 'owner'), a(membersApi.remove));
  router.patch('/members/:id/status', requireRole('owner'), a(membersApi.setStatus));
  router.get('/memberships/me', requireRole('member'), a(membersApi.myMembership));

  // Plans (owner)
  router.patch('/plans/:id', requireRole('owner'), a(plansApi.update));

  // Payments (the Xendit webhook is mounted in app.js, before sessions and CSRF)
  router.get('/payments', requireRole('owner'), a(paymentsApi.list));
  router.post('/payments/cash', requireRole('staff', 'owner'), a(paymentsApi.cash));
  router.post('/payments/gcash', requireRole('member', 'staff', 'owner'), a(paymentsApi.gcash));
  router.get('/payments/:id', requireAuth, a(paymentsApi.show));
  router.delete('/payments/:id', requireAuth, a(paymentsApi.cancel));

  // Attendance (front desk)
  const desk = requireRole('staff', 'owner');
  router.post('/attendance/check-in', desk, a(attendanceApi.checkIn));
  router.post('/attendance/check-out', desk, a(attendanceApi.checkOut));
  router.post('/attendance/:id/correct', desk, a(attendanceApi.correct));
  router.get('/attendance/open', desk, a(attendanceApi.open));

  // Analytics and reports (owner)
  router.get('/analytics/attendance', requireRole('owner'), a(reports.analyticsAttendanceApi));
  router.get('/analytics/revenue', requireRole('owner'), a(reports.analyticsRevenueApi));
  router.get('/reports/peak-hours.png', requireRole('owner'), a(reports.peakHourChart));
  router.get('/reports/:type(members|attendance|payments).csv', requireRole('owner'), a(reports.csv));

  // Notifications
  router.get('/notifications', requireAuth, (req, res) => {
    const items = req.user.role === 'member' ? notificationService.listForUser(req.user.id, { limit: 50 }) : notificationService.listForStaff({ limit: 50 });
    res.json({ data: items });
  });
  router.patch('/notifications', requireAuth, (req, res) => {
    if (req.user.role === 'member') notificationService.markAllRead(req.user.id);
    res.status(204).end();
  });
  return router;
}

export default apiRoutes;
