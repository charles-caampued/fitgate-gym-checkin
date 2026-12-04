import '../helpers/setup-env.js';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { assertFields } from '../helpers/assertions.js';
import { manilaParts, manilaToUtc, isOpenAt, formatClock, parseClock } from '../../src/utils/time.js';

describe('Asia/Manila time helpers', () => {
  test('UTC instant maps to the Manila wall clock (+08:00)', () => {
    // 2026-12-01 16:30 UTC is 2026-12-02 00:30 in Manila (next calendar day)
    assertFields(manilaParts('2026-12-01T16:30:00Z'), { year: 2026, month: 12, day: 2, hour: 0, minute: 30 });
  });

  test('Manila wall clock converts back to UTC', () => {
    assert.equal(manilaToUtc(2026, 12, 2, 0, 0).toISOString(), '2026-12-01T16:00:00.000Z');
  });

  test('opening hours: open at opening minute, closed at closing minute', () => {
    assert.equal(isOpenAt('06:00', '22:00', manilaToUtc(2026, 12, 2, 6, 0)), true);
    assert.equal(isOpenAt('06:00', '22:00', manilaToUtc(2026, 12, 2, 5, 59)), false);
    assert.equal(isOpenAt('06:00', '22:00', manilaToUtc(2026, 12, 2, 21, 59)), true);
    assert.equal(isOpenAt('06:00', '22:00', manilaToUtc(2026, 12, 2, 22, 0)), false);
  });

  test('opening hours that cross midnight', () => {
    assert.equal(isOpenAt('18:00', '02:00', manilaToUtc(2026, 12, 2, 23, 0)), true);
    assert.equal(isOpenAt('18:00', '02:00', manilaToUtc(2026, 12, 3, 1, 59)), true);
    assert.equal(isOpenAt('18:00', '02:00', manilaToUtc(2026, 12, 3, 2, 0)), false);
  });

  test('same open and close time means open 24 hours', () => {
    assert.equal(isOpenAt('00:00', '00:00', manilaToUtc(2026, 12, 2, 3, 0)), true);
  });

  test('clock formatting and validation', () => {
    assert.equal(formatClock('06:00'), '6:00 AM');
    assert.equal(formatClock('12:30'), '12:30 PM');
    assert.equal(formatClock('00:15'), '12:15 AM');
    assert.equal(formatClock('22:00'), '10:00 PM');
    assert.throws(() => parseClock('24:00'), TypeError);
    assert.throws(() => parseClock('7:00'), TypeError);
  });
});
