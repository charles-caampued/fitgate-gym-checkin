import '../helpers/setup-env.js';
import { describe, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { assertFields } from '../helpers/assertions.js';
import { closeDb } from '../../src/db/connection.js';
import { freshDb, insertMember, expectHttpError } from '../helpers/db.js';
import * as analytics from '../../src/services/analyticsService.js';
import settingsService from '../../src/services/settingsService.js';
import { toCsv, cell } from '../../src/utils/csv.js';
import { manilaToUtc } from '../../src/utils/time.js';

const mnl = (y, m, d, h = 0, min = 0) => manilaToUtc(y, m, d, h, min).toISOString();

describe('analytics, CSV and settings', () => {
  let db;
  beforeEach(() => {
    db = freshDb();
  });
  afterEach(() => closeDb());

  function visit(member, iso, outIso = null) {
    db.prepare("INSERT INTO attendance_visits (member_user_id, checked_in_at, check_in_method, checked_out_at, check_out_method) VALUES (?, ?, 'qr', ?, ?)")
      .run(member, iso, outIso, outIso ? 'qr' : null);
  }

  test('peak hours are grouped by Manila hour, not UTC', () => {
    const a = insertMember(db, { email: 'a@x.test', code: 'FG-000001' });
    visit(a, mnl(2026, 12, 1, 6, 30), mnl(2026, 12, 1, 7, 30)); // 06:30 Manila = 22:30 UTC previous day
    visit(a, mnl(2026, 12, 1, 18, 5), mnl(2026, 12, 1, 19, 5));
    visit(a, mnl(2026, 12, 2, 18, 45), mnl(2026, 12, 2, 19, 45));
    const r = analytics.report({ from: '2026-12-01', to: '2026-12-02' }, new Date(mnl(2026, 12, 2, 23)));
    assert.equal(r.attendance.byHour.length, 24);
    assert.equal(r.attendance.byHour[6].visits, 1);
    assert.equal(r.attendance.byHour[18].visits, 2);
    assert.equal(r.attendance.byHour[22].visits, 0);
    assert.deepEqual(r.attendance.peakHours, ['6 PM']);
    assert.deepEqual(r.attendance.quietestHours, ['6 AM']);
    assert.deepEqual(r.attendance.totals, { visits: 3, visitors: 1, avgMinutes: 60 });
  });

  test('date range boundaries are Manila days, inclusive of the end date', () => {
    const a = insertMember(db, { email: 'a@x.test', code: 'FG-000001' });
    visit(a, mnl(2026, 11, 30, 23, 59), mnl(2026, 11, 30, 23, 59)); // just before the range
    visit(a, mnl(2026, 12, 1, 0, 0), mnl(2026, 12, 1, 0, 30)); // first instant of the range
    visit(a, mnl(2026, 12, 2, 23, 59), mnl(2026, 12, 2, 23, 59)); // last minute of the end date
    visit(a, mnl(2026, 12, 3, 0, 0)); // just after the range (still open)
    const r = analytics.report({ from: '2026-12-01', to: '2026-12-02' });
    assert.equal(r.attendance.totals.visits, 2);
    assert.deepEqual(r.attendance.byDay.map((d) => [d.day, d.visits]), [['2026-12-01', 1], ['2026-12-02', 1]]);
  });

  test('preset ranges end today and fill quiet days with zero', () => {
    const r = analytics.report({ range: '7d' }, new Date(mnl(2026, 12, 2, 10)));
    assert.equal(r.range.fromDate, '2026-11-26');
    assert.equal(r.range.toDate, '2026-12-02');
    assert.equal(r.attendance.byDay.length, 7);
    assert.equal(r.revenue.byDay.every((d) => d.cash === 0 && d.gcash === 0), true);
  });

  test('revenue counts only completed payments; pending is reported separately', () => {
    const a = insertMember(db, { email: 'a@x.test', code: 'FG-000001' });
    const ins = db.prepare(`INSERT INTO payments (reference, member_user_id, plan_id, plan_code_snapshot, plan_name_snapshot, duration_unit_snapshot,
      duration_count_snapshot, amount_centavos, method, status, provider, paid_at, created_at) VALUES (?, ?, 2, 'monthly', 'Monthly', 'month', 1, ?, ?, ?, ?, ?, ?)`);
    ins.run('R1', a, 120000, 'cash', 'paid', null, mnl(2026, 12, 1, 9), mnl(2026, 12, 1, 9));
    ins.run('R2', a, 120000, 'gcash', 'paid', 'xendit', mnl(2026, 12, 2, 9), mnl(2026, 12, 2, 9));
    ins.run('R3', a, 120000, 'gcash', 'pending', 'xendit', null, mnl(2026, 12, 2, 10));
    ins.run('R4', a, 10000, 'gcash', 'failed', 'xendit', null, mnl(2026, 12, 2, 11));
    const r = analytics.report({ from: '2026-12-01', to: '2026-12-02' });
    assertFields(r.revenue.totals, { paid: 240000, paidCount: 2, cash: 120000, gcash: 120000, pendingCount: 1, unsuccessfulCount: 1 });
    assert.deepEqual(r.revenue.byDay, [{ day: '2026-12-01', cash: 120000, gcash: 0 }, { day: '2026-12-02', cash: 0, gcash: 120000 }]);
  });

  test('CSV escapes formulas, quotes and new lines; numbers stay numbers', () => {
    assert.equal(cell('=HYPERLINK("http://evil")'), '"\'=HYPERLINK(""http://evil"")"');
    assert.equal(cell('+639171234567'), "'+639171234567");
    assert.equal(cell('-5'), "'-5");
    assert.equal(cell('@SUM(A1)'), "'@SUM(A1)");
    assert.equal(cell(-5), '-5');
    assert.equal(cell('Dela Cruz, Juan'), '"Dela Cruz, Juan"');
    assert.equal(cell('line\nbreak'), '"line\nbreak"');
    assert.equal(cell(null), '');
    const csv = toCsv([{ a: 1, b: '=1+1' }], [['A', (r) => r.a], ['B', (r) => r.b]]);
    assert.equal(csv, "﻿A,B\r\n1,'=1+1\r\n");
  });

  test('settings validation and audit', async () => {
    const owner = { id: null, role: 'owner' };
    const base = { gym_name: 'FITGATE Lingayen', open_days: 'Mon–Sat', opens_at: '05:00', closes_at: '22:00', capacity: '60', quiet_below_pct: '40', busy_from_pct: '75', stale_visit_hours: '6', capacity_policy: 'block', show_public_crowd: 'on' };
    const s = settingsService.update(base, owner);
    assertFields(s, { gym_name: 'FITGATE Lingayen', capacity: 60, capacity_policy: 'block', opens_at: '05:00', show_public_crowd: 1 });
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'settings.updated'").get().n, 1);
    const err = await expectHttpError(() => settingsService.update({ ...base, opens_at: '5am', busy_from_pct: '30', capacity: '0' }, owner), 400);
    assert.deepEqual(Object.keys(err.details).sort(), ['busy_from_pct', 'capacity', 'opens_at']);
  });
});
