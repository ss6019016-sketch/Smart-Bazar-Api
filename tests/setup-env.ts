import { testDatabaseUrl } from './test-db.js';

// Runs before every test file, before the app (and its env loader) is imported.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = testDatabaseUrl();
process.env.DIRECT_URL = process.env.DATABASE_URL;
process.env.ALLOW_DEMO_RESET = 'true';
process.env.BCRYPT_ROUNDS = '4';
process.env.LOG_LEVEL = 'silent';
process.env.TZ = process.env.APP_TIMEZONE || 'Asia/Karachi';
