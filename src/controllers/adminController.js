import * as attendanceService from '../services/attendanceService.js';
import * as memberService from '../services/memberService.js';
import * as planService from '../services/planService.js';
import * as staffService from '../services/staffService.js';
import audit from '../services/auditService.js';
import notificationService from '../services/notificationService.js';
import * as publicService from '../services/publicService.js';
import * as usersRepository from '../repositories/usersRepository.js';
import { isFormError, safeValues } from '../utils/forms.js';

function dashboard(req, res) {
  const now = new Date();
  res.render('admin/dashboard', {
    pageTitle: 'Owner dashboard',
    counts: memberService.overviewCounts(now),
    staffCount: usersRepository.countByRole('staff'),
    plans: planService.listForAdmin(),
    staffNotes: notificationService.listForStaff({ limit: 5 }),
    recentAudit: audit.list({ limit: 8 }),
    crowd: publicService.getPublicCrowd(now),
    occupancy: attendanceService.occupancy(),
  });
}

function plansView(res, { errors = {}, error = null, editing = null, values = {}, status = 200 } = {}) {
  return res.status(status).render('admin/plans', {
    pageTitle: 'Plans and prices',
    plans: planService.listForAdmin(),
    errors,
    error,
    editing,
    values,
  });
}

function plans(req, res) {
  plansView(res);
}

function updatePlan(req, res, next) {
  try {
    const plan = planService.updatePlan(Number(req.params.id), req.body, req.user);
    req.flash('success', `${plan.name} saved.`);
    return res.redirect(303, '/admin/plans');
  } catch (err) {
    if (!isFormError(err)) return next(err);
    return plansView(res, {
      errors: err.details || {},
      error: err.message,
      editing: Number(req.params.id),
      values: safeValues(req.body),
      status: 422,
    });
  }
}

function staffView(res, { values = {}, errors = {}, error = null, created = null, status = 200 } = {}) {
  if (created) res.set('Cache-Control', 'no-store'); // page shows a temporary password once
  return res.status(status).render('admin/staff', {
    pageTitle: 'Staff accounts',
    staff: staffService.list(),
    values,
    errors,
    error,
    created,
  });
}

function staff(req, res) {
  staffView(res);
}

async function createStaff(req, res, next) {
  try {
    const { id, temporaryPassword } = await staffService.createStaff(req.body, req.user);
    // Shown once on this response only; never stored in plain text or flashed into the session.
    return staffView(res, { created: { id, email: String(req.body.email || '').trim().toLowerCase(), temporaryPassword }, status: 201 });
  } catch (err) {
    if (!isFormError(err)) return next(err);
    return staffView(res, { values: safeValues(req.body), errors: err.details || {}, error: err.message, status: 422 });
  }
}

function setStaffStatus(req, res) {
  const user = staffService.setStatus(Number(req.params.id), String(req.body.status || ''), req.user);
  req.flash('success', `${user.full_name} is now ${user.account_status}.`);
  res.redirect(303, '/admin/staff');
}

function auditLog(req, res) {
  res.render('admin/audit', { pageTitle: 'Audit log', entries: audit.list({ limit: 200 }) });
}

export { dashboard, plans, updatePlan, staff, createStaff, setStaffStatus, auditLog };
