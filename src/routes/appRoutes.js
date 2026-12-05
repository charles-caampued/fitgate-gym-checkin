import express from 'express';
import { requireRole } from '../middleware/auth.js';
import * as memberPortal from '../controllers/memberPortalController.js';
import * as staff from '../controllers/staffController.js';
import * as members from '../controllers/membersController.js';
import * as admin from '../controllers/adminController.js';
import asyncHandler from '../utils/asyncHandler.js';
import * as payments from '../controllers/paymentsController.js';
import * as attendanceCtl from '../controllers/attendanceController.js';
import * as reports from '../controllers/reportsController.js';
import * as cards from '../controllers/cardController.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();
const desk = requireRole('staff', 'owner');
const owner = requireRole('owner');

// Member portal
router.get('/member', requireRole('member'), memberPortal.dashboard);
router.post('/member/notifications/read', requireRole('member'), memberPortal.markNotificationsRead);
router.post('/member/payments/gcash', requireRole('member'), asyncHandler(payments.memberStartGcash));
router.get('/member/card', requireRole('member'), asyncHandler(cards.card));
router.post('/member/card/rotate', requireRole('member'), cards.rotateOwn);

// Notifications (members: their own; staff and owner: desk notes)
router.get('/notifications', requireAuth, cards.notifications);
router.post('/notifications/read', requireAuth, cards.markRead);

// Payments (each handler also checks the viewer may see that payment)
router.get('/payments/:reference(FGP-[A-Z0-9-]+)/pay', requireAuth, payments.payPage);
router.get('/payments/:reference(FGP-[A-Z0-9-]+)/return', requireAuth, asyncHandler(payments.returnPage));
router.get('/payments/:id(\\d+)/receipt', requireAuth, payments.receipt);
router.post('/payments/:reference(FGP-[A-Z0-9-]+)/cancel', requireAuth, payments.cancel);
router.get('/payments/mock/:reference(FGP-[A-Z0-9-]+)', requireAuth, payments.mockPage);
router.post('/payments/mock/:reference(FGP-[A-Z0-9-]+)', requireAuth, payments.mockComplete);

// Front desk (owner can use it too)
router.get('/staff', desk, staff.dashboard);
router.get('/staff/check-in', desk, attendanceCtl.page);
router.post('/staff/check-in', desk, attendanceCtl.submit);
router.post('/staff/visits/:id(\\d+)/check-out', desk, attendanceCtl.checkOutVisit);
router.post('/staff/visits/:id(\\d+)/correct', desk, attendanceCtl.correct);
router.get('/members', desk, members.index);
router.get('/members/new', desk, members.showNew);
router.post('/members', desk, members.create);
router.get('/members/:id(\\d+)', desk, members.show);
router.post('/members/:id(\\d+)/edit', desk, members.update);
router.post('/members/:id(\\d+)/delete', desk, members.remove);
router.post('/members/:id(\\d+)/status', owner, members.setStatus);
router.post('/members/:id(\\d+)/payments/cash', desk, payments.deskRecordCash);
router.post('/members/:id(\\d+)/qr/rotate', desk, cards.rotateForMember);
router.post('/members/:id(\\d+)/payments/gcash', desk, asyncHandler(payments.deskStartGcash));

// Owner
router.get('/admin', owner, admin.dashboard);
router.get('/admin/plans', owner, admin.plans);
router.post('/admin/plans/:id(\\d+)', owner, admin.updatePlan);
router.get('/admin/staff', owner, admin.staff);
router.post('/admin/staff', owner, asyncHandler(admin.createStaff));
router.post('/admin/staff/:id(\\d+)/status', owner, admin.setStaffStatus);
router.get('/admin/audit', owner, admin.auditLog);
router.get('/admin/payments', owner, payments.adminList);
router.get('/admin/analytics', owner, reports.analyticsPage);
router.get('/admin/reports', owner, reports.reportsPage);
router.get('/admin/reports/:type(members|attendance|payments).csv', owner, reports.csv);
router.get('/admin/settings', owner, reports.settingsPage);
router.post('/admin/settings', owner, reports.saveSettings);

export default router;
