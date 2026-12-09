import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { fold, memberCodeFrom, phoneFrom, parseSearch } from '../../src/utils/searchQuery.js';

describe('search text', () => {
  test('fold removes accents and case but keeps the length', () => {
    assert.equal(fold('Peña'), 'pena');
    assert.equal(fold('JOSÉ'), 'jose');
    assert.equal(fold('Peña').length, 'Peña'.length);
    assert.equal(fold(null), '');
  });

  test('member ID however it is typed', () => {
    for (const typed of ['41', 'fg41', 'FG-41', 'fg-000041', 'FG-000041']) assert.equal(memberCodeFrom(typed), 'FG-000041', typed);
    assert.equal(memberCodeFrom('andrea'), null);
    assert.equal(memberCodeFrom('1234567'), null); // longer than a member number
  });

  test('phone numbers and pieces of them, in the 09 form people see', () => {
    assert.equal(phoneFrom('0917 123 4567'), '09171234567');
    assert.equal(phoneFrom('+63 917-123-4567'), '09171234567');
    assert.equal(phoneFrom('(0917) 123.4567'), '09171234567');
    assert.equal(phoneFrom('4567'), '4567');
    assert.equal(phoneFrom('0917 abc'), null);
    assert.equal(phoneFrom('andrea'), null);
  });

  test('parseSearch splits words, collapses spaces and ignores empty input', () => {
    assert.equal(parseSearch('   '), null);
    assert.equal(parseSearch(undefined), null);
    const p = parseSearch('  Andrea   Reyes ');
    assert.deepEqual(p.words, ['andrea', 'reyes']);
    assert.equal(p.phrase, 'andrea reyes');
    assert.equal(p.phone, null);
    const phone = parseSearch('0917 123 4567');
    assert.deepEqual(phone.words, ['09171234567']); // a phone is one word, not three
    assert.equal(parseSearch('41').exactCode, 'FG-000041');
    assert.equal(parseSearch('a b c d e f g h').words.length, 6); // capped
  });
});
