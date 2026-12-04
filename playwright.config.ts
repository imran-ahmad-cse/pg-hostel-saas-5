import { defineConfig, devices } from '@playwright/test';
import { testDatabaseUrl } from './e2e/testdb';

// Browser tests start their OWN API against a separate test database (your database name + "_test") that is wiped and
// filled with test fixtures every run. Your real database is never touched. Stop `npm run dev` first (ports 4000 and 5173).
export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/globalSetup.ts',
  timeout: 60_000,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:5173', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'npm run start -w backend', url: 'http://localhost:4000/api/health', reuseExistingServer: false, timeout: 120_000, env: { DATABASE_URL: testDatabaseUrl(), NODE_ENV: 'test', PORT: '4000' } },
    { command: 'npm run dev -w frontend', url: 'http://localhost:5173', reuseExistingServer: false, timeout: 120_000 },
  ],
});
