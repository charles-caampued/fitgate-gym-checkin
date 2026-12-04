// Runs before every test file: isolated in-memory database, no real services.
process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
process.env.DEMO_MODE = 'true';
// Member-card QR codes are drawn locally in tests; test/services/externalApis.test.js switches
// to goQR and mocks fetch, so no test ever needs the internet.
process.env.QR_PROVIDER = 'local';
