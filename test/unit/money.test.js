import '../helpers/setup-env.js';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { formatPeso, centavosToMajorUnits, parsePesoToCentavos } from '../../src/utils/money.js';

describe('money (integer centavos)', () => {
  test('formats whole pesos with thousands separators', () => {
    assert.equal(formatPeso(10000), '₱100');
    assert.equal(formatPeso(120000), '₱1,200');
    assert.equal(formatPeso(1200000), '₱12,000');
  });

  test('shows centavos only when present (or when asked)', () => {
    assert.equal(formatPeso(12050), '₱120.50');
    assert.equal(formatPeso(10005), '₱100.05');
    assert.equal(formatPeso(10000, { alwaysShowCents: true }), '₱100.00');
  });

  test('rejects floats and negatives so money math cannot drift', () => {
    assert.throws(() => formatPeso(100.5), TypeError);
    assert.throws(() => formatPeso(-1), TypeError);
  });

  test('converts to major units exactly for a provider API', () => {
    assert.equal(centavosToMajorUnits(120000), 1200);
    assert.equal(centavosToMajorUnits(12050), 120.5);
    assert.equal(centavosToMajorUnits(1), 0.01);
  });

  test('parses typed peso amounts without floating point', () => {
    assert.equal(parsePesoToCentavos('1,200'), 120000);
    assert.equal(parsePesoToCentavos('₱ 0.10'), 10);
    assert.equal(parsePesoToCentavos('19.99'), 1999);
    assert.equal(parsePesoToCentavos('1.234'), null);
    assert.equal(parsePesoToCentavos('abc'), null);
    assert.equal(parsePesoToCentavos(''), null);
  });
});
