import { getDb } from '../db/connection.js';

/** Render health check: process is up and SQLite answers. */
function health(req, res) {
  try {
    getDb().prepare('SELECT 1').get();
    res.set('Cache-Control', 'no-store').json({ status: 'ok', database: 'ok', time: new Date().toISOString() });
  } catch (err) {
    res.status(503).json({ status: 'degraded', database: 'unavailable' });
  }
}

export { health };
