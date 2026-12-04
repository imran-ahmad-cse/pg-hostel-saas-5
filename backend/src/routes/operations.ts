import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AppError, asyncHandler, audit, pageParams, parse, periodOf } from '../lib/http';
import { assertPerm, authenticate, requireRole, staffWith } from '../middleware/auth';
import crypto from 'crypto';
import { assertProperty, propertyFilter, tenantFor, inr } from '../lib/scope';
import { notifyPropertyOwner, notifyTenant } from '../lib/notify';
import { assertFeature } from '../lib/plan';

const staffOnly = requireRole('OWNER', 'MANAGER');
const mk = () => { const r = Router(); r.use(authenticate); return r; };
const newCode = () => crypto.randomBytes(8).toString('hex');
const label = (s: string) => s.replace(/_/g, ' ').toLowerCase();

// ---------------- Complaints ----------------
export const complaints = mk();
complaints.get('/', asyncHandler(async (req, res) => {
  const u = req.user!; const where: any = {};
  if (u.role === 'TENANT') where.tenantId = (await tenantFor(u)).id;
  else if (u.role === 'OWNER' || u.role === 'MANAGER') { assertPerm(u, 'complaints'); where.propertyId = await propertyFilter(u, req.query.propertyId); }
  else throw new AppError(403, 'Not allowed');
  if (req.query.status) where.status = String(req.query.status);
  const { page, pageSize, skip, take } = pageParams(req.query);
  const [data, total] = await Promise.all([
    prisma.complaint.findMany({ where, skip, take, orderBy: { createdAt: 'desc' }, include: { tenant: { select: { name: true, bed: { select: { label: true, room: { select: { number: true } } } } } }, assignee: { select: { id: true, name: true } } } }),
    prisma.complaint.count({ where }),
  ]);
  res.json({ data, meta: { page, pageSize, total } });
}));

complaints.post('/', requireRole('TENANT'), asyncHandler(async (req, res) => {
  const b = parse(z.object({ category: z.enum(['PLUMBING', 'ELECTRICITY', 'CLEANING', 'WIFI', 'FURNITURE', 'OTHER']), title: z.string().min(3).max(120), description: z.string().min(5).max(1500), priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('MEDIUM') }), req.body);
  const t = await tenantFor(req.user!);
  const c = await prisma.complaint.create({ data: { ...b, tenantId: t.id, propertyId: t.propertyId } });
  await notifyPropertyOwner(t.propertyId, 'New complaint', `${t.name}: ${b.title}`);
  res.status(201).json({ data: c });
}));

complaints.patch('/:id', staffWith('complaints'), asyncHandler(async (req, res) => {
  const b = parse(z.object({ status: z.enum(['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'REJECTED']).optional(), assigneeId: z.string().nullable().optional(), resolutionNotes: z.string().max(1000).optional(), priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional() }), req.body);
  const c = await prisma.complaint.findUnique({ where: { id: req.params.id } });
  if (!c) throw new AppError(404, 'Complaint not found');
  await assertProperty(req.user!, c.propertyId);
  const data: any = { ...b };
  if (b.assigneeId) {
    if (!(await prisma.staff.findFirst({ where: { id: b.assigneeId, propertyId: c.propertyId, status: 'ACTIVE' } }))) throw new AppError(400, 'Choose an active staff member from this property');
    if (!b.status && c.status === 'OPEN') data.status = 'ASSIGNED';
  }
  const next = data.status ?? c.status;
  if ((next === 'RESOLVED' || next === 'REJECTED') && !(b.resolutionNotes || c.resolutionNotes)) throw new AppError(400, 'Add a note explaining the resolution or rejection');
  const updated = await prisma.complaint.update({ where: { id: c.id }, data });
  await audit(prisma, req.user!.id, 'UPDATE_COMPLAINT', 'Complaint', c.id, b);
  if (next !== c.status) await notifyTenant(c.tenantId, 'Complaint updated', `"${c.title}" is now ${label(next)}.`);
  res.json({ data: updated });
}));

// ---------------- Visitors ----------------
export const visitors = mk();
visitors.get('/', asyncHandler(async (req, res) => {
  const u = req.user!; const where: any = {};
  if (u.role === 'TENANT') where.tenantId = (await tenantFor(u)).id; // never exposed to other tenants
  else if (u.role === 'OWNER' || u.role === 'MANAGER') { assertPerm(u, 'visitors'); where.propertyId = await propertyFilter(u, req.query.propertyId); }
  else throw new AppError(403, 'Not allowed');
  if (req.query.status) where.status = String(req.query.status);
  const { page, pageSize, skip, take } = pageParams(req.query);
  const [data, total] = await Promise.all([prisma.visitor.findMany({ where, skip, take, orderBy: { createdAt: 'desc' }, include: { tenant: { select: { name: true } } } }), prisma.visitor.count({ where })]);
  res.json({ data, meta: { page, pageSize, total } });
}));

const visitorBody = z.object({ name: z.string().min(2).max(100), phone: z.string().regex(/^[0-9+\- ]{10,15}$/, 'Enter a valid phone number'), purpose: z.string().min(2).max(200), tenantId: z.string().optional() });
visitors.post('/', asyncHandler(async (req, res) => {
  const u = req.user!; const b = parse(visitorBody, req.body);
  if (u.role === 'TENANT') {
    const t = await tenantFor(u);
    const v = await prisma.visitor.create({ data: { propertyId: t.propertyId, tenantId: t.id, name: b.name, phone: b.phone, purpose: b.purpose } });
    await notifyPropertyOwner(t.propertyId, 'Visitor request', `${t.name} expects ${b.name}.`);
    return res.status(201).json({ data: v });
  }
  if (u.role !== 'OWNER' && u.role !== 'MANAGER') throw new AppError(403, 'Not allowed');
  assertPerm(u, 'visitors');
  const t = b.tenantId ? await prisma.tenant.findUnique({ where: { id: b.tenantId } }) : null;
  if (!t) throw new AppError(400, 'Choose the tenant being visited');
  await assertProperty(u, t.propertyId);
  const v = await prisma.visitor.create({ data: { propertyId: t.propertyId, tenantId: t.id, name: b.name, phone: b.phone, purpose: b.purpose, status: 'APPROVED', qrCode: newCode() } });
  res.status(201).json({ data: v });
}));

visitors.post('/:id/action', staffWith('visitors'), asyncHandler(async (req, res) => {
  const { action } = parse(z.object({ action: z.enum(['APPROVE', 'REJECT', 'CHECK_IN', 'CHECK_OUT']) }), req.body);
  const v = await prisma.visitor.findUnique({ where: { id: req.params.id } });
  if (!v) throw new AppError(404, 'Visitor not found');
  await assertProperty(req.user!, v.propertyId);
  const allowed: Record<string, [string, any]> = {
    APPROVE: ['PENDING', { status: 'APPROVED', qrCode: newCode() }], REJECT: ['PENDING', { status: 'REJECTED' }],
    CHECK_IN: ['APPROVED', { status: 'CHECKED_IN', entryAt: new Date() }], CHECK_OUT: ['CHECKED_IN', { status: 'CHECKED_OUT', exitAt: new Date() }],
  };
  const [from, patch] = allowed[action];
  if (v.status !== from) throw new AppError(409, `This visitor is ${label(v.status)}, so you cannot ${label(action)} them`);
  const updated = await prisma.visitor.update({ where: { id: v.id }, data: patch });
  if (action === 'APPROVE' || action === 'REJECT') await notifyTenant(v.tenantId, 'Visitor request', `Your visitor ${v.name} was ${patch.status.toLowerCase()}.`);
  res.json({ data: updated });
}));

// ---------------- Leave ----------------
export const leave = mk();
leave.get('/', asyncHandler(async (req, res) => {
  const u = req.user!; const where: any = {};
  if (u.role === 'TENANT') where.tenantId = (await tenantFor(u)).id;
  else if (u.role === 'OWNER' || u.role === 'MANAGER') { assertPerm(u, 'leave'); where.propertyId = await propertyFilter(u, req.query.propertyId); }
  else throw new AppError(403, 'Not allowed');
  if (req.query.status) where.status = String(req.query.status);
  const data = await prisma.leaveRequest.findMany({ where, orderBy: { createdAt: 'desc' }, take: 100, include: { tenant: { select: { name: true } } } });
  res.json({ data });
}));
leave.post('/', requireRole('TENANT'), asyncHandler(async (req, res) => {
  const b = parse(z.object({ fromDate: z.coerce.date(), toDate: z.coerce.date(), reason: z.string().min(3).max(300), emergencyContact: z.string().regex(/^[0-9+\- ]{10,15}$/, 'Enter a valid phone number') }), req.body);
  if (b.toDate < b.fromDate) throw new AppError(400, 'The end date must be on or after the start date');
  const t = await tenantFor(req.user!);
  const l = await prisma.leaveRequest.create({ data: { ...b, tenantId: t.id, propertyId: t.propertyId } });
  await notifyPropertyOwner(t.propertyId, 'Leave request', `${t.name} requested leave.`);
  res.status(201).json({ data: l });
}));
leave.post('/:id/decision', staffWith('leave'), asyncHandler(async (req, res) => {
  const b = parse(z.object({ status: z.enum(['APPROVED', 'REJECTED']), remarks: z.string().max(300).optional() }), req.body);
  const l = await prisma.leaveRequest.findUnique({ where: { id: req.params.id } });
  if (!l) throw new AppError(404, 'Leave request not found');
  await assertProperty(req.user!, l.propertyId);
  if (l.status !== 'PENDING') throw new AppError(409, 'This request has already been decided');
  const u = await prisma.leaveRequest.update({ where: { id: l.id }, data: b });
  await notifyTenant(l.tenantId, 'Leave request', `Your leave request was ${b.status.toLowerCase()}.`);
  res.json({ data: u });
}));

// ---------------- Food / mess (plan feature: food) ----------------
export const food = mk();
async function foodScope(req: any, requested?: unknown) {
  const u = req.user;
  let propertyId: string;
  if (u.role === 'TENANT') propertyId = (await tenantFor(u)).propertyId;
  else if (u.role === 'OWNER' || u.role === 'MANAGER') { assertPerm(u, 'food'); propertyId = String(requested || ''); await assertProperty(u, propertyId); }
  else throw new AppError(403, 'Not allowed');
  const p = await prisma.property.findUnique({ where: { id: propertyId }, select: { ownerId: true } });
  await assertFeature(p!.ownerId, 'food'); // enabled per owner plan
  return propertyId;
}
food.get('/menu', asyncHandler(async (req, res) => {
  const propertyId = await foodScope(req, req.query.propertyId);
  res.json({ data: await prisma.foodMenu.findMany({ where: { propertyId }, orderBy: [{ dayOfWeek: 'asc' }, { meal: 'asc' }] }) });
}));
food.put('/menu', staffWith('food'), asyncHandler(async (req, res) => {
  const b = parse(z.object({ propertyId: z.string(), dayOfWeek: z.number().int().min(0).max(6), meal: z.enum(['BREAKFAST', 'LUNCH', 'DINNER']), items: z.string().min(2).max(300), veg: z.boolean() }), req.body);
  await foodScope(req, b.propertyId);
  const row = await prisma.foodMenu.upsert({ where: { propertyId_dayOfWeek_meal: { propertyId: b.propertyId, dayOfWeek: b.dayOfWeek, meal: b.meal } }, update: { items: b.items, veg: b.veg }, create: b });
  res.json({ data: row });
}));
food.get('/bookings', asyncHandler(async (req, res) => {
  const u = req.user!; const from = new Date().toISOString().slice(0, 10);
  if (u.role === 'TENANT') {
    const t = await tenantFor(u); await foodScope(req);
    return res.json({ data: await prisma.mealBooking.findMany({ where: { tenantId: t.id, date: { gte: from }, status: 'BOOKED' }, orderBy: { date: 'asc' } }) });
  }
  const propertyId = await foodScope(req, req.query.propertyId);
  const date = String(req.query.date || from);
  const rows = await prisma.mealBooking.groupBy({ by: ['meal'], where: { propertyId, date, status: 'BOOKED' }, _count: true });
  res.json({ data: rows.map((r) => ({ meal: r.meal, count: r._count })), date });
}));
food.post('/bookings', requireRole('TENANT'), asyncHandler(async (req, res) => {
  const b = parse(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), meal: z.enum(['BREAKFAST', 'LUNCH', 'DINNER']) }), req.body);
  const t = await tenantFor(req.user!); const propertyId = await foodScope(req);
  const today = new Date().toISOString().slice(0, 10); const max = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
  if (b.date < today || b.date > max) throw new AppError(400, 'You can book meals from today up to 14 days ahead');
  const dow = new Date(b.date + 'T00:00:00Z').getUTCDay();
  if (!(await prisma.foodMenu.findUnique({ where: { propertyId_dayOfWeek_meal: { propertyId, dayOfWeek: dow, meal: b.meal } } }))) throw new AppError(400, 'No menu is set for that meal');
  const row = await prisma.mealBooking.upsert({ where: { tenantId_date_meal: { tenantId: t.id, date: b.date, meal: b.meal } }, update: { status: 'BOOKED' }, create: { tenantId: t.id, propertyId, date: b.date, meal: b.meal } });
  res.status(201).json({ data: row });
}));
food.delete('/bookings/:id', requireRole('TENANT'), asyncHandler(async (req, res) => {
  const t = await tenantFor(req.user!);
  const r = await prisma.mealBooking.findFirst({ where: { id: req.params.id, tenantId: t.id } });
  if (!r) throw new AppError(404, 'Booking not found');
  await prisma.mealBooking.update({ where: { id: r.id }, data: { status: 'CANCELLED' } });
  res.json({ data: { id: r.id, status: 'CANCELLED' } });
}));

// ---------------- Staff ----------------
export const staff = mk();
staff.use(...staffWith('staff'));
staff.get('/', asyncHandler(async (req, res) => {
  res.json({ data: await prisma.staff.findMany({ where: { propertyId: (await propertyFilter(req.user!, req.query.propertyId)) as any }, orderBy: { createdAt: 'desc' }, include: { property: { select: { name: true } } } }) });
}));
staff.post('/', asyncHandler(async (req, res) => {
  const b = parse(z.object({ propertyId: z.string(), name: z.string().min(2).max(100), phone: z.string().regex(/^[0-9+\- ]{10,15}$/).optional().or(z.literal('')), role: z.string().min(2).max(50), salaryPaise: z.number().int().min(0), joiningDate: z.coerce.date() }), req.body);
  await assertProperty(req.user!, b.propertyId);
  const s = await prisma.staff.create({ data: { ...b, phone: b.phone || null } });
  await audit(prisma, req.user!.id, 'CREATE_STAFF', 'Staff', s.id);
  res.status(201).json({ data: s });
}));
staff.patch('/:id', asyncHandler(async (req, res) => {
  const b = parse(z.object({ status: z.enum(['ACTIVE', 'INACTIVE']).optional(), salaryPaise: z.number().int().min(0).optional() }), req.body);
  const s = await prisma.staff.findUnique({ where: { id: req.params.id } });
  if (!s) throw new AppError(404, 'Staff member not found');
  await assertProperty(req.user!, s.propertyId);
  res.json({ data: await prisma.staff.update({ where: { id: s.id }, data: b }) });
}));
staff.post('/:id/pay-salary', asyncHandler(async (req, res) => {
  const b = parse(z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), method: z.enum(['CASH', 'UPI', 'BANK_TRANSFER']) }), req.body);
  const s = await prisma.staff.findUnique({ where: { id: req.params.id } });
  if (!s) throw new AppError(404, 'Staff member not found');
  await assertProperty(req.user!, s.propertyId);
  if (s.status !== 'ACTIVE') throw new AppError(409, 'This staff member is inactive');
  const key = `Salary ${s.name} [${s.id}] ${b.month}`;
  if (await prisma.expense.findFirst({ where: { propertyId: s.propertyId, category: 'SALARY', note: key } })) throw new AppError(409, `Salary for ${b.month} is already recorded`);
  const e = await prisma.expense.create({ data: { propertyId: s.propertyId, category: 'SALARY', amountPaise: s.salaryPaise, date: new Date(`${b.month}-01T00:00:00Z`), method: b.method, note: key, createdById: req.user!.id } });
  res.status(201).json({ data: e });
}));

// ---------------- Expenses ----------------
export const expenses = mk();
expenses.use(...staffWith('expenses'));
const CATS = ['ELECTRICITY', 'WATER', 'INTERNET', 'REPAIRS', 'CLEANING', 'FOOD', 'SALARY', 'RENT', 'OTHER'] as const;
expenses.get('/', asyncHandler(async (req, res) => {
  const month = String(req.query.month || periodOf());
  const [y, m] = month.split('-').map(Number);
  const where = { propertyId: (await propertyFilter(req.user!, req.query.propertyId)) as any, date: { gte: new Date(Date.UTC(y, m - 1, 1)), lt: new Date(Date.UTC(y, m, 1)) } };
  const rows = await prisma.expense.findMany({ where, orderBy: { date: 'desc' }, include: { property: { select: { name: true } } } });
  const byCategory: Record<string, number> = {};
  rows.forEach((r) => (byCategory[r.category] = (byCategory[r.category] || 0) + r.amountPaise));
  res.json({ data: rows, summary: { totalPaise: rows.reduce((s, r) => s + r.amountPaise, 0), byCategory } });
}));
expenses.post('/', asyncHandler(async (req, res) => {
  const b = parse(z.object({ propertyId: z.string(), category: z.enum(CATS), amountPaise: z.number().int().min(100), date: z.coerce.date(), method: z.enum(['CASH', 'UPI', 'BANK_TRANSFER']), note: z.string().max(200).optional() }), req.body);
  await assertProperty(req.user!, b.propertyId);
  const e = await prisma.expense.create({ data: { ...b, createdById: req.user!.id } });
  await audit(prisma, req.user!.id, 'CREATE_EXPENSE', 'Expense', e.id, { amount: inr(b.amountPaise) });
  res.status(201).json({ data: e });
}));

// ---------------- Edit / delete: complaints (tenant, while open) ----------------
complaints.put('/:id/mine', requireRole('TENANT'), asyncHandler(async (req, res) => {
  const b = parse(z.object({ category: z.enum(['PLUMBING', 'ELECTRICITY', 'CLEANING', 'WIFI', 'FURNITURE', 'OTHER']), title: z.string().min(3).max(120), description: z.string().min(5).max(1500), priority: z.enum(['LOW', 'MEDIUM', 'HIGH']) }), req.body);
  const t = await tenantFor(req.user!);
  const c = await prisma.complaint.findFirst({ where: { id: req.params.id, tenantId: t.id } });
  if (!c) throw new AppError(404, 'Complaint not found');
  if (c.status !== 'OPEN') throw new AppError(409, 'Only open complaints can be edited');
  res.json({ data: await prisma.complaint.update({ where: { id: c.id }, data: b }) });
}));
complaints.delete('/:id', requireRole('TENANT'), asyncHandler(async (req, res) => {
  const t = await tenantFor(req.user!);
  const c = await prisma.complaint.findFirst({ where: { id: req.params.id, tenantId: t.id } });
  if (!c) throw new AppError(404, 'Complaint not found');
  if (c.status !== 'OPEN') throw new AppError(409, 'Only open complaints can be withdrawn');
  await prisma.attachment.deleteMany({ where: { kind: 'COMPLAINT', entityId: c.id } });
  await prisma.complaint.delete({ where: { id: c.id } });
  res.json({ data: { id: c.id } });
}));

// ---------------- Visitors: QR scan and cancel ----------------
visitors.post('/scan', staffWith('visitors'), asyncHandler(async (req, res) => {
  const { code } = parse(z.object({ code: z.string().min(6).max(64) }), req.body);
  const v = await prisma.visitor.findUnique({ where: { qrCode: code.trim() }, include: { tenant: { select: { name: true } } } });
  if (!v) throw new AppError(404, 'This code is not valid');
  await assertProperty(req.user!, v.propertyId); // a code from another property looks the same as an unknown code
  if (v.status === 'APPROVED') {
    const u = await prisma.visitor.update({ where: { id: v.id }, data: { status: 'CHECKED_IN', entryAt: new Date() } });
    return res.json({ data: { ...u, tenant: v.tenant }, action: 'CHECKED_IN' });
  }
  if (v.status === 'CHECKED_IN') {
    const u = await prisma.visitor.update({ where: { id: v.id }, data: { status: 'CHECKED_OUT', exitAt: new Date() } });
    return res.json({ data: { ...u, tenant: v.tenant }, action: 'CHECKED_OUT' });
  }
  throw new AppError(409, `This pass is ${label(v.status)} and cannot be used`);
}));
visitors.delete('/:id', asyncHandler(async (req, res) => {
  const u = req.user!;
  const v = await prisma.visitor.findUnique({ where: { id: req.params.id } });
  if (!v) throw new AppError(404, 'Visitor not found');
  if (u.role === 'TENANT') { const t = await tenantFor(u); if (v.tenantId !== t.id) throw new AppError(404, 'Visitor not found'); if (!['PENDING', 'APPROVED'].includes(v.status)) throw new AppError(409, 'This visit can no longer be cancelled'); }
  else if (u.role === 'OWNER' || u.role === 'MANAGER') { assertPerm(u, 'visitors'); await assertProperty(u, v.propertyId); if (v.status === 'CHECKED_IN') throw new AppError(409, 'The visitor is inside. Check them out first.'); }
  else throw new AppError(403, 'Not allowed');
  await prisma.visitor.delete({ where: { id: v.id } });
  res.json({ data: { id: v.id } });
}));

// ---------------- Leave: cancel ----------------
leave.delete('/:id', requireRole('TENANT'), asyncHandler(async (req, res) => {
  const t = await tenantFor(req.user!);
  const l = await prisma.leaveRequest.findFirst({ where: { id: req.params.id, tenantId: t.id } });
  if (!l) throw new AppError(404, 'Leave request not found');
  if (l.status !== 'PENDING') throw new AppError(409, 'Only pending requests can be cancelled');
  await prisma.leaveRequest.delete({ where: { id: l.id } });
  res.json({ data: { id: l.id } });
}));

// ---------------- Food: delete menu cell, feedback ----------------
food.delete('/menu', staffWith('food'), asyncHandler(async (req, res) => {
  const b = parse(z.object({ propertyId: z.string(), dayOfWeek: z.number().int().min(0).max(6), meal: z.enum(['BREAKFAST', 'LUNCH', 'DINNER']) }), req.body);
  await foodScope(req, b.propertyId);
  await prisma.foodMenu.deleteMany({ where: { propertyId: b.propertyId, dayOfWeek: b.dayOfWeek, meal: b.meal } });
  res.json({ data: { ok: true } });
}));

// Tenants can rate only meals they booked, and only once the day has started.
food.post('/feedback', requireRole('TENANT'), asyncHandler(async (req, res) => {
  const b = parse(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), meal: z.enum(['BREAKFAST', 'LUNCH', 'DINNER']), rating: z.number().int().min(1).max(5), comment: z.string().max(300).optional() }), req.body);
  const t = await tenantFor(req.user!); const propertyId = await foodScope(req);
  if (b.date > new Date().toISOString().slice(0, 10)) throw new AppError(400, 'You can rate a meal on or after its day');
  if (!(await prisma.mealBooking.findFirst({ where: { tenantId: t.id, date: b.date, meal: b.meal, status: 'BOOKED' } }))) throw new AppError(400, 'You can only rate meals you booked');
  const row = await prisma.mealFeedback.upsert({ where: { tenantId_date_meal: { tenantId: t.id, date: b.date, meal: b.meal } }, update: { rating: b.rating, comment: b.comment || null }, create: { tenantId: t.id, propertyId, date: b.date, meal: b.meal, rating: b.rating, comment: b.comment || null } });
  res.status(201).json({ data: row });
}));
food.get('/feedback', asyncHandler(async (req, res) => {
  const u = req.user!;
  if (u.role === 'TENANT') {
    const t = await tenantFor(u); await foodScope(req);
    return res.json({ data: await prisma.mealFeedback.findMany({ where: { tenantId: t.id }, orderBy: { date: 'desc' }, take: 30 }) });
  }
  const propertyId = await foodScope(req, req.query.propertyId);
  const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const rows = await prisma.mealFeedback.findMany({ where: { propertyId, date: { gte: since } }, orderBy: { createdAt: 'desc' }, include: { tenant: { select: { name: true } } } });
  const byMeal: Record<string, { sum: number; n: number }> = {};
  rows.forEach((r) => { const m = (byMeal[r.meal] ||= { sum: 0, n: 0 }); m.sum += r.rating; m.n++; });
  res.json({ data: { summary: Object.entries(byMeal).map(([meal, v]) => ({ meal, average: Math.round((v.sum / v.n) * 10) / 10, count: v.n })), recent: rows.slice(0, 20).map((r) => ({ id: r.id, date: r.date, meal: r.meal, rating: r.rating, comment: r.comment, tenant: r.tenant.name })) } });
}));

// ---------------- Staff: full edit, delete, attendance ----------------
staff.put('/:id', asyncHandler(async (req, res) => {
  const b = parse(z.object({ name: z.string().min(2).max(100), phone: z.string().regex(/^[0-9+\- ]{10,15}$/).optional().or(z.literal('')), role: z.string().min(2).max(50), salaryPaise: z.number().int().min(0), joiningDate: z.coerce.date() }), req.body);
  const s = await prisma.staff.findUnique({ where: { id: req.params.id } });
  if (!s) throw new AppError(404, 'Staff member not found');
  await assertProperty(req.user!, s.propertyId);
  const u = await prisma.staff.update({ where: { id: s.id }, data: { ...b, phone: b.phone || null } });
  await audit(prisma, req.user!.id, 'UPDATE_STAFF', 'Staff', s.id);
  res.json({ data: u });
}));
staff.delete('/:id', asyncHandler(async (req, res) => {
  const s = await prisma.staff.findUnique({ where: { id: req.params.id }, include: { _count: { select: { complaints: true } } } });
  if (!s) throw new AppError(404, 'Staff member not found');
  await assertProperty(req.user!, s.propertyId);
  if (s._count.complaints > 0) throw new AppError(409, 'This person has been assigned complaints. Deactivate them instead of deleting.');
  await prisma.staff.delete({ where: { id: s.id } }); // attendance rows cascade
  await audit(prisma, req.user!.id, 'DELETE_STAFF', 'Staff', s.id);
  res.json({ data: { id: s.id } });
}));
const ATT = ['PRESENT', 'ABSENT', 'HALF_DAY', 'LEAVE'] as const;
staff.get('/attendance', asyncHandler(async (req, res) => {
  const date = String(req.query.date || new Date().toISOString().slice(0, 10));
  const members = await prisma.staff.findMany({ where: { propertyId: (await propertyFilter(req.user!, req.query.propertyId)) as any, status: 'ACTIVE' }, orderBy: { name: 'asc' }, include: { attendance: { where: { date } } } });
  res.json({ data: members.map((m) => ({ id: m.id, name: m.name, role: m.role, status: m.attendance[0]?.status ?? null, note: m.attendance[0]?.note ?? null })), date });
}));
staff.get('/attendance/summary', asyncHandler(async (req, res) => {
  const month = String(req.query.month || periodOf());
  const members = await prisma.staff.findMany({ where: { propertyId: (await propertyFilter(req.user!, req.query.propertyId)) as any }, orderBy: { name: 'asc' }, include: { attendance: { where: { date: { startsWith: month } } } } });
  res.json({ data: members.map((m) => ({ id: m.id, name: m.name, role: m.role, present: m.attendance.filter((a) => a.status === 'PRESENT').length, halfDay: m.attendance.filter((a) => a.status === 'HALF_DAY').length, absent: m.attendance.filter((a) => a.status === 'ABSENT').length, leave: m.attendance.filter((a) => a.status === 'LEAVE').length })) });
}));
staff.put('/:id/attendance', asyncHandler(async (req, res) => {
  const b = parse(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), status: z.enum(ATT), note: z.string().max(200).optional() }), req.body);
  const s = await prisma.staff.findUnique({ where: { id: req.params.id } });
  if (!s) throw new AppError(404, 'Staff member not found');
  await assertProperty(req.user!, s.propertyId);
  if (b.date > new Date().toISOString().slice(0, 10)) throw new AppError(400, 'Attendance cannot be marked for a future date');
  const row = await prisma.staffAttendance.upsert({ where: { staffId_date: { staffId: s.id, date: b.date } }, update: { status: b.status, note: b.note || null }, create: { staffId: s.id, date: b.date, status: b.status, note: b.note || null } });
  res.json({ data: row });
}));

// ---------------- Expenses: edit, delete (audited) ----------------
expenses.put('/:id', asyncHandler(async (req, res) => {
  const b = parse(z.object({ category: z.enum(CATS), amountPaise: z.number().int().min(100), date: z.coerce.date(), method: z.enum(['CASH', 'UPI', 'BANK_TRANSFER']), note: z.string().max(200).optional() }), req.body);
  const e = await prisma.expense.findUnique({ where: { id: req.params.id } });
  if (!e) throw new AppError(404, 'Expense not found');
  await assertProperty(req.user!, e.propertyId);
  if (e.category === 'SALARY' && e.note?.startsWith('Salary ')) throw new AppError(409, 'Salary entries are created from the Staff page and cannot be edited here');
  const u = await prisma.expense.update({ where: { id: e.id }, data: { ...b, note: b.note || null } });
  await audit(prisma, req.user!.id, 'UPDATE_EXPENSE', 'Expense', e.id, { before: { category: e.category, amountPaise: e.amountPaise, date: e.date }, after: b });
  res.json({ data: u });
}));
expenses.delete('/:id', asyncHandler(async (req, res) => {
  const e = await prisma.expense.findUnique({ where: { id: req.params.id } });
  if (!e) throw new AppError(404, 'Expense not found');
  await assertProperty(req.user!, e.propertyId);
  await prisma.attachment.deleteMany({ where: { kind: 'EXPENSE', entityId: e.id } });
  await prisma.expense.delete({ where: { id: e.id } });
  await audit(prisma, req.user!.id, 'DELETE_EXPENSE', 'Expense', e.id, { category: e.category, amountPaise: e.amountPaise });
  res.json({ data: { id: e.id } });
}));
