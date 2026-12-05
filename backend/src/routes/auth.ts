import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { env } from '../lib/env';
import { AppError, asyncHandler, audit, parse } from '../lib/http';
import { authenticate } from '../middleware/auth';

const router = Router();
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Try again in a few minutes.' } });

const cookieBase = { httpOnly: true, sameSite: 'lax' as const, secure: env.isProd };

async function issueSession(res: Response, user: { id: string; role: string }) {
  const access = jwt.sign({ sub: user.id, role: user.role }, env.jwtAccessSecret, { expiresIn: '15m' });
  const refresh = crypto.randomBytes(48).toString('hex');
  await prisma.refreshToken.create({ data: { userId: user.id, tokenHash: sha(refresh), expiresAt: new Date(Date.now() + 7 * 864e5) } });
  res.cookie('access_token', access, { ...cookieBase, path: '/', maxAge: 15 * 60 * 1000 });
  res.cookie('refresh_token', refresh, { ...cookieBase, path: '/api/auth', maxAge: 7 * 864e5 });
}

const publicUser = (u: any) => ({ id: u.id, name: u.name, email: u.email, role: u.role, phone: u.phone });

const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });
const passwordRule = z.string().min(8, 'Use at least 8 characters').regex(/[A-Za-z]/, 'Include a letter').regex(/[0-9]/, 'Include a number');

router.post('/login', loginLimiter, asyncHandler(async (req, res) => {
  const { email, password } = parse(loginSchema, req.body);
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  const generic = new AppError(401, 'Email or password is incorrect');
  if (!user) { await bcrypt.compare(password, '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidi'); throw generic; }
  if (user.lockedUntil && user.lockedUntil > new Date()) throw new AppError(429, 'Too many failed attempts. Try again in 15 minutes.');
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    const failed = user.failedLogins + 1;
    await prisma.user.update({ where: { id: user.id }, data: failed >= 5 ? { failedLogins: 0, lockedUntil: new Date(Date.now() + 15 * 60 * 1000) } : { failedLogins: failed } });
    throw generic;
  }
  if (user.status === 'PENDING') throw new AppError(403, 'Your account is waiting for approval by the platform admin.');
  if (user.status !== 'ACTIVE') throw new AppError(403, 'This account is suspended. Please contact support.');
  await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
  await issueSession(res, user);
  await audit(prisma, user.id, 'LOGIN', 'User', user.id);
  res.json({ data: publicUser(user) });
}));

const registerSchema = z.object({
  name: z.string().min(2).max(100), email: z.string().email(), phone: z.string().regex(/^[0-9+\- ]{10,15}$/, 'Enter a valid phone number').optional().or(z.literal('')),
  password: passwordRule,
});

// Self-registration creates an OWNER in PENDING state; the Super Admin approves.
router.post('/register', loginLimiter, asyncHandler(async (req, res) => {
  const b = parse(registerSchema, req.body);
  const email = b.email.toLowerCase();
  if (await prisma.user.findUnique({ where: { email } })) throw new AppError(409, 'An account with this email already exists');
  const u = await prisma.user.create({ data: { name: b.name, email, phone: b.phone || null, role: 'OWNER', status: 'PENDING', passwordHash: await bcrypt.hash(b.password, 10) } });
  await audit(prisma, u.id, 'REGISTER_OWNER', 'User', u.id);
  res.status(201).json({ data: { message: 'Registration received. You can sign in once the platform admin approves your account.' } });
}));

router.post('/refresh', asyncHandler(async (req, res) => {
  const raw = req.cookies?.refresh_token;
  if (!raw) throw new AppError(401, 'Please sign in');
  const row = await prisma.refreshToken.findUnique({ where: { tokenHash: sha(raw) }, include: { user: true } });
  if (!row || row.revokedAt || row.expiresAt < new Date() || row.user.status !== 'ACTIVE') {
    // Reuse of a revoked token suggests theft: revoke the whole family.
    if (row?.revokedAt) await prisma.refreshToken.updateMany({ where: { userId: row.userId, revokedAt: null }, data: { revokedAt: new Date() } });
    throw new AppError(401, 'Session expired. Please sign in again.');
  }
  await prisma.refreshToken.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
  await issueSession(res, row.user);
  res.json({ data: publicUser(row.user) });
}));

router.post('/logout', asyncHandler(async (req, res) => {
  const raw = req.cookies?.refresh_token;
  if (raw) await prisma.refreshToken.updateMany({ where: { tokenHash: sha(raw), revokedAt: null }, data: { revokedAt: new Date() } });
  res.clearCookie('access_token', { ...cookieBase, path: '/' });
  res.clearCookie('refresh_token', { ...cookieBase, path: '/api/auth' });
  res.json({ data: { message: 'Signed out' } });
}));

router.get('/me', authenticate, asyncHandler(async (req, res) => {
  const u = await prisma.user.findUnique({ where: { id: req.user!.id } });
  res.json({ data: publicUser(u) });
}));

router.post('/change-password', authenticate, asyncHandler(async (req, res) => {
  const b = parse(z.object({ currentPassword: z.string().min(1), newPassword: passwordRule }), req.body);
  const u = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!(await bcrypt.compare(b.currentPassword, u!.passwordHash))) throw new AppError(400, 'Current password is incorrect');
  await prisma.user.update({ where: { id: u!.id }, data: { passwordHash: await bcrypt.hash(b.newPassword, 10) } });
  await prisma.refreshToken.updateMany({ where: { userId: u!.id, revokedAt: null }, data: { revokedAt: new Date() } });
  await audit(prisma, u!.id, 'CHANGE_PASSWORD', 'User', u!.id);
  await issueSession(res, u!);
  res.json({ data: { message: 'Password updated. Other devices have been signed out.' } });
}));

export default router;
