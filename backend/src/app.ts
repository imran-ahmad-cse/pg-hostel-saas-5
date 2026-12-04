import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { env, integrations } from './lib/env';
import { errorHandler, notFound } from './middleware/error';
import auth from './routes/auth';
import admin from './routes/admin';
import tenants from './routes/tenants';
import rent from './routes/rent';
import dashboard from './routes/dashboard';
import electricity from './routes/electricity';
import deposits from './routes/deposits';
import documents from './routes/documents';
import notifications from './routes/notifications';
import subscriptions from './routes/subscriptions';
import reports from './routes/reports';
import pdf from './routes/pdf';
import { beds, properties, rooms } from './routes/properties';
import { complaints, expenses, food, leave, staff, visitors } from './routes/operations';
import { bookings, publicRouter } from './routes/public';
import managers from './routes/managers';
import attachments from './routes/attachments';

const app = express();
app.use(helmet());
app.use(cors({ origin: env.origin, credentials: true }));
// 7 MB covers 5 MB files sent as base64. rawBody is kept for webhook signature checks.
app.use(express.json({ limit: '7mb', verify: (req: any, _res, buf) => { req.rawBody = buf; } }));
app.use(cookieParser());
app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false, skip: () => env.isTest }));

app.get('/api/health', (_req, res) => res.json({ ok: true }));
// Honest integration status for the UI. Never reports a service as working when it is not configured.
app.get('/api/integrations', (_req, res) => res.json({ data: { cloudinary: integrations.cloudinary(), resend: integrations.resend(), razorpay: integrations.razorpay(), whatsapp: integrations.whatsapp() } }));

app.use('/api/public', publicRouter);
app.use('/api/auth', auth);
app.use('/api/admin', admin);
app.use('/api/dashboard', dashboard);
app.use('/api/properties', properties);
app.use('/api/rooms', rooms);
app.use('/api/beds', beds);
app.use('/api/tenants', tenants);
app.use('/api/rent', rent);
app.use('/api/electricity', electricity);
app.use('/api/deposits', deposits);
app.use('/api/documents', documents);
app.use('/api/complaints', complaints);
app.use('/api/visitors', visitors);
app.use('/api/leave', leave);
app.use('/api/food', food);
app.use('/api/staff', staff);
app.use('/api/expenses', expenses);
app.use('/api/bookings', bookings);
app.use('/api/notifications', notifications);
app.use('/api/subscriptions', subscriptions);
app.use('/api/reports', reports);
app.use('/api/pdf', pdf);
app.use('/api/managers', managers);
app.use('/api/attachments', attachments);
app.use(notFound);
app.use(errorHandler);

export default app;
