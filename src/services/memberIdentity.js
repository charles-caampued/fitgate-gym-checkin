import crypto from 'node:crypto';
import * as membersRepository from '../repositories/membersRepository.js';

/** Human-readable ID typed at the desk: FG-000123 (derived from the user id, so always unique). */
function memberCodeFor(userId) {
  return `FG-${String(userId).padStart(6, '0')}`;
}

/** Opaque QR token: 192 random bits, URL-safe, contains no personal data. */
function newQrToken() {
  return crypto.randomBytes(24).toString('base64url');
}

function createProfile(userId, { channel, registeredBy = null }) {
  const memberCode = memberCodeFor(userId);
  membersRepository.insertProfile({ userId, memberCode, qrToken: newQrToken(), channel, registeredBy });
  return memberCode;
}

export { memberCodeFor, newQrToken, createProfile };
