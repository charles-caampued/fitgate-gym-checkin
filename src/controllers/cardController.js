import * as memberCardService from '../services/memberCardService.js';
import * as memberService from '../services/memberService.js';
import * as membershipService from '../services/membershipService.js';
import * as attendanceRepository from '../repositories/attendanceRepository.js';
import notificationService from '../services/notificationService.js';

/** GET /member/card — digital member card with QR. */
async function card(req, res) {
  const { member } = memberService.detail(req.user.id);
  res.set('Cache-Control', 'no-store');
  res.render('member/card', {
    pageTitle: 'Member card',
    member,
    status: membershipService.getStatus(req.user.id),
    qr: await memberCardService.qrFor(req.user.id),
    visits: attendanceRepository.listForMember(req.user.id, 20),
  });
}

/** GET /api/members/me/card (member) — member code, status and the QR image (goQR or local). */
async function cardApi(req, res) {
  const { member } = memberService.detail(req.user.id);
  const qr = await memberCardService.qrFor(req.user.id);
  res.set('Cache-Control', 'no-store').json({
    data: { memberCode: member.memberCode, membership: membershipService.getStatus(req.user.id), qr: { src: qr.src, source: qr.source } },
  });
}

/** POST /member/card/rotate — member replaces their QR (old screenshots stop working). */
function rotateOwn(req, res) {
  memberCardService.rotate(req.user.id, req.user.id);
  req.flash('success', 'New QR code issued. Old screenshots or printouts no longer work.');
  res.redirect(303, '/member/card');
}

/** POST /members/:id/qr/rotate — staff replace a member's QR (lost phone, shared code). */
function rotateForMember(req, res) {
  memberCardService.rotate(Number(req.params.id), req.user.id);
  req.flash('success', 'QR code replaced. The member must open their card again to get the new one.');
  res.redirect(303, `/members/${Number(req.params.id)}`);
}

/** GET /notifications — members see theirs, staff and owner see desk notes. */
function notifications(req, res) {
  const isMember = req.user.role === 'member';
  res.render('notifications/index', {
    pageTitle: 'Notifications',
    items: isMember ? notificationService.listForUser(req.user.id, { limit: 100 }) : notificationService.listForStaff({ limit: 100 }),
    isMember,
  });
}

function markRead(req, res) {
  if (req.user.role === 'member') notificationService.markAllRead(req.user.id);
  res.redirect(303, '/notifications');
}

export { card, rotateOwn, rotateForMember, notifications, markRead, cardApi };
