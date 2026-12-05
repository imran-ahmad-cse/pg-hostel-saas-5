# Setup

1. Install Node.js 18+ from nodejs.org.
2. In the project folder run `npm install`, then `npm run dev`.
3. Open http://localhost:5173 and sign in with the accounts in README.md.

## Switching to MySQL
1. Install MySQL and create a database, e.g. `CREATE DATABASE pg_saas;`
2. In `backend/prisma/schema.prisma` change `provider = "sqlite"` to `"mysql"`.
3. In `backend/.env` set `DATABASE_URL="mysql://USER:PASSWORD@localhost:3306/pg_saas"` (type your own password there; never commit `.env`).
4. Run `npm run reset-db`, then `npm run dev`.
Production should use Prisma migrations (`prisma migrate dev`) instead of `db push`.
