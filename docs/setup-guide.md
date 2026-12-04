# Setup

## 1. Install the tools
- **Node.js 18 or newer** from nodejs.org.
- **MySQL 8 or newer** (the project targets MySQL 9.x as in the brief; Prisma officially lists MySQL 5.7 to 8.x, so if 9.x gives you trouble, try 8.4 LTS).
  - Windows: MySQL Installer from dev.mysql.com, choose "MySQL Server", set a root password you will remember.
  - macOS: `brew install mysql && brew services start mysql`, then `mysql_secure_installation` or `mysql -u root` to set a password.
  - Linux (Ubuntu): `sudo apt install mysql-server`, then `sudo mysql` and `ALTER USER 'root'@'localhost' IDENTIFIED BY 'your-password';`.
  - Docker: `docker run --name pg-mysql -e MYSQL_ROOT_PASSWORD=your-password -p 3306:3306 -d mysql:8.4`

## 2. Run the project
```bash
npm install
npm run dev
```
The first run stops and creates `backend/.env`. Open that file and set (type your own values there, never into chat or source code):
1. `DATABASE_URL`: replace `YOUR_MYSQL_PASSWORD` with your MySQL password. Special characters must be URL-encoded (`@` becomes `%40`).
2. `ADMIN_EMAIL` and `ADMIN_PASSWORD`: your Super Admin login (8+ characters, letters and numbers).

Run `npm run dev` again. It creates the `pg_saas` database if needed (your MySQL user must be allowed to create databases), creates the tables and plans, creates the Super Admin, and starts the API (:4000) and web app (:5173). Open http://localhost:5173/login. Afterwards delete `ADMIN_PASSWORD` from `.env`.

The app has no demo data. Create your first owner from **Owners, Add owner** while signed in as the Super Admin.

Upgrading from an earlier zip that had demo data: run `npm run reset-db` to wipe it (this deletes everything), then `npm run dev`.

## 3. Tests
- `npm test` runs backend tests (separate `pg_saas_test` database, wiped each run and loaded with test-only fixtures) and frontend tests.
- Browser tests: `npx playwright install chromium` once, stop `npm run dev`, then `npm run test:e2e`. They start their own API on the test database; your real database is untouched.

## 4. Optional integrations
Copy variable names from `backend/.env.example` into `backend/.env` and fill in your own keys. Restart `npm run dev`. The Notifications and Subscription pages show which services are off.

## 5. Password reset without email
If Resend is not configured, the reset link is printed in the API terminal (development only) and the delivery log shows "disabled". Configure `RESEND_API_KEY` and `RESEND_FROM` to send real email.

## Troubleshooting
- "Access denied for user": wrong password in `DATABASE_URL`. Special characters in the password must be URL-encoded (`@` becomes `%40`).
- "Can't reach database server": MySQL is not running or not on port 3306.
- "CREATE DATABASE permission denied": create it yourself with `CREATE DATABASE pg_saas;`.
