# Deployment (outline)

- Use a managed MySQL. Set `DATABASE_URL`, `NODE_ENV=production`, a strong `JWT_ACCESS_SECRET` (32+ chars) and `FRONTEND_ORIGIN` (your site URL). Cookies become `Secure` in production, so serve over HTTPS.
- Build the web app with `npm run build` and serve `frontend/dist` from the same domain as the API (reverse proxy `/api`) so cookies stay same-origin.
- Replace `prisma db push` with `prisma migrate` for production schema changes. The seed only creates plans and the first Super Admin (from `ADMIN_EMAIL` and `ADMIN_PASSWORD`); remove `ADMIN_PASSWORD` from the environment afterwards.
- Files: set the Cloudinary variables so uploads are not stored on the server disk (local storage in `backend/storage` is for development).
- Razorpay: configure the webhook at `https://your-domain/api/subscriptions/webhook` with the same secret as `RAZORPAY_WEBHOOK_SECRET`.
- Reminders and automatic late fees run inside the API process on a timer. If you run several API instances, run the timer on only one.
