import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AppError, asyncHandler, audit, parse } from '../lib/http';
import { authenticate, requireRole } from '../middleware/auth';
import { accessiblePropertyIds, assertProperty } from '../lib/scope';
import { assertLimit } from '../lib/plan';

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
  contactPhone: z.string().regex(/^[0-9+\- ]{10,15}$/).optional().or(z.literal('')), description: z.string().max(1000).optional(), amenities: z.string().max(300).optional(),
});

properties.post('/', requireRole('OWNER'), asyncHandler(async (req, res) => {
  const b = parse(propertySchema, req.body);
  await assertLimit(req.user!.id, 'properties');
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
  await assertLimit(req.user!.id, 'beds', b.capacity);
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

properties.patch('/:id', requireRole('OWNER'), asyncHandler(async (req, res) => {
  const b = parse(propertySchema.partial().extend({ listed: z.boolean().optional(), lateFeeFlatPaise: z.number().int().min(0).max(10000000).optional(), messRatePaise: z.number().int().min(0).max(1000000).optional() }), req.body);
  await assertProperty(req.user!, req.params.id);
  const u = await prisma.property.update({ where: { id: req.params.id }, data: { ...b, ...(b.contactPhone !== undefined ? { contactPhone: b.contactPhone || null } : {}) } });
  await audit(prisma, req.user!.id, 'UPDATE_PROPERTY', 'Property', u.id, b);
  res.json({ data: u });
}));

// Soft delete: history stays, the property disappears from lists and the public site.
properties.delete('/:id', requireRole('OWNER'), asyncHandler(async (req, res) => {
  await assertProperty(req.user!, req.params.id);
  const live = await prisma.tenant.count({ where: { propertyId: req.params.id, status: { not: 'CHECKED_OUT' } } });
  if (live > 0) throw new AppError(409, `${live} tenant(s) still live here. Check them out first.`);
  await prisma.property.update({ where: { id: req.params.id }, data: { deletedAt: new Date(), listed: false } });
  await prisma.propertyMember.deleteMany({ where: { propertyId: req.params.id } });
  await audit(prisma, req.user!.id, 'DELETE_PROPERTY', 'Property', req.params.id);
  res.json({ data: { id: req.params.id } });
}));

rooms.put('/:id', requireRole('OWNER'), asyncHandler(async (req, res) => {
  const b = parse(roomSchema.omit({ propertyId: true }), req.body);
  const room = await prisma.room.findUnique({ where: { id: req.params.id }, include: { beds: { orderBy: { label: 'asc' } } } });
  if (!room) throw new AppError(404, 'Room not found');
  await assertProperty(req.user!, room.propertyId);
  if (b.number !== room.number && (await prisma.room.findUnique({ where: { propertyId_number: { propertyId: room.propertyId, number: b.number } } }))) throw new AppError(409, `Room ${b.number} already exists in this property`);
  const diff = b.capacity - room.beds.length;
  if (diff > 0) await assertLimit(req.user!.id, 'beds', diff);
  await prisma.$transaction(async (tx) => {
    if (diff > 0) for (let i = 0; i < diff; i++) await tx.bed.create({ data: { roomId: room.id, label: String.fromCharCode(65 + room.beds.length + i) } });
    if (diff < 0) {
      const remove = [...room.beds].sort((a, c) => c.label.localeCompare(a.label)).slice(0, -diff);
      for (const bed of remove) {
        if (bed.status !== 'AVAILABLE') throw new AppError(409, `Bed ${bed.label} is ${bed.status.toLowerCase()}. Free it before reducing the room size.`);
        if (await tx.bedAllocation.count({ where: { bedId: bed.id } })) throw new AppError(409, `Bed ${bed.label} has allocation history, so it cannot be removed. Block it instead.`);
        await tx.bed.delete({ where: { id: bed.id } });
      }
    }
    await tx.room.update({ where: { id: room.id }, data: b });
    await audit(tx, req.user!.id, 'UPDATE_ROOM', 'Room', room.id, b);
  });
  res.json({ data: { id: room.id } });
}));

rooms.delete('/:id', requireRole('OWNER'), asyncHandler(async (req, res) => {
  const room = await prisma.room.findUnique({ where: { id: req.params.id }, include: { beds: { select: { id: true } }, _count: { select: { meters: true } } } });
  if (!room) throw new AppError(404, 'Room not found');
  await assertProperty(req.user!, room.propertyId);
  const history = await prisma.bedAllocation.count({ where: { bedId: { in: room.beds.map((b) => b.id) } } });
  if (history > 0 || room._count.meters > 0) throw new AppError(409, 'This room has tenant or meter history and cannot be deleted. Block its beds instead.');
  await prisma.room.delete({ where: { id: room.id } });
  await audit(prisma, req.user!.id, 'DELETE_ROOM', 'Room', room.id);
  res.json({ data: { id: room.id } });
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
