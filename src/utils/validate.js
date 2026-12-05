/**
 * Small, explicit input validators. Each returns the cleaned value or adds a
 * message to `errors` (keyed by field) so forms can show every problem at once.
 * Server-side validation is the only one that counts; browser checks are a convenience.
 */
import { badRequest } from './errors.js';

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,}$/i;

class Validator {
  constructor(input = {}) {
    this.input = input || {};
    this.errors = {};
    this.values = {};
  }

  raw(field) {
    const v = this.input[field];
    if (Array.isArray(v)) return String(v[0] ?? '');
    return v === undefined || v === null ? '' : String(v);
  }

  fail(field, message) {
    if (!this.errors[field]) this.errors[field] = message;
    return this;
  }

  text(field, { label = field, required = false, min = 0, max = 200 } = {}) {
    const v = this.raw(field).trim().replace(/\s+/g, ' ');
    if (!v) {
      if (required) this.fail(field, `Enter ${label}.`);
      this.values[field] = null;
      return this;
    }
    if (v.length < min) this.fail(field, `${capitalize(label)} needs at least ${min} characters.`);
    if (v.length > max) this.fail(field, `${capitalize(label)} can be at most ${max} characters.`);
    this.values[field] = v;
    return this;
  }

  name(field = 'full_name') {
    this.text(field, { label: 'your full name', required: true, min: 2, max: 120 });
    const v = this.values[field];
    if (v && !/^[\p{L}\p{M}][\p{L}\p{M}' .-]*$/u.test(v)) {
      this.fail(field, 'Use letters, spaces, apostrophes, periods or hyphens only.');
    }
    return this;
  }

  email(field = 'email', { required = true } = {}) {
    const v = this.raw(field).trim().toLowerCase();
    if (!v) {
      if (required) this.fail(field, 'Enter your email address.');
      this.values[field] = null;
      return this;
    }
    if (v.length > 254 || !EMAIL_RE.test(v)) this.fail(field, 'Enter an email address like name@example.com.');
    this.values[field] = v;
    return this;
  }

  /** Philippine mobile numbers: 09XXXXXXXXX or +639XXXXXXXXX, stored as +639XXXXXXXXX. */
  phone(field = 'phone', { required = false } = {}) {
    const v = this.raw(field).replace(/[\s()-]/g, '');
    if (!v) {
      if (required) this.fail(field, 'Enter a mobile number.');
      this.values[field] = null;
      return this;
    }
    const m = /^(?:\+?63|0)(9\d{9})$/.exec(v);
    if (!m) this.fail(field, 'Enter a mobile number like 0917 123 4567.');
    else this.values[field] = `+63${m[1]}`;
    return this;
  }

  password(field = 'password', { label = 'a password' } = {}) {
    const v = this.raw(field);
    if (!v) return this.fail(field, `Enter ${label}.`);
    if (v.length < 10) this.fail(field, 'Use at least 10 characters.');
    // bcrypt only uses the first 72 bytes; refuse longer input instead of silently truncating it.
    else if (Buffer.byteLength(v, 'utf8') > 72) this.fail(field, 'Use at most 72 characters.');
    this.values[field] = v;
    return this;
  }

  oneOf(field, allowed, { label = field, required = true } = {}) {
    const v = this.raw(field).trim();
    if (!v && !required) {
      this.values[field] = null;
      return this;
    }
    if (!allowed.includes(v)) this.fail(field, `Choose ${label}.`);
    else this.values[field] = v;
    return this;
  }

  memberCode(field = 'member_code', { required = false } = {}) {
    const v = this.raw(field).trim();
    if (!v) {
      if (required) this.fail(field, 'Enter the member ID, for example FG-000123.');
      this.values[field] = null;
      return this;
    }
    const code = normalizeMemberCode(v);
    if (!code) this.fail(field, 'Member IDs look like FG-000123.');
    this.values[field] = code;
    return this;
  }

  positiveInt(field, { label = field, max = 1e9 } = {}) {
    const v = this.raw(field).trim();
    if (!/^\d+$/.test(v) || Number(v) < 1 || Number(v) > max) this.fail(field, `Enter a whole number for ${label}.`);
    else this.values[field] = Number(v);
    return this;
  }

  get ok() {
    return Object.keys(this.errors).length === 0;
  }

  /** Throw a 400 with all field errors when anything failed. */
  assert(message = 'Check the highlighted fields.') {
    if (!this.ok) throw badRequest(message, this.errors);
    return this.values;
  }
}

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "fg-123", "FG000123", "123" -> "FG-000123" ; anything else -> null */
function normalizeMemberCode(input) {
  const m = /^(?:FG)?-?\s*(\d{1,6})$/i.exec(String(input || '').trim());
  return m ? `FG-${m[1].padStart(6, '0')}` : null;
}

function validate(input) {
  return new Validator(input);
}

export { validate, Validator, normalizeMemberCode };
