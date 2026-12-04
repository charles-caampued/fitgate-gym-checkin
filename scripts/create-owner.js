/**
 * Create the gym owner account (there is no public owner sign-up).
 *
 *   npm run create-owner -- --email owner@yourgym.ph --name "Juan Dela Cruz"
 *
 * The password is read from OWNER_PASSWORD if set, otherwise asked for (hidden).
 */
import readline from 'node:readline';
import config from '../src/config/index.js';
import { getDb, closeDb } from '../src/db/connection.js';
import { migrate } from '../src/db/migrate.js';
import { seed } from '../src/db/seed.js';
import * as usersRepository from '../src/repositories/usersRepository.js';
import * as passwordService from '../src/services/passwordService.js';
import audit from '../src/services/auditService.js';
import { validate } from '../src/utils/validate.js';

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => {
      if (s.includes(question)) rl.output.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

(async () => {
  const db = getDb();
  migrate(db, { dbPath: config.dbPath });
  seed(db);
  const password = process.env.OWNER_PASSWORD || (await askHidden('Owner password (min 10 characters): '));
  const v = validate({ email: arg('email'), full_name: arg('name'), password }).email('email').name('full_name').password('password');
  if (!v.ok) {
    console.error('Cannot create owner:', Object.values(v.errors).join(' '));
    process.exit(1);
  }
  if (usersRepository.emailExists(v.values.email)) {
    console.error('An account with that email already exists.');
    process.exit(1);
  }
  const hash = await passwordService.hash(v.values.password);
  const id = db.transaction(() => {
    const newId = usersRepository.insert({ role: 'owner', email: v.values.email, passwordHash: hash, fullName: v.values.full_name });
    audit.record(null, 'owner.created_by_cli', 'user', newId);
    return newId;
  })();
  console.log(`Owner account created (id ${id}). Log in at ${config.appBaseUrl}/login`);
  closeDb();
})();
