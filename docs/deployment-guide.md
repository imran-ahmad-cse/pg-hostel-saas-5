# Render deployment

- The repository has no checked-in Render service or database configuration. In the Render dashboard, confirm the connected repository is `imran-ahmad-cse/pg-hostel-saas-5` and configure an existing PostgreSQL database (or create one deliberately). No live Render database, existing production records, or connection settings can be verified from this repository.
- Set the web service build command to `npm install --include=dev && npm run build && npm run db:deploy -w backend` and the start command to `npm start`.
- Set `NODE_ENV=production`, `DATABASE_URL` (Render's PostgreSQL connection string), `JWT_ACCESS_SECRET` (at least 32 characters), and `FRONTEND_ORIGIN` (the deployed frontend origin) as Render environment variables. Do not commit or log their values. Use the private/internal database URL where supported, and ensure the web service can reach the database.
- The runtime is pinned to Node.js 22.x by `engines` in the root and backend package manifests.
- Configure `/api/health` as the Render health check path. It returns success only when PostgreSQL is reachable. The server connects before listening and disconnects gracefully on shutdown.
- The web process currently serves only the API. Deploy the Vite frontend separately or configure a reverse proxy/static host for `frontend/dist` and route `/api` to the backend. Set `FRONTEND_ORIGIN` to the browser-visible frontend origin; use HTTPS in production.

## Database migration and data safety

- `npm run db:deploy -w backend` runs only `prisma migrate deploy`. Client generation and TypeScript compilation happen in `npm run build`; deployments do not seed demo data or reset the database.
- The checked-in initial migration is for a new, empty PostgreSQL database. If the Render database already has tables or records (including a database created previously with `prisma db push`), do not deploy it blindly: take a backup, compare every table, column, index, constraint and existing row with the migration, then use a reviewed Prisma baseline/transfer plan. An existing SQLite database requires a separate data transfer; changing `provider` is not a data migration.
- For an existing PostgreSQL schema that has been verified to match this migration exactly, back it up and baseline the initial migration from the `backend` directory with `npx prisma migrate resolve --applied 20261208123000_initial_postgresql`. This records migration history without executing the SQL; never use it to bypass a schema comparison.
- Before transfer, save an immutable, timestamped backup. PostgreSQL example (run with credentials supplied privately through `DATABASE_URL`, and shell tracing disabled):

  ```sh
  pg_dump --format=custom --file="$BACKUP_FILE" "$DATABASE_URL"
  pg_restore --list "$BACKUP_FILE"
  ```

- Test PostgreSQL restoration only into a new disposable database, never over production:

  ```sh
  createdb pg_saas_restore_test
  pg_restore --no-owner --exit-on-error --dbname=pg_saas_restore_test "$BACKUP_FILE"
  ```

- For the previous SQLite setup, stop the application and use SQLite's online backup command (adjust the source path if `DATABASE_URL` used a different file):

  ```sh
  sqlite3 backend/prisma/dev.db ".backup '/secure/backup/path/pg-saas.sqlite'"
  ```

- The current schema contains `User`, `RefreshToken`, `Property`, `PropertyMember`, `Room`, `Bed`, `Tenant`, `BedAllocation`, `Invoice`, `Payment`, and `AuditLog`; do not infer unimplemented modules from product requirements. Transfer parent records before dependents, preserving every primary key and nullable value. Compare each table's row count before and after; verify timestamps, booleans, integer paise amounts and foreign-key references, and exercise tenant-scoped access before cutover. Retain the source backup and do not drop or reset either database until the application has been accepted.
- Run demo data only by explicitly invoking `npm run db:seed -w backend` against a development database. Never point it at production.

## Deployment checklist

1. Confirm the Render repository, Node.js 22.x runtime, build command, start command, health path and all required environment variable names.
2. Confirm PostgreSQL is reachable from Render without exposing credentials.
3. Determine whether the destination is empty. If it is not, back it up and review a baseline/data-transfer plan before running a migration.
4. Deploy, verify the build and migration output, confirm `/api/health` reports success, and test authentication and tenant-scoped API access with non-demo accounts.
5. Check Render logs for startup/shutdown and database errors; logs must not contain connection credentials.
