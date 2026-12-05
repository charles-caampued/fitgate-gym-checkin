import '../helpers/setup-env.js';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { manilaToUtc } from '../../src/utils/time.js';
import { periodEnd, computeNewPeriod, daysLeft, endsTodayManila, manilaDateKey, daysInMonth } from '../../src/utils/membershipDates.js';

// Helper: Manila wall clock -> ISO string (UTC)
const mnl = (y, m, d, h = 0, min = 0) => manilaToUtc(y, m, d, h, min).toISOString();

describe('membership dates on the Manila calendar', () => {
  describe('day pass', () => {
    test('ends at the next Manila midnight, whatever time it was bought', () => {
      assert.equal(periodEnd(mnl(2026, 12, 2, 8, 15), 'day').toISOString(), mnl(2026, 12, 3, 0, 0));
      assert.equal(periodEnd(mnl(2026, 12, 2, 23, 59), 'day').toISOString(), mnl(2026, 12, 3, 0, 0));
    });

    test('bought at exactly midnight covers that whole day', () => {
      assert.equal(periodEnd(mnl(2026, 12, 2, 0, 0), 'day').toISOString(), mnl(2026, 12, 3, 0, 0));
    });

    test('rolls over month and year ends', () => {
      assert.equal(periodEnd(mnl(2026, 1, 31, 10), 'day').toISOString(), mnl(2026, 2, 1));
      assert.equal(periodEnd(mnl(2026, 12, 31, 18), 'day').toISOString(), mnl(2027, 1, 1));
    });

    test('UTC date differs from Manila date: still uses the Manila day', () => {
      // 2026-12-02 17:30 UTC is already 2026-12-03 01:30 in Manila
      assert.equal(periodEnd('2026-12-02T17:30:00.000Z', 'day').toISOString(), mnl(2026, 12, 4));
    });
  });

  describe('monthly', () => {
    test('same local date and time next month', () => {
      assert.equal(periodEnd(mnl(2026, 12, 2, 9, 30), 'month').toISOString(), mnl(2027, 1, 2, 9, 30));
    });

    test('clamps to the last day of a shorter month', () => {
      assert.equal(periodEnd(mnl(2026, 1, 31, 10), 'month').toISOString(), mnl(2026, 2, 28, 10));
      assert.equal(periodEnd(mnl(2026, 3, 31, 10), 'month').toISOString(), mnl(2026, 4, 30, 10));
    });

    test('leap year February', () => {
      assert.equal(periodEnd(mnl(2028, 1, 31, 10), 'month').toISOString(), mnl(2028, 2, 29, 10));
      assert.equal(periodEnd(mnl(2028, 1, 29, 10), 'month').toISOString(), mnl(2028, 2, 29, 10));
    });

    test('December rolls into the next year', () => {
      assert.equal(periodEnd(mnl(2026, 12, 15, 7), 'month').toISOString(), mnl(2027, 1, 15, 7));
    });

    test('keeps seconds and milliseconds', () => {
      const start = new Date(new Date(mnl(2026, 5, 10, 14, 5)).getTime() + 42_123);
      assert.equal(periodEnd(start, 'month').getTime() - new Date(mnl(2026, 6, 10, 14, 5)).getTime(), 42_123);
    });
  });

  describe('annual', () => {
    test('same date next year', () => {
      assert.equal(periodEnd(mnl(2026, 12, 2, 9), 'year').toISOString(), mnl(2027, 12, 2, 9));
    });

    test('Feb 29 ends on Feb 28 the following year', () => {
      assert.equal(periodEnd(mnl(2028, 2, 29, 9), 'year').toISOString(), mnl(2029, 2, 28, 9));
    });
  });

  test('rejects unknown units and bad counts', () => {
    assert.throws(() => periodEnd(mnl(2026, 1, 1), 'week'), TypeError);
    assert.throws(() => periodEnd(mnl(2026, 1, 1), 'month', 0), TypeError);
    assert.throws(() => periodEnd('not a date', 'month'), TypeError);
  });

  test('daysInMonth', () => {
    assert.equal(daysInMonth(2026, 2), 28);
    assert.equal(daysInMonth(2028, 2), 29);
    assert.equal(daysInMonth(2026, 12), 31);
  });

  describe('renewals', () => {
    const monthly = { unit: 'month', count: 1 };

    test('first purchase starts when the payment is verified', () => {
      const p = computeNewPeriod(monthly, mnl(2026, 12, 2, 9), null);
      assert.equal(p.startsAt.toISOString(), mnl(2026, 12, 2, 9));
      assert.equal(p.endsAt.toISOString(), mnl(2027, 1, 2, 9));
      assert.equal(p.queued, false);
    });

    test('early renewal is queued after current access: no lost days, no overlap', () => {
      const p = computeNewPeriod(monthly, mnl(2026, 12, 20, 9), mnl(2027, 1, 2, 9));
      assert.equal(p.startsAt.toISOString(), mnl(2027, 1, 2, 9));
      assert.equal(p.endsAt.toISOString(), mnl(2027, 2, 2, 9));
      assert.equal(p.queued, true);
    });

    test('renewal after expiry starts at payment time, not at the old end date', () => {
      const p = computeNewPeriod(monthly, mnl(2027, 1, 10, 18), mnl(2027, 1, 2, 9));
      assert.equal(p.startsAt.toISOString(), mnl(2027, 1, 10, 18));
      assert.equal(p.queued, false);
    });

    test('renewing at the exact expiry instant continues seamlessly', () => {
      const p = computeNewPeriod(monthly, mnl(2027, 1, 2, 9), mnl(2027, 1, 2, 9));
      assert.equal(p.startsAt.toISOString(), mnl(2027, 1, 2, 9));
      assert.equal(p.queued, false);
    });

    test('queued day pass after a monthly covers the next full calendar day', () => {
      const p = computeNewPeriod({ unit: 'day', count: 1 }, mnl(2026, 12, 2, 9), mnl(2026, 12, 5, 0));
      assert.equal(p.startsAt.toISOString(), mnl(2026, 12, 5, 0));
      assert.equal(p.endsAt.toISOString(), mnl(2026, 12, 6, 0));
    });
  });

  describe('days left and expiry boundaries', () => {
    const end = mnl(2026, 12, 10, 9);

    test('counts partial days up', () => {
      assert.equal(daysLeft(end, mnl(2026, 12, 3, 9)), 7);
      assert.equal(daysLeft(end, mnl(2026, 12, 3, 10)), 7);
      assert.equal(daysLeft(end, mnl(2026, 12, 10, 6)), 1);
    });

    test('exact expiry instant is expired (end is exclusive)', () => {
      assert.equal(daysLeft(end, end), 0);
      assert.equal(daysLeft(end, mnl(2026, 12, 10, 8, 59)), 1);
    });

    test('ends today means before the coming Manila midnight', () => {
      assert.equal(endsTodayManila(mnl(2026, 12, 10, 9), mnl(2026, 12, 10, 6)), true);
      assert.equal(endsTodayManila(mnl(2026, 12, 11, 0), mnl(2026, 12, 10, 23)), true); // day pass at midnight
      assert.equal(endsTodayManila(mnl(2026, 12, 11, 9), mnl(2026, 12, 10, 23)), false);
      assert.equal(endsTodayManila(mnl(2026, 12, 10, 9), mnl(2026, 12, 10, 9)), false); // already ended
    });

    test('date keys follow the Manila calendar', () => {
      assert.equal(manilaDateKey('2026-12-02T17:30:00.000Z'), '2026-12-03');
    });
  });
});
