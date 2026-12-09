/**
 * Turns what staff type into the search box into something the member search can use.
 * Pure functions, no database: the rules are easy to unit test.
 *
 *   "Andrea Reyes"     -> words ["andrea", "reyes"]   (every word must match somewhere)
 *   "pena"             -> also finds "Peña"            (accents and case are ignored)
 *   "41", "fg41"       -> also the member ID FG-000041 (ranked first)
 *   "0917 123 4567"    -> one phone number             (spaces, dashes, brackets, +63 understood)
 */

const MAX_LENGTH = 80;
const MAX_WORDS = 6;

/** Lowercase and remove accents, so "Peña" and "pena" compare equal. Keeps one character per character. */
function fold(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

/** "41", "FG41", "fg-41", "FG-000041" -> "FG-000041". Anything else -> null. */
function memberCodeFrom(word) {
  const m = /^(?:fg-?)?(\d{1,6})$/i.exec(word);
  if (!m) return null;
  return `FG-${m[1].padStart(6, '0')}`;
}

/**
 * When the whole text is a phone number or a piece of one, return it the way phones are shown
 * (09XXXXXXXXX), without spaces, dashes, dots or brackets; a leading +63 becomes 0.
 * "0917 123 4567" -> "09171234567", "+63 917" -> "0917", "4567" -> "4567". Otherwise null.
 */
function phoneFrom(text) {
  const compact = text.replace(/[\s().-]/g, '');
  if (!/^\+?\d+$/.test(compact)) return null;
  return compact.replace(/^\+?63/, '0');
}

/**
 * Parse the search text.
 * Returns null for an empty search, otherwise:
 *   phrase      the whole text, folded (for "name starts with" ranking)
 *   words       folded words, each must match a field
 *   phone       the phone form when the text is a number, else null
 *   exactCode   member ID the text points at (FG-000041), else null
 */
function parseSearch(raw) {
  const text = String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_LENGTH);
  if (!text) return null;

  const phone = phoneFrom(text);
  const words = phone ? [phone] : fold(text).split(' ').filter(Boolean).slice(0, MAX_WORDS);
  const exactCode = memberCodeFrom(text.replace(/\s+/g, ''));

  return { text, phrase: fold(text), words, phone, exactCode };
}

export { fold, memberCodeFrom, phoneFrom, parseSearch, MAX_LENGTH };
