import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { asyncHandler, periodOf } from '../lib/http';
import { authenticate } from '../middleware/auth';
import { accessiblePropertyIds } from '../lib/scope';

const router = Router();
router.use(authenticate);

router.get('/', asyncHandler(async (req, res) => {
  const u = req.user!;

  if (u.role === 'SUPER_ADMIN') {
    const [owners, pending, suspended, properties] = await Promise.all([
      prisma.user.count({ where: { role: 'OWNER', status: 'ACTIVE' } }),
      prisma.user.count({ where: { role: 'OWNER', status: 'PENDING' } }),
      prisma.user.count({ where: { role: 'OWNER', status: 'SUSPENDED' } }),
      prisma.property.count({ where: { deletedAt: null } }),
    ]);
    return res.json({ data: { role: u.role, owners, pending, suspended, properties } });
  }

  if (u.role === 'TENANT') {
    const t = await prisma.tenant.findUnique({ where: { userId: u.id }, include: { bed: { include: { room: true } }, property: true } });
    if (!t) return res.json({ data: { role: u.role, tenant: null } });
    const invoices = await prisma.invoice.findMany({ where: { tenantId: t.id, status: { not: 'CANCELLED' } }, orderBy: { period: 'desc' }, take: 6, include: { payments: { orderBy: { createdAt: 'desc' } } } });
    const open = invoices.filter((i) => i.paidPaise < i.amountPaise).sort((a, b) => +a.dueDate - +b.dueDate);
    const recentPayments = invoices.flatMap((i) => i.payments.map((p) => ({ ...p, period: i.period }))).sort((a, b) => +b.createdAt - +a.createdAt).slice(0, 5);
    return res.json({ data: { role: u.role, tenant: { name: t.name, status: t.status, rentPaise: t.rentPaise, depositPaise: t.depositPaise, joiningDate: t.joiningDate, property: t.property.name, room: t.bed?.room.number, bed: t.bed?.label }, outstandingPaise: open.reduce((s, i) => s + i.amountPaise - i.paidPaise, 0), nextDue: open[0] ? { period: open[0].period, dueDate: open[0].dueDate, balancePaise: open[0].amountPaise - open[0].paidPaise } : null, recentPayments } });
  }

  // OWNER / MANAGER: strictly limited to accessible properties
  const ids = await accessiblePropertyIds(u);
  const period = periodOf();
  const since = new Date(); since.setMonth(since.getMonth() - 5); since.setDate(1); since.setHours(0, 0, 0, 0);
  const [bedGroups, activeTenants, invoicesThisMonth, openInvoices, payments, recent] = await Promise.all([
    prisma.bed.groupBy({ by: ['status'], where: { room: { propertyId: { in: ids } } }, _count: true }),
    prisma.tenant.count({ where: { propertyId: { in: ids }, status: { in: ['ACTIVE', 'NOTICE_PERIOD'] } } }),
    prisma.invoice.findMany({ where: { propertyId: { in: ids }, period, status: { not: 'CANCELLED' } }, select: { amountPaise: true } }),
    prisma.invoice.findMany({ where: { propertyId: { in: ids }, status: { in: ['UNPAID', 'PARTIAL'] } }, select: { amountPaise: true, paidPaise: true, dueDate: true } }),
    prisma.payment.findMany({ where: { invoice: { propertyId: { in: ids } }, createdAt: { gte: since } }, select: { amountPaise: true, createdAt: true } }),
    prisma.payment.findMany({ where: { invoice: { propertyId: { in: ids } } }, orderBy: { createdAt: 'desc' }, take: 6, include: { invoice: { select: { period: true, tenant: { select: { name: true } } } } } }),
  ]);
  const beds: Record<string, number> = {};
  bedGroups.forEach((g) => (beds[g.status] = g._count));
  const totalBeds = Object.values(beds).reduce((a, b) => a + b, 0);
  const byMonth: Record<string, number> = {};
  for (let i = 5; i >= 0; i--) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); byMonth[periodOf(d)] = 0; }
  payments.forEach((p) => { const k = periodOf(p.createdAt); if (k in byMonth) byMonth[k] += p.amountPaise; });
  const now = new Date();
  res.json({ data: {
    role: u.role, properties: ids.length, totalBeds, occupiedBeds: beds.OCCUPIED || 0, availableBeds: beds.AVAILABLE || 0,
    occupancyPct: totalBeds ? Math.round(((beds.OCCUPIED || 0) / totalBeds) * 100) : 0, activeTenants,
    expectedPaise: invoicesThisMonth.reduce((s, i) => s + i.amountPaise, 0), collectedPaise: byMonth[period] || 0,
    outstandingPaise: openInvoices.reduce((s, i) => s + i.amountPaise - i.paidPaise, 0),
    overduePaise: openInvoices.filter((i) => i.dueDate < now).reduce((s, i) => s + i.amountPaise - i.paidPaise, 0),
    collections: Object.entries(byMonth).map(([month, paise]) => ({ month, paise })), recentPayments: recent,
  } });
}));

export default router;
