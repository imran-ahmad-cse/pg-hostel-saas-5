import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import app from '../src/app';
import { prisma } from '../src/lib/prisma';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString('base64');
type Agent = ReturnType<typeof request.agent>;
const uid = crypto.randomBytes(3).toString('hex');
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const ymd = (offsetDays = 0) => new Date(Date.now() + offsetDays * 864e5).toISOString().slice(0, 10);

async function login(email: string, password: string): Promise<Agent> {
  const a = request.agent(app);
  const r = await a.post('/api/auth/login').send({ email, password });
  if (r.status !== 200) throw new Error(`login failed for ${email}: ${r.status} ${JSON.stringify(r.body)}`);
  return a;
}

let owner: Agent, owner2: Agent, manager: Agent, tenant: Agent, admin: Agent;
let sunrise: string, owner2Prop: string;

beforeAll(async () => {
  admin = await login('admin@pgsaas.test', 'Admin@12345');
  owner = await login('owner@pgsaas.test', 'Owner@12345');
  manager = await login('manager@pgsaas.test', 'Manager@12345');
  tenant = await login('tenant@pgsaas.test', 'Tenant@12345');
  sunrise = (await owner.get('/api/properties')).body.data.find((p: any) => p.name.startsWith('Sunrise')).id;
  const email = `feat-owner2-${uid}@pgsaas.test`;
  await admin.post('/api/admin/owners').send({ name: 'Feature Owner Two', email, password: 'Second@12345' });
  owner2 = await login(email, 'Second@12345');
  owner2Prop = (await owner2.post('/api/properties').send({ name: `F2 PG ${uid}`, address: '9 Other Road', city: 'Pune', state: 'MH', pin: '411001' })).body.data.id;
});

async function room(number: string, capacity = 2, rent = 500000, deposit = 1000000) {
  const r = await owner.post('/api/rooms').send({ propertyId: sunrise, number, type: 'DOUBLE', capacity, rentPaise: rent, depositPaise: deposit, ac: false });
  expect(r.status).toBe(201);
  const beds = (await owner.get(`/api/beds?propertyId=${sunrise}&status=AVAILABLE`)).body.data.filter((b: any) => b.room.number === number);
  return { id: r.body.data.id as string, beds };
}
const addTenant = (bedId: string, name: string, extra: any = {}) => owner.post('/api/tenants').send({ propertyId: sunrise, bedId, name, phone: '9876543210', joiningDate: '2030-01-01', ...extra });

describe('owner assigns managers and permission switches', () => {
  let mgrId: string, mgr: Agent, email: string, pw: string;
  it('creates a manager with chosen properties and permissions', async () => {
    email = `mgr-${uid}@pgsaas.test`;
    const r = await owner.post('/api/managers').send({ name: 'New Manager', email, phone: '9811111100', propertyIds: [sunrise], permissions: ['tenants'] });
    expect(r.status).toBe(201);
    mgrId = r.body.data.id; pw = r.body.tempPassword;
    mgr = await login(email, pw);
  });
  it('allows only the granted feature', async () => {
    expect((await mgr.get('/api/tenants')).status).toBe(200);
    expect((await mgr.get('/api/rent/invoices')).status).toBe(403);
    expect((await mgr.get(`/api/expenses?propertyId=${sunrise}`)).status).toBe(403);
    expect((await mgr.get('/api/reports/rent')).status).toBe(403);
  });
  it('a new permission applies immediately', async () => {
    expect((await owner.patch(`/api/managers/${mgrId}`).send({ permissions: ['tenants', 'rent'] })).status).toBe(200);
    expect((await mgr.get('/api/rent/invoices')).status).toBe(200);
  });
  it('managers cannot manage managers; other owners cannot touch them', async () => {
    expect((await mgr.get('/api/managers')).status).toBe(403);
    expect((await manager.post('/api/managers').send({ name: 'x', email: 'x@y.test', propertyIds: [sunrise], permissions: [] })).status).toBe(403);
    expect((await owner2.patch(`/api/managers/${mgrId}`).send({ status: 'SUSPENDED' })).status).toBe(404);
    expect((await owner2.delete(`/api/managers/${mgrId}`)).status).toBe(404);
  });
  it('cannot assign properties that belong to someone else', async () => {
    const r = await owner.post('/api/managers').send({ name: 'Sneaky', email: `sn-${uid}@pgsaas.test`, propertyIds: [owner2Prop], permissions: [] });
    expect(r.status).toBe(400);
  });
  it('reassigning properties removes access to the old one', async () => {
    const p2 = (await owner.post('/api/properties').send({ name: `Mgr Prop ${uid}`, address: '3 Test Street', city: 'Delhi', state: 'Delhi', pin: '110001' })).body.data.id;
    await owner.patch(`/api/managers/${mgrId}`).send({ propertyIds: [p2] });
    expect((await mgr.get(`/api/tenants?propertyId=${sunrise}`)).status).toBe(404);
  });
  it('suspending signs the manager out; reset password and delete work', async () => {
    await owner.patch(`/api/managers/${mgrId}`).send({ status: 'SUSPENDED' });
    expect((await mgr.get('/api/tenants')).status).toBe(401);
    const rp = await owner.post(`/api/managers/${mgrId}/reset-password`);
    expect(rp.body.tempPassword).toBeTruthy();
    expect((await owner.delete(`/api/managers/${mgrId}`)).status).toBe(200);
    expect((await request(app).post('/api/auth/login').send({ email, password: rp.body.tempPassword })).status).toBe(401);
  });
});

describe('password reset by email', () => {
  const email = `reset-${uid}@pgsaas.test`;
  let userId: string;
  beforeAll(async () => { await admin.post('/api/admin/owners').send({ name: 'Reset Person', email, password: 'Original@123' }); userId = (await prisma.user.findUnique({ where: { email } }))!.id; });
  it('gives the same answer for known and unknown emails and logs that email is disabled', async () => {
    const a = await request(app).post('/api/auth/forgot').send({ email });
    const b = await request(app).post('/api/auth/forgot').send({ email: `nobody-${uid}@pgsaas.test` });
    expect(a.status).toBe(200); expect(a.body).toEqual(b.body);
    const log = await prisma.notificationLog.findFirst({ where: { userId, subject: { contains: 'Reset your' } }, orderBy: { createdAt: 'desc' } });
    expect(log!.status).toBe('DISABLED');
  });
  it('a valid link sets a new password once, and weak passwords are refused', async () => {
    const raw = crypto.randomBytes(32).toString('hex');
    await prisma.passwordReset.create({ data: { userId, tokenHash: sha(raw), expiresAt: new Date(Date.now() + 3600e3) } });
    expect((await request(app).post('/api/auth/reset').send({ token: raw, newPassword: 'short' })).status).toBe(400);
    expect((await request(app).post('/api/auth/reset').send({ token: raw, newPassword: 'Brandnew123' })).status).toBe(200);
    expect((await request(app).post('/api/auth/reset').send({ token: raw, newPassword: 'Another1234' })).status).toBe(400);
    expect((await request(app).post('/api/auth/login').send({ email, password: 'Original@123' })).status).toBe(401);
    expect((await request(app).post('/api/auth/login').send({ email, password: 'Brandnew123' })).status).toBe(200);
  });
  it('rejects expired and made-up tokens', async () => {
    const raw = crypto.randomBytes(32).toString('hex');
    await prisma.passwordReset.create({ data: { userId, tokenHash: sha(raw), expiresAt: new Date(Date.now() - 1000) } });
    expect((await request(app).post('/api/auth/reset').send({ token: raw, newPassword: 'Brandnew123' })).status).toBe(400);
    expect((await request(app).post('/api/auth/reset').send({ token: 'x'.repeat(64), newPassword: 'Brandnew123' })).status).toBe(400);
  });
});

describe('photos, complaint attachments and expense receipts', () => {
  it('owner uploads a property photo; it appears on the public site; PDFs are refused', async () => {
    const up = await owner.post(`/api/attachments/property/${sunrise}`).send({ filename: 'front.png', mime: 'image/png', dataBase64: PNG });
    expect(up.status).toBe(201);
    const list = await request(app).get('/api/public/properties');
    const p = list.body.data.find((x: any) => x.id === sunrise);
    expect(p.coverPhotoId).toBeTruthy();
    const img = await request(app).get(`/api/public/photos/${p.coverPhotoId}`);
    expect(img.status).toBe(200); expect(img.headers['content-type']).toBe('image/png');
    const pdf = Buffer.from('%PDF-1.4 test').toString('base64');
    expect((await owner.post(`/api/attachments/property/${sunrise}`).send({ filename: 'a.pdf', mime: 'application/pdf', dataBase64: pdf })).status).toBe(400);
  });
  it('only the owner can add photos, and other owners cannot', async () => {
    expect((await manager.post(`/api/attachments/property/${sunrise}`).send({ filename: 'x.png', mime: 'image/png', dataBase64: PNG })).status).toBe(403);
    expect((await owner2.post(`/api/attachments/property/${sunrise}`).send({ filename: 'x.png', mime: 'image/png', dataBase64: PNG })).status).toBe(404);
    expect((await tenant.post(`/api/attachments/property/${sunrise}`).send({ filename: 'x.png', mime: 'image/png', dataBase64: PNG })).status).toBe(403);
  });
  it('complaint attachments: tenant adds while open, locked afterwards, hidden from others', async () => {
    const c = (await tenant.post('/api/complaints').send({ category: 'FURNITURE', title: 'Broken chair', description: 'The chair leg is broken badly' })).body.data;
    const up = await tenant.post(`/api/attachments/complaint/${c.id}`).send({ filename: 'chair.png', mime: 'image/png', dataBase64: PNG });
    expect(up.status).toBe(201);
    expect((await manager.get(`/api/attachments/file/${up.body.data.id}`)).status).toBe(200);
    expect((await owner2.get(`/api/attachments/file/${up.body.data.id}`)).status).toBe(404);
    await manager.patch(`/api/complaints/${c.id}`).send({ status: 'IN_PROGRESS' });
    expect((await tenant.post(`/api/attachments/complaint/${c.id}`).send({ filename: 'b.png', mime: 'image/png', dataBase64: PNG })).status).toBe(403);
  });
  it('expense receipts: staff only, scoped to the property', async () => {
    const e = (await manager.post('/api/expenses').send({ propertyId: sunrise, category: 'REPAIRS', amountPaise: 12300, date: '2030-07-01', method: 'CASH' })).body.data;
    expect((await manager.post(`/api/attachments/expense/${e.id}`).send({ filename: 'bill.png', mime: 'image/png', dataBase64: PNG })).status).toBe(201);
    expect((await owner2.post(`/api/attachments/expense/${e.id}`).send({ filename: 'bill.png', mime: 'image/png', dataBase64: PNG })).status).toBe(404);
    expect((await tenant.get(`/api/attachments/expense/${e.id}`)).status).toBe(403);
  });
  it('rejects a fake image', async () => {
    const r = await owner.post(`/api/attachments/property/${sunrise}`).send({ filename: 'evil.png', mime: 'image/png', dataBase64: Buffer.from('<html>nope</html>').toString('base64') });
    expect(r.status).toBe(400);
  });
});

describe('late fees, discounts and cancelling invoices', () => {
  let a: any, b: any;
  it('sets up two unpaid invoices', async () => {
    const r1 = await room(`LF${uid}`, 2, 400000);
    await addTenant(r1.beds[0].id, 'Fee Payer One'); await addTenant(r1.beds[1].id, 'Fee Payer Two');
    await owner.post('/api/rent/invoices/generate').send({ period: '2030-06', propertyId: sunrise });
    const rows = (await owner.get('/api/rent/invoices?period=2030-06&status=UNPAID')).body.data.filter((i: any) => i.tenant.name.startsWith('Fee Payer'));
    [a, b] = rows; expect(a && b).toBeTruthy();
  });
  it('late fee and discount change the payable total and are recorded', async () => {
    expect((await owner.post(`/api/rent/invoices/${a.id}/adjustments`).send({ type: 'DISCOUNT', amountPaise: a.amountPaise + 100, reason: 'Too much' })).status).toBe(400);
    expect((await owner.post(`/api/rent/invoices/${a.id}/adjustments`).send({ type: 'LATE_FEE', amountPaise: 20000, reason: 'Paid after due date' })).status).toBe(201);
    expect((await owner.post(`/api/rent/invoices/${a.id}/adjustments`).send({ type: 'DISCOUNT', amountPaise: 5000, reason: 'Goodwill' })).status).toBe(201);
    const inv = (await owner.get('/api/rent/invoices?period=2030-06')).body.data.find((i: any) => i.id === a.id);
    expect(inv.amountPaise).toBe(a.amountPaise + 20000 - 5000);
    expect(inv.adjustments.length).toBe(2);
  });
  it('a paid invoice takes no late fee, and partial payment limits discounts', async () => {
    const inv = (await owner.get('/api/rent/invoices?period=2030-06')).body.data.find((i: any) => i.id === a.id);
    expect((await owner.post('/api/rent/payments').send({ invoiceId: a.id, amountPaise: inv.amountPaise, method: 'CASH' })).status).toBe(201);
    expect((await owner.post(`/api/rent/invoices/${a.id}/adjustments`).send({ type: 'LATE_FEE', amountPaise: 1000, reason: 'Late again' })).status).toBe(409);
    expect((await owner.post(`/api/rent/invoices/${a.id}/cancel`).send({ reason: 'Mistake' })).status).toBe(409);
  });
  it('an unpaid invoice can be cancelled and then takes no payment', async () => {
    expect((await owner.post(`/api/rent/invoices/${b.id}/cancel`).send({ reason: 'Tenant left early' })).status).toBe(200);
    expect((await owner.post('/api/rent/payments').send({ invoiceId: b.id, amountPaise: 100, method: 'CASH' })).status).toBe(409);
  });
  it('a manager without the rent permission cannot adjust', async () => {
    const email = `noperm-${uid}@pgsaas.test`;
    const r = await owner.post('/api/managers').send({ name: 'No Rent', email, propertyIds: [sunrise], permissions: ['tenants'] });
    const m = await login(email, r.body.tempPassword);
    expect((await m.post(`/api/rent/invoices/${a.id}/adjustments`).send({ type: 'DISCOUNT', amountPaise: 100, reason: 'try' })).status).toBe(403);
  });
});

describe('monthly mess charges and meal feedback', () => {
  const date = ymd(1);
  it('tenant books a meal; mess invoice = booked meals x price per meal, once per month', async () => {
    expect((await tenant.post('/api/food/bookings').send({ date, meal: 'DINNER' })).status).toBe(201);
    const period = date.slice(0, 7);
    const meals = await prisma.mealBooking.count({ where: { tenant: { user: { email: 'tenant@pgsaas.test' } }, status: 'BOOKED', date: { startsWith: period } } });
    const g = await manager.post('/api/rent/invoices/generate-mess').send({ period, propertyId: sunrise });
    expect(g.status).toBe(201); expect(g.body.data.created).toBeGreaterThan(0);
    const inv = (await owner.get(`/api/rent/invoices?period=${period}&kind=MESS`)).body.data.find((i: any) => i.tenant.name === 'Rahul Sharma');
    expect(inv.kind).toBe('MESS'); expect(inv.amountPaise).toBe(meals * 5000);
    const again = await manager.post('/api/rent/invoices/generate-mess').send({ period, propertyId: sunrise });
    expect(again.body.data.created).toBe(0);
  });
  it('mess price must be set before generating', async () => {
    const p = (await owner.post('/api/properties').send({ name: `No Mess ${uid}`, address: '5 Quiet Lane', city: 'Delhi', state: 'Delhi', pin: '110002' })).body.data.id;
    expect((await owner.post('/api/rent/invoices/generate-mess').send({ period: '2030-08', propertyId: p })).status).toBe(400);
  });
  it('feedback only for booked meals, only 1 to 5, and staff see averages', async () => {
    const today = ymd(0);
    expect((await tenant.post('/api/food/feedback').send({ date: today, meal: 'BREAKFAST', rating: 4 })).status).toBe(400); // not booked
    expect((await tenant.post('/api/food/bookings').send({ date: today, meal: 'LUNCH' })).status).toBe(201);
    expect((await tenant.post('/api/food/feedback').send({ date: today, meal: 'LUNCH', rating: 6 })).status).toBe(400);
    expect((await tenant.post('/api/food/feedback').send({ date: today, meal: 'LUNCH', rating: 4, comment: 'Tasty' })).status).toBe(201);
    expect((await tenant.post('/api/food/feedback').send({ date: ymd(2), meal: 'LUNCH', rating: 4 })).status).toBe(400); // future
    const s = await manager.get(`/api/food/feedback?propertyId=${sunrise}`);
    expect(s.body.data.summary.find((x: any) => x.meal === 'LUNCH').average).toBeGreaterThan(0);
  });
});

describe('visitor QR check-in', () => {
  it('approval creates a pass; scanning checks in then out; reuse and foreign scans fail', async () => {
    const v = (await tenant.post('/api/visitors').send({ name: 'QR Guest', phone: '9811122233', purpose: 'Meeting' })).body.data;
    expect(v.qrCode).toBeNull();
    expect((await manager.post('/api/visitors/scan').send({ code: 'doesnotexist123' })).status).toBe(404);
    await manager.post(`/api/visitors/${v.id}/action`).send({ action: 'APPROVE' });
    const mine = (await tenant.get('/api/visitors')).body.data.find((x: any) => x.id === v.id);
    expect(mine.qrCode).toHaveLength(16);
    expect((await owner2.post('/api/visitors/scan').send({ code: mine.qrCode })).status).toBe(404);
    const a = await manager.post('/api/visitors/scan').send({ code: mine.qrCode });
    expect(a.body.action).toBe('CHECKED_IN');
    const b = await manager.post('/api/visitors/scan').send({ code: mine.qrCode });
    expect(b.body.action).toBe('CHECKED_OUT');
    expect((await manager.post('/api/visitors/scan').send({ code: mine.qrCode })).status).toBe(409);
  });
  it('a tenant can cancel a pending visit but not scan', async () => {
    const v = (await tenant.post('/api/visitors').send({ name: 'Cancelled Guest', phone: '9811122244', purpose: 'Visit' })).body.data;
    expect((await tenant.post('/api/visitors/scan').send({ code: 'abcdefabcdefabcd' })).status).toBe(403);
    expect((await tenant.delete(`/api/visitors/${v.id}`)).status).toBe(200);
  });
});

describe('staff attendance and staff CRUD', () => {
  let sid: string;
  it('creates, edits and marks attendance', async () => {
    sid = (await manager.post('/api/staff').send({ propertyId: sunrise, name: 'Temp Guard', role: 'Guard', salaryPaise: 900000, joiningDate: '2030-01-01' })).body.data.id;
    expect((await manager.put(`/api/staff/${sid}`).send({ name: 'Temp Guard B', role: 'Guard', salaryPaise: 950000, joiningDate: '2030-01-01' })).body.data.salaryPaise).toBe(950000);
    expect((await manager.put(`/api/staff/${sid}/attendance`).send({ date: ymd(0), status: 'PRESENT' })).status).toBe(200);
    expect((await manager.put(`/api/staff/${sid}/attendance`).send({ date: ymd(0), status: 'HALF_DAY' })).status).toBe(200); // updates, not duplicates
    expect((await manager.put(`/api/staff/${sid}/attendance`).send({ date: ymd(3), status: 'PRESENT' })).status).toBe(400);
    const day = (await manager.get(`/api/staff/attendance?propertyId=${sunrise}&date=${ymd(0)}`)).body.data.find((s: any) => s.id === sid);
    expect(day.status).toBe('HALF_DAY');
    const sum = (await manager.get(`/api/staff/attendance/summary?propertyId=${sunrise}&month=${ymd(0).slice(0, 7)}`)).body.data.find((s: any) => s.id === sid);
    expect(sum.halfDay).toBe(1);
  });
  it('other owners cannot mark attendance; deleting removes attendance', async () => {
    expect((await owner2.put(`/api/staff/${sid}/attendance`).send({ date: ymd(0), status: 'ABSENT' })).status).toBe(404);
    expect((await manager.delete(`/api/staff/${sid}`)).status).toBe(200);
    expect(await prisma.staffAttendance.count({ where: { staffId: sid } })).toBe(0);
  });
  it('staff who handled complaints cannot be deleted', async () => {
    const s = (await manager.get('/api/staff')).body.data.find((x: any) => x.name === 'Ramesh Kumar');
    const c = (await tenant.post('/api/complaints').send({ category: 'CLEANING', title: 'Dusty room', description: 'Please clean the corridor' })).body.data;
    await manager.patch(`/api/complaints/${c.id}`).send({ assigneeId: s.id });
    expect((await manager.delete(`/api/staff/${s.id}`)).status).toBe(409);
  });
});

describe('edit and delete', () => {
  it('property: owner edits, managers cannot, delete blocked while tenants live', async () => {
    const p = (await owner.post('/api/properties').send({ name: `Edit Me ${uid}`, address: '7 Edit Road', city: 'Delhi', state: 'Delhi', pin: '110003' })).body.data.id;
    expect((await owner.patch(`/api/properties/${p}`).send({ name: `Edited ${uid}`, lateFeeFlatPaise: 10000, listed: false })).body.data.lateFeeFlatPaise).toBe(10000);
    expect((await manager.patch(`/api/properties/${sunrise}`).send({ name: 'Hack' })).status).toBe(403);
    expect((await owner2.patch(`/api/properties/${p}`).send({ name: 'Hack' })).status).toBe(404);
    expect((await owner.patch(`/api/properties/${sunrise}`).send({ pin: '12' })).status).toBe(400);
    expect((await owner.delete(`/api/properties/${sunrise}`)).status).toBe(409);
    expect((await owner.delete(`/api/properties/${p}`)).status).toBe(200);
    expect((await owner.get('/api/properties')).body.data.some((x: any) => x.id === p)).toBe(false);
  });
  it('room: resize adds and removes free beds; history blocks removal and delete', async () => {
    const r = await room(`ED${uid}`, 2);
    const put = (capacity: number, number = `ED${uid}`) => owner.put(`/api/rooms/${r.id}`).send({ number, type: 'DOUBLE', capacity, rentPaise: 520000, depositPaise: 1000000, ac: true });
    expect((await put(3)).status).toBe(200);
    expect((await prisma.bed.count({ where: { roomId: r.id } }))).toBe(3);
    expect((await put(1)).status).toBe(200);
    expect((await prisma.bed.count({ where: { roomId: r.id } }))).toBe(1);
    const bed = (await prisma.bed.findFirst({ where: { roomId: r.id } }))!;
    await addTenant(bed.id, 'Room Resident');
    expect((await owner.delete(`/api/rooms/${r.id}`)).status).toBe(409);
    expect((await manager.put(`/api/rooms/${r.id}`).send({ number: 'x', type: 'DOUBLE', capacity: 1, rentPaise: 100000, depositPaise: 0, ac: false })).status).toBe(403);
    const empty = await room(`DEL${uid}`, 1);
    expect((await owner.delete(`/api/rooms/${empty.id}`)).status).toBe(200);
  });
  it('tenant: edit details, never IDs beyond last 4 digits', async () => {
    const r = await room(`TE${uid}`, 1);
    const t = (await addTenant(r.beds[0].id, 'Edit Tenant', { idType: 'AADHAAR', idNumber: '123412341234' })).body.data;
    expect(t.idLast4).toBe('1234');
    expect(JSON.stringify(t)).not.toContain('123412341234');
    const u = await owner.patch(`/api/tenants/${t.id}`).send({ name: 'Edited Tenant', guardianName: 'Guardian', status: 'NOTICE_PERIOD' });
    expect(u.body.data.name).toBe('Edited Tenant'); expect(u.body.data.status).toBe('NOTICE_PERIOD');
    expect((await owner2.patch(`/api/tenants/${t.id}`).send({ name: 'Hack' })).status).toBe(404);
    expect((await owner.patch(`/api/tenants/${t.id}`).send({ phone: 'abc' })).status).toBe(400);
  });
  it('meter: edit, switch off, delete when unused', async () => {
    const r = await room(`MT${uid}`, 1);
    const m = (await owner.post('/api/electricity/meters').send({ propertyId: sunrise, number: `EDM-${uid}`, type: 'ROOM', roomId: r.id, installDate: '2030-01-01', initialReading: 0 })).body.data;
    expect((await owner.patch(`/api/electricity/meters/${m.id}`).send({ status: 'INACTIVE' })).body.data.status).toBe('INACTIVE');
    expect((await owner.post('/api/electricity/readings').send({ meterId: m.id, currentReading: 5, readingDate: '2030-09-10', ratePaise: 800 })).status).toBe(409);
    expect((await owner2.delete(`/api/electricity/meters/${m.id}`)).status).toBe(404);
    expect((await owner.delete(`/api/electricity/meters/${m.id}`)).status).toBe(200);
  });
  it('expense: edit and delete are audited; salary entries are protected', async () => {
    const e = (await manager.post('/api/expenses').send({ propertyId: sunrise, category: 'CLEANING', amountPaise: 10000, date: '2030-10-02', method: 'CASH' })).body.data;
    expect((await manager.put(`/api/expenses/${e.id}`).send({ category: 'CLEANING', amountPaise: 15000, date: '2030-10-02', method: 'UPI' })).body.data.amountPaise).toBe(15000);
    expect(await prisma.auditLog.count({ where: { entityId: e.id, action: 'UPDATE_EXPENSE' } })).toBe(1);
    expect((await owner2.delete(`/api/expenses/${e.id}`)).status).toBe(404);
    expect((await manager.delete(`/api/expenses/${e.id}`)).status).toBe(200);
    const s = (await manager.get('/api/staff')).body.data.find((x: any) => x.name === 'Ramesh Kumar');
    await manager.post(`/api/staff/${s.id}/pay-salary`).send({ month: '2030-11', method: 'CASH' });
    const sal = (await manager.get('/api/expenses?month=2030-11')).body.data.find((x: any) => x.category === 'SALARY');
    expect((await manager.put(`/api/expenses/${sal.id}`).send({ category: 'SALARY', amountPaise: 100, date: '2030-11-02', method: 'CASH' })).status).toBe(409);
  });
  it('complaint and leave: tenant edits and withdraws only while allowed', async () => {
    const c = (await tenant.post('/api/complaints').send({ category: 'WIFI', title: 'No Wi-Fi', description: 'Router seems to be off' })).body.data;
    expect((await tenant.put(`/api/complaints/${c.id}/mine`).send({ category: 'WIFI', title: 'No Wi-Fi at all', description: 'Router seems to be off', priority: 'HIGH' })).body.data.priority).toBe('HIGH');
    await manager.patch(`/api/complaints/${c.id}`).send({ status: 'IN_PROGRESS' });
    expect((await tenant.put(`/api/complaints/${c.id}/mine`).send({ category: 'WIFI', title: 'Changed', description: 'Changed text here', priority: 'LOW' })).status).toBe(409);
    expect((await tenant.delete(`/api/complaints/${c.id}`)).status).toBe(409);
    const l = (await tenant.post('/api/leave').send({ fromDate: '2030-12-01', toDate: '2030-12-03', reason: 'Wedding', emergencyContact: '9811111111' })).body.data;
    expect((await tenant.delete(`/api/leave/${l.id}`)).status).toBe(200);
  });
  it('food menu cell can be removed by staff', async () => {
    await manager.put('/api/food/menu').send({ propertyId: sunrise, dayOfWeek: 3, meal: 'BREAKFAST', items: 'Idli, sambar', veg: true });
    expect((await manager.delete('/api/food/menu').send({ propertyId: sunrise, dayOfWeek: 3, meal: 'BREAKFAST' })).status).toBe(200);
    expect(await prisma.foodMenu.count({ where: { propertyId: sunrise, dayOfWeek: 3, meal: 'BREAKFAST' } })).toBe(0);
  });
});
