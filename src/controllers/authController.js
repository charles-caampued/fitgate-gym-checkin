import * as authService from '../services/authService.js';
import * as publicService from '../services/publicService.js';
import { safeNext, HOME_BY_ROLE } from '../middleware/auth.js';
import { isFormError, safeValues } from '../utils/forms.js';

/** Start a fresh session for this user (prevents session fixation). */
function signIn(req, userId) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.userId = userId;
      return req.session.save((e) => (e ? reject(e) : resolve()));
    });
  });
}

function showLogin(req, res) {
  if (req.user) return res.redirect(303, HOME_BY_ROLE[req.user.role]);
  return res.render('auth/login', {
    pageTitle: `Log in — ${res.locals.brand.name}`,
    bodyClass: 'page-auth',
    values: {},
    error: null,
    next: safeNext(req.query.next, ''),
  });
}

async function login(req, res, next) {
  try {
    const user = await authService.login(req.body);
    await signIn(req, user.id);
    return res.redirect(303, safeNext(req.body.next, HOME_BY_ROLE[user.role]));
  } catch (err) {
    if (!isFormError(err)) return next(err);
    return res.status(err.status === 403 ? 403 : 401).render('auth/login', {
      pageTitle: `Log in — ${res.locals.brand.name}`,
      bodyClass: 'page-auth',
      values: { email: String(req.body.email || '') },
      error: err.message,
      next: safeNext(req.body.next, ''),
    });
  }
}

function logout(req, res, next) {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('fitgate.sid');
    return res.redirect(303, '/');
  });
}

function registerView(res, { values = {}, errors = {}, error = null, status = 200 }) {
  const plans = publicService.getPublicPlans();
  const selectedPlan = plans.some((p) => p.code === values.plan) ? values.plan : 'monthly';
  return res.status(status).render('auth/register', {
    pageTitle: `Become a member — ${res.locals.brand.name}`,
    bodyClass: 'page-auth',
    plans,
    selectedPlan,
    values,
    errors,
    error,
  });
}

function showRegister(req, res) {
  if (req.user) return res.redirect(303, HOME_BY_ROLE[req.user.role]);
  return registerView(res, { values: { plan: String(req.query.plan || '') } });
}

async function register(req, res, next) {
  try {
    const { userId, claimed } = await authService.registerMember(req.body);
    await signIn(req, userId);
    req.flash('success', claimed ? 'Online access is set up. Welcome back.' : 'Your account is ready. Welcome to the gym.');
    const plan = String(req.body.plan || '');
    return res.redirect(303, `/member${/^(daily|monthly|annual)$/.test(plan) ? `?plan=${plan}` : ''}`);
  } catch (err) {
    if (!isFormError(err)) return next(err);
    return registerView(res, {
      values: safeValues(req.body),
      errors: err.details || {},
      error: err.message,
      status: err.status === 409 ? 409 : 422,
    });
  }
}

function showPassword(req, res) {
  res.render('account/password', { pageTitle: 'Change password', errors: {}, error: null });
}

async function changePassword(req, res, next) {
  try {
    await authService.changePassword(req.user.id, req.body);
    req.flash('success', 'Password changed.');
    return res.redirect(303, HOME_BY_ROLE[req.user.role]);
  } catch (err) {
    if (!isFormError(err)) return next(err);
    return res.status(422).render('account/password', {
      pageTitle: 'Change password',
      errors: err.details || {},
      error: err.message,
    });
  }
}

function dashboard(req, res) {
  res.redirect(303, HOME_BY_ROLE[req.user.role]);
}

export { showLogin, login, logout, showRegister, register, showPassword, changePassword, dashboard, signIn };
