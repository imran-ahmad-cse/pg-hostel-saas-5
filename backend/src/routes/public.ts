import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { env } from '../lib/env';
import { AppError, asyncHandler, audit, parse } from '../lib/http';
import { authenticate, staffWith } from '../middleware/auth';
import { readFile } from '../lib/storage';
import { assertProperty, propertyFilter } from '../lib/scope';
import { notifyPropertyOwner, notifyTenant } from '../lib/notify';
import { assertFeature } from '../lib/plan';

// ---------- public site (no login) ----------
export const publicRouter = Router();
const listedWhere = { deletedAt: null, listed: true, owner: { status: 'ACTIVE' } };

publicRouter.get('/properties', asyncHandler(async (req, res) => {
  const city = String(req.query.city || '').trim();
  const props = await prisma.property.findMany({ where: { ...listedWhere, ...(city ? { city: { contains: city } } : {}) }, orderBy: { createdAt: 'desc' }, take: 60, include: { rooms: { include: { beds: { select: { status: true } } } } } });
  const photos = await prisma.attachment.findMany({ where: { kind: 'PROPERTY', entityId: { in: props.map((p) => p.id) } }, orderBy: { createdAt: 'asc' }, select: { id: true, entityId: true } });
  const covers = new Map<string, string>(); photos.forEach((ph) => { if (!covers.has(ph.entityId)) covers.set(ph.entityId, ph.id); });
  res.json({ data: props.map((p) => {
    const beds = p.rooms.flatMap((r) => r.beds);
    return { id: p.id, coverPhotoId: covers.get(p.id) ?? null, name: p.name, city: p.city, state: p.state, description: p.description, amenities: p.amenities?.split(',').map((a) => a.trim()).filter(Boolean) ?? [], minRentPaise: p.rooms.length ? Math.min(...p.rooms.map((r) => r.rentPaise)) : null, bedsAvailable: beds.filter((b) => b.status === 'AVAILABLE').length, totalBeds: beds.length };
  }) });
}));

publicRouter.get('/properties/:id', asyncHandler(async (req, res) => {
  const p = await prisma.property.findFirst({ where: { id: req.params.id, ...listedWhere }, include: { rooms: { orderBy: { number: 'asc' }, include: { beds: { select: { status: true } } } } } });
  if (!p) throw new AppError(404, 'Property not found');
  const photoIds = (await prisma.attachment.findMany({ where: { kind: 'PROPERTY', entityId: p.id }, orderBy: { createdAt: 'asc' }, select: { id: true } })).map((x) => x.id);
  res.json({ data: { photoIds, id: p.id, name: p.name, address: p.address, city: p.city, state: p.state, pin: p.pin, contactPhone: p.contactPhone, description: p.description, amenities: p.amenities?.split(',').map((a) => a.trim()).filter(Boolean) ?? [],
    rooms: p.rooms.map((r) => ({ id: r.id, number: r.number, type: r.type, ac: r.ac, rentPaise: r.rentPaise, depositPaise: r.depositPaise, bedsAvailable: r.beds.filter((b) => b.status === 'AVAILABLE').length, totalBeds: r.beds.length })) } });
}));

// Property photos are marketing material, so listed properties' photos are public. Nothing else is served here.
publicRouter.get('/photos/:id', asyncHandler(async (req, res) => {
  const a = await prisma.attachment.findFirst({ where: { id: req.params.id, kind: 'PROPERTY' } });
  const ok = a && (await prisma.property.findFirst({ where: { id: a.entityId, ...listedWhere } }));
  if (!a || !ok) throw new AppError(404, 'Not found');
  res.setHeader('Content-Type', a.mime); res.setHeader('Cache-Control', 'public, max-age=3600'); res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(await readFile(a.storage, a.ref));
}));

const enquiryLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false, skip: () => env.isTest, message: { error: 'Too many enquiries from this device. Please try again later.' } });
publicRouter.post('/bookings', enquiryLimiter, asyncHandler(async (req, res) => {
  const b = parse(z.object({ propertyId: z.string(), roomId: z.string().optional(), name: z.string().min(2).max(100), phone: z.string().regex(/^[0-9+\- ]{10,15}$/, 'Enter a valid phone number'), email: z.string().email().optional().or(z.literal('')), moveInDate: z.coerce.date(), message: z.string().max(500).optional() }), req.body);
  const prop = await prisma.property.findFirst({ where: { id: b.propertyId, ...listedWhere } });
  if (!prop) throw new AppError(404, 'Property not found');
  await assertFeature(prop.ownerId, 'bookings');
  if (b.moveInDate < new Date(Date.now() - 864e5)) throw new AppError(400, 'Move-in date cannot be in the past');
  // Inventory is re-checked on the server at enquiry time; it is checked again when the owner confirms.
  const free = await prisma.bed.count({ where: { status: 'AVAILABLE', room: { propertyId: prop.id, ...(b.roomId ? { id: b.roomId } : {}) } } });
  if (free === 0) throw new AppError(409, 'Sorry, no beds are available right now for this choice.');
  const row = await prisma.booking.create({ data: { propertyId: prop.id, roomId: b.roomId || null, name: b.name, phone: b.phone, email: b.email || null, moveInDate: b.moveInDate, message: b.message || null } });
  await notifyPropertyOwner(prop.id, 'New booking enquiry', `${b.name} (${b.phone}) is interested in ${prop.name}.`);
  res.status(201).json({ data: { id: row.id, message: 'Thanks! The property will contact you soon.' } });
}));

// ---------- staff side ----------
export const bookings = Router();
bookings.use(authenticate, ...staffWith('bookings'));

bookings.get('/', asyncHandler(async (req, res) => {
  const where: any = { propertyId: await propertyFilter(req.user!, req.query.propertyId) };
  if (req.query.status) where.status = String(req.query.status);
  res.json({ data: await prisma.booking.findMany({ where, orderBy: { createdAt: 'desc' }, take: 100, include: { property: { select: { name: true } }, room: { select: { number: true } } } }) });
}));

bookings.patch('/:id', asyncHandler(async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(['CONTACTED', 'CANCELLED']) }), req.body);
  const bk = await prisma.booking.findUnique({ where: { id: req.params.id } });
  if (!bk) throw new AppError(404, 'Enquiry not found');
  await assertProperty(req.user!, bk.propertyId);
  if (bk.status === 'CONFIRMED' && status === 'CANCELLED') await prisma.bed.updateMany({ where: { id: bk.bedId ?? '', status: 'RESERVED' }, data: { status: 'AVAILABLE' } });
  res.json({ data: await prisma.booking.update({ where: { id: bk.id }, data: { status } }) });
}));

// Confirming re-checks inventory and reserves one bed atomically.
bookings.post('/:id/confirm', asyncHandler(async (req, res) => {
  const bk = await prisma.booking.findUnique({ where: { id: req.params.id } });
  if (!bk) throw new AppError(404, 'Enquiry not found');
  await assertProperty(req.user!, bk.propertyId);
  if (bk.status === 'CONFIRMED') throw new AppError(409, 'This enquiry is already confirmed');
  if (bk.status === 'CANCELLED') throw new AppError(409, 'This enquiry was cancelled');
  const out = await prisma.$transaction(async (tx) => {
    const cands = await tx.bed.findMany({ where: { status: 'AVAILABLE', room: { propertyId: bk.propertyId, ...(bk.roomId ? { id: bk.roomId } : {}) } }, orderBy: [{ room: { number: 'asc' } }, { label: 'asc' }], take: 5 });
    for (const bed of cands) {
      const claim = await tx.bed.updateMany({ where: { id: bed.id, status: 'AVAILABLE' }, data: { status: 'RESERVED' } });
      if (claim.count === 1) { await audit(tx, req.user!.id, 'CONFIRM_BOOKING', 'Booking', bk.id, { bedId: bed.id }); return tx.booking.update({ where: { id: bk.id }, data: { status: 'CONFIRMED', bedId: bed.id } }); }
    }
    throw new AppError(409, 'No bed is available any more. Contact the guest to offer another room.');
  });
  res.json({ data: out });
}));
