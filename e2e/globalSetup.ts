import { execSync } from 'child_process';
import path from 'path';
import { testDatabaseUrl } from './testdb';

// Wipes and re-creates the TEST database with the test fixtures. The app itself ships without demo data.
export default function setup() {
  const url = testDatabaseUrl();
  if (!url.startsWith('mysql://')) throw new Error('Set DATABASE_URL (mysql://...) in backend/.env first.');
  const cwd = path.join(__dirname, '..', 'backend');
  const env = { ...process.env, DATABASE_URL: url, NODE_ENV: 'test' };
  execSync('npx prisma db push --force-reset --skip-generate --accept-data-loss', { cwd, env, stdio: 'inherit' });
  execSync('npx tsx tests/seedTest.ts', { cwd, env, stdio: 'inherit' });
}
