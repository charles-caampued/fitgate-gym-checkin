import * as memberService from '../services/memberService.js';
import { isFormError, safeValues } from '../utils/forms.js';
import * as publicService from '../services/publicService.js';
import * as provider from '../services/payments/provider.js';
import * as attendanceRepository from '../repositories/attendanceRepository.js';

function index(req, res) {
  const result = memberService.directory(req.query);
  res.render('members/index', {
    pageTitle: 'Members',
    result: { ...result, rows: result.rows.map(memberService.publicMember) },
  });
}

function showNew(req, res) {
  res.render('members/new', { pageTitle: 'Register a walk-in', values: {}, errors: {}, error: null });
}

function create(req, res, next) {
  try {
    const { id, memberCode, hasEmail } = memberService.createWalkIn(req.body, req.user);
    req.flash(
      'success',
      `Registered ${memberCode}.${hasEmail ? ' They can set up online access with their email and this member ID.' : ''}`,
    );
    return res.redirect(303, `/members/${id}`);
  } catch (err) {
    if (!isFormError(err)) return next(err);
    return res.status(err.status === 409 ? 409 : 422).render('members/new', {
      pageTitle: 'Register a walk-in',
      values: safeValues(req.body),
      errors: err.details || {},
      error: err.message,
    });
  }
}

function renderShow(req, res, { status = 200, editValues = null, editErrors = {}, editError = null } = {}) {
  const id = Number(req.params.id);
  const data = memberService.detail(Number.isInteger(id) ? id : -1);
  const history = memberService.historyCounts(data.member.id);
  res.status(status).render('members/show', {
    pageTitle: data.member.fullName,
    ...data,
    plans: publicService.getPublicPlans(),
    gcashEnabled: Boolean(provider.getProvider()),
    gcashNote: provider.describe(),
    visits: attendanceRepository.listForMember(data.member.id, 15),
    canDelete: !history.payments && !history.periods && !history.visits,
    editValues: editValues || {
      full_name: data.member.fullName,
      phone: data.member.phone || '',
      emergency_contact_name: data.member.emergencyContactName || '',
      emergency_contact_phone: data.member.emergencyContactPhone || '',
    },
    editErrors,
    editError,
  });
}

function show(req, res) {
  renderShow(req, res);
}

/** POST /members/:id/edit — the page form for PUT /api/members/:id */
function update(req, res, next) {
  try {
    memberService.updateDetails(Number(req.params.id), req.body, req.user);
    req.flash('success', 'Member details saved.');
    return res.redirect(303, `/members/${Number(req.params.id)}`);
  } catch (err) {
    if (!isFormError(err)) return next(err);
    return renderShow(req, res, { status: 422, editValues: safeValues(req.body), editErrors: err.details || {}, editError: err.message });
  }
}

/** POST /members/:id/delete — the page form for DELETE /api/members/:id */
function remove(req, res) {
  const id = Number(req.params.id);
  const { member } = memberService.detail(id);
  memberService.deleteMember(id, req.user);
  req.flash('success', `Deleted ${member.fullName} (${member.memberCode}).`);
  res.redirect(303, '/members');
}

function setStatus(req, res) {
  const user = memberService.setAccountStatus(Number(req.params.id), String(req.body.status || ''), req.user);
  req.flash('success', `Account is now ${user.account_status}.`);
  res.redirect(303, `/members/${user.id}`);
}

export { index, showNew, create, show, update, remove, setStatus };
