import * as attendance from '../services/attendanceService.js';
import * as attendanceRepository from '../repositories/attendanceRepository.js';
import { manilaToUtc } from '../utils/time.js';
import { isFormError } from '../utils/forms.js';

function deskView(res, { result = null, error = null, status = 200, values = {} } = {}) {
  return res.status(status).render('staff/checkin', {
    pageTitle: 'Check in',
    result,
    error,
    values,
    inside: attendanceRepository.listOpen(),
    occupancy: attendance.occupancy(),
  });
}

/** GET /staff/check-in */
function page(req, res) {
  deskView(res);
}

/** POST /staff/check-in — the no-JavaScript path (typed member ID). The scanner uses the API. */
function submit(req, res, next) {
  const action = req.body.action === 'out' ? 'out' : 'in';
  const input = { code: req.body.code, override: req.body.override === '1' };
  try {
    const r = action === 'in' ? attendance.checkIn(input, req.user) : attendance.checkOut(input, req.user);
    return deskView(res, { result: { action, ...r } });
  } catch (err) {
    if (!isFormError(err) && err.status !== 404) return next(err);
    return deskView(res, { error: { message: err.message, code: err.code, member: err.details && err.details.member }, status: err.status, values: { code: req.body.code } });
  }
}

/** POST /staff/visits/:id/check-out (button in the "inside now" list) */
function checkOutVisit(req, res) {
  const r = attendance.checkOut({ visitId: req.params.id }, req.user);
  req.flash('success', `${r.member.fullName} checked out.`);
  res.redirect(303, req.get('referer') && req.get('referer').includes('/staff') ? new URL(req.get('referer')).pathname : '/staff');
}

/** POST /staff/visits/:id/correct { checked_out_at: "YYYY-MM-DDTHH:MM" (Manila), reason } */
function correct(req, res) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(req.body.checked_out_at || ''));
  const at = m ? manilaToUtc(+m[1], +m[2], +m[3], +m[4], +m[5]).toISOString() : 'invalid';
  try {
    attendance.correct(req.params.id, { checkedOutAt: at, reason: req.body.reason }, req.user);
    req.flash('success', 'Visit closed and the correction was logged.');
  } catch (err) {
    if (!isFormError(err)) throw err;
    req.flash('error', err.message);
  }
  res.redirect(303, '/staff');
}

export { page, submit, checkOutVisit, correct };
