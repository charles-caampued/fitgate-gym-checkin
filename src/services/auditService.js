import * as auditRepository from '../repositories/auditRepository.js';

/**
 * Record who did what. Called inside the same transaction as the change it
 * describes, so an audited action and its log entry succeed or fail together.
 * Never put passwords, tokens or full personal details in `details`.
 */
function record(actorId, action, entityType, entityId, details = {}) {
  auditRepository.insert({ actorId, action, entityType, entityId, details });
}

export default { record, list: auditRepository.list };
