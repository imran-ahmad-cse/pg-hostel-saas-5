import 'dotenv/config';
import { defineConfig } from 'vitest/config';

// Tests run against a separate MySQL database: the dev database name + "_test" (or TEST_DATABASE_URL).
export function testDatabaseUrl() {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const u = process.env.DATABASE_URL || '';
  return u.replace(/\/([^/?]+)(\?.*)?$/, (_m, db, q) => `/${db.replace(/_test$/, '')}_test${q || ''}`);
}

export default defineConfig({
  test: {
    globalSetup: ['./tests/globalSetup.ts'],
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 180000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: testDatabaseUrl(),
      JWT_ACCESS_SECRET: 'test-secret-test-secret-test-secret-123456',
      RAZORPAY_KEY_ID: 'rzp_test_dummy',
      RAZORPAY_KEY_SECRET: 'dummy_secret_for_signature_tests',
      RESEND_API_KEY: '', WHATSAPP_API_TOKEN: '', CLOUDINARY_API_KEY: '',
    },
  },
});
