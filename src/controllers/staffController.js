import * as memberService from '../services/memberService.js';
import notificationService from '../services/notificationService.js';
import * as membersRepository from '../repositories/membersRepository.js';
import * as publicService from '../services/publicService.js';
import * as attendance from '../services/attendanceService.js';
import * as attendanceRepository from '../repositories/attendanceRepository.js';

function dashboard(req, res) {
  const now = new Date();
  res.render('staff/dashboard', {
    pageTitle: 'Front desk',
    counts: memberService.overviewCounts(now),
    expiring: memberService.directory({ status: 'expiring' }, now).rows.slice(0, 8).map(memberService.publicMember),
    recent: membersRepository.recentRegistrations(6, now.toISOString()).map(memberService.publicMember),
    staffNotes: notificationService.listForStaff({ limit: 5 }),
    crowd: publicService.getPublicCrowd(now),
    occupancy: attendance.occupancy(),
    inside: attendanceRepository.listOpen(),
    stale: attendance.staleVisits(now),
    recentVisits: attendanceRepository.recent(8),
  });
}

export { dashboard };
