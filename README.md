# PG Manager — multi-tenant PG / Hostel SaaS (Danger Red)

React + TypeScript + Vite + Tailwind frontend, Express + TypeScript + Prisma backend. Built phase by phase from the master prompt.

## Run it

Requires Node.js 18+ and **MySQL** (see docs/setup-guide.md for installing it).

```bash
npm install
npm run dev
```
The first run stops and creates `backend/.env`. Open it and fill in:
- `DATABASE_URL`: put your MySQL password in place of `YOUR_MYSQL_PASSWORD`.
- `ADMIN_EMAIL` and `ADMIN_PASSWORD`: the login of the first Super Admin (8+ characters, letters and numbers).

Run `npm run dev` again. It creates the database and tables, creates the Super Admin and starts the API (:4000) and web app (:5173). Open **http://localhost:5173/login** and sign in with the admin email and password you chose. Then delete `ADMIN_PASSWORD` from `backend/.env`.

There is **no demo data and no demo login**. The app starts empty.

## Who creates accounts

There is no public sign-up. Every account is created by someone above it:

| Account | Created by | Where |
|---|---|---|
| Super Admin | You, once, from `backend/.env` | first run |
| Owner | Super Admin | Owners, Add owner |
| Manager | Owner | Managers, Add manager (choose properties and permissions) |
| Tenant | Owner or Manager | Tenants, Add tenant, tick "Create a tenant portal login" |

Passwords for managers and tenants are generated and shown once. Lost the admin password? Set `ADMIN_EMAIL` and a new `ADMIN_PASSWORD` in `backend/.env`, run `npm run create-admin`, then delete the password from `.env` again.

Starting clean (this deletes ALL data, including any demo data from earlier versions): `npm run reset-db`, then `npm run dev`.

## Tests

- `npm test` runs backend tests and frontend tests. Backend tests use a separate `pg_saas_test` database that is wiped each run and filled with **test-only fixtures** (`backend/tests/seedTest.ts`). Nothing from the fixtures is in the app.
- `npm run test:e2e` runs browser tests (`npx playwright install chromium` once; stop `npm run dev` first). They start their own API on the test database.

## What is built

- **Auth:** login, logout (no public sign-up; the Super Admin creates owners), **password reset by email link**, rotating refresh tokens in HttpOnly cookies, lockout, password change.
- **Roles and access:** Super Admin (no tenant data), Owner, Manager, Tenant. **Owners create managers, pick their properties and switch features on or off** (tenants, rent, electricity, deposits, complaints, visitors, leave, food, staff, expenses, enquiries, reports). The server enforces it and the menu hides what a manager cannot use.
- **Full CRUD with icon buttons** (pencil = edit, bin = delete, plus other action icons): properties, rooms and beds, tenants, meters, staff, expenses, complaints, leave, visitors, menu items, managers. Records with financial history are protected: they are cancelled, deactivated or blocked instead of deleted, and every change is audit-logged.
- **Photos:** property photos (public listing cover and gallery), complaint attachments, expense receipts, KYC documents. All private except listed-property photos.
- **Visitor QR check-in:** approval creates a pass; the tenant shows the QR; staff scan with the camera (where the browser supports it) or type the code. Same code checks out.
- **Food:** menu, meal booking, **ratings and comments**, and **monthly mess bills** (booked meals x price per meal) as invoices.
- **Late fees and discounts:** manual adjustments with reasons, plus an automatic one-time late fee per property. Invoices can be cancelled (when unpaid).
- **Staff attendance** with a monthly summary, salaries as expenses.
- **Hindi and English** (switch in the header and on the login page). Navigation, headings, buttons, labels, statuses and the main messages are translated; text without a translation falls back to English.
- Everything from before: bed allocation without double booking, rent invoices and payments, electricity meters and bills, deposit ledger and checkout settlement, reports (Excel, CSV), PDFs, public booking site, subscription plans with server-side limits, notifications with honest delivery logs, dashboards.

## Integrations

| Integration | Without keys | With keys (put in `backend/.env`) |
|---|---|---|
| Cloudinary (private files) | Files saved to `backend/storage`, served only through authorized endpoints | Uploaded as private assets |
| Resend (email) | Logged as disabled; password-reset link printed in the API terminal in development | Sends email, logs sent or failed |
| WhatsApp (Cloud API) | Logged as disabled | Sends text messages, logs the result |
| Razorpay (plans) | Super Admin assigns plans by hand | Checkout with server-side signature check and signed webhook |

**Honest status:** the Cloudinary, Resend, WhatsApp and Razorpay code follows each provider's documentation but has **not been run against the live services**. Test with your own test keys.

## Known gaps and honest status

- **None of this has been run.** The environment that generated it had no internet, so I could not install packages, start MySQL, run the app, run the backend tests, the frontend tests or the browser tests. Everything was checked for syntax only. Expect to fix small issues on first run, and run `npm test` first.
- MySQL 9.x is not on Prisma 5.22's official support list (5.7 to 8.x). If you hit a server-version error, use MySQL 8.4.
- Hindi covers the main interface, not every sentence. Some table headers and long messages are still English.
- Camera QR scanning needs a browser with the BarcodeDetector API (Chrome on Android and desktop). Other browsers use the typed code.
- Still not built: photo thumbnails resizing, a reversal workflow for recorded payments, email templates, multi-instance job locking, advance-rent allocation.
