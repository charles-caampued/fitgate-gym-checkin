/**
 * Money helpers. All amounts are integer centavos (PHP 1.00 = 100).
 * Floats are never used for arithmetic; conversion to a decimal happens
 * only at the edges (display, provider API payloads).
 */

function assertCentavos(value) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`Expected a non-negative integer amount in centavos, got ${value}`);
  }
}

/** 120000 -> "₱1,200" ; 12050 -> "₱120.50" */
function formatPeso(centavos, { alwaysShowCents = false } = {}) {
  assertCentavos(centavos);
  const pesos = Math.floor(centavos / 100);
  const cents = centavos % 100;
  const whole = pesos.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  if (cents === 0 && !alwaysShowCents) return `₱${whole}`;
  return `₱${whole}.${String(cents).padStart(2, '0')}`;
}

/** Number shown without the currency sign, e.g. for large display numerals. */
function formatPesoNumber(centavos) {
  return formatPeso(centavos).slice(1);
}

/**
 * Decimal representation for a provider API that expects major units.
 * Returns a Number built from an exact string, e.g. 120000 -> 1200, 12050 -> 120.5
 */
function centavosToMajorUnits(centavos) {
  assertCentavos(centavos);
  const pesos = Math.floor(centavos / 100);
  const cents = String(centavos % 100).padStart(2, '0');
  return Number(`${pesos}.${cents}`);
}

/** Parse a user-typed peso string ("1,200.50") into centavos without floating point error. */
function parsePesoToCentavos(input) {
  const text = String(input ?? '').trim().replace(/[₱,\s]/g, '');
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] || '0').padEnd(2, '0'));
}

export { formatPeso, formatPesoNumber, centavosToMajorUnits, parsePesoToCentavos, assertCentavos };
