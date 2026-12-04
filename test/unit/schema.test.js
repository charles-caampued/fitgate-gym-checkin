import '../helpers/setup-env.js';
import { describe, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { closeDb } from '../../src/db/connection.js';
import { freshDb, insertMember } from '../helpers/db.js';
import { migrate } from '../../src/db/migrate.js';
import { seed } from '../../src/db/seed.js';

describe('database schema and integrity rules', () => {
  let db;
  beforeEach(() => {
    db = freshDb();
  });
  afterEach(() => closeDb());

  test('migrations and seed are idempotent', () => {
    assert.deepEqual(migrate(db, { dbPath: ':memory:' }).applied, []);
    assert.deepEqual(seed(db), { plans: 0, settings: 0 });
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM membership_plans').get().n, 3);
  });

  test('seeded plans are integer centavos and flagged as demo prices', () => {
    const plans = db.prepare('SELECT code, price_centavos, is_demo_price FROM membership_plans ORDER BY sort_order').all();
    assert.deepEqual(plans.map((p) => p.code), ['daily', 'monthly', 'annual']);
    for (const p of plans) {
      assert.equal(Number.isInteger(p.price_centavos), true);
      assert.equal(p.is_demo_price, 1);
    }
  });

  test('foreign keys are enforced', () => {
    assert.throws(() =>
      db.prepare("INSERT INTO member_profiles (user_id, member_code, qr_token, registration_channel) VALUES (999, 'FG-X', 't', 'online')").run()
    , /FOREIGN KEY/);
  });

  test('a member can have only one open visit at a time', () => {
    const id = insertMember(db);
    const checkIn = db.prepare(
      "INSERT INTO attendance_visits (member_user_id, checked_in_at, check_in_method) VALUES (?, ?, 'manual')",
    );
    checkIn.run(id, '2026-12-02T01:00:00.000Z');
    assert.throws(() => checkIn.run(id, '2026-12-02T01:05:00.000Z'), /UNIQUE/);
    db.prepare("UPDATE attendance_visits SET checked_out_at = ?, check_out_method = 'manual' WHERE member_user_id = ?").run(
      '2026-12-02T02:00:00.000Z',
      id,
    );
    assert.doesNotThrow(() => checkIn.run(id, '2026-12-02T03:00:00.000Z'));
  });

  test('check-out cannot be earlier than check-in, and corrections need a reason', () => {
    const id = insertMember(db);
    const { lastInsertRowid } = db
      .prepare("INSERT INTO attendance_visits (member_user_id, checked_in_at, check_in_method) VALUES (?, '2026-12-02T05:00:00.000Z', 'qr')")
      .run(id);
    assert.throws(() =>
      db.prepare("UPDATE attendance_visits SET checked_out_at = '2026-12-02T04:00:00.000Z', check_out_method = 'qr' WHERE id = ?").run(lastInsertRowid)
    , /CHECK/);
    assert.throws(() =>
      db.prepare("UPDATE attendance_visits SET checked_out_at = '2026-12-02T06:00:00.000Z', check_out_method = 'correction' WHERE id = ?").run(lastInsertRowid)
    , /CHECK/);
  });

  test('a payment can extend membership only once (payment_id is unique on periods)', () => {
    const member = insertMember(db);
    const plan = db.prepare("SELECT * FROM membership_plans WHERE code = 'monthly'").get();
    const { lastInsertRowid: paymentId } = db
      .prepare(
        `INSERT INTO payments (reference, member_user_id, plan_id, plan_code_snapshot, plan_name_snapshot,
           duration_unit_snapshot, duration_count_snapshot, amount_centavos, method, status, paid_at)
         VALUES ('FGP-TEST-1', ?, ?, 'monthly', 'Monthly', 'month', 1, ?, 'cash', 'paid', '2026-12-02T01:00:00.000Z')`,
      )
      .run(member, plan.id, plan.price_centavos);
    const addPeriod = db.prepare(
      `INSERT INTO membership_periods (member_user_id, plan_id, payment_id, starts_at, ends_at)
       VALUES (?, ?, ?, '2026-12-01T16:00:00.000Z', '2027-01-01T16:00:00.000Z')`,
    );
    addPeriod.run(member, plan.id, paymentId);
    assert.throws(() => addPeriod.run(member, plan.id, paymentId), /UNIQUE/);
  });

  test('money and status constraints reject bad payments', () => {
    const member = insertMember(db);
    const insert = (amount, method, status, paidAt, provider = null) =>
      db
        .prepare(
          `INSERT INTO payments (reference, member_user_id, plan_id, plan_code_snapshot, plan_name_snapshot,
             duration_unit_snapshot, duration_count_snapshot, amount_centavos, method, status, paid_at, provider)
           VALUES (?, ?, 1, 'daily', 'Day pass', 'day', 1, ?, ?, ?, ?, ?)`,
        )
        .run(`R-${Math.random()}`, member, amount, method, status, paidAt, provider);
    assert.throws(() => insert(-100, 'cash', 'pending', null), /CHECK/); // negative
    assert.throws(() => insert(100, 'card', 'pending', null), /CHECK/); // no card payments
    assert.throws(() => insert(100, 'cash', 'paid', null), /CHECK/); // paid needs paid_at
    assert.throws(() => insert(100, 'cash', 'pending', null, 'xendit'), /CHECK/); // cash has no provider
    assert.doesNotThrow(() => insert(100, 'gcash', 'pending', null, 'xendit'));
  });

  test('provider webhook events are unique per provider event id', () => {
    const add = db.prepare(
      "INSERT INTO payment_events (provider, provider_event_id, event_type, payload_json) VALUES ('xendit', 'evt_1', 'test.event', '{}')",
    );
    add.run();
    assert.throws(() => add.run(), /UNIQUE/);
  });

  test('gym settings is a single row', () => {
    assert.throws(() =>
      db.prepare("INSERT INTO gym_settings (id, gym_name) VALUES (2, 'Second gym')").run()
    , /CHECK/);
  });
});
