import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import config from '../config/index.js';

let instance = null;

/**
 * Open (or reuse) the SQLite connection.
 * better-sqlite3 is synchronous, which keeps transactions simple and atomic:
 * a db.transaction() callback runs start-to-finish without interleaving requests.
 */
function openDatabase(dbPath = config.dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL'); // readers don't block the writer
  db.pragma('foreign_keys = ON'); // SQLite leaves FKs off unless asked
  db.pragma('busy_timeout = 5000'); // wait instead of failing under brief lock contention
  return db;
}

function getDb() {
  if (!instance) instance = openDatabase();
  return instance;
}

/** Replace the shared connection (used by tests with ':memory:'). */
function setDb(db) {
  if (instance && instance !== db) {
    try {
      instance.close();
    } catch (_) {
      /* already closed */
    }
  }
  instance = db;
  return instance;
}

function closeDb() {
  if (instance) {
    instance.close();
    instance = null;
  }
}

export { openDatabase, getDb, setDb, closeDb };
