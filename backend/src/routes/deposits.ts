import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AppError, asyncHandler, audit, parse } from '../lib/http';
import { authenticate, requireRole, staffWith } from '../middleware/auth';
import { lockRow } from '../lib/lock';
import { assertProperty, propertyFilter, tenantFor, inr } from '../lib/scope';
import { summarize } from '../lib/deposit';

const router = Router();
router.use(authenticate);

router.get('/mine', requireRole('TENANT'), asyncHandler(async (req, res) => {
  const t = await tenantFor(req.user!);
  const txs = await prisma.depositTransaction.findMany({ where: { tenantId: t.id }, orderBy: { createdAt: 'desc' } });
  res.json({ data: { summary: summarize(txs, t.depositPaise), transactions: txs } });
}));

// Staff: list tenants with deposit position, or one tenant's ledger.
router.get('/', staffWith('deposits'), asyncHandler(async (req, res) => {
  if (req.query.tenantId) {
    const t = await prisma.tenant.findUnique({ where: { id: String(req.query.tenantId) } });
    if (!t) throw new AppError(404, 'Tenant not found');
    await assertProperty(req.user!, t.propertyId);
    const txs = await prisma.depositTransaction.findMany({ where: { tenantId: t.id }, orderBy: { createdAt: 'desc' } });
    return res.json({ data: { tenant: { id: t.id, name: t.name }, summary: summarize(txs, t.depositPaise), transactions: txs } });
  }
  const tenants = await prisma.tenant.findMany({ where: { propertyId: (await propertyFilter(req.user!, req.query.propertyId)) as any }, include: { deposits: true, property: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take: 300 });
  const rows = tenants.map((t) => ({ id: t.id, name: t.name, status: t.status, property: t.property.name, ...summarize(t.deposits, t.depositPaise) }))
    .filter((r) => r.status !== 'CHECKED_OUT' || r.balancePaise > 0);
  res.json({ data: rows, totals: { liabilityPaise: rows.reduce((s, r) => s + r.balancePaise, 0) } });
}));

const schema = z.object({
  tenantId: z.string().min(1), type: z.enum(['COLLECTED', 'DEDUCTION', 'REFUND']), amountPaise: z.number().int().min(100),
  reason: z.string().max(200).optional(), method: z.enum(['CASH', 'UPI', 'BANK_TRANSFER']).optional(), reference: z.string().max(80).optional(),
});

// The ledger is append-only. Mistakes are fixed with a new entry, never by editing or deleting.
router.post('/', staffWith('deposits'), asyncHandler(async (req, res) => {
  const b = parse(schema, req.body);
  if (b.type === 'DEDUCTION' && !b.reason) throw new AppError(400, 'Enter the reason for the deduction');
  if (b.type !== 'DEDUCTION' && !b.method) throw new AppError(400, 'Choose how the money was paid');
  const tx = await prisma.$transaction(async (db) => {
    await lockRow(db, 'Tenant', b.tenantId);
    const t = await db.tenant.findUnique({ where: { id: b.tenantId } });
    if (!t) throw new AppError(404, 'Tenant not found');
    await assertProperty(req.user!, t.propertyId);
    const s = summarize(await db.depositTransaction.findMany({ where: { tenantId: t.id } }), t.depositPaise);
    if (b.type === 'COLLECTED' && b.amountPaise > s.agreedPaise - s.collectedPaise) throw new AppError(400, `Only ${inr(s.agreedPaise - s.collectedPaise)} of the agreed deposit is still to be collected`);
    if (b.type !== 'COLLECTED' && b.amountPaise > s.balancePaise) throw new AppError(400, `Only ${inr(s.balancePaise)} is held for this tenant`);
    const row = await db.depositTransaction.create({ data: { tenantId: t.id, type: b.type, amountPaise: b.amountPaise, reason: b.reason || null, method: b.method || null, reference: b.reference || null, recordedById: req.user!.id } });
    await audit(db, req.user!.id, `DEPOSIT_${b.type}`, 'DepositTransaction', row.id, { tenantId: t.id, amountPaise: b.amountPaise });
    return row;
  });
  res.status(201).json({ data: tx });
}));

export default router;
