import { getDb } from '../db/connection.js';

const COLUMNS = `id, code, name, description, duration_unit, duration_count,
  price_centavos, is_active, is_demo_price, sort_order`;

function listActive() {
  return getDb()
    .prepare(`SELECT ${COLUMNS} FROM membership_plans WHERE is_active = 1 ORDER BY sort_order, id`)
    .all();
}

function findByCode(code) {
  return getDb().prepare(`SELECT ${COLUMNS} FROM membership_plans WHERE code = ?`).get(code) || null;
}

export { listActive, findByCode };

function listAll() {
  return getDb().prepare(`SELECT ${COLUMNS} FROM membership_plans ORDER BY sort_order, id`).all();
}

function findById(id) {
  return getDb().prepare(`SELECT ${COLUMNS} FROM membership_plans WHERE id = ?`).get(id) || null;
}

function update(id, { name, description, priceCentavos, isActive }) {
  getDb()
    .prepare(
      `UPDATE membership_plans SET name = ?, description = ?, price_centavos = ?, is_active = ?, is_demo_price = 0,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`,
    )
    .run(name, description, priceCentavos, isActive ? 1 : 0, id);
}

export { listAll };
export { findById };
export { update };
