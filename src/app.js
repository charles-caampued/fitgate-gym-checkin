import path from 'node:path';
import express from 'express';
import compression from 'compression';
import config from './config/index.js';
import { securityHeaders } from './middleware/security.js';
import { templateLocals } from './middleware/locals.js';
import { createSession } from './middleware/session.js';
import { csrfProtection } from './middleware/csrf.js';
import { flash } from './middleware/flash.js';
import { loadUser, enforcePasswordChange } from './middleware/auth.js';
import { authLimiter } from './middleware/rateLimit.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';
import publicRoutes from './routes/publicRoutes.js';
import appRoutes from './routes/appRoutes.js';
import apiRoutes from './routes/apiRoutes.js';
import { health } from './controllers/healthController.js';
import * as webhooks from './controllers/webhooksController.js';

/**
 * Build the Express app without opening a port, so tests can start it on a random port (app.listen(0)).
 * Middleware order matters:
 *   security headers → static files (no session) → health check → Xendit webhook →
 *   session → body parsing → CSRF → flash →
 *   current user → forced password change → routes → 404 → errors
 */
function createApp({ authRateLimit = config.authRateLimit } = {}) {
  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', config.paths.views);
  // Render terminates TLS at one proxy hop: trust exactly that so req.secure and req.ip are right.
  if (config.trustProxy) app.set('trust proxy', 1);

  app.use(securityHeaders());
  app.use(compression()); // gzip HTML, CSS, JS and JSON (videos are already compressed)
  app.use(
    express.static(config.paths.public, {
      index: false,
      maxAge: config.isProduction ? '7d' : 0,
      setHeaders(res, filePath) {
        if (filePath.endsWith('.webmanifest')) {
          // PWA manifest: the type browsers expect, and re-checked so app details update at once.
          res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
        }
        if (filePath.endsWith('input.css')) res.setHeader('Cache-Control', 'no-store');
        // Our own scripts import each other by plain file name ('./member-search.js'), so only
        // app.js gets the ?v=<commit> cache-buster. Make the browser re-check every script on each
        // visit (a 304 when unchanged), so a deploy reaches everyone at once instead of after the
        // 7-day cache. Images, videos, fonts and vendor files keep the long cache.
        else if (filePath.endsWith('.js') && !filePath.includes(`${path.sep}vendor${path.sep}`)) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }),
  );
  app.use(templateLocals);
  app.get('/healthz', health);

  // System architecture page: the same file as docs/architecture.html (ELEC3 section 10),
  // with its stylesheet and the comparison screenshots. Public, read-only, no session needed.
  app.get('/architecture', (req, res) => res.sendFile('architecture.html', { root: config.paths.docs }));
  app.get('/architecture.css', (req, res) => res.sendFile('architecture.css', { root: config.paths.docs }));
  app.use('/screenshots', express.static(path.join(config.paths.docs, 'screenshots'), { index: false, maxAge: config.isProduction ? '1d' : 0 }));

  // Provider webhooks: no session, no CSRF; authenticated by the provider's token instead.
  app.post('/api/webhooks/xendit', express.json({ limit: '256kb' }), webhooks.xendit);

  const { middleware: sessionMiddleware, store } = createSession();
  app.locals.sessionStore = store;
  app.use(sessionMiddleware);

  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(csrfProtection);
  app.use(flash);
  app.use(loadUser);
  app.use(enforcePasswordChange);

  const limiter = authLimiter(authRateLimit);
  app.use('/api', apiRoutes({ limiter }));
  app.use('/', publicRoutes({ limiter }));
  app.use('/', appRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

export { createApp };
