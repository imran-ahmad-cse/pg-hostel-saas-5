# Deployment (outline)

- Use MySQL, set `NODE_ENV=production`, a strong `JWT_ACCESS_SECRET` (32+ chars), `FRONTEND_ORIGIN` to your site URL. Cookies become `Secure` in production, so serve over HTTPS.
- Build the frontend with `npm run build` and serve `frontend/dist` behind the same domain as the API (reverse proxy `/api`), keeping cookies same-origin.
- Remove the demo seed accounts and run migrations instead of `db push`.
