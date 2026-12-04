import { openDatabase, setDb } from '../../src/db/connection.js';
import { migrate } from '../../src/db/migrate.js';
import { seed } from '../../src/db/seed.js';

/** Fresh in-memory database with schema (and optionally seed data) for one test file. */
function freshDb({ withSeed = true } = {}) {
  const db = openDatabase(':memory:');
  migrate(db, { dbPath: ':memory:' });
  if (withSeed) seed(db);
  setDb(db);
  return db;
}

/** Insert a minimal member user + profile and return its id. Test fixture only. */
function insertMember(db, { email = 'member@example.test', name = 'Test Member', code = 'FG-000001' } = {}) {
  const { lastInsertRowid } = db
    .prepare("INSERT INTO users (role, email, password_hash, full_name) VALUES ('member', ?, 'x', ?)")
    .run(email, name);
  db.prepare(
    "INSERT INTO member_profiles (user_id, member_code, qr_token, registration_channel) VALUES (?, ?, ?, 'online')",
  ).run(lastInsertRowid, code, `tok-${code}`);
  return Number(lastInsertRowid);
}

export { freshDb, insertMember };

/** Await a promise (or call a function) that must fail with the given HTTP status. Returns the error. */
async function expectHttpError(fnOrPromise, status) {
  try {
    await (typeof fnOrPromise === 'function' ? fnOrPromise() : fnOrPromise);
  } catch (err) {
    if (err.status !== status) throw new Error(`expected HTTP ${status}, got ${err.status}: ${err.message}`);
    return err;
  }
  throw new Error(`expected HTTP ${status}, but nothing was thrown`);
}

export { expectHttpError };
