import * as paymentService from '../services/paymentService.js';

/**
 * POST /api/webhooks/xendit
 * Authenticated by X-CALLBACK-TOKEN (not by session/CSRF). Responds 200 for
 * processed, duplicate and permanently-rejected events (so Xendit stops retrying),
 * 401 for a bad token, and 500 on unexpected errors (so Xendit retries).
 */
function xendit(req, res, next) {
  try {
    const outcome = paymentService.handleXenditWebhook(req.headers, req.body || {});
    res.status(200).json({ received: true, result: outcome.result });
  } catch (err) {
    if (err.status === 401 || err.status === 400) return res.status(err.status).json({ error: { code: err.code, message: err.message } });
    return next(err);
  }
}

export { xendit };
