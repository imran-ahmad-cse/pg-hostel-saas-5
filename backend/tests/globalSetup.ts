import { execSync } from 'child_process';
import { testDatabaseUrl } from '../vitest.config';

// Builds a fresh MySQL test database and loads the TEST fixtures (tests/seedTest.ts). The app itself ships with no demo data. Never touches your dev database.
export default function setup() {
  const url = testDatabaseUrl();
  if (!url.startsWith('mysql://')) throw new Error('Set DATABASE_URL (mysql://...) in backend/.env before running tests.');
  const env = { ...process.env, DATABASE_URL: url, NODE_ENV: 'test', JWT_ACCESS_SECRET: 'test-secret-test-secret-test-secret-123456' };
  execSync('npx prisma db push --force-reset --skip-generate --accept-data-loss', { env, stdio: 'inherit' });
  execSync('npx tsx tests/seedTest.ts', { env, stdio: 'inherit' });
}
