import { getDb } from '../db/connection.js';
import * as memberIdentity from './memberIdentity.js';
import audit from './auditService.js';
import { qrImageFor } from './qrCodeService.js';

/**
 * The QR holds only the opaque token (no name, no ID, no URL). Staff scanners look the token up
 * server-side. The image comes from goQR (external API) with a local fallback, as a PNG data: URI
 * (see qrCodeService). Resolves with { src, source } or null when the member has no profile.
 */
async function qrFor(memberId) {
  const row = getDb().prepare('SELECT qr_token FROM member_profiles WHERE user_id = ?').get(memberId);
  if (!row) return null;
  return qrImageFor(row.qr_token);
}

/** New token: old screenshots and printed copies stop working immediately. */
function rotate(memberId, actorId) {
  return getDb().transaction(() => {
    getDb()
      .prepare("UPDATE member_profiles SET qr_token = ?, qr_token_rotated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE user_id = ?")
      .run(memberIdentity.newQrToken(), memberId);
    audit.record(actorId, 'member.qr.rotated', 'user', memberId);
  })();
}

export { qrFor, rotate };
