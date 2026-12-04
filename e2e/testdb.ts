import 'dotenv/config';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.join(__dirname, '..', 'backend', '.env') });

// Same rule as the backend tests: your database name + "_test" (or TEST_DATABASE_URL).
export function testDatabaseUrl() {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const u = process.env.DATABASE_URL || '';
  return u.replace(/\/([^/?]+)(\?.*)?$/, (_m, db, q) => `/${db.replace(/_test$/, '')}_test${q || ''}`);
}
