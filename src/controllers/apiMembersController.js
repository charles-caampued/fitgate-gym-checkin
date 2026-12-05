import * as memberService from '../services/memberService.js';
import * as membershipService from '../services/membershipService.js';
import { notFound } from '../utils/errors.js';

/** GET /api/members?q=&status=&page= (staff, owner) */
function list(req, res) {
  const r = memberService.directory(req.query);
  res.json({
    data: r.rows.map(memberService.publicMember),
    meta: { page: r.page, pageSize: r.pageSize, total: r.total, pages: r.pages, q: r.q, status: r.status },
  });
}

/** POST /api/members — front-desk walk-in (staff, owner) */
function create(req, res) {
  const { id } = memberService.createWalkIn(req.body, req.user);
  res.status(201).location(`/api/members/${id}`).json({ data: memberService.detail(id).member });
}

/**
 * GET /api/members/:id — staff/owner see anyone; a member sees only themself.
 * Another member's record answers 404, not 403, so IDs cannot be probed.
 */
function show(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw notFound('No member with that ID.');
  if (req.user.role === 'member' && req.user.id !== id) throw notFound('No member with that ID.');
  const { member, status, periods } = memberService.detail(id);
  res.json({ data: { member, membership: status, periods } });
}

/** GET /api/memberships/me (member) */
function myMembership(req, res) {
  res.json({ data: membershipService.getStatus(req.user.id) });
}

/** PUT /api/members/:id { full_name, phone, emergency_contact_name, emergency_contact_phone } — staff, owner, or the member themself */
function update(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw notFound('No member with that ID.');
  res.json({ data: memberService.updateDetails(id, req.body, req.user) });
}

/** DELETE /api/members/:id — staff, owner. 204 when deleted; 409 when the member has history. */
function remove(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw notFound('No member with that ID.');
  memberService.deleteMember(id, req.user);
  res.status(204).end();
}

/** PATCH /api/members/:id/status (owner) */
function setStatus(req, res) {
  const user = memberService.setAccountStatus(Number(req.params.id), String(req.body.status || ''), req.user);
  res.json({ data: { id: user.id, accountStatus: user.account_status } });
}

export { list, create, show, update, remove, myMembership, setStatus };
