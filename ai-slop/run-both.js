/**
 * AI Slop vs engineered: run the SAME membership-expiry and check-in cases against both
 * versions with the Node.js test runner.
 *
 *   npm run test:slop      (node --test ai-slop/run-both.js)
 *
 * The engineered version (src/utils/membershipDates.js) is expected to pass every case; the
 * unreviewed AI version (ai-slop/membership.js) is expected to fail several, so this command
 * exits with a failure on purpose. It is NOT part of `npm test`. The expected values come from
 * the membership rules in docs/STAGE0_SPEC.md §8.1 (Asia/Manila calendar), not from either
 * implementation. Results are saved in docs/slop-test-results.txt.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { computeNewPeriod } from '../src/utils/membershipDates.js';
import * as slop from './membership.js';

const DURATIONS = { daily: { unit: 'day', count: 1 }, monthly: { unit: 'month', count: 1 }, annual: { unit: 'year', count: 1 } };

// Both versions behind one small interface.
const versions = {
  engineered: {
    newPeriod(plan, paidAt, accessUntil = null) {
      if (!DURATIONS[plan]) throw new TypeError(`Unknown plan: ${plan}`);
      const p = computeNewPeriod(DURATIONS[plan], paidAt, accessUntil);
      return { startsAt: p.startsAt.toISOString(), endsAt: p.endsAt.toISOString() };
    },
    isActive: (period, now) => new Date(period.startsAt) <= new Date(now) && new Date(now) < new Date(period.endsAt),
  },
  slop: {
    // The slop code has no renewal input: it always starts at the payment date.
    newPeriod(plan, paidAt) {
      const m = slop.createMembership(plan, paidAt);
      return { startsAt: m.startDate.toISOString(), endsAt: m.endDate.toISOString() };
    },
    isActive: (period, now) => slop.isMembershipActive({ endDate: period.endsAt }, now),
  },
};

// Manila is UTC+8: 10:00 AM Manila = 02:00Z.
const CASES = [
  ['monthly plan ends on the same Manila date and time next month', (v) => {
    assert.equal(v.newPeriod('monthly', '2026-01-15T02:00:00.000Z').endsAt, '2026-02-15T02:00:00.000Z');
  }],
  ['monthly from January 31 is clamped to February 28', (v) => {
    assert.equal(v.newPeriod('monthly', '2027-01-31T02:00:00.000Z').endsAt, '2027-02-28T02:00:00.000Z');
  }],
  ['monthly from January 31 in a leap year ends February 29', (v) => {
    assert.equal(v.newPeriod('monthly', '2028-01-31T02:00:00.000Z').endsAt, '2028-02-29T02:00:00.000Z');
  }],
  ['annual from February 29 ends February 28 next year', (v) => {
    assert.equal(v.newPeriod('annual', '2028-02-29T02:00:00.000Z').endsAt, '2029-02-28T02:00:00.000Z');
  }],
  ['annual in a year with February 29 still ends on the same date', (v) => {
    assert.equal(v.newPeriod('annual', '2027-06-01T02:00:00.000Z').endsAt, '2028-06-01T02:00:00.000Z');
  }],
  ['a day pass bought at 8 PM Manila ends at the next Manila midnight', (v) => {
    assert.equal(v.newPeriod('daily', '2026-12-02T12:00:00.000Z').endsAt, '2026-12-02T16:00:00.000Z');
  }],
  ['an early renewal starts when current access ends (no lost days)', (v) => {
    const p = v.newPeriod('monthly', '2026-12-01T02:00:00.000Z', '2026-12-10T02:00:00.000Z');
    assert.equal(p.startsAt, '2026-12-10T02:00:00.000Z');
    assert.equal(p.endsAt, '2027-01-10T02:00:00.000Z');
  }],
  ['a late renewal starts at the payment time', (v) => {
    assert.equal(v.newPeriod('monthly', '2026-12-01T02:00:00.000Z', '2026-11-01T02:00:00.000Z').startsAt, '2026-12-01T02:00:00.000Z');
  }],
  ['access ends exactly at the end time (end is exclusive)', (v) => {
    const p = { startsAt: '2026-11-01T02:00:00.000Z', endsAt: '2026-12-01T02:00:00.000Z' };
    assert.equal(v.isActive(p, '2026-12-01T02:00:00.000Z'), false);
    assert.equal(v.isActive(p, '2026-12-01T01:59:59.999Z'), true);
  }],
  ['a period that has not started yet does not allow entry', (v) => {
    const p = { startsAt: '2026-12-10T02:00:00.000Z', endsAt: '2027-01-10T02:00:00.000Z' };
    assert.equal(v.isActive(p, '2026-12-05T02:00:00.000Z'), false);
  }],
  ['an unknown plan is rejected instead of guessed', (v) => {
    assert.throws(() => v.newPeriod('weekly', '2026-12-01T02:00:00.000Z'), TypeError);
  }],
];

for (const [name, impl] of Object.entries(versions)) {
  describe(`${name} version`, () => {
    for (const [title, run] of CASES) test(title, () => run(impl));
  });
}
