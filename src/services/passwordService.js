import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import config from '../config/index.js';

// Marker for accounts that cannot log in (front-desk members who have not claimed online access).
const NO_LOGIN = '!';

let dummyHash = null;

async function hash(plain) {
  return bcrypt.hash(plain, config.bcryptRounds);
}

/**
 * Compare a password. When there is no real hash we still run one bcrypt
 * comparison, so "no such account" and "wrong password" take the same time.
 */
async function verify(plain, storedHash) {
  if (!storedHash || storedHash === NO_LOGIN) {
    if (!dummyHash) dummyHash = await bcrypt.hash('fitgate-timing-equaliser', config.bcryptRounds);
    await bcrypt.compare(String(plain || ''), dummyHash);
    return false;
  }
  return bcrypt.compare(String(plain || ''), storedHash);
}

/** Readable temporary password for staff accounts (owner hands it over once). */
function temporaryPassword() {
  const words = crypto.randomBytes(9).toString('base64url'); // 12 chars
  return `Fg-${words}`;
}

export { hash, verify, temporaryPassword, NO_LOGIN };
