import '../helpers/setup-env.js';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { assertFields } from '../helpers/assertions.js';
import { crowdLevel } from '../../src/utils/crowd.js';

describe('crowd level from live occupancy', () => {
  const t = { quietBelowPct: 40, busyFromPct: 75 };

  const cases = [
    [0, 'quiet'],
    [15, 'quiet'], // 37.5%
    [16, 'moderate'], // 40%
    [29, 'moderate'], // 72.5%
    [30, 'busy'], // 75%
    [39, 'busy'],
    [40, 'full'],
    [43, 'full'], // over capacity (staff override) still reads full
  ];
  for (const [inside, level] of cases) {
    test(`${inside} of 40 inside is ${level}`, () => {
      assert.equal(crowdLevel(inside, 40, t).level, level);
    });
  }

  test('reports available places and caps percent at 100', () => {
    assertFields(crowdLevel(43, 40, t), { available: 0, percent: 100 });
    assertFields(crowdLevel(10, 40, t), { available: 30, percent: 25 });
  });

  test('rejects nonsense input', () => {
    assert.throws(() => crowdLevel(-1, 40), TypeError);
    assert.throws(() => crowdLevel(1, 0), TypeError);
  });
});
