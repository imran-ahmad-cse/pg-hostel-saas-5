# PG Manager — multi-tenant PG / Hostel SaaS (Danger Red)

Phase 1–3 plus a working slice of Phase 4 (rent) from the master prompt. See "What is built" below.

## Run it

Requires Node.js 18+ (20/22 recommended). No database to install: dev uses SQLite.

```bash
npm install
npm run dev
```

Then open **http://localhost:5173**. `npm run dev` auto-creates `backend/.env` (with a random JWT secret), creates the database, seeds demo data and starts both servers (API on :4000, web on :5173).

## Logins (development seed data only)

| Role        | Email                  | Password        |
|-------------|------------------------|-----------------|
| Super Admin | admin@pgsaas.test      | Admin@12345     |
| Owner       | owner@pgsaas.test      | Owner@12345     |
| Manager     | manager@pgsaas.test    | Manager@12345   |
| Tenant      | tenant@pgsaas.test     | Tenant@12345    |

The login page has one-click buttons that fill these in (visible in dev only). **Change or delete these accounts before any real deployment.** Use **Sign out** (top right) to log out. Change a password under **Account**.

Reset all data: `npm run reset-db`.

## What is built

- Auth: login, logout, register (owner, needs Super Admin approval), 15-min access token + rotating refresh token in HttpOnly cookies, bcrypt, lockout after 5 failures, change password (revokes other sessions).
- RBAC with server-side property scoping: Super Admin (no customer data), Owner, Manager (assigned properties only), Tenant (own records only).
- Inventory: properties, rooms (auto-creates beds), bed status, tenant registration with atomic bed claim (no double allocation), bed transfer with history, checkout (blocked while dues exist).
- Rent: monthly invoice generation (unique per tenant/period), partial/full payments inside DB transactions, immutable payments, derived Overdue status, tenant view of own invoices.
- Dashboards from real DB data (owner/manager, tenant, super admin), light/dark Danger Red theme via CSS variables.
- Audit log table written on key actions.

## Not built yet (be aware)

Electricity meters/billing, deposits ledger and refunds, complaints, visitors, leave, food, staff, expenses, full checkout inspection/settlement, PDF/Excel export, public booking site, notifications, subscriptions/plans, Razorpay/Cloudinary/Resend integrations (env names are reserved in `.env.example`; nothing is wired), KYC uploads, password reset email, automated tests, MySQL by default (see docs/setup-guide.md to switch). The code was syntax-checked but not run end to end in the environment that generated it, so expect to fix small issues on first run.
