import config from '../config/index.js';
import { templateLocals } from './locals.js';

// Errors can happen before templateLocals ran (e.g. in body parsing); make sure views have their locals.
function ensureLocals(req, res) {
  if (!res.locals.brand) templateLocals(req, res, () => {});
}

import { HttpError } from '../utils/errors.js';

function wantsJson(req) {
  return req.path.startsWith('/api/') || req.path === '/healthz' || req.accepts(['html', 'json']) === 'json';
}

function notFound(req, res) {
  if (wantsJson(req)) {
    return res.status(404).json({ error: { code: 'not_found', message: 'No such endpoint.' } });
  }
  ensureLocals(req, res);
  return res.status(404).render('errors/404', { pageTitle: 'Page not found' });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 600 ? err.status : 500;
  const exposed = status < 500 || !config.isProduction;
  const message = exposed ? err.message : 'Something went wrong on our side. Try again in a moment.';

  if (status >= 500 && !config.isTest) {
    // Log the stack, never request bodies (they may hold personal data or secrets).
    console.error(`[${new Date().toISOString()}] ${req.method} ${req.path} ->`, err.stack || err);
  }

  if (wantsJson(req)) {
    const body = { error: { code: err.code || (status >= 500 ? 'server_error' : 'error'), message } };
    if (exposed && err.details) body.error.details = err.details;
    return res.status(status).json(body);
  }
  ensureLocals(req, res);
  return res.status(status).render('errors/500', { pageTitle: 'Error', status, message });
}

export { HttpError, notFound, errorHandler };
