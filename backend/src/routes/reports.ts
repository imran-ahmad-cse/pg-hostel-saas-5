import { Router } from 'express';
import ExcelJS from 'exceljs';
import { prisma } from '../lib/prisma';
import { AppError, asyncHandler, periodOf } from '../lib/http';
import { authenticate, staffWith } from '../middleware/auth';
import { propertyFilter } from '../lib/scope';
import { assertFeature } from '../lib/plan';
import { summarize } from '../lib/deposit';

const router = Router();
router.use(authenticate, ...staffWith('reports'));
const rup = (p: number) => Math.round(p) / 100;
const day = (x: Date) => x.toISOString().slice(0, 10);

export const TYPES = ['rent', 'payments', 'electricity', 'tenants', 'expenses', 'deposits'] as const;

async function build(type: string, propertyId: any, period: string) {
  const [y, m] = period.split('-').map(Number);
  const range = { gte: new Date(Date.UTC(y, m - 1, 1)), lt: new Date(Date.UTC(y, m, 1)) };
  if (type === 'rent') {
    const rows = await prisma.invoice.findMany({ where: { propertyId, period }, include: { tenant: { select: { name: true } }, property: { select: { name: true } } }, orderBy: { createdAt: 'asc' } });
    return rows.map((i) => ({ Kind: i.kind, Invoice: i.number, Period: i.period, Tenant: i.tenant.name, Property: i.property.name, Due: day(i.dueDate), Amount: rup(i.amountPaise), Paid: rup(i.paidPaise), Balance: rup(i.amountPaise - i.paidPaise), Status: i.status }));
  }
  if (type === 'payments') {
    const rows = await prisma.payment.findMany({ where: { createdAt: range, invoice: { propertyId } }, include: { invoice: { select: { number: true, tenant: { select: { name: true } } } } }, orderBy: { createdAt: 'asc' } });
    return rows.map((p) => ({ Date: day(p.createdAt), Tenant: p.invoice.tenant.name, Invoice: p.invoice.number, Amount: rup(p.amountPaise), Method: p.method, Reference: p.reference || '' }));
  }
  if (type === 'electricity') {
    const rows = await prisma.electricityBill.findMany({ where: { propertyId, period }, include: { tenant: { select: { name: true } }, reading: { select: { units: true, ratePaise: true } } }, orderBy: { createdAt: 'asc' } });
    return rows.map((b) => ({ Bill: b.number, Period: b.period, Tenant: b.tenant.name, Units: b.reading.units, 'Rate (Rs/unit)': rup(b.reading.ratePaise), Amount: rup(b.amountPaise), Paid: rup(b.paidPaise), Balance: rup(b.amountPaise - b.paidPaise), Status: b.status }));
  }
  if (type === 'tenants') {
    const rows = await prisma.tenant.findMany({ where: { propertyId }, include: { property: { select: { name: true } }, bed: { select: { label: true, room: { select: { number: true } } } } }, orderBy: { createdAt: 'asc' } });
    return rows.map((t) => ({ Name: t.name, Phone: t.phone, Email: t.email || '', Property: t.property.name, Room: t.bed?.room.number || '', Bed: t.bed?.label || '', Joined: day(t.joiningDate), Rent: rup(t.rentPaise), Status: t.status }));
  }
  if (type === 'expenses') {
    const rows = await prisma.expense.findMany({ where: { propertyId, date: range }, include: { property: { select: { name: true } } }, orderBy: { date: 'asc' } });
    return rows.map((e) => ({ Date: day(e.date), Property: e.property.name, Category: e.category, Amount: rup(e.amountPaise), Method: e.method, Note: e.note || '' }));
  }
  if (type === 'deposits') {
    const rows = await prisma.tenant.findMany({ where: { propertyId }, include: { deposits: true, property: { select: { name: true } } } });
    return rows.map((t) => { const s = summarize(t.deposits, t.depositPaise); return { Tenant: t.name, Property: t.property.name, Status: t.status, Agreed: rup(s.agreedPaise), Collected: rup(s.collectedPaise), Deductions: rup(s.deductionsPaise), Refunded: rup(s.refundedPaise), 'Held now': rup(s.balancePaise) }; });
  }
  throw new AppError(404, 'Unknown report');
}

// Spreadsheet formula injection guard: cells that start with = + - @ are prefixed with an apostrophe.
export const csvCell = (v: unknown) => {
  let s = String(v ?? '');
  if (/^[=+\-@]/.test(s) && typeof v !== 'number') s = "'" + s;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

router.get('/:type', asyncHandler(async (req, res) => {
  const format = String(req.query.format || 'json');
  if (!['json', 'csv', 'xlsx'].includes(format)) throw new AppError(400, 'Format must be json, csv or xlsx');
  await assertFeature(req.user!.ownerId, 'exports');
  const period = String(req.query.period || periodOf());
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new AppError(400, 'Period must look like 2026-12');
  const rows = await build(req.params.type, await propertyFilter(req.user!, req.query.propertyId), period);
  const name = `${req.params.type}-${period}`;
  if (format === 'json') return res.json({ data: rows });
  const cols = rows.length ? Object.keys(rows[0]) : ['No data'];
  if (format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${name}.csv"`);
    return res.send('\uFEFF' + [cols.join(','), ...rows.map((r: any) => cols.map((c) => csvCell(r[c])).join(','))].join('\n'));
  }
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(req.params.type);
  ws.columns = cols.map((c) => ({ header: c, key: c, width: Math.max(14, c.length + 4) }));
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDC2626' } };
  rows.forEach((r: any) => ws.addRow(r));
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${name}.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
}));

export default router;
