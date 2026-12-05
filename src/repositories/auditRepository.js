import { getDb } from '../db/connection.js';

function insert({ actorId = null, action, entityType, entityId = null, details = {} }) {
  getDb()
    .prepare('INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json) VALUES (?, ?, ?, ?, ?)')
    .run(actorId, action, entityType, entityId === null ? null : String(entityId), JSON.stringify(details));
}

function list({ limit = 100 } = {}) {
  return getDb()
    .prepare(
      `SELECT a.id, a.action, a.entity_type, a.entity_id, a.details_json, a.created_at,
              u.full_name AS actor_name, u.role AS actor_role
       FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
       ORDER BY a.created_at DESC, a.id DESC LIMIT ?`,
    )
    .all(limit);
}

export { insert, list };
