import config from '../src/config/index.js';
import { openDatabase } from '../src/db/connection.js';
import { migrate } from '../src/db/migrate.js';

const db = openDatabase(config.dbPath);
try {
  migrate(db, { dbPath: config.dbPath, log: (m) => console.log(m) });
} finally {
  db.close();
}
