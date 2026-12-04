import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { asyncHandler, parse } from '../lib/http';
import { authenticate, requireRole } from '../middleware/auth';
import { integrations } from '../lib/env';

const router = Router();
router.use(authenticate);

router.get('/', asyncHandler(async (req, res) => {
  const [items, unread, me] = await Promise.all([
    prisma.notification.findMany({ where: { userId: req.user!.id }, orderBy: { createdAt: 'desc' }, take: 50 }),
    prisma.notification.count({ where: { userId: req.user!.id, readAt: null } }),
    prisma.user.findUnique({ where: { id: req.user!.id }, select: { notifyEmail: true, notifyWhatsapp: true } }),
  ]);
  res.json({ data: items, unread, preferences: me, channels: { email: integrations.resend(), whatsapp: integrations.whatsapp() } });
}));

router.get('/unread-count', asyncHandler(async (req, res) => {
  res.json({ data: { unread: await prisma.notification.count({ where: { userId: req.user!.id, readAt: null } }) } });
}));

router.post('/read-all', asyncHandler(async (req, res) => {
  await prisma.notification.updateMany({ where: { userId: req.user!.id, readAt: null }, data: { readAt: new Date() } });
  res.json({ data: { ok: true } });
}));

router.patch('/preferences', asyncHandler(async (req, res) => {
  const b = parse(z.object({ notifyEmail: z.boolean().optional(), notifyWhatsapp: z.boolean().optional() }), req.body);
  res.json({ data: await prisma.user.update({ where: { id: req.user!.id }, data: b, select: { notifyEmail: true, notifyWhatsapp: true } }) });
}));

// Delivery log for owners: recipients are themselves, their managers and their tenants only.
router.get('/logs', requireRole('OWNER'), asyncHandler(async (req, res) => {
  const people = await prisma.user.findMany({ where: { OR: [{ id: req.user!.id }, { ownerId: req.user!.id }] }, select: { id: true } });
  res.json({ data: await prisma.notificationLog.findMany({ where: { userId: { in: people.map((p) => p.id) } }, orderBy: { createdAt: 'desc' }, take: 50 }) });
}));

export default router;
