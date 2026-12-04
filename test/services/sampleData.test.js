import '../helpers/setup-env.js';
import { describe, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import config from '../../src/config/index.js';
import { closeDb } from '../../src/db/connection.js';
import { freshDb } from '../helpers/db.js';
import { seedDemoData } from '../../src/db/demoSeed.js';

const MAIN_TABLES = ['member_profiles', 'payments', 'membership_periods', 'attendance_visits', 'notifications', 'audit_logs'];

describe('sample data (ELEC3: 20+ accounts per role, 20+ rows per main table)', () => {
  let db;
  const saved = { ...config.demoPasswords };
  beforeEach(() => {
    db = freshDb();
    Object.assign(config.demoPasswords, { owner: 'owner pass 123', staff: 'staff pass 123', member: 'member pass 12' });
  });
  afterEach(() => {
    Object.assign(config.demoPasswords, saved);
    closeDb();
  });

  test('creates at least 20 accounts for every role and 20 rows in every main table', async () => {
    const result = await seedDemoData({ now: new Date('2026-12-02T06:00:00Z') });
    assert.equal(result.created, true);
    for (const role of ['owner', 'staff', 'member']) {
      const n = db.prepare('SELECT COUNT(*) AS n FROM users WHERE role = ?').get(role).n;
      assert.ok(n >= 20, `${role}: ${n}`);
    }
    for (const table of MAIN_TABLES) {
      const n = db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
      assert.ok(n >= 20, `${table}: ${n}`);
    }
  });

  test('uses fictional contact details and stores only hashed passwords', async () => {
    await seedDemoData({ now: new Date('2026-12-02T06:00:00Z') });
    const users = db.prepare('SELECT email, phone, password_hash FROM users').all();
    assert.ok(users.every((u) => /@(example|fitgate)\.test$/.test(u.email)));
    assert.ok(users.every((u) => u.phone === null || u.phone.startsWith('+63900000')));
    assert.ok(users.every((u) => u.password_hash === '!' || u.password_hash.length >= 60), 'every password is stored as a hash (bcrypt: 60 characters)');
    assert.ok(!users.some((u) => u.password_hash.includes('pass 1')));
  });

  test('is idempotent: running it again adds nothing', async () => {
    await seedDemoData({ now: new Date('2026-12-02T06:00:00Z') });
    const before = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
    const again = await seedDemoData();
    assert.equal(again.skipped, 'already seeded');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get().n, before);
  });

  test('does nothing without the three demo passwords (no default credentials)', async () => {
    config.demoPasswords.staff = '';
    const r = await seedDemoData();
    assert.equal(r.skipped, 'passwords not set');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get().n, 0);
  });
});
