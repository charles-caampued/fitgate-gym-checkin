/**
 * Idempotent seed. Safe to run repeatedly: existing rows are left untouched,
 * so an owner's edited prices or settings are never overwritten.
 *
 * Plan prices below are DEMO VALUES for the academic build, flagged with
 * is_demo_price = 1 and labelled on the public site until the owner edits them.
 */
const DEMO_PLANS = [
  {
    code: 'daily',
    name: 'Day pass',
    description: 'One calendar day of full gym access. Good for trying us out or training while visiting.',
    duration_unit: 'day',
    duration_count: 1,
    price_centavos: 10000, // PHP 100.00
    sort_order: 1,
  },
  {
    code: 'monthly',
    name: 'Monthly',
    description: 'One calendar month of unlimited visits. Renew early and the new month starts when this one ends.',
    duration_unit: 'month',
    duration_count: 1,
    price_centavos: 120000, // PHP 1,200.00
    sort_order: 2,
  },
  {
    code: 'annual',
    name: 'Annual',
    description: 'Twelve months of unlimited visits for the price of ten. Best for members who train year-round.',
    duration_unit: 'year',
    duration_count: 1,
    price_centavos: 1200000, // PHP 12,000.00
    sort_order: 3,
  },
];

const DEMO_SETTINGS = {
  gym_name: 'FITGATE',
  tagline: 'Strength and conditioning gym',
  address: 'Demo address — set the real one in Gym settings',
  contact_phone: '+63 900 000 0000',
  contact_email: 'frontdesk@fitgate.example',
  opens_at: '06:00',
  closes_at: '22:00',
  open_days: 'Mon–Sun',
  capacity: 40,
};

function seed(db, { log = () => {} } = {}) {
  const insertPlan = db.prepare(`
    INSERT INTO membership_plans
      (code, name, description, duration_unit, duration_count, price_centavos, is_demo_price, sort_order)
    VALUES
      (@code, @name, @description, @duration_unit, @duration_count, @price_centavos, 1, @sort_order)
    ON CONFLICT (code) DO NOTHING
  `);
  const insertSettings = db.prepare(`
    INSERT INTO gym_settings
      (id, gym_name, tagline, address, contact_phone, contact_email, opens_at, closes_at, open_days, capacity)
    VALUES
      (1, @gym_name, @tagline, @address, @contact_phone, @contact_email, @opens_at, @closes_at, @open_days, @capacity)
    ON CONFLICT (id) DO NOTHING
  `);

  const run = db.transaction(() => {
    let plans = 0;
    for (const plan of DEMO_PLANS) plans += insertPlan.run(plan).changes;
    const settings = insertSettings.run(DEMO_SETTINGS).changes;
    return { plans, settings };
  });

  const result = run();
  log(`Seed: ${result.plans} plan(s) and ${result.settings} settings row(s) inserted.`);
  return result;
}

export { seed, DEMO_PLANS, DEMO_SETTINGS };

/**
 * `npm run seed` (node src/db/seed.js): create or update the database, insert the base rows,
 * then the sample data (20+ accounts per role, 20+ records per main table) when DEMO_MODE=true
 * and the three DEMO_*_PASSWORD values are set. Safe to run again: nothing is duplicated.
 */
if (import.meta.filename === process.argv[1]) {
  const { default: config } = await import('../config/index.js');
  const { getDb, closeDb } = await import('./connection.js');
  const { migrate } = await import('./migrate.js');
  const { seedDemoData } = await import('./demoSeed.js');
  const log = (m) => console.log(m);
  try {
    const db = getDb();
    migrate(db, { dbPath: config.dbPath, log });
    seed(db, { log });
    const result = await seedDemoData({ log });
    if (result.skipped) log(`Sample data: skipped (${result.skipped}).`);
    const counts = db.prepare('SELECT role, COUNT(*) AS n FROM users GROUP BY role ORDER BY role').all();
    log(`Users by role: ${counts.map((r) => `${r.role} ${r.n}`).join(', ') || 'none'}`);
  } catch (err) {
    console.error(`Seed failed: ${err.message}`);
    process.exitCode = 1;
  } finally {
    closeDb();
  }
}
