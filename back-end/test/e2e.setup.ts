import { rmSync } from 'node:fs';
import '#config/load-env';

// Runs before the e2e test files are loaded (vitest.config.e2e.ts → setupFiles), so the app
// modules read this configuration. The suite uses the real PostgreSQL, in its own database.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://dictate:dictate@localhost:5442/dictate_test';
process.env.CREDENTIALS_SECRET ||= 'test-secret-test-secret';
process.env.JWT_SECRET ||= 'test-jwt-secret-test-jwt-secret';
process.env.SEED_USER_EMAIL = 'demo@dictate.dev';
process.env.SEED_USER_PASSWORD = 'dictate-demo-2026';
process.env.DATA_DIR = 'data-test';
rmSync('data-test', { recursive: true, force: true });
