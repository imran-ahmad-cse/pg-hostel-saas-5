import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AppError, asyncHandler, audit, pageParams, parse } from '../lib/http';
import { assertPerm, authenticate, staffWith } from '../middleware/auth';
import { accessiblePropertyIds, assertProperty, inr } from '../lib/scope';
import { notifyTenant } from '../lib/notify';
import { lockRow } from '../lib/lock';

const router = Router();
router.use(authenticate);

const withDerived = (i: any) => {
  const balancePaise = i.amountPaise - i.paidPaise;
  let displayStatus = i.status;
  if (i.status !== 'PAID' && i.status !== 'CANCELLED' && balancePaise > 0 && new Date(i.dueDate) < new Date()) displayStatus = 'OVERDUE';
  return { ...i, balancePaise, displayStatus };
};
const statusFor = (amount: number, paid: number) => (paid >= amount ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID');

router.get('/invoices', asyncHandler(async (req, res) => {
  const u = req.user!;
  const where: any = {};
  if (req.query.period) where.period = String(req.query.period);
  if (req.query.kind) where.kind = String(req.query.kind);
  if (u.role === 'TENANT') {
    const t = await prisma.tenant.findUnique({ where: { userId: u.id } }); // tenant sees only their own
    if (!t) return res.json({ data: [], meta: { page: 1, pageSize: 20, total: 0 } });
    where.tenantId = t.id;
  } else if (u.role === 'OWNER' || u.role === 'MANAGER') {
    assertPerm(u, 'rent');
    const propertyId = req.query.propertyId ? String(req.query.propertyId) : null;
    if (propertyId) await assertProperty(u, propertyId);
    where.propertyId = propertyId ?? { in: await accessiblePropertyIds(u) };
  } else throw new AppError(403, 'You do not have permission to view invoices');
  const status = req.query.status ? String(req.query.status) : null;
  if (status === 'OVERDUE') { where.status = { in: ['UNPAID', 'PARTIAL'] }; where.dueDate = { lt: new Date() }; }
  else if (status) where.status = status;
  const { page, pageSize, skip, take } = pageParams(req.query);
  const [rows, total] = await Promise.all([
    prisma.invoice.findMany({ where, skip, take, orderBy: [{ period: 'desc' }, { createdAt: 'desc' }], include: { tenant: { select: { name: true, bed: { select: { label: true, room: { select: { number: true } } } } } }, property: { select: { name: true } }, adjustments: { orderBy: { createdAt: 'asc' } }, payments: { orderBy: { createdAt: 'desc' }, select: { id: true, amountPaise: true, method: true, reference: true, createdAt: true } } } }),
    prisma.invoice.count({ where }),
  ]);
  res.json({ data: rows.map(withDerived), meta: { page, pageSize, total } });
}));

const genSchema = z.object({
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM'), propertyId: z.string().optional(), dueDay: z.number().int().min(1).max(28).default(5),
});

async function scopeProps(req: any, propertyId?: string) {
  let ids = await accessiblePropertyIds(req.user);
  if (propertyId) { await assertProperty(req.user, propertyId); ids = [propertyId]; }
  return ids;
}
const dueOn = (period: string, day: number) => { const [y, m] = period.split('-').map(Number); return new Date(Date.UTC(y, m - 1, day, 18, 29)); }; // 23:59 IST

router.post('/invoices/generate', staffWith('rent'), asyncHandler(async (req, res) => {
  const b = parse(genSchema, req.body);
  const ids = await scopeProps(req, b.propertyId);
  const tenants = await prisma.tenant.findMany({ where: { propertyId: { in: ids }, status: { in: ['ACTIVE', 'NOTICE_PERIOD'] }, bedId: { not: null } } });
  const [y, m] = b.period.split('-').map(Number);
  let created = 0, skipped = 0; const createdFor: { tenantId: string; amount: number }[] = [];
  for (const t of tenants) {
    try {
      await prisma.invoice.create({ data: { kind: 'RENT', number: `INV-${y}${String(m).padStart(2, '0')}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`, tenantId: t.id, propertyId: t.propertyId, period: b.period, dueDate: dueOn(b.period, b.dueDay), amountPaise: t.rentPaise } });
      created++; createdFor.push({ tenantId: t.id, amount: t.rentPaise });
    } catch (e: any) { if (e.code === 'P2002') skipped++; else throw e; } // unique(tenantId, period, kind)
  }
  for (const c of createdFor) await notifyTenant(c.tenantId, 'Rent invoice generated', `Your rent invoice for ${b.period} is ${inr(c.amount)}, due on day ${b.dueDay}.`);
  await audit(prisma, req.user!.id, 'GENERATE_INVOICES', 'Invoice', undefined, { period: b.period, created, skipped });
  res.status(201).json({ data: { created, skipped } });
}));

// Monthly mess charges: booked meals in the month x the property's price per meal.
router.post('/invoices/generate-mess', staffWith('rent'), asyncHandler(async (req, res) => {
  const b = parse(genSchema, req.body);
  const ids = await scopeProps(req, b.propertyId);
  const props = await prisma.property.findMany({ where: { id: { in: ids } }, select: { id: true, messRatePaise: true } });
  const rate = new Map(props.map((p) => [p.id, p.messRatePaise]));
  if (![...rate.values()].some((r) => r > 0)) throw new AppError(400, 'Set the mess price per meal on the property first (Properties, edit).');
  const tenants = await prisma.tenant.findMany({ where: { propertyId: { in: ids }, status: { in: ['ACTIVE', 'NOTICE_PERIOD'] } } });
  const [y, m] = b.period.split('-').map(Number);
  let created = 0, skipped = 0, noMeals = 0;
  for (const t of tenants) {
    const r = rate.get(t.propertyId) || 0;
    const meals = await prisma.mealBooking.count({ where: { tenantId: t.id, status: 'BOOKED', date: { startsWith: b.period } } });
    if (!r || !meals) { noMeals++; continue; }
    try {
      const inv = await prisma.invoice.create({ data: { kind: 'MESS', number: `MS-${y}${String(m).padStart(2, '0')}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`, tenantId: t.id, propertyId: t.propertyId, period: b.period, dueDate: dueOn(b.period, b.dueDay), amountPaise: meals * r } });
      created++; await notifyTenant(t.id, 'Mess bill generated', `${meals} meals in ${b.period}: ${inr(inv.amountPaise)}.`);
    } catch (e: any) { if (e.code === 'P2002') skipped++; else throw e; }
  }
  await audit(prisma, req.user!.id, 'GENERATE_MESS_CHARGES', 'Invoice', undefined, { period: b.period, created, skipped, noMeals });
  res.status(201).json({ data: { created, skipped, noMeals } });
}));

const paySchema = z.object({
  invoiceId: z.string().min(1), amountPaise: z.number().int().min(100), method: z.enum(['CASH', 'UPI', 'BANK_TRANSFER']), reference: z.string().max(80).optional(),
});

router.post('/payments', staffWith('rent'), asyncHandler(async (req, res) => {
  const b = parse(paySchema, req.body);
  const payment = await prisma.$transaction(async (tx) => {
    await lockRow(tx, 'Invoice', b.invoiceId); // serialises simultaneous payments on the same invoice
    const inv = await tx.invoice.findUnique({ where: { id: b.invoiceId } });
    if (!inv) throw new AppError(404, 'Invoice not found');
    await assertProperty(req.user!, inv.propertyId);
    if (inv.status === 'CANCELLED') throw new AppError(409, 'This invoice is cancelled');
    const balance = inv.amountPaise - inv.paidPaise;
    if (balance <= 0) throw new AppError(409, 'This invoice is already fully paid');
    if (b.amountPaise > balance) throw new AppError(400, `Amount is more than the balance of ${inr(balance)}`);
    const p = await tx.payment.create({ data: { invoiceId: inv.id, amountPaise: b.amountPaise, method: b.method, reference: b.reference || null, recordedById: req.user!.id } });
    const paid = inv.paidPaise + b.amountPaise;
    await tx.invoice.update({ where: { id: inv.id }, data: { paidPaise: paid, status: statusFor(inv.amountPaise, paid) } });
    await audit(tx, req.user!.id, 'RECORD_PAYMENT', 'Payment', p.id, { invoiceId: inv.id, amountPaise: b.amountPaise });
    return { ...p, tenantId: inv.tenantId };
  });
  await notifyTenant(payment.tenantId, 'Payment received', `We received ${inr(b.amountPaise)} towards your ${'invoice'}.`);
  res.status(201).json({ data: payment });
}));

// Late fees and discounts are recorded as adjustments (never silent edits) and change the payable total.
router.post('/invoices/:id/adjustments', staffWith('rent'), asyncHandler(async (req, res) => {
  const b = parse(z.object({ type: z.enum(['LATE_FEE', 'DISCOUNT']), amountPaise: z.number().int().min(100), reason: z.string().min(3).max(200) }), req.body);
  const out = await prisma.$transaction(async (tx) => {
    await lockRow(tx, 'Invoice', req.params.id);
    const inv = await tx.invoice.findUnique({ where: { id: req.params.id } });
    if (!inv) throw new AppError(404, 'Invoice not found');
    await assertProperty(req.user!, inv.propertyId);
    if (inv.status === 'CANCELLED') throw new AppError(409, 'This invoice is cancelled');
    if (b.type === 'LATE_FEE' && inv.status === 'PAID') throw new AppError(409, 'This invoice is already paid, so a late fee cannot be added');
    const next = b.type === 'LATE_FEE' ? inv.amountPaise + b.amountPaise : inv.amountPaise - b.amountPaise;
    if (next < inv.paidPaise || next <= 0) throw new AppError(400, `A discount cannot be more than the unpaid balance of ${inr(inv.amountPaise - inv.paidPaise)}`);
    const adj = await tx.invoiceAdjustment.create({ data: { invoiceId: inv.id, type: b.type, amountPaise: b.amountPaise, reason: b.reason, createdById: req.user!.id } });
    await tx.invoice.update({ where: { id: inv.id }, data: { amountPaise: next, status: statusFor(next, inv.paidPaise) } });
    await audit(tx, req.user!.id, `INVOICE_${b.type}`, 'Invoice', inv.id, { amountPaise: b.amountPaise, reason: b.reason });
    return { adj, tenantId: inv.tenantId, next };
  });
  await notifyTenant(out.tenantId, b.type === 'LATE_FEE' ? 'Late fee added' : 'Discount applied', `${b.type === 'LATE_FEE' ? 'A late fee' : 'A discount'} of ${inr(b.amountPaise)} was recorded: ${b.reason}.`);
  res.status(201).json({ data: out.adj });
}));

// Only invoices with no payments can be cancelled. The invoice stays in the records as CANCELLED.
router.post('/invoices/:id/cancel', staffWith('rent'), asyncHandler(async (req, res) => {
  const { reason } = parse(z.object({ reason: z.string().min(3).max(200) }), req.body);
  await prisma.$transaction(async (tx) => {
    await lockRow(tx, 'Invoice', req.params.id);
    const inv = await tx.invoice.findUnique({ where: { id: req.params.id } });
    if (!inv) throw new AppError(404, 'Invoice not found');
    await assertProperty(req.user!, inv.propertyId);
    if (inv.status === 'CANCELLED') throw new AppError(409, 'Already cancelled');
    if (inv.paidPaise > 0) throw new AppError(409, 'This invoice has payments, so it cannot be cancelled');
    await tx.invoice.update({ where: { id: inv.id }, data: { status: 'CANCELLED' } });
    await audit(tx, req.user!.id, 'CANCEL_INVOICE', 'Invoice', inv.id, { reason });
  });
  res.json({ data: { id: req.params.id, status: 'CANCELLED' } });
}));

export default router;
