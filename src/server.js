import config from './config/index.js';
import { getDb, closeDb } from './db/connection.js';
import { migrate } from './db/migrate.js';
import { seed } from './db/seed.js';
import { createApp } from './app.js';
import { seedDemoData } from './db/demoSeed.js';
import notificationService from './services/notificationService.js';
import * as paymentService from './services/paymentService.js';
import events from './services/events.js';
import { describe as describePayments } from './services/payments/provider.js';

const log = (msg) => console.log(`[fitgate] ${msg}`);

// Operations log for domain events (EventEmitter listeners; no personal data in the lines).
events.on('payment:settled', (e) => log(`Payment ${e.reference} settled (${e.method}, ${e.amountCentavos / 100} PHP, via ${e.via}).`));
events.on('member:deleted', (e) => log(`Member #${e.memberId} deleted by user #${e.by}.`));

// Bring the schema up to date and make sure the base rows (settings, plans) exist.
// Seeding only inserts missing rows, so edited prices/settings survive restarts.
const db = getDb();
migrate(db, { dbPath: config.dbPath, log });
seed(db, { log });

// Demo accounts only when DEMO_MODE=true AND demo passwords are configured (never default credentials).
seedDemoData({ log }).catch((err) => log(`Demo seed skipped: ${err.message}`));

// Expiry alerts: now and every hour. Each alert is deduplicated, so repeats are harmless.
const runAlerts = () => {
  try {
    const { created } = notificationService.runExpiryAlerts(new Date());
    if (created) log(`Expiry alerts: ${created} new notification(s).`);
    const expired = paymentService.expireStalePending(new Date());
    if (expired) log(`Payments: ${expired} unconfirmed GCash payment(s) marked expired.`);
  } catch (err) {
    log(`Expiry alerts failed: ${err.message}`);
  }
};
runAlerts();
setInterval(runAlerts, 60 * 60 * 1000).unref();

const app = createApp();
const server = app.listen(config.port, config.host, () => {
  log(`Listening on http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.port} (${config.env})`);
  log(`Database: ${config.dbPath}`);
  if (config.demoMode) log('Demo mode is ON — demo data and labels are visible.');
  log(`Payments: ${describePayments()}`);
});

function shutdown(signal) {
  log(`${signal} received, closing.`);
  server.close(() => {
    closeDb();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
