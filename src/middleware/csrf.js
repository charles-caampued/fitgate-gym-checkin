import crypto from 'node:crypto';
import { HttpError } from '../utils/errors.js';

/**
 * Synchronizer-token CSRF protection.
 * A random token lives in the session; every state-changing request must send it
 * back as a hidden "_csrf" form field or an "X-CSRF-Token" header.
 * The Xendit webhook (Stage 3) is mounted before this middleware and is
 * authenticated by the provider's token instead.
 */
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

function tokenFor(req) {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(24).toString('base64url');
  return req.session.csrfToken;
}

function same(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

function csrfProtection(req, res, next) {
  // Lazily create the token only when a page asks for it (keeps anonymous GETs cookie-free).
  res.locals.csrfToken = () => tokenFor(req);
  req.csrfToken = () => tokenFor(req);
  if (SAFE.has(req.method)) return next();
  const sent = (req.body && req.body._csrf) || req.get('x-csrf-token');
  if (!same(sent, req.session && req.session.csrfToken)) {
    return next(new HttpError(403, 'This form expired. Go back, refresh the page and try again.', { code: 'csrf_failed' }));
  }
  return next();
}

export { csrfProtection };
