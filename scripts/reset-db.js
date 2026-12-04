/**
 * Delete the local SQLite database and rebuild it from migrations + seed.
 * Refuses to run in production. A backup copy is kept in data/backups/.
 */
import fs from 'node:fs';
import path from 'node:path';
import config from '../src/config/index.js';
import { openDatabase } from '../src/db/connection.js';
import { migrate } from '../src/db/migrate.js';
import { seed } from '../src/db/seed.js';

if (config.isProduction && process.argv[2] !== '--force-demo-reset') {
  console.error('Refusing to reset the database in production. Use --force-demo-reset only on a demo instance.');
  process.exit(1);
}

if (fs.existsSync(config.dbPath)) {
  const backups = path.join(path.dirname(config.dbPath), 'backups');
  fs.mkdirSync(backups, { recursive: true });
  const target = path.join(backups, `before-reset-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`);
  fs.copyFileSync(config.dbPath, target);
  for (const suffix of ['', '-wal', '-shm']) fs.rmSync(config.dbPath + suffix, { force: true });
  console.log(`Old database backed up to ${target}`);
}

const db = openDatabase(config.dbPath);
try {
  migrate(db, { dbPath: config.dbPath, log: (m) => console.log(m) });
  seed(db, { log: (m) => console.log(m) });
} finally {
  db.close();
}
