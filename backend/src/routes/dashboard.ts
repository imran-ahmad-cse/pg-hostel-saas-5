import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { asyncHandler, periodOf } from '../lib/http';
import { authenticate } from '../middleware/auth';
import { accessiblePropertyIds } from '../lib/scope';
import { summarize } from '../lib/deposit';
import { effectivePlan } from '../lib/plan';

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
    const [bills, dep, notices] = await Promise.all([
      prisma.electricityBill.findMany({ where: { tenantId: t.id, status: { in: ['UNPAID', 'PARTIAL'] } }, select: { amountPaise: true, paidPaise: true } }),
      prisma.depositTransaction.findMany({ where: { tenantId: t.id } }),
      prisma.complaint.count({ where: { tenantId: t.id, status: { in: ['OPEN', 'ASSIGNED', 'IN_PROGRESS'] } } }),
    ]);
    return res.json({ data: { role: u.role, electricityDuePaise: bills.reduce((s, b) => s + b.amountPaise - b.paidPaise, 0), depositHeldPaise: summarize(dep, t.depositPaise).balancePaise, openComplaints: notices, tenant: { name: t.name, status: t.status, rentPaise: t.rentPaise, depositPaise: t.depositPaise, joiningDate: t.joiningDate, property: t.property.name, room: t.bed?.room.number, bed: t.bed?.label }, outstandingPaise: open.reduce((s, i) => s + i.amountPaise - i.paidPaise, 0), nextDue: open[0] ? { period: open[0].period, dueDate: open[0].dueDate, balancePaise: open[0].amountPaise - open[0].paidPaise } : null, recentPayments } });
  }

  // OWNER / MANAGER: strictly limited to accessible properties
  const ids = await accessiblePropertyIds(u);
  const period = periodOf();
  const [y, mo] = period.split('-').map(Number);
  const monthRange = { gte: new Date(Date.UTC(y, mo - 1, 1)), lt: new Date(Date.UTC(y, mo, 1)) };
  const since = new Date(); since.setMonth(since.getMonth() - 5); since.setDate(1); since.setHours(0, 0, 0, 0);
  const [bedGroups, activeTenants, invoicesThisMonth, openInvoices, payments, recent, openBills, billPaid, expensesRows, deposits, openComplaints, newBookings] = await Promise.all([
    prisma.bed.groupBy({ by: ['status'], where: { room: { propertyId: { in: ids } } }, _count: true }),
    prisma.tenant.count({ where: { propertyId: { in: ids }, status: { in: ['ACTIVE', 'NOTICE_PERIOD'] } } }),
    prisma.invoice.findMany({ where: { propertyId: { in: ids }, period, status: { not: 'CANCELLED' } }, select: { amountPaise: true } }),
    prisma.invoice.findMany({ where: { propertyId: { in: ids }, status: { in: ['UNPAID', 'PARTIAL'] } }, select: { amountPaise: true, paidPaise: true, dueDate: true } }),
    prisma.payment.findMany({ where: { invoice: { propertyId: { in: ids } }, createdAt: { gte: since } }, select: { amountPaise: true, createdAt: true } }),
    prisma.payment.findMany({ where: { invoice: { propertyId: { in: ids } } }, orderBy: { createdAt: 'desc' }, take: 6, include: { invoice: { select: { period: true, tenant: { select: { name: true } } } } } }),
    prisma.electricityBill.findMany({ where: { propertyId: { in: ids }, status: { in: ['UNPAID', 'PARTIAL'] } }, select: { amountPaise: true, paidPaise: true } }),
    prisma.billPayment.aggregate({ where: { bill: { propertyId: { in: ids } }, createdAt: monthRange }, _sum: { amountPaise: true } }),
    prisma.expense.findMany({ where: { propertyId: { in: ids }, date: { gte: since } }, select: { amountPaise: true, date: true } }),
    prisma.tenant.findMany({ where: { propertyId: { in: ids }, status: { not: 'CHECKED_OUT' } }, include: { deposits: true } }),
    prisma.complaint.count({ where: { propertyId: { in: ids }, status: { in: ['OPEN', 'ASSIGNED', 'IN_PROGRESS'] } } }),
    prisma.booking.count({ where: { propertyId: { in: ids }, status: 'NEW' } }),
  ]);
  const beds: Record<string, number> = {};
  bedGroups.forEach((g) => (beds[g.status] = g._count));
  const totalBeds = Object.values(beds).reduce((a, b) => a + b, 0);
  const byMonth: Record<string, number> = {}; const expByMonth: Record<string, number> = {};
  for (let i = 5; i >= 0; i--) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); byMonth[periodOf(d)] = 0; expByMonth[periodOf(d)] = 0; }
  payments.forEach((p) => { const k = periodOf(p.createdAt); if (k in byMonth) byMonth[k] += p.amountPaise; });
  expensesRows.forEach((e) => { const k = periodOf(e.date); if (k in expByMonth) expByMonth[k] += e.amountPaise; });
  const now = new Date();
  const electricityCollected = billPaid._sum.amountPaise || 0;
  // Cash collected, receivables, deposit liabilities and income are kept separate. Deposits are a liability, never income.
  const cashIn = (byMonth[period] || 0) + electricityCollected;
  const plan = u.role === 'OWNER' ? await effectivePlan(u.id) : null;
  res.json({ data: {
    role: u.role, properties: ids.length, totalBeds, occupiedBeds: beds.OCCUPIED || 0, availableBeds: beds.AVAILABLE || 0, reservedBeds: beds.RESERVED || 0,
    occupancyPct: totalBeds ? Math.round(((beds.OCCUPIED || 0) / totalBeds) * 100) : 0, activeTenants,
    expectedPaise: invoicesThisMonth.reduce((s, i) => s + i.amountPaise, 0), collectedPaise: byMonth[period] || 0, electricityCollectedPaise: electricityCollected,
    outstandingPaise: openInvoices.reduce((s, i) => s + i.amountPaise - i.paidPaise, 0),
    electricityReceivablePaise: openBills.reduce((s, b) => s + b.amountPaise - b.paidPaise, 0),
    overduePaise: openInvoices.filter((i) => i.dueDate < now).reduce((s, i) => s + i.amountPaise - i.paidPaise, 0),
    depositLiabilityPaise: deposits.reduce((s, t) => s + summarize(t.deposits, t.depositPaise).balancePaise, 0),
    expensesPaise: expByMonth[period] || 0, netOperatingPaise: cashIn - (expByMonth[period] || 0),
    openComplaints, newBookings,
    collections: Object.entries(byMonth).map(([month, paise]) => ({ month, paise, expensePaise: expByMonth[month] })), recentPayments: recent,
    planWarning: plan && (plan.expired ? 'Your subscription has expired and the Free plan limits apply.' : plan.inGrace ? 'Your subscription has ended. You are in the grace period.' : null),
  } });
}));

export default router;
