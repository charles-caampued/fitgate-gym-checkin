import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consistencyByMember, bandFor, dateStrings } from '../../src/utils/consistency.js';

/** Manila midnight of a date, as the UTC ISO string the database stores. */
const manilaMidnight = (day) => new Date(`${day}T00:00:00+08:00`).toISOString();

test('dateStrings lists every day inclusive', () => {
  assert.deepEqual(dateStrings('2026-12-30', '2027-01-01'), ['2026-12-30', '2026-12-31', '2027-01-01']);
  assert.deepEqual(dateStrings('2027-01-02', '2027-01-01'), []);
});

test('bandFor maps percentages to the reporting bands', () => {
  assert.equal(bandFor(100), 'Regular');
  assert.equal(bandFor(70), 'Regular');
  assert.equal(bandFor(69), 'Irregular');
  assert.equal(bandFor(30), 'Irregular');
  assert.equal(bandFor(29), 'Rare');
  assert.equal(bandFor(0), 'Never came');
  assert.equal(bandFor(null), 'No paid days');
});

test('a 10-day paid membership with 5 check-ins scores 50%', () => {
  const result = consistencyByMember({
    periods: [{ memberId: 1, memberName: 'Ana', memberCode: 'FG-001', startsAt: manilaMidnight('2026-12-01'), endsAt: manilaMidnight('2026-12-11') }],
    visitDays: ['2026-12-01', '2026-12-03', '2026-12-05', '2026-12-07', '2026-12-09'].map((day) => ({ memberId: 1, day })),
    fromDate: '2026-12-01',
    toDate: '2026-12-10',
    todayDate: '2026-12-20',
  });
  assert.equal(result.members.length, 1);
  assert.equal(result.members[0].coveredDays, 10);
  assert.equal(result.members[0].attendedDays, 5);
  assert.equal(result.members[0].percent, 50);
  assert.equal(result.members[0].band, 'Irregular');
  assert.equal(result.totals.percent, 50);
});

test('visits outside the paid days do not count', () => {
  const result = consistencyByMember({
    periods: [{ memberId: 2, memberName: 'Ben', memberCode: 'FG-002', startsAt: manilaMidnight('2026-12-01'), endsAt: manilaMidnight('2026-12-04') }],
    visitDays: [{ memberId: 2, day: '2026-12-02' }, { memberId: 2, day: '2026-12-20' }],
    fromDate: '2026-12-01',
    toDate: '2026-12-10',
    todayDate: '2026-12-20',
  });
  assert.equal(result.members[0].coveredDays, 3);
  assert.equal(result.members[0].attendedDays, 1);
});

test('future days are ignored so a membership still running today is not penalised', () => {
  const result = consistencyByMember({
    periods: [{ memberId: 3, memberName: 'Cy', memberCode: 'FG-003', startsAt: manilaMidnight('2026-12-01'), endsAt: manilaMidnight('2026-12-31') }],
    visitDays: [{ memberId: 3, day: '2026-12-01' }, { memberId: 3, day: '2026-12-02' }],
    fromDate: '2026-12-01',
    toDate: '2026-12-31',
    todayDate: '2026-12-02',
  });
  assert.equal(result.members[0].coveredDays, 2);
  assert.equal(result.members[0].percent, 100);
  assert.equal(result.members[0].band, 'Regular');
});

test('a paying member who never checks in is listed first and counted as never came', () => {
  const result = consistencyByMember({
    periods: [
      { memberId: 4, memberName: 'Dan', memberCode: 'FG-004', startsAt: manilaMidnight('2026-12-01'), endsAt: manilaMidnight('2026-12-05') },
      { memberId: 5, memberName: 'Eve', memberCode: 'FG-005', startsAt: manilaMidnight('2026-12-01'), endsAt: manilaMidnight('2026-12-05') },
    ],
    visitDays: [{ memberId: 5, day: '2026-12-01' }],
    fromDate: '2026-12-01',
    toDate: '2026-12-04',
    todayDate: '2026-12-20',
  });
  assert.equal(result.members[0].name, 'Dan');
  assert.equal(result.members[0].band, 'Never came');
  assert.equal(result.totals.neverCame, 1);
  assert.equal(result.totals.members, 2);
});

test('members with no paid days in the range are left out', () => {
  const result = consistencyByMember({
    periods: [{ memberId: 6, memberName: 'Fay', memberCode: 'FG-006', startsAt: manilaMidnight('2026-11-01'), endsAt: manilaMidnight('2026-11-10') }],
    visitDays: [{ memberId: 6, day: '2026-12-01' }],
    fromDate: '2026-12-01',
    toDate: '2026-12-10',
    todayDate: '2026-12-20',
  });
  assert.deepEqual(result.members, []);
  assert.equal(result.totals.percent, null);
});
