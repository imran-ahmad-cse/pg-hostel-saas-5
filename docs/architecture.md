# Architecture

Monorepo with npm workspaces.

- `frontend/` React + TypeScript + Vite + Tailwind + React Router + TanStack Query. Vite proxies `/api` to the backend so cookies are same-origin.
- `backend/` Express + TypeScript (run with tsx), Prisma, Zod validation, JWT in HttpOnly cookies.
- Routes: `routes/*` validate with Zod, authorize with `middleware/auth.ts` (identity from signed cookie + DB) and `lib/scope.ts` (property-level access), then query Prisma.

## Isolation rules
1. Owner id always comes from the session, never from the request.
2. Every property-scoped query filters by `accessiblePropertyIds(user)`.
3. Rent and deposit are copied from the room on the server.
4. Super Admin has no routes that read tenants, invoices or payments.

## Money
Stored as integer paise. API and DB use paise; UI converts to rupees.

## Theme
Danger Red tokens live in `frontend/src/index.css` (`:root` and `.dark`) and are mapped in `tailwind.config.js`.
