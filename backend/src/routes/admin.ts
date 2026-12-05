import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AppError, asyncHandler, audit, parse } from '../lib/http';
import { authenticate, requireRole } from '../middleware/auth';

const router = Router();
router.use(authenticate, requireRole('SUPER_ADMIN'));

router.get('/owners', asyncHandler(async (_req, res) => {
  const owners = await prisma.user.findMany({
    where: { role: 'OWNER' }, orderBy: { createdAt: 'desc' },
    select: { id: true, name: true, email: true, phone: true, status: true, createdAt: true, _count: { select: { properties: true } } },
  });
  res.json({ data: owners });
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

export default router;
