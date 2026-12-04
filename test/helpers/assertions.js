import assert from 'node:assert/strict';

/** Assert that `actual` has (at least) the given fields with these exact values. */
function assertFields(actual, expected) {
  assert.ok(actual && typeof actual === 'object', 'expected an object');
  const picked = Object.fromEntries(Object.keys(expected).map((k) => [k, actual[k]]));
  assert.deepEqual(picked, expected);
}

export { assertFields };
