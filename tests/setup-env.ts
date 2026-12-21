import os from 'node:os';
import path from 'node:path';
import { testDatabaseUrl } from './test-db.js';

// Runs before every test file, before the app (and its env loader) is imported.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = testDatabaseUrl();
process.env.DIRECT_URL = process.env.DATABASE_URL;
process.env.ALLOW_DEMO_RESET = 'true';
process.env.BCRYPT_ROUNDS = '4';
process.env.LOG_LEVEL = 'silent';
process.env.TZ = process.env.APP_TIMEZONE || 'Asia/Karachi';
// Uploaded test files go to a temporary folder (never the project) and never to a real storage service.
process.env.UPLOAD_DIR = path.join(os.tmpdir(), 'smart-bazar-test-uploads', 'public');
process.env.BLOB_READ_WRITE_TOKEN = '';
process.env.DOCUMENTS_READ_WRITE_TOKEN = '';
process.env.CLOUDINARY_CLOUD_NAME = '';
