# Setup

1. Install Node.js 22.x and PostgreSQL.
2. Create a local PostgreSQL database named `pg_saas`.
3. Copy `backend/.env.example` to `backend/.env` and set `DATABASE_URL` to your local PostgreSQL connection string. Keep this file private.
4. In the project folder run `npm install`, then `npm run dev`.
5. To load development demo data, run `npm run db:seed -w backend` explicitly.
6. Open http://localhost:5173 and sign in with the accounts in README.md.

If `backend/.env` already exists, update only its `DATABASE_URL` to a dedicated local PostgreSQL database after backing up any existing database. Existing SQLite/MySQL data is not automatically copied or migrated.

## Existing development database data

Changing the Prisma provider does not convert or copy SQLite or MySQL data. Do not overwrite an existing local database by pointing it at PostgreSQL. First make an immutable backup, test a transfer into a disposable PostgreSQL database, preserve IDs and foreign-key relationships, and compare per-table counts and representative values. Keep the source backup unchanged until PostgreSQL data and application behavior are verified. Do not use a reset command to perform this migration.

The initial Prisma migration creates the schema on an empty PostgreSQL database. For an existing PostgreSQL database, first compare its complete schema with the migration; do not run deployment migrations or baseline it until that comparison is reviewed and the database is backed up.
