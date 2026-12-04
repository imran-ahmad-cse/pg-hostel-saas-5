import { Router, Response } from 'express';
import PDFDocument from 'pdfkit';
import { prisma } from '../lib/prisma';
import { AppError, asyncHandler } from '../lib/http';
import { authenticate, AuthUser } from '../middleware/auth';
import { assertProperty } from '../lib/scope';
import { assertPerm } from '../middleware/auth';

const router = Router();
router.use(authenticate);

// Tenants may open only their own documents; staff only those of their properties.
async function authorize(u: AuthUser, propertyId: string, tenantId: string, perm: 'rent' | 'electricity' = 'rent') {
  if (u.role === 'TENANT') {
    const t = await prisma.tenant.findUnique({ where: { userId: u.id } });
    if (!t || t.id !== tenantId) throw new AppError(404, 'Not found');
  } else if (u.role === 'OWNER' || u.role === 'MANAGER') { assertPerm(u, perm); await assertProperty(u, propertyId); }
  else throw new AppError(403, 'Not allowed');
}

// Built-in PDF fonts have no rupee glyph, so PDFs print "Rs.".
const rs = (p: number) => 'Rs. ' + (p / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const d = (x: Date) => x.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

function render(res: Response, filename: string, title: string, subtitle: string, rows: [string, string][], footer?: string[]) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  const doc = new PDFDocument({ size: 'A4', margin: 50 });
  doc.pipe(res);
  doc.rect(0, 0, 595, 70).fill('#DC2626');
  doc.fillColor('#fff').fontSize(20).font('Helvetica-Bold').text('PG Manager', 50, 26);
  doc.fillColor('#0f172a').fontSize(18).text(title, 50, 100);
  doc.fontSize(10).font('Helvetica').fillColor('#64748b').text(subtitle, 50, 124);
  let y = 160;
  rows.forEach(([k, v], i) => {
    if (i % 2 === 0) doc.rect(50, y - 5, 495, 24).fill('#f8fafc');
    doc.fillColor('#64748b').fontSize(10).font('Helvetica').text(k, 60, y, { width: 200 });
    doc.fillColor('#0f172a').font('Helvetica-Bold').text(v, 270, y, { width: 270 });
    y += 24;
  });
  if (footer?.length) { y += 10; doc.fillColor('#64748b').font('Helvetica').fontSize(9); footer.forEach((l) => { doc.text(l, 50, y); y += 14; }); }
  doc.fillColor('#94a3b8').fontSize(8).text('This is a computer-generated document.', 50, 780);
  doc.end();
}

router.get('/invoice/:id', asyncHandler(async (req, res) => {
  const i = await prisma.invoice.findUnique({ where: { id: req.params.id }, include: { tenant: { include: { bed: { include: { room: true } } } }, property: true, payments: { orderBy: { createdAt: 'asc' } }, adjustments: { orderBy: { createdAt: 'asc' } } } });
  if (!i) throw new AppError(404, 'Invoice not found');
  await authorize(req.user!, i.propertyId, i.tenantId);
  render(res, `${i.number}.pdf`, `${i.kind === 'MESS' ? 'Mess' : 'Rent'} invoice ${i.number}`, i.property.name, [
    ['Tenant', i.tenant.name], ['Room / bed', i.tenant.bed ? `${i.tenant.bed.room.number} / ${i.tenant.bed.label}` : '-'], ['Period', i.period],
    ['Due date', d(i.dueDate)], ['Amount', rs(i.amountPaise)], ['Paid', rs(i.paidPaise)], ['Balance', rs(i.amountPaise - i.paidPaise)], ['Status', i.status],
  ], [...i.adjustments.map((a) => `${a.type === 'LATE_FEE' ? 'Late fee' : 'Discount'}: ${rs(a.amountPaise)} (${a.reason})`), ...i.payments.map((p) => `Payment ${d(p.createdAt)}: ${rs(p.amountPaise)} via ${p.method}${p.reference ? ' (' + p.reference + ')' : ''}`)]);
}));

router.get('/receipt/:paymentId', asyncHandler(async (req, res) => {
  const p = await prisma.payment.findUnique({ where: { id: req.params.paymentId }, include: { invoice: { include: { tenant: true, property: true } } } });
  if (!p) throw new AppError(404, 'Payment not found');
  await authorize(req.user!, p.invoice.propertyId, p.invoice.tenantId);
  render(res, `receipt-${p.id.slice(-8)}.pdf`, 'Payment receipt', p.invoice.property.name, [
    ['Receipt no.', p.id.slice(-8).toUpperCase()], ['Date', d(p.createdAt)], ['Received from', p.invoice.tenant.name], ['Towards invoice', `${p.invoice.number} (${p.invoice.period})`],
    ['Amount', rs(p.amountPaise)], ['Method', p.method], ['Reference', p.reference || '-'],
  ]);
}));

router.get('/electricity/:billId', asyncHandler(async (req, res) => {
  const b = await prisma.electricityBill.findUnique({ where: { id: req.params.billId }, include: { tenant: true, property: true, reading: true, payments: true } });
  if (!b) throw new AppError(404, 'Bill not found');
  await authorize(req.user!, b.propertyId, b.tenantId, 'electricity');
  const r = b.reading;
  render(res, `${b.number}.pdf`, `Electricity bill ${b.number}`, b.property.name, [
    ['Tenant', b.tenant.name], ['Period', b.period], ['Previous reading', String(r.previousReading)], ['Current reading', String(r.currentReading)], ['Units used', String(r.units)],
    ['Rate per unit', rs(r.ratePaise)], ['Fixed charges', rs(r.fixedPaise)], ['Additional charges', rs(r.additionalPaise)], ['Room / meter total', rs(r.totalPaise)],
    ['Your share', rs(b.amountPaise)], ['Paid', rs(b.paidPaise)], ['Balance', rs(b.amountPaise - b.paidPaise)], ['Due date', d(b.dueDate)],
  ], ['Your share splits the meter total equally between tenants who share the meter.']);
}));

export default router;
