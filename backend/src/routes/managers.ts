import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AppError, asyncHandler, audit, parse } from '../lib/http';
import { authenticate, requireRole, PERMISSIONS } from '../middleware/auth';

// Owners create managers, choose which properties they can see and which features they can use.
const router = Router();
router.use(authenticate, requireRole('OWNER'));

const view = (u: any) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, status: u.status, createdAt: u.createdAt, propertyIds: u.memberships.map((m: any) => m.propertyId), permissions: (() => { try { return JSON.parse(u.permissions || '[]'); } catch { return []; } })() });
const tempPassword = () => 'Pg' + crypto.randomBytes(5).toString('hex') + '#1';
const perms = z.array(z.enum(PERMISSIONS));

async function ownProperties(ownerId: string, ids: string[]) {
  const n = await prisma.property.count({ where: { id: { in: ids }, ownerId, deletedAt: null } });
  if (n !== new Set(ids).size) throw new AppError(400, 'One of the properties is not yours');
}
async function ownManager(ownerId: string, id: string) {
  const m = await prisma.user.findFirst({ where: { id, role: 'MANAGER', ownerId } });
  if (!m) throw new AppError(404, 'Manager not found');
  return m;
}

router.get('/', asyncHandler(async (req, res) => {
  const list = await prisma.user.findMany({ where: { role: 'MANAGER', ownerId: req.user!.id }, orderBy: { createdAt: 'desc' }, include: { memberships: { select: { propertyId: true } } } });
  res.json({ data: list.map(view), allPermissions: PERMISSIONS });
}));

router.post('/', asyncHandler(async (req, res) => {
  const b = parse(z.object({ name: z.string().min(2).max(100), email: z.string().email(), phone: z.string().regex(/^[0-9+\- ]{10,15}$/, 'Enter a valid phone number').optional().or(z.literal('')), propertyIds: z.array(z.string()).min(1, 'Choose at least one property'), permissions: perms }), req.body);
  const email = b.email.toLowerCase();
  if (await prisma.user.findUnique({ where: { email } })) throw new AppError(409, 'A user with this email already exists');
  await ownProperties(req.user!.id, b.propertyIds);
  const pw = tempPassword();
  const u = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({ data: { name: b.name, email, phone: b.phone || null, role: 'MANAGER', ownerId: req.user!.id, passwordHash: bcrypt.hashSync(pw, 10), permissions: JSON.stringify(b.permissions) } });
    for (const propertyId of new Set(b.propertyIds)) await tx.propertyMember.create({ data: { userId: user.id, propertyId } });
    await audit(tx, req.user!.id, 'CREATE_MANAGER', 'User', user.id, { propertyIds: b.propertyIds, permissions: b.permissions });
    return user;
  });
  res.status(201).json({ data: { id: u.id }, tempPassword: pw });
}));

router.patch('/:id', asyncHandler(async (req, res) => {
  const b = parse(z.object({ name: z.string().min(2).max(100).optional(), phone: z.string().regex(/^[0-9+\- ]{10,15}$/).optional().or(z.literal('')), status: z.enum(['ACTIVE', 'SUSPENDED']).optional(), propertyIds: z.array(z.string()).min(1).optional(), permissions: perms.optional() }), req.body);
  const m = await ownManager(req.user!.id, req.params.id);
  if (b.propertyIds) await ownProperties(req.user!.id, b.propertyIds);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: m.id }, data: { ...(b.name ? { name: b.name } : {}), ...(b.phone !== undefined ? { phone: b.phone || null } : {}), ...(b.status ? { status: b.status } : {}), ...(b.permissions ? { permissions: JSON.stringify(b.permissions) } : {}) } });
    if (b.propertyIds) {
      await tx.propertyMember.deleteMany({ where: { userId: m.id } });
      for (const propertyId of new Set(b.propertyIds)) await tx.propertyMember.create({ data: { userId: m.id, propertyId } });
    }
    if (b.status === 'SUSPENDED') await tx.refreshToken.updateMany({ where: { userId: m.id, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit(tx, req.user!.id, 'UPDATE_MANAGER', 'User', m.id, b);
  });
  res.json({ data: { id: m.id } });
}));

router.post('/:id/reset-password', asyncHandler(async (req, res) => {
  const m = await ownManager(req.user!.id, req.params.id);
  const pw = tempPassword();
  await prisma.user.update({ where: { id: m.id }, data: { passwordHash: await bcrypt.hash(pw, 10), failedLogins: 0, lockedUntil: null } });
  await prisma.refreshToken.updateMany({ where: { userId: m.id, revokedAt: null }, data: { revokedAt: new Date() } });
  await audit(prisma, req.user!.id, 'RESET_MANAGER_PASSWORD', 'User', m.id);
  res.json({ tempPassword: pw });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const m = await ownManager(req.user!.id, req.params.id);
  await prisma.user.delete({ where: { id: m.id } }); // memberships, sessions and notifications cascade
  await audit(prisma, req.user!.id, 'DELETE_MANAGER', 'User', m.id, { email: m.email });
  res.json({ data: { id: m.id } });
}));

export default router;
