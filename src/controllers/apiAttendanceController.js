import * as attendance from '../services/attendanceService.js';
import * as attendanceRepository from '../repositories/attendanceRepository.js';

/** POST /api/attendance/check-in { token | code, override? } */
function checkIn(req, res) {
  const r = attendance.checkIn({ token: req.body.token, code: req.body.code, override: req.body.override === true || req.body.override === '1' }, req.user);
  res.status(201).json({ data: { visitId: r.visit.id, checkedInAt: r.visit.checked_in_at, member: r.member, accessUntil: r.status.accessUntil, daysLeft: r.status.daysLeft, occupancy: pickOcc(r.occupancy) } });
}

/** POST /api/attendance/check-out { token | code | visitId } */
function checkOut(req, res) {
  const r = attendance.checkOut({ token: req.body.token, code: req.body.code, visitId: req.body.visitId }, req.user);
  res.json({ data: { visitId: r.visit.id, checkedOutAt: r.visit.checked_out_at, member: r.member, occupancy: pickOcc(r.occupancy) } });
}

/** POST /api/attendance/:id/correct { checkedOutAt (ISO), reason } */
function correct(req, res) {
  const v = attendance.correct(req.params.id, { checkedOutAt: req.body.checkedOutAt, reason: req.body.reason }, req.user);
  res.json({ data: { visitId: v.id, checkedOutAt: v.checked_out_at, method: v.check_out_method } });
}

/** GET /api/attendance/open */
function open(req, res) {
  res.set('Cache-Control', 'no-store').json({ data: attendanceRepository.listOpen(), meta: pickOcc(attendance.occupancy()) });
}

function pickOcc(o) {
  return { inside: o.inside, capacity: o.capacity, available: o.available, level: o.level, label: o.label };
}

export { checkIn, checkOut, correct, open };
