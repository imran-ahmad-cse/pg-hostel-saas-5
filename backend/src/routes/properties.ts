import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AppError, asyncHandler, audit, parse } from '../lib/http';
import { authenticate, requireRole } from '../middleware/auth';
import { accessiblePropertyIds, assertProperty } from '../lib/scope';

export const properties = Router();
export const rooms = Router();
export const beds = Router();
for (const r of [properties, rooms, beds]) r.use(authenticate, requireRole('OWNER', 'MANAGER'));

properties.get('/', asyncHandler(async (req, res) => {
  const ids = await accessiblePropertyIds(req.user!);
  const list = await prisma.property.findMany({ where: { id: { in: ids } }, orderBy: { createdAt: 'asc' } });
  const data = await Promise.all(list.map(async (p) => {
    const [roomCount, total, occupied] = await Promise.all([
      prisma.room.count({ where: { propertyId: p.id } }),
      prisma.bed.count({ where: { room: { propertyId: p.id } } }),
      prisma.bed.count({ where: { room: { propertyId: p.id }, status: 'OCCUPIED' } }),
    ]);
    return { ...p, stats: { rooms: roomCount, beds: total, occupied } };
  }));
  res.json({ data });
}));

const propertySchema = z.object({
  name: z.string().min(2).max(100), address: z.string().min(5).max(250), city: z.string().min(2).max(60),
  state: z.string().min(2).max(60), pin: z.string().regex(/^\d{6}$/, 'PIN must be 6 digits'),
  contactPhone: z.string().regex(/^[0-9+\- ]{10,15}$/).optional().or(z.literal('')), description: z.string().max(1000).optional(),
});

properties.post('/', requireRole('OWNER'), asyncHandler(async (req, res) => {
  const b = parse(propertySchema, req.body);
  const p = await prisma.property.create({ data: { ...b, contactPhone: b.contactPhone || null, ownerId: req.user!.id } }); // ownerId from session, never from client
  await audit(prisma, req.user!.id, 'CREATE_PROPERTY', 'Property', p.id);
  res.status(201).json({ data: p });
}));

rooms.get('/', asyncHandler(async (req, res) => {
  const propertyId = String(req.query.propertyId || '');
  await assertProperty(req.user!, propertyId);
  const data = await prisma.room.findMany({
    where: { propertyId }, orderBy: { number: 'asc' },
    include: { beds: { orderBy: { label: 'asc' }, include: { tenant: { select: { id: true, name: true } } } } },
  });
  res.json({ data });
}));

const roomSchema = z.object({
  propertyId: z.string().min(1), number: z.string().min(1).max(10), type: z.enum(['SINGLE', 'DOUBLE', 'TRIPLE', 'DORM']),
  capacity: z.number().int().min(1).max(12), rentPaise: z.number().int().min(100).max(100000000),
  depositPaise: z.number().int().min(0).max(1000000000), ac: z.boolean().default(false),
});

rooms.post('/', requireRole('OWNER'), asyncHandler(async (req, res) => {
  const b = parse(roomSchema, req.body);
  await assertProperty(req.user!, b.propertyId);
  if (await prisma.room.findUnique({ where: { propertyId_number: { propertyId: b.propertyId, number: b.number } } }))
    throw new AppError(409, `Room ${b.number} already exists in this property`);
  const room = await prisma.$transaction(async (tx) => {
    const r = await tx.room.create({ data: b });
    for (let i = 0; i < b.capacity; i++) await tx.bed.create({ data: { roomId: r.id, label: String.fromCharCode(65 + i) } });
    await audit(tx, req.user!.id, 'CREATE_ROOM', 'Room', r.id);
    return r;
  });
  res.status(201).json({ data: room });
}));

beds.get('/', asyncHandler(async (req, res) => {
  const propertyId = String(req.query.propertyId || '');
  await assertProperty(req.user!, propertyId);
  const status = req.query.status ? String(req.query.status) : undefined;
  const data = await prisma.bed.findMany({
    where: { room: { propertyId }, ...(status ? { status } : {}) },
    include: { room: { select: { number: true, rentPaise: true, depositPaise: true } } },
    orderBy: [{ room: { number: 'asc' } }, { label: 'asc' }],
  });
  res.json({ data });
}));

beds.patch('/:id/status', asyncHandler(async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(['AVAILABLE', 'RESERVED', 'MAINTENANCE', 'BLOCKED']) }), req.body);
  const bed = await prisma.bed.findUnique({ where: { id: req.params.id }, include: { room: true } });
  if (!bed) throw new AppError(404, 'Bed not found');
  await assertProperty(req.user!, bed.room.propertyId);
  if (bed.status === 'OCCUPIED') throw new AppError(409, 'Occupied beds cannot be changed. Check the tenant out or transfer them first.');
  await prisma.bed.update({ where: { id: bed.id }, data: { status } });
  await audit(prisma, req.user!.id, 'BED_STATUS', 'Bed', bed.id, { from: bed.status, to: status });
  res.json({ data: { id: bed.id, status } });
}));
