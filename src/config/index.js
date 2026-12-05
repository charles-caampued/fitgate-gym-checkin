import path from 'node:path';

// Loads .env for `npm start` and `npm run seed`. (`npm run dev` already passes --env-file;
// dotenv never overrides variables that are already set, and Render injects them directly.)
import 'dotenv/config';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const env = process.env.NODE_ENV || 'development';

function bool(value, fallback = false) {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

const config = {
  env,
  isProduction: env === 'production',
  isTest: env === 'test',
  root: ROOT,
  port: Number(process.env.PORT) || 3000,
  host: process.env.HOST || '0.0.0.0',
  appBaseUrl: process.env.APP_BASE_URL || 'http://localhost:3000',
  // SQLite file location. On Render free tier this lives on an ephemeral disk.
  dbPath: process.env.DB_PATH
    ? process.env.DB_PATH === ':memory:'
      ? ':memory:'
      : path.resolve(ROOT, process.env.DB_PATH)
    : path.join(ROOT, 'data', env === 'test' ? 'fitgate-test.sqlite' : 'fitgate.sqlite'),
  // Demo mode allows seeding fake accounts and shows a visible demo banner.
  demoMode: bool(process.env.DEMO_MODE, env !== 'production'),
  timezone: 'Asia/Manila',
  currency: 'PHP',
  trustProxy: bool(process.env.TRUST_PROXY, env === 'production'),
  sessionSecret: process.env.SESSION_SECRET || '',
  sessionTtlHours: Number(process.env.SESSION_TTL_HOURS) || 8,
  // bcrypt work factor: 12 in real use; tests lower it so the suite stays fast.
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS) || (env === 'test' ? 4 : 12),
  // Login/registration attempts allowed per IP per 15 minutes.
  authRateLimit: Number(process.env.AUTH_RATE_LIMIT) || 10,
  payments: {
    // 'xendit' (needs XENDIT_SECRET_KEY), 'mock' (local simulator, never in production) or 'none'
    provider: (process.env.PAYMENT_PROVIDER || (process.env.XENDIT_SECRET_KEY ? 'xendit' : 'none')).toLowerCase(),
    xenditSecretKey: process.env.XENDIT_SECRET_KEY || '',
    xenditWebhookToken: process.env.XENDIT_WEBHOOK_TOKEN || '',
    xenditApiBase: process.env.XENDIT_API_BASE || 'https://api.xendit.co',
    xenditApiVersion: '2024-11-11',
    // Live keys move real money. They are refused unless this is explicitly set.
    allowLivePayments: bool(process.env.ALLOW_LIVE_PAYMENTS, false),
    pendingTimeoutMinutes: Number(process.env.PAYMENT_PENDING_TIMEOUT_MINUTES) || 60,
    // The GCash simulator is never on in production unless BOTH demo mode and this flag are set
    // (for a deployed academic demo without Xendit keys). Every simulator screen says so.
    allowSimulatorInDemo: bool(process.env.ALLOW_PAYMENT_SIMULATOR, false),
  },
  // Free external APIs (no keys). Each has a timeout, a friendly failure path and a cache.
  externalApis: {
    // 'goqr' = member-card QR images from goQR (api.qrserver.com), falling back to the local
    // qrcode package if goQR is unreachable; 'local' = always the local package.
    qrProvider: (process.env.QR_PROVIDER || 'goqr').toLowerCase(),
    goqrUrl: 'https://api.qrserver.com/v1/create-qr-code/',
    quickchartUrl: 'https://quickchart.io/chart',
    timeoutMs: Number(process.env.EXTERNAL_API_TIMEOUT_MS) || 5000,
  },
  demoPasswords: {
    owner: process.env.DEMO_OWNER_PASSWORD || '',
    staff: process.env.DEMO_STAFF_PASSWORD || '',
    member: process.env.DEMO_MEMBER_PASSWORD || '',
  },
  paths: {
    views: path.join(ROOT, 'views'),
    public: path.join(ROOT, 'public'),
    docs: path.join(ROOT, 'docs'),
    migrations: path.join(ROOT, 'src', 'db', 'migrations'),
  },
};

export default config;
