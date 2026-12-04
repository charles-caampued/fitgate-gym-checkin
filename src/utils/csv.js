/**
 * CSV writer that is safe to open in Excel / Google Sheets.
 * Formula injection: a cell starting with = + - @ (or tab / carriage return) can be
 * executed as a formula by spreadsheet apps, so such text gets a leading apostrophe.
 * Numbers stay numbers (a negative number is data, not a formula).
 */
const DANGEROUS = /^[=+\-@\t\r]/;

function cell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  let s = String(value);
  if (DANGEROUS.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** rows: array of objects; columns: [[header, (row) => value], ...]. Includes a UTF-8 BOM for Excel. */
function toCsv(rows, columns) {
  const lines = [columns.map(([h]) => cell(h)).join(',')];
  for (const row of rows) lines.push(columns.map(([, get]) => cell(get(row))).join(','));
  return `﻿${lines.join('\r\n')}\r\n`;
}

export { toCsv, cell };
