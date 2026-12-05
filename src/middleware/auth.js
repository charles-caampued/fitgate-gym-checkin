import * as usersRepository from '../repositories/usersRepository.js';
import { HttpError } from '../utils/errors.js';

const HOME_BY_ROLE = { owner: '/admin', staff: '/staff', member: '/member' };

/**
 * Load the signed-in user on every request. Re-reading the row means a
 * suspended or deactivated account loses access immediately, even mid-session.
 */
function loadUser(req, res, next) {
  res.locals.currentUser = null;
  const id = req.session && req.session.userId;
  if (!id) return next();
  const user = usersRepository.findById(id);
  if (!user || user.account_status !== 'active') {
    return req.session.destroy(() => next());
  }
  req.user = user;
  res.locals.currentUser = user;
  res.locals.homePath = HOME_BY_ROLE[user.role];
  return next();
}

function isApi(req) {
  return req.originalUrl.startsWith('/api/');
}

function requireAuth(req, res, next) {
  if (req.user) return next();
  if (isApi(req)) return next(new HttpError(401, 'Log in to continue.', { code: 'unauthorized' }));
  const back = encodeURIComponent(req.originalUrl);
  return res.redirect(303, `/login?next=${back}`);
}

/** Allow only the listed roles. Hidden buttons are cosmetic; this is the real check. */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return requireAuth(req, res, next);
    if (!roles.includes(req.user.role)) {
      return next(new HttpError(403, 'Your account cannot open this page.', { code: 'forbidden' }));
    }
    return next();
  };
}

/**
 * Staff who were given a temporary password must choose their own before anything else.
 */
function enforcePasswordChange(req, res, next) {
  if (!req.user || !req.user.must_change_password) return next();
  const allowed = ['/account/password', '/logout', '/api/auth/csrf', '/api/auth/me', '/api/auth/logout', '/api/auth/password'];
  if (allowed.includes(req.path)) return next();
  if (isApi(req)) return next(new HttpError(403, 'Change your temporary password first.', { code: 'password_change_required' }));
  return res.redirect(303, '/account/password');
}

/** Only redirect to local paths after login (no open redirects). */
function safeNext(value, fallback) {
  const v = String(value || '');
  return v.startsWith('/') && !v.startsWith('//') && !v.startsWith('/\\') ? v : fallback;
}

export { loadUser, requireAuth, requireRole, enforcePasswordChange, safeNext, HOME_BY_ROLE };
