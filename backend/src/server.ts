import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { env } from './lib/env';
import { errorHandler, notFound } from './middleware/error';
import auth from './routes/auth';
import admin from './routes/admin';
import tenants from './routes/tenants';
import rent from './routes/rent';
import dashboard from './routes/dashboard';
import { beds, properties, rooms } from './routes/properties';

const app = express();
app.use(helmet());
app.use(cors({ origin: env.origin, credentials: true }));
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false }));

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api/auth', auth);
app.use('/api/admin', admin);
app.use('/api/dashboard', dashboard);
app.use('/api/properties', properties);
app.use('/api/rooms', rooms);
app.use('/api/beds', beds);
app.use('/api/tenants', tenants);
app.use('/api/rent', rent);
app.use(notFound);
app.use(errorHandler);

app.listen(env.port, () => console.log(`API ready on http://localhost:${env.port}`));
