import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AppError, asyncHandler, audit, pageParams, parse } from '../lib/http';
import { authenticate, requireRole } from '../middleware/auth';
import { accessiblePropertyIds, assertProperty } from '../lib/scope';

const router = Router();
router.use(authenticate, requireRole('OWNER', 'MANAGER'));

const include = { bed: { select: { label: true, room: { select: { number: true } } } }, property: { select: { name: true } } };

router.get('/', asyncHandler(async (req, res) => {
  const ids = await accessiblePropertyIds(req.user!);
  const propertyId = req.query.propertyId ? String(req.query.propertyId) : null;
  if (propertyId) await assertProperty(req.user!, propertyId);
  const q = String(req.query.q || '').trim();
  const status = req.query.status ? String(req.query.status) : undefined;
  const where: any = {
    propertyId: propertyId ?? { in: ids }, ...(status ? { status } : {}),
    ...(q ? { OR: [{ name: { contains: q } }, { phone: { contains: q } }, { email: { contains: q } }] } : {}),
  };
  const { page, pageSize, skip, take } = pageParams(req.query);
  const [data, total] = await Promise.all([
    prisma.tenant.findMany({ where, include, orderBy: { createdAt: 'desc' }, skip, take }),
    prisma.tenant.count({ where }),
  ]);
  res.json({ data, meta: { page, pageSize, total } });
}));

const createSchema = z.object({
  propertyId: z.string().min(1), bedId: z.string().min(1), name: z.string().min(2).max(100),
  phone: z.string().regex(/^[0-9+\- ]{10,15}$/, 'Enter a valid phone number'),
  email: z.string().email().optional().or(z.literal('')), joiningDate: z.coerce.date(), createLogin: z.boolean().optional(),
});

router.post('/', asyncHandler(async (req, res) => {
  const b = parse(createSchema, req.body);
  await assertProperty(req.user!, b.propertyId);
  const result = await prisma.$transaction(async (tx) => {
    const bed = await tx.bed.findUnique({ where: { id: b.bedId }, include: { room: true } });
    if (!bed || bed.room.propertyId !== b.propertyId) throw new AppError(404, 'Bed not found in this property');
    // Atomic claim: only succeeds if the bed is still AVAILABLE -> no double allocation.
    const claim = await tx.bed.updateMany({ where: { id: bed.id, status: 'AVAILABLE' }, data: { status: 'OCCUPIED' } });
    if (claim.count !== 1) throw new AppError(409, 'This bed is no longer available');
    let userId: string | null = null, tempPassword: string | undefined;
    if (b.createLogin) {
      if (!b.email) throw new AppError(400, 'Email is required to create a tenant login');
      if (await tx.user.findUnique({ where: { email: b.email.toLowerCase() } })) throw new AppError(409, 'A user with this email already exists');
      tempPassword = 'Pg' + crypto.randomBytes(5).toString('hex') + '#1';
      const u = await tx.user.create({ data: { name: b.name, email: b.email.toLowerCase(), phone: b.phone, role: 'TENANT', ownerId: req.user!.ownerId, passwordHash: bcrypt.hashSync(tempPassword, 10) } });
      userId = u.id;
    }
    // Rent and deposit come from the room, never from the client.
    const tenant = await tx.tenant.create({ data: { propertyId: b.propertyId, bedId: bed.id, userId, name: b.name, phone: b.phone, email: b.email || null, joiningDate: b.joiningDate, rentPaise: bed.room.rentPaise, depositPaise: bed.room.depositPaise } });
    await tx.bedAllocation.create({ data: { tenantId: tenant.id, bedId: bed.id, startDate: b.joiningDate } });
    await audit(tx, req.user!.id, 'CREATE_TENANT', 'Tenant', tenant.id);
    return { tenant, tempPassword };
  });
  res.status(201).json({ data: result.tenant, tempPassword: result.tempPassword });
}));

async function loadTenant(req: any) {
  const t = await prisma.tenant.findUnique({ where: { id: req.params.id } });
  if (!t) throw new AppError(404, 'Tenant not found');
  await assertProperty(req.user, t.propertyId);
  return t;
}

router.post('/:id/transfer', asyncHandler(async (req, res) => {
  const { bedId } = parse(z.object({ bedId: z.string().min(1) }), req.body);
  const t = await loadTenant(req);
  if (!t.bedId || t.status === 'CHECKED_OUT') throw new AppError(409, 'Tenant does not currently have a bed');
  await prisma.$transaction(async (tx) => {
    const bed = await tx.bed.findUnique({ where: { id: bedId }, include: { room: true } });
    if (!bed || bed.room.propertyId !== t.propertyId) throw new AppError(404, 'Bed not found in this property');
    const claim = await tx.bed.updateMany({ where: { id: bedId, status: 'AVAILABLE' }, data: { status: 'OCCUPIED' } });
    if (claim.count !== 1) throw new AppError(409, 'That bed is not available');
    await tx.bed.update({ where: { id: t.bedId! }, data: { status: 'AVAILABLE' } });
    await tx.bedAllocation.updateMany({ where: { tenantId: t.id, endDate: null }, data: { endDate: new Date() } });
    await tx.bedAllocation.create({ data: { tenantId: t.id, bedId } });
    await tx.tenant.update({ where: { id: t.id }, data: { bedId } });
    await audit(tx, req.user!.id, 'TRANSFER_TENANT', 'Tenant', t.id, { from: t.bedId, to: bedId });
  });
  res.json({ data: { id: t.id, bedId } });
}));

// Simplified checkout: blocked while dues exist. Inspection/deposit settlement arrive in Phase 5.
router.post('/:id/checkout', asyncHandler(async (req, res) => {
  const t = await loadTenant(req);
  if (t.status === 'CHECKED_OUT') throw new AppError(409, 'Tenant is already checked out');
  const open = await prisma.invoice.findMany({ where: { tenantId: t.id, status: { in: ['UNPAID', 'PARTIAL'] } }, select: { amountPaise: true, paidPaise: true } });
  const dues = open.reduce((s, i) => s + i.amountPaise - i.paidPaise, 0);
  if (dues > 0) throw new AppError(409, `Clear the outstanding dues of ₹${(dues / 100).toLocaleString('en-IN')} before checkout`);
  await prisma.$transaction(async (tx) => {
    if (t.bedId) await tx.bed.update({ where: { id: t.bedId }, data: { status: 'AVAILABLE' } });
    await tx.bedAllocation.updateMany({ where: { tenantId: t.id, endDate: null }, data: { endDate: new Date() } });
    await tx.tenant.update({ where: { id: t.id }, data: { status: 'CHECKED_OUT', bedId: null, checkoutDate: new Date() } });
    if (t.userId) await tx.user.update({ where: { id: t.userId }, data: { status: 'SUSPENDED' } });
    await audit(tx, req.user!.id, 'CHECKOUT_TENANT', 'Tenant', t.id);
  });
  res.json({ data: { id: t.id, status: 'CHECKED_OUT' } });
}));

export default router;
