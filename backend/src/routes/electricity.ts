import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AppError, asyncHandler, audit, pageParams, parse, periodOf } from '../lib/http';
import { assertPerm, authenticate, staffWith } from '../middleware/auth';
import { lockRow } from '../lib/lock';
import { assertProperty, propertyFilter, tenantFor, inr } from '../lib/scope';
import { notifyTenant } from '../lib/notify';
import { validateUpload } from '../lib/files';
import { readFile, saveFile } from '../lib/storage';

const router = Router();
router.use(authenticate);
const staff = staffWith('electricity');
const round2 = (n: number) => Math.round(n * 100) / 100;

router.get('/meters', staff, asyncHandler(async (req, res) => {
  const where = { propertyId: (await propertyFilter(req.user!, req.query.propertyId)) as any };
  const meters = await prisma.meter.findMany({ where, orderBy: { number: 'asc' }, include: { room: { select: { number: true } }, property: { select: { name: true } }, readings: { orderBy: { period: 'desc' }, take: 1 } } });
  res.json({ data: meters });
}));

const meterSchema = z.object({
  propertyId: z.string().min(1), number: z.string().min(1).max(40), type: z.enum(['ROOM', 'SHARED']), roomId: z.string().optional(),
  sharedRoomIds: z.array(z.string()).optional(), installDate: z.coerce.date(), initialReading: z.number().min(0),
});

router.post('/meters', staff, asyncHandler(async (req, res) => {
  const b = parse(meterSchema, req.body);
  await assertProperty(req.user!, b.propertyId);
  if (b.type === 'ROOM') {
    if (!b.roomId) throw new AppError(400, 'Choose the room this meter serves');
    if (!(await prisma.room.findFirst({ where: { id: b.roomId, propertyId: b.propertyId } }))) throw new AppError(404, 'Room not found in this property');
  }
  if (b.type === 'SHARED' && b.sharedRoomIds?.length) {
    const n = await prisma.room.count({ where: { id: { in: b.sharedRoomIds }, propertyId: b.propertyId } });
    if (n !== b.sharedRoomIds.length) throw new AppError(404, 'One of the rooms was not found in this property');
  }
  if (await prisma.meter.findUnique({ where: { propertyId_number: { propertyId: b.propertyId, number: b.number } } })) throw new AppError(409, 'A meter with this number already exists');
  const m = await prisma.meter.create({ data: { propertyId: b.propertyId, number: b.number, type: b.type, roomId: b.type === 'ROOM' ? b.roomId : null, sharedRoomIds: b.type === 'SHARED' && b.sharedRoomIds?.length ? JSON.stringify(b.sharedRoomIds) : null, installDate: b.installDate, initialReading: b.initialReading } });
  await audit(prisma, req.user!.id, 'CREATE_METER', 'Meter', m.id);
  res.status(201).json({ data: m });
}));

const readingSchema = z.object({
  meterId: z.string().min(1), currentReading: z.number().min(0), readingDate: z.coerce.date(), ratePaise: z.number().int().min(1).max(100000),
  fixedPaise: z.number().int().min(0).default(0), additionalPaise: z.number().int().min(0).default(0),
  previousOverride: z.number().min(0).optional(), correctionReason: z.string().min(5).max(300).optional(),
});

// Units = current - previous; energy = units x rate; bill = energy + fixed + additional. The rate is stored on the reading, so old bills never change.
router.post('/readings', staff, asyncHandler(async (req, res) => {
  const b = parse(readingSchema, req.body);
  const meter = await prisma.meter.findUnique({ where: { id: b.meterId } });
  if (!meter) throw new AppError(404, 'Meter not found');
  await assertProperty(req.user!, meter.propertyId);
  if (meter.status !== 'ACTIVE') throw new AppError(409, 'This meter is not active');
  const period = periodOf(b.readingDate);
  if (await prisma.meterReading.findUnique({ where: { meterId_period: { meterId: meter.id, period } } })) throw new AppError(409, `A reading for ${period} already exists for this meter`);

  const last = await prisma.meterReading.findFirst({ where: { meterId: meter.id }, orderBy: { period: 'desc' } });
  let previous = last ? last.currentReading : meter.initialReading;
  let correctionReason: string | null = null;
  if (b.previousOverride !== undefined) {
    if (req.user!.role !== 'OWNER') throw new AppError(403, 'Only the owner can correct a previous reading');
    if (!b.correctionReason) throw new AppError(400, 'Enter a reason for the correction');
    previous = b.previousOverride; correctionReason = b.correctionReason;
  }
  if (b.currentReading < previous) throw new AppError(400, `Current reading (${b.currentReading}) is lower than the previous reading (${previous}). Check the meter, or ask the owner to record an authorized correction.`);

  const units = round2(b.currentReading - previous);
  const total = Math.round(units * b.ratePaise) + b.fixedPaise + b.additionalPaise;

  let tenantWhere: any = { propertyId: meter.propertyId, status: { in: ['ACTIVE', 'NOTICE_PERIOD'] } };
  if (meter.type === 'ROOM') tenantWhere.bed = { is: { roomId: meter.roomId } };
  else { const ids: string[] = meter.sharedRoomIds ? JSON.parse(meter.sharedRoomIds) : []; tenantWhere.bed = ids.length ? { is: { roomId: { in: ids } } } : { isNot: null }; }

  const result = await prisma.$transaction(async (tx) => {
    const reading = await tx.meterReading.create({ data: { meterId: meter.id, period, readingDate: b.readingDate, previousReading: previous, currentReading: b.currentReading, units, ratePaise: b.ratePaise, fixedPaise: b.fixedPaise, additionalPaise: b.additionalPaise, totalPaise: total, recordedById: req.user!.id, correctionReason } });
    const tenants = await tx.tenant.findMany({ where: tenantWhere, orderBy: { createdAt: 'asc' } });
    const bills: any[] = [];
    if (tenants.length && total > 0) {
      const share = Math.floor(total / tenants.length); const rem = total - share * tenants.length;
      for (let i = 0; i < tenants.length; i++) {
        bills.push(await tx.electricityBill.create({ data: { number: `EB-${period.replace('-', '')}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`, readingId: reading.id, tenantId: tenants[i].id, propertyId: meter.propertyId, period, dueDate: new Date(+b.readingDate + 10 * 864e5), amountPaise: share + (i === 0 ? rem : 0) } }));
      }
    }
    await audit(tx, req.user!.id, correctionReason ? 'METER_READING_CORRECTED' : 'METER_READING', 'MeterReading', reading.id, { units, total, correctionReason });
    return { reading, bills };
  });
  for (const bill of result.bills) await notifyTenant(bill.tenantId, 'Electricity bill ready', `Your ${period} electricity bill is ${inr(bill.amountPaise)}, due ${bill.dueDate.toDateString()}.`);
  res.status(201).json({ data: result.reading, billsCreated: result.bills.length, warning: result.bills.length ? undefined : 'No active tenants share this meter, so no bills were created.' });
}));

router.get('/readings', staff, asyncHandler(async (req, res) => {
  const meter = await prisma.meter.findUnique({ where: { id: String(req.query.meterId || '') } });
  if (!meter) throw new AppError(404, 'Meter not found');
  await assertProperty(req.user!, meter.propertyId);
  const data = await prisma.meterReading.findMany({ where: { meterId: meter.id }, orderBy: { period: 'desc' }, take: 24, include: { _count: { select: { bills: true } } } });
  res.json({ data: data.map(({ photoRef, photoStorage, ...r }) => ({ ...r, hasPhoto: !!photoRef })) });
}));

router.post('/readings/:id/photo', staff, asyncHandler(async (req, res) => {
  const b = parse(z.object({ mime: z.string(), dataBase64: z.string().min(10) }), req.body);
  const r = await prisma.meterReading.findUnique({ where: { id: req.params.id }, include: { meter: true } });
  if (!r) throw new AppError(404, 'Reading not found');
  await assertProperty(req.user!, r.meter.propertyId);
  const buf = validateUpload(b.mime, b.dataBase64);
  if (b.mime === 'application/pdf') throw new AppError(400, 'Please upload a JPG or PNG photo of the meter');
  const f = await saveFile(buf, b.mime);
  await prisma.meterReading.update({ where: { id: r.id }, data: { photoStorage: f.storage, photoRef: f.ref, photoMime: b.mime } });
  res.status(201).json({ data: { ok: true } });
}));

router.get('/readings/:id/photo', staff, asyncHandler(async (req, res) => {
  const r = await prisma.meterReading.findUnique({ where: { id: req.params.id }, include: { meter: true } });
  if (!r || !r.photoRef) throw new AppError(404, 'No photo for this reading');
  await assertProperty(req.user!, r.meter.propertyId);
  res.setHeader('Content-Type', r.photoMime!); res.setHeader('Cache-Control', 'private, no-store');
  res.send(await readFile(r.photoStorage!, r.photoRef));
}));

router.get('/usage', staff, asyncHandler(async (req, res) => {
  const meter = await prisma.meter.findUnique({ where: { id: String(req.query.meterId || '') } });
  if (!meter) throw new AppError(404, 'Meter not found');
  await assertProperty(req.user!, meter.propertyId);
  const rows = await prisma.meterReading.findMany({ where: { meterId: meter.id }, orderBy: { period: 'asc' }, take: 12, select: { period: true, units: true, totalPaise: true } });
  res.json({ data: rows });
}));

router.get('/bills', asyncHandler(async (req, res) => {
  const u = req.user!; const where: any = {};
  if (req.query.period) where.period = String(req.query.period);
  if (u.role === 'TENANT') where.tenantId = (await tenantFor(u)).id;
  else if (u.role === 'OWNER' || u.role === 'MANAGER') { assertPerm(u, 'electricity'); where.propertyId = await propertyFilter(u, req.query.propertyId); }
  else throw new AppError(403, 'You do not have permission to view bills');
  const status = req.query.status ? String(req.query.status) : null;
  if (status === 'OVERDUE') { where.status = { in: ['UNPAID', 'PARTIAL'] }; where.dueDate = { lt: new Date() }; } else if (status) where.status = status;
  const { page, pageSize, skip, take } = pageParams(req.query);
  const [rows, total] = await Promise.all([
    prisma.electricityBill.findMany({ where, skip, take, orderBy: [{ period: 'desc' }, { createdAt: 'desc' }], include: { tenant: { select: { name: true } }, reading: { select: { units: true, ratePaise: true, fixedPaise: true, additionalPaise: true, totalPaise: true, previousReading: true, currentReading: true } }, payments: { select: { id: true, amountPaise: true, method: true, createdAt: true } } } }),
    prisma.electricityBill.count({ where }),
  ]);
  const data = rows.map((i) => { const balancePaise = i.amountPaise - i.paidPaise; return { ...i, balancePaise, displayStatus: i.status !== 'PAID' && balancePaise > 0 && i.dueDate < new Date() ? 'OVERDUE' : i.status }; });
  res.json({ data, meta: { page, pageSize, total } });
}));

router.post('/bills/payments', staff, asyncHandler(async (req, res) => {
  const b = parse(z.object({ billId: z.string().min(1), amountPaise: z.number().int().min(100), method: z.enum(['CASH', 'UPI', 'BANK_TRANSFER']), reference: z.string().max(80).optional() }), req.body);
  const p = await prisma.$transaction(async (tx) => {
    await lockRow(tx, 'ElectricityBill', b.billId);
    const bill = await tx.electricityBill.findUnique({ where: { id: b.billId } });
    if (!bill) throw new AppError(404, 'Bill not found');
    await assertProperty(req.user!, bill.propertyId);
    const balance = bill.amountPaise - bill.paidPaise;
    if (balance <= 0) throw new AppError(409, 'This bill is already fully paid');
    if (b.amountPaise > balance) throw new AppError(400, `Amount is more than the balance of ${inr(balance)}`);
    const pay = await tx.billPayment.create({ data: { billId: bill.id, amountPaise: b.amountPaise, method: b.method, reference: b.reference || null, recordedById: req.user!.id } });
    const paid = bill.paidPaise + b.amountPaise;
    await tx.electricityBill.update({ where: { id: bill.id }, data: { paidPaise: paid, status: paid >= bill.amountPaise ? 'PAID' : 'PARTIAL' } });
    await audit(tx, req.user!.id, 'RECORD_BILL_PAYMENT', 'BillPayment', pay.id, { billId: bill.id, amountPaise: b.amountPaise });
    return { pay, bill };
  });
  await notifyTenant(p.bill.tenantId, 'Payment received', `We received ${inr(b.amountPaise)} towards your electricity bill.`);
  res.status(201).json({ data: p.pay });
}));

router.patch('/meters/:id', staff, asyncHandler(async (req, res) => {
  const b = parse(z.object({ number: z.string().min(1).max(40).optional(), status: z.enum(['ACTIVE', 'INACTIVE']).optional(), installDate: z.coerce.date().optional() }), req.body);
  const m = await prisma.meter.findUnique({ where: { id: req.params.id } });
  if (!m) throw new AppError(404, 'Meter not found');
  await assertProperty(req.user!, m.propertyId);
  if (b.number && b.number !== m.number && (await prisma.meter.findUnique({ where: { propertyId_number: { propertyId: m.propertyId, number: b.number } } }))) throw new AppError(409, 'A meter with this number already exists');
  res.json({ data: await prisma.meter.update({ where: { id: m.id }, data: b }) });
}));

// A meter that already has readings is part of billing history, so it can only be switched off.
router.delete('/meters/:id', staff, asyncHandler(async (req, res) => {
  const m = await prisma.meter.findUnique({ where: { id: req.params.id }, include: { _count: { select: { readings: true } } } });
  if (!m) throw new AppError(404, 'Meter not found');
  await assertProperty(req.user!, m.propertyId);
  if (m._count.readings > 0) throw new AppError(409, 'This meter has readings. Set it to inactive instead of deleting it.');
  await prisma.meter.delete({ where: { id: m.id } });
  await audit(prisma, req.user!.id, 'DELETE_METER', 'Meter', m.id);
  res.json({ data: { id: m.id } });
}));

export default router;
