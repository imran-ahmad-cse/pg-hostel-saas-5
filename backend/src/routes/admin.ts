import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AppError, asyncHandler, audit, parse } from '../lib/http';
import { authenticate, requireRole } from '../middleware/auth';
import { effectivePlan, usage } from '../lib/plan';

const router = Router();
router.use(authenticate, requireRole('SUPER_ADMIN'));

router.get('/owners', asyncHandler(async (_req, res) => {
  const owners = await prisma.user.findMany({
    where: { role: 'OWNER' }, orderBy: { createdAt: 'desc' },
    select: { id: true, name: true, email: true, phone: true, status: true, createdAt: true, _count: { select: { properties: true } } },
  });
  const data = await Promise.all(owners.map(async (o) => {
    const p = await effectivePlan(o.id);
    return { ...o, plan: p.plan.name, planEnds: p.endDate, planExpired: p.expired, usage: await usage(o.id) };
  }));
  res.json({ data });
}));

router.post('/owners', asyncHandler(async (req, res) => {
  const b = parse(z.object({ name: z.string().min(2), email: z.string().email(), password: z.string().min(8).regex(/[0-9]/) }), req.body);
  if (await prisma.user.findUnique({ where: { email: b.email.toLowerCase() } })) throw new AppError(409, 'Email already in use');
  const u = await prisma.user.create({ data: { name: b.name, email: b.email.toLowerCase(), role: 'OWNER', status: 'ACTIVE', passwordHash: await bcrypt.hash(b.password, 10) } });
  await audit(prisma, req.user!.id, 'CREATE_OWNER', 'User', u.id);
  res.status(201).json({ data: { id: u.id } });
}));

router.patch('/owners/:id/status', asyncHandler(async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']) }), req.body);
  const owner = await prisma.user.findFirst({ where: { id: req.params.id, role: 'OWNER' } });
  if (!owner) throw new AppError(404, 'Owner not found');
  await prisma.user.update({ where: { id: owner.id }, data: { status } });
  if (status === 'SUSPENDED') await prisma.refreshToken.updateMany({ where: { userId: owner.id, revokedAt: null }, data: { revokedAt: new Date() } });
  await audit(prisma, req.user!.id, `OWNER_${status}`, 'User', owner.id);
  res.json({ data: { id: owner.id, status } });
}));

// Assign a plan manually (offline payment, trial, goodwill). Audited.
router.post('/owners/:id/subscription', asyncHandler(async (req, res) => {
  const b = parse(z.object({ planCode: z.string(), days: z.number().int().min(1).max(3650).optional(), trial: z.boolean().default(false) }), req.body);
  const owner = await prisma.user.findFirst({ where: { id: req.params.id, role: 'OWNER' } });
  const plan = await prisma.subscriptionPlan.findUnique({ where: { code: b.planCode } });
  if (!owner || !plan) throw new AppError(404, 'Owner or plan not found');
  const days = b.trial ? (b.days ?? (plan.trialDays || 14)) : (b.days ?? plan.durationDays);
  await prisma.subscription.updateMany({ where: { ownerId: owner.id, status: 'ACTIVE' }, data: { status: 'CANCELLED' } });
  const sub = await prisma.subscription.create({ data: { ownerId: owner.id, planId: plan.id, isTrial: b.trial, endDate: plan.code === 'FREE' ? null : new Date(Date.now() + days * 864e5) } });
  await audit(prisma, req.user!.id, 'ASSIGN_PLAN', 'Subscription', sub.id, { owner: owner.id, plan: plan.code, days, trial: b.trial });
  res.status(201).json({ data: { id: sub.id } });
}));

router.get('/plans', asyncHandler(async (_req, res) => {
  const plans = await prisma.subscriptionPlan.findMany({ orderBy: { pricePaise: 'asc' } });
  res.json({ data: plans.map((p) => ({ ...p, features: JSON.parse(p.features) })) });
}));

// Prices, limits and flags live in the database, never in business logic.
router.put('/plans/:id', asyncHandler(async (req, res) => {
  const b = parse(z.object({ name: z.string().min(2), pricePaise: z.number().int().min(0), durationDays: z.number().int().min(1), maxProperties: z.number().int().min(1), maxBeds: z.number().int().min(1), features: z.array(z.enum(['bookings', 'food', 'kyc', 'exports'])), trialDays: z.number().int().min(0), graceDays: z.number().int().min(0), active: z.boolean() }), req.body);
  const p = await prisma.subscriptionPlan.update({ where: { id: req.params.id }, data: { ...b, features: JSON.stringify(b.features) } });
  await audit(prisma, req.user!.id, 'UPDATE_PLAN', 'SubscriptionPlan', p.id, b);
  res.json({ data: { id: p.id } });
}));

router.get('/stats', asyncHandler(async (_req, res) => {
  const [paid, owners, props, tenants, byPlan] = await Promise.all([
    prisma.subscriptionPayment.aggregate({ where: { status: 'PAID' }, _sum: { amountPaise: true }, _count: true }),
    prisma.user.count({ where: { role: 'OWNER', status: 'ACTIVE' } }), prisma.property.count({ where: { deletedAt: null } }),
    prisma.tenant.count({ where: { status: { in: ['ACTIVE', 'NOTICE_PERIOD'] } } }),
    prisma.subscription.groupBy({ by: ['planId'], where: { status: 'ACTIVE' }, _count: true }),
  ]);
  res.json({ data: { subscriptionRevenuePaise: paid._sum.amountPaise || 0, paidCount: paid._count, owners, properties: props, activeTenants: tenants, subscriptionsByPlan: byPlan.length } });
}));

router.get('/audit-logs', asyncHandler(async (_req, res) => {
  res.json({ data: await prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }) });
}));

export default router;
