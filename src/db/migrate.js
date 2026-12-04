import fs from 'node:fs';
import path from 'node:path';
import config from '../config/index.js';

/**
 * Forward-only migration runner.
 * Files in src/db/migrations named NNN_description.sql run once, in order,
 * each inside its own transaction. Applied versions are recorded in schema_migrations.
 * If an existing database is about to change, a backup copy is written first.
 */
function listMigrationFiles(dir = config.paths.migrations) {
  return fs
    .readdirSync(dir)
    .filter((f) => /^\d{3}_[\w-]+\.sql$/.test(f))
    .sort();
}

function appliedVersions(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version    TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  )`);
  return new Set(db.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version));
}

function backupBeforeMigrating(db, dbPath) {
  if (!dbPath || dbPath === ':memory:') return null;
  const dir = path.join(path.dirname(dbPath), 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const target = path.join(dir, `${path.basename(dbPath, '.sqlite')}-${stamp}.sqlite`);
  // VACUUM INTO produces a consistent copy even while WAL is active.
  db.prepare('VACUUM INTO ?').run(target);
  return target;
}

function migrate(db, { dbPath, log = () => {} } = {}) {
  const done = appliedVersions(db);
  const pending = listMigrationFiles().filter((f) => !done.has(f));
  if (pending.length === 0) {
    log('Database is up to date.');
    return { applied: [], backup: null };
  }

  const backup = done.size > 0 ? backupBeforeMigrating(db, dbPath) : null;
  if (backup) log(`Backup written to ${backup}`);

  const record = db.prepare('INSERT INTO schema_migrations (version) VALUES (?)');
  for (const file of pending) {
    const sql = fs.readFileSync(path.join(config.paths.migrations, file), 'utf8');
    const apply = db.transaction(() => {
      db.exec(sql);
      record.run(file);
    });
    apply();
    log(`Applied ${file}`);
  }
  return { applied: pending, backup };
}

export { migrate, listMigrationFiles };
