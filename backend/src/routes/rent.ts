import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AppError, asyncHandler, audit, pageParams, parse, periodOf } from '../lib/http';
import { authenticate, requireRole } from '../middleware/auth';
import { accessiblePropertyIds, assertProperty } from '../lib/scope';

const router = Router();
router.use(authenticate);

const withDerived = (i: any) => {
  const balancePaise = i.amountPaise - i.paidPaise;
  let displayStatus = i.status;
  if (i.status !== 'PAID' && i.status !== 'CANCELLED' && balancePaise > 0 && new Date(i.dueDate) < new Date()) displayStatus = 'OVERDUE';
  return { ...i, balancePaise, displayStatus };
};

router.get('/invoices', asyncHandler(async (req, res) => {
  const u = req.user!;
  const where: any = {};
  if (req.query.period) where.period = String(req.query.period);
  if (u.role === 'TENANT') {
    const t = await prisma.tenant.findUnique({ where: { userId: u.id } }); // tenant sees only their own
    if (!t) return res.json({ data: [], meta: { page: 1, pageSize: 20, total: 0 } });
    where.tenantId = t.id;
  } else if (u.role === 'OWNER' || u.role === 'MANAGER') {
    const propertyId = req.query.propertyId ? String(req.query.propertyId) : null;
    if (propertyId) await assertProperty(u, propertyId);
    where.propertyId = propertyId ?? { in: await accessiblePropertyIds(u) };
  } else throw new AppError(403, 'You do not have permission to view invoices');
  const status = req.query.status ? String(req.query.status) : null;
  if (status === 'OVERDUE') { where.status = { in: ['UNPAID', 'PARTIAL'] }; where.dueDate = { lt: new Date() }; }
  else if (status) where.status = status;
  const { page, pageSize, skip, take } = pageParams(req.query);
  const [rows, total] = await Promise.all([
    prisma.invoice.findMany({ where, skip, take, orderBy: [{ period: 'desc' }, { createdAt: 'desc' }], include: { tenant: { select: { name: true, bed: { select: { label: true, room: { select: { number: true } } } } } }, property: { select: { name: true } }, payments: { orderBy: { createdAt: 'desc' }, select: { id: true, amountPaise: true, method: true, reference: true, createdAt: true } } } }),
    prisma.invoice.count({ where }),
  ]);
  res.json({ data: rows.map(withDerived), meta: { page, pageSize, total } });
}));

const genSchema = z.object({
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM'), propertyId: z.string().optional(), dueDay: z.number().int().min(1).max(28).default(5),
});

router.post('/invoices/generate', requireRole('OWNER', 'MANAGER'), asyncHandler(async (req, res) => {
  const b = parse(genSchema, req.body);
  const u = req.user!;
  let ids = await accessiblePropertyIds(u);
  if (b.propertyId) { await assertProperty(u, b.propertyId); ids = [b.propertyId]; }
  const tenants = await prisma.tenant.findMany({ where: { propertyId: { in: ids }, status: { in: ['ACTIVE', 'NOTICE_PERIOD'] }, bedId: { not: null } } });
  const [y, m] = b.period.split('-').map(Number);
  const dueDate = new Date(Date.UTC(y, m - 1, b.dueDay, 18, 29)); // 23:59 IST
  let created = 0, skipped = 0;
  for (const t of tenants) {
    try {
      await prisma.invoice.create({ data: { number: `INV-${y}${String(m).padStart(2, '0')}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`, tenantId: t.id, propertyId: t.propertyId, period: b.period, dueDate, amountPaise: t.rentPaise } });
      created++;
    } catch (e: any) {
      if (e.code === 'P2002') skipped++; // unique(tenantId, period): duplicate invoices are impossible
      else throw e;
    }
  }
  await audit(prisma, u.id, 'GENERATE_INVOICES', 'Invoice', undefined, { period: b.period, created, skipped });
  res.status(201).json({ data: { created, skipped } });
}));

const paySchema = z.object({
  invoiceId: z.string().min(1), amountPaise: z.number().int().min(100), method: z.enum(['CASH', 'UPI', 'BANK_TRANSFER']),
  reference: z.string().max(80).optional(),
});

router.post('/payments', requireRole('OWNER', 'MANAGER'), asyncHandler(async (req, res) => {
  const b = parse(paySchema, req.body);
  const payment = await prisma.$transaction(async (tx) => {
    const inv = await tx.invoice.findUnique({ where: { id: b.invoiceId } });
    if (!inv) throw new AppError(404, 'Invoice not found');
    await assertProperty(req.user!, inv.propertyId);
    if (inv.status === 'CANCELLED') throw new AppError(409, 'This invoice is cancelled');
    const balance = inv.amountPaise - inv.paidPaise;
    if (balance <= 0) throw new AppError(409, 'This invoice is already fully paid');
    if (b.amountPaise > balance) throw new AppError(400, `Amount is more than the balance of ₹${(balance / 100).toLocaleString('en-IN')}`);
    const p = await tx.payment.create({ data: { invoiceId: inv.id, amountPaise: b.amountPaise, method: b.method, reference: b.reference || null, recordedById: req.user!.id } });
    const paid = inv.paidPaise + b.amountPaise;
    await tx.invoice.update({ where: { id: inv.id }, data: { paidPaise: paid, status: paid >= inv.amountPaise ? 'PAID' : 'PARTIAL' } });
    await audit(tx, req.user!.id, 'RECORD_PAYMENT', 'Payment', p.id, { invoiceId: inv.id, amountPaise: b.amountPaise });
    return p;
  });
  res.status(201).json({ data: payment });
}));

export default router;
