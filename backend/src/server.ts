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
import { prisma } from './lib/prisma';

const app = express();
app.use(helmet());
app.use(cors({ origin: env.origin, credentials: true }));
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false }));

app.get('/api/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ ok: true });
  } catch (error) {
    reportDatabaseError('Health check could not reach PostgreSQL', error);
    res.status(503).json({ ok: false, error: 'Database unavailable' });
  }
});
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

function reportDatabaseError(context: string, error: unknown) {
  const code = error && typeof error === 'object'
    ? ('errorCode' in error && typeof error.errorCode === 'string'
      ? error.errorCode
      : 'code' in error && typeof error.code === 'string'
        ? error.code
        : undefined)
    : undefined;
  console.error(`${context}${code ? ` (${code})` : ''}. Check DATABASE_URL and PostgreSQL availability.`);
}

async function start() {
  try {
    await prisma.$connect();
  } catch (error) {
    reportDatabaseError('Unable to connect to PostgreSQL at startup', error);
    try {
      await prisma.$disconnect();
    } catch (disconnectError) {
      reportDatabaseError('Prisma failed to disconnect after startup failure', disconnectError);
    }
    process.exitCode = 1;
    return;
  }

  const server = app.listen(env.port, () => console.log(`API ready on port ${env.port}`));
  server.on('error', (error: NodeJS.ErrnoException) => {
    console.error(`HTTP server failed (${error.code || 'unknown'}).`);
    process.exitCode = 1;
    void prisma.$disconnect().catch((disconnectError: unknown) => {
      reportDatabaseError('Prisma failed to disconnect cleanly', disconnectError);
      process.exitCode = 1;
    });
  });

  const shutdown = (signal: NodeJS.Signals) => {
    console.log(`Received ${signal}; shutting down.`);
    server.close((error) => {
      if (error) {
        console.error('HTTP server failed to close cleanly.');
        process.exitCode = 1;
      }
      void prisma.$disconnect().catch((disconnectError: unknown) => {
        reportDatabaseError('Prisma failed to disconnect cleanly', disconnectError);
        process.exitCode = 1;
      });
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

void start();
