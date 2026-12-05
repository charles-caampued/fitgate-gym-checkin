import { rateLimit } from 'express-rate-limit';
import config from '../config/index.js';

/**
 * Brute-force protection for login and registration: N attempts per IP per
 * 15 minutes. Uses req.ip, which is correct behind Render's proxy because the
 * app trusts exactly one proxy hop.
 */
function authLimiter(limit = config.authRateLimit) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler(req, res) {
      const message = 'Too many attempts. Wait 15 minutes and try again.';
      if (req.originalUrl.startsWith('/api/')) {
        return res.status(429).json({ error: { code: 'rate_limited', message } });
      }
      return res.status(429).render('errors/500', { pageTitle: 'Too many attempts', status: 429, message });
    },
  });
}

export { authLimiter };
