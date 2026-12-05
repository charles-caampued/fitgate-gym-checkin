import crypto from 'node:crypto';
import session from 'express-session';
import config from '../config/index.js';
import { getDb } from '../db/connection.js';
import { createSessionStore } from '../db/sessionStore.js';

let warned = false;

function sessionSecret() {
  if (config.sessionSecret) return config.sessionSecret;
  if (config.isProduction) {
    throw new Error('SESSION_SECRET must be set in production (Render generates one from render.yaml).');
  }
  if (!warned && !config.isTest) {
    console.warn('[fitgate] SESSION_SECRET not set: using a random one (everyone is logged out on restart).');
    warned = true;
  }
  return crypto.randomBytes(32).toString('hex');
}

/** Cookie-based sessions stored in SQLite. Returns { middleware, store }. */
function createSession() {
  const SqliteSessionStore = createSessionStore(session, getDb);
  const ttlMs = config.sessionTtlHours * 60 * 60 * 1000;
  const store = new SqliteSessionStore({ ttlMs, pruneEveryMs: config.isTest ? 0 : 15 * 60 * 1000 });
  const middleware = session({
    name: 'fitgate.sid',
    secret: sessionSecret(),
    store,
    resave: false,
    saveUninitialized: false,
    rolling: true, // idle timeout: each request extends the session
    proxy: config.trustProxy,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.isProduction, // HTTPS only on Render
      maxAge: ttlMs,
    },
  });
  return { middleware, store };
}

export { createSession };
