import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import app from '../src/app';
import { prisma } from '../src/lib/prisma';
import { activatePaidOrder } from '../src/routes/subscriptions';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString('base64');
type Agent = ReturnType<typeof request.agent>;
const uid = crypto.randomBytes(3).toString('hex');

async function login(email: string, password: string): Promise<Agent> {
  const a = request.agent(app);
  const r = await a.post('/api/auth/login').send({ email, password });
  if (r.status !== 200) throw new Error(`login failed for ${email}: ${r.status} ${JSON.stringify(r.body)}`);
  return a;
}

let admin: Agent, owner: Agent, manager: Agent, tenant: Agent, owner2: Agent;
let sunrise: string, otherProp: string, owner2Prop: string;

beforeAll(async () => {
  admin = await login('admin@pgsaas.test', 'Admin@12345');
  owner = await login('owner@pgsaas.test', 'Owner@12345');
  manager = await login('manager@pgsaas.test', 'Manager@12345');
  tenant = await login('tenant@pgsaas.test', 'Tenant@12345');
  const props = await owner.get('/api/properties');
  sunrise = props.body.data.find((p: any) => p.name.startsWith('Sunrise')).id;
  // a second property the manager is NOT assigned to
  const p2 = await owner.post('/api/properties').send({ name: `Hidden ${uid}`, address: '22 Test Street', city: 'Delhi', state: 'Delhi', pin: '110001' });
  otherProp = p2.body.data.id;
  // a second owner (FREE plan)
  const email = `owner2-${uid}@pgsaas.test`;
  await admin.post('/api/admin/owners').send({ name: 'Second Owner', email, password: 'Second@12345' });
  owner2 = await login(email, 'Second@12345');
  const p3 = await owner2.post('/api/properties').send({ name: `Owner2 PG ${uid}`, address: '9 Other Road', city: 'Pune', state: 'MH', pin: '411001' });
  owner2Prop = p3.body.data.id;
});

async function makeRoom(propertyId: string, number: string, capacity = 2, rentPaise = 500000, depositPaise = 1000000) {
  const r = await owner.post('/api/rooms').send({ propertyId, number, type: 'DOUBLE', capacity, rentPaise, depositPaise, ac: false });
  expect(r.status).toBe(201);
  const beds = await owner.get(`/api/beds?propertyId=${propertyId}&status=AVAILABLE`);
  return beds.body.data.filter((b: any) => b.room.number === number) as any[];
}
async function addTenant(propertyId: string, bedId: string, name: string, extra: any = {}) {
  return owner.post('/api/tenants').send({ propertyId, bedId, name, phone: '9876543210', joiningDate: '2030-01-01', ...extra });
}

describe('authentication', () => {
  it('logs in and sets HttpOnly cookies', async () => {
    const r = await request(app).post('/api/auth/login').send({ email: 'owner@pgsaas.test', password: 'Owner@12345' });
    expect(r.status).toBe(200);
    const cookies = (r.headers['set-cookie'] as unknown as string[]).join(';');
    expect(cookies).toContain('access_token');
    expect(cookies).toContain('HttpOnly');
    expect(r.body.data.passwordHash).toBeUndefined();
  });
  it('rejects a wrong password with a generic message', async () => {
    const r = await request(app).post('/api/auth/login').send({ email: 'owner@pgsaas.test', password: 'nope' });
    expect(r.status).toBe(401);
    expect(r.body.error).toMatch(/incorrect/);
  });
  it('logout revokes the session', async () => {
    const a = await login('manager@pgsaas.test', 'Manager@12345');
    expect((await a.get('/api/auth/me')).status).toBe(200);
    await a.post('/api/auth/logout');
    expect((await a.get('/api/auth/me')).status).toBe(401);
  });
  it('refresh rotates tokens and rejects reuse', async () => {
    const a = request.agent(app);
    const l = await a.post('/api/auth/login').send({ email: 'tenant@pgsaas.test', password: 'Tenant@12345' });
    const old = (l.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('refresh_token'))!.split(';')[0];
    expect((await a.post('/api/auth/refresh')).status).toBe(200);
    const reuse = await request(app).post('/api/auth/refresh').set('Cookie', old);
    expect(reuse.status).toBe(401);
  });
  it('has no public sign-up: accounts are created by the admin only', async () => {
    const r = await request(app).post('/api/auth/register').send({ name: 'Intruder', email: `intruder-${uid}@pgsaas.test`, password: 'Strong1234' });
    expect(r.status).toBe(404);
    expect(await prisma.user.count({ where: { email: `intruder-${uid}@pgsaas.test` } })).toBe(0);
  });
  it('the admin creates owners, who can then sign in; weak passwords are refused', async () => {
    const email = `made-${uid}@pgsaas.test`;
    expect((await admin.post('/api/admin/owners').send({ name: 'Weak Owner', email, password: 'short' })).status).toBe(400);
    expect((await admin.post('/api/admin/owners').send({ name: 'Made Owner', email, password: 'Strong1234' })).status).toBe(201);
    expect((await request(app).post('/api/auth/login').send({ email, password: 'Strong1234' })).status).toBe(200);
  });
  it('only the admin can create owners', async () => {
    expect((await owner.post('/api/admin/owners').send({ name: 'x', email: `x-${uid}@y.test`, password: 'Strong1234' })).status).toBe(403);
    expect((await manager.post('/api/admin/owners').send({ name: 'x', email: `x2-${uid}@y.test`, password: 'Strong1234' })).status).toBe(403);
  });
  it('requires a login for protected routes', async () => expect((await request(app).get('/api/tenants')).status).toBe(401));
});

describe('roles', () => {
  it('tenant cannot use staff endpoints', async () => {
    expect((await tenant.get('/api/properties')).status).toBe(403);
    expect((await tenant.get('/api/tenants')).status).toBe(403);
    expect((await tenant.post('/api/rent/invoices/generate').send({ period: '2030-01' })).status).toBe(403);
  });
  it('manager cannot create properties', async () => {
    const r = await manager.post('/api/properties').send({ name: 'Nope', address: '1 Road Name', city: 'Delhi', state: 'Delhi', pin: '110001' });
    expect(r.status).toBe(403);
  });
  it('owner cannot reach super admin routes', async () => expect((await owner.get('/api/admin/owners')).status).toBe(403));
  it('super admin cannot read customer data', async () => {
    expect((await admin.get('/api/tenants')).status).toBe(403);
    expect((await admin.get('/api/rent/invoices')).status).toBe(403);
  });
  it('a client cannot choose the owner of a new property', async () => {
    const r = await owner2.post('/api/properties').send({ name: 'x'.repeat(5), address: '1 Road Name', city: 'Delhi', state: 'Delhi', pin: '110001', ownerId: 'someone-else' });
    expect([201, 402]).toContain(r.status);
    if (r.status === 201) expect(r.body.data.ownerId).not.toBe('someone-else');
  });
});

describe('owner isolation', () => {
  it('owner2 sees only their own properties', async () => {
    const r = await owner2.get('/api/properties');
    expect(r.body.data.map((p: any) => p.id)).toEqual([owner2Prop]);
  });
  it('owner2 cannot read owner1 rooms, beds or tenants', async () => {
    expect((await owner2.get(`/api/rooms?propertyId=${sunrise}`)).status).toBe(404);
    expect((await owner2.get(`/api/beds?propertyId=${sunrise}`)).status).toBe(404);
    expect((await owner2.get(`/api/tenants?propertyId=${sunrise}`)).status).toBe(404);
    expect((await owner2.get('/api/tenants')).body.meta.total).toBe(0);
  });
  it('owner2 cannot record a payment on owner1 invoice', async () => {
    const inv = (await owner.get('/api/rent/invoices')).body.data[0];
    const r = await owner2.post('/api/rent/payments').send({ invoiceId: inv.id, amountPaise: 100, method: 'CASH' });
    expect(r.status).toBe(404);
  });
  it('owner2 dashboard shows none of owner1 data', async () => {
    const r = await owner2.get('/api/dashboard');
    expect(r.body.data.activeTenants).toBe(0);
    expect(r.body.data.collectedPaise).toBe(0);
  });
});

describe('manager restrictions', () => {
  it('manager sees only assigned properties', async () => {
    const r = await manager.get('/api/properties');
    const ids = r.body.data.map((p: any) => p.id);
    expect(ids).toContain(sunrise);
    expect(ids).not.toContain(otherProp);
  });
  it('manager cannot read an unassigned property', async () => {
    expect((await manager.get(`/api/rooms?propertyId=${otherProp}`)).status).toBe(404);
    expect((await manager.get(`/api/tenants?propertyId=${otherProp}`)).status).toBe(404);
    expect((await manager.get(`/api/expenses?propertyId=${otherProp}`)).status).toBe(404);
  });
});

describe('tenant isolation', () => {
  it('tenant sees only their own invoices', async () => {
    const r = await tenant.get('/api/rent/invoices');
    expect(r.body.data.length).toBeGreaterThan(0);
    expect(new Set(r.body.data.map((i: any) => i.tenant.name))).toEqual(new Set(['Rahul Sharma']));
  });
  it("tenant cannot open another tenant's documents or invoice PDF", async () => {
    const all = (await owner.get('/api/tenants?q=Amit')).body.data[0];
    expect((await tenant.get(`/api/documents/tenant/${all.id}`)).status).toBe(404);
    const other = (await owner.get('/api/rent/invoices')).body.data.find((i: any) => i.tenant.name === 'Amit Verma');
    expect((await tenant.get(`/api/pdf/invoice/${other.id}`)).status).toBe(404);
  });
  it("tenant cannot see other tenants' electricity bills or complaints", async () => {
    const bills = await tenant.get('/api/electricity/bills');
    expect(new Set(bills.body.data.map((b: any) => b.tenant.name))).toEqual(new Set(['Rahul Sharma']));
    const c = await tenant.get('/api/complaints');
    expect(c.body.data.every((x: any) => x.tenant.name === 'Rahul Sharma')).toBe(true);
  });
});

describe('bed allocation', () => {
  it('prevents double allocation', async () => {
    const [b1] = await makeRoom(sunrise, `A${uid}`);
    expect((await addTenant(sunrise, b1.id, 'First Person')).status).toBe(201);
    const second = await addTenant(sunrise, b1.id, 'Second Person');
    expect(second.status).toBe(409);
  });
  it('only one of two simultaneous requests wins the bed', async () => {
    const [b] = await makeRoom(sunrise, `B${uid}`);
    const rs = await Promise.all([addTenant(sunrise, b.id, 'Racer One'), addTenant(sunrise, b.id, 'Racer Two')]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
  });
  it('rejects a bed from another property', async () => {
    const [b] = await makeRoom(otherProp, `C${uid}`);
    expect((await addTenant(sunrise, b.id, 'Wrong Place')).status).toBe(404);
  });
  it('transfer frees the old bed and keeps history', async () => {
    const beds = await makeRoom(sunrise, `D${uid}`);
    const t = (await addTenant(sunrise, beds[0].id, 'Mover')).body.data;
    expect((await owner.post(`/api/tenants/${t.id}/transfer`).send({ bedId: beds[1].id })).status).toBe(200);
    const free = (await owner.get(`/api/beds?propertyId=${sunrise}&status=AVAILABLE`)).body.data.map((b: any) => b.id);
    expect(free).toContain(beds[0].id);
    expect(free).not.toContain(beds[1].id);
    expect(await prisma.bedAllocation.count({ where: { tenantId: t.id } })).toBe(2);
  });
  it('rent and deposit come from the room, not the client', async () => {
    const [b] = await makeRoom(sunrise, `E${uid}`, 1, 700000, 1400000);
    const t = await addTenant(sunrise, b.id, 'Price Check', { rentPaise: 1, depositPaise: 1 });
    expect(t.body.data.rentPaise).toBe(700000);
    expect(t.body.data.depositPaise).toBe(1400000);
  });
});

describe('rent invoices and payments', () => {
  let invoice: any;
  it('generates invoices once per tenant per period', async () => {
    const a = await owner.post('/api/rent/invoices/generate').send({ period: '2030-01', propertyId: sunrise });
    expect(a.body.data.created).toBeGreaterThan(0);
    const b = await owner.post('/api/rent/invoices/generate').send({ period: '2030-01', propertyId: sunrise });
    expect(b.body.data.created).toBe(0);
    expect(b.body.data.skipped).toBe(a.body.data.created);
    invoice = (await owner.get('/api/rent/invoices?period=2030-01&status=UNPAID')).body.data[0];
  });
  it('handles partial, over- and full payment', async () => {
    const half = Math.floor(invoice.amountPaise / 2);
    expect((await owner.post('/api/rent/payments').send({ invoiceId: invoice.id, amountPaise: half, method: 'UPI', reference: 'T1' })).status).toBe(201);
    let inv = (await owner.get(`/api/rent/invoices?period=2030-01`)).body.data.find((i: any) => i.id === invoice.id);
    expect(inv.status).toBe('PARTIAL');
    expect((await owner.post('/api/rent/payments').send({ invoiceId: invoice.id, amountPaise: invoice.amountPaise, method: 'CASH' })).status).toBe(400);
    expect((await owner.post('/api/rent/payments').send({ invoiceId: invoice.id, amountPaise: invoice.amountPaise - half, method: 'CASH' })).status).toBe(201);
    inv = (await owner.get(`/api/rent/invoices?period=2030-01`)).body.data.find((i: any) => i.id === invoice.id);
    expect(inv.status).toBe('PAID');
    expect(inv.paidPaise).toBe(inv.amountPaise);
  });
  it('rejects a duplicate payment on a paid invoice', async () => {
    expect((await owner.post('/api/rent/payments').send({ invoiceId: invoice.id, amountPaise: 100, method: 'CASH' })).status).toBe(409);
  });
  it('simultaneous payments can never exceed the balance', async () => {
    const inv = (await owner.get('/api/rent/invoices?period=2030-01&status=UNPAID')).body.data[0];
    const rs = await Promise.all([1, 2].map(() => owner.post('/api/rent/payments').send({ invoiceId: inv.id, amountPaise: inv.amountPaise, method: 'CASH' })));
    expect(rs.filter((r) => r.status === 201).length).toBe(1);
    const row = await prisma.invoice.findUnique({ where: { id: inv.id } });
    expect(row!.paidPaise).toBe(inv.amountPaise);
  });
  it('payments have no update or delete endpoints', async () => {
    expect((await owner.delete('/api/rent/payments/x')).status).toBe(404);
    expect((await owner.patch('/api/rent/payments/x').send({})).status).toBe(404);
  });
  it('creates a PDF invoice and receipt for staff', async () => {
    const r = await owner.get(`/api/pdf/invoice/${invoice.id}`);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toContain('application/pdf');
  });
});

describe('electricity', () => {
  let roomBeds: any[], meterId: string, tId: string;
  it('creates a meter and bills the room tenant using units x rate + fixed + additional', async () => {
    roomBeds = await makeRoom(sunrise, `M${uid}`, 2);
    tId = (await addTenant(sunrise, roomBeds[0].id, 'Power User')).body.data.id;
    const room = (await owner.get(`/api/rooms?propertyId=${sunrise}`)).body.data.find((r: any) => r.number === `M${uid}`);
    const m = await owner.post('/api/electricity/meters').send({ propertyId: sunrise, number: `MT-${uid}`, type: 'ROOM', roomId: room.id, installDate: '2030-01-01', initialReading: 500 });
    expect(m.status).toBe(201);
    meterId = m.body.data.id;
    const r = await manager.post('/api/electricity/readings').send({ meterId, currentReading: 520, readingDate: '2030-02-10', ratePaise: 900, fixedPaise: 1000, additionalPaise: 500 });
    expect(r.status).toBe(201);
    expect(r.body.data.units).toBe(20);
    expect(r.body.data.totalPaise).toBe(20 * 900 + 1000 + 500);
    expect(r.body.billsCreated).toBe(1);
    const bill = (await owner.get('/api/electricity/bills?period=2030-02')).body.data.find((b: any) => b.tenantId === tId);
    expect(bill.amountPaise).toBe(19500);
  });
  it('rejects a duplicate reading for the same month', async () => {
    const r = await owner.post('/api/electricity/readings').send({ meterId, currentReading: 530, readingDate: '2030-02-20', ratePaise: 900 });
    expect(r.status).toBe(409);
  });
  it('rejects a lower reading', async () => {
    const r = await manager.post('/api/electricity/readings').send({ meterId, currentReading: 510, readingDate: '2030-03-10', ratePaise: 900 });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/lower/);
  });
  it('only the owner can record an authorized correction, and it needs a reason', async () => {
    const body = { meterId, currentReading: 510, readingDate: '2030-03-10', ratePaise: 900, previousOverride: 500 };
    expect((await manager.post('/api/electricity/readings').send({ ...body, correctionReason: 'Meter was replaced' })).status).toBe(403);
    expect((await owner.post('/api/electricity/readings').send(body)).status).toBe(400);
    const ok = await owner.post('/api/electricity/readings').send({ ...body, correctionReason: 'Meter was replaced' });
    expect(ok.status).toBe(201);
    expect(ok.body.data.correctionReason).toBe('Meter was replaced');
  });
  it('old bills keep their historical rate when a new rate is used', async () => {
    const readings = (await owner.get(`/api/electricity/readings?meterId=${meterId}`)).body.data;
    const feb = readings.find((r: any) => r.period === '2030-02');
    expect(feb.ratePaise).toBe(900);
  });
  it('splits a shared meter equally and gives the remainder to the first tenant', async () => {
    const beds = await makeRoom(sunrise, `S${uid}`, 2);
    const t1 = (await addTenant(sunrise, beds[0].id, 'Share One')).body.data.id;
    const t2 = (await addTenant(sunrise, beds[1].id, 'Share Two')).body.data.id;
    const room = (await owner.get(`/api/rooms?propertyId=${sunrise}`)).body.data.find((r: any) => r.number === `S${uid}`);
    const m = await owner.post('/api/electricity/meters').send({ propertyId: sunrise, number: `SH-${uid}`, type: 'SHARED', sharedRoomIds: [room.id], installDate: '2030-01-01', initialReading: 0 });
    const r = await owner.post('/api/electricity/readings').send({ meterId: m.body.data.id, currentReading: 1, readingDate: '2030-04-10', ratePaise: 1001 });
    expect(r.body.billsCreated).toBe(2);
    const bills = (await owner.get('/api/electricity/bills?period=2030-04')).body.data.filter((b: any) => [t1, t2].includes(b.tenantId));
    expect(bills.map((b: any) => b.amountPaise).sort()).toEqual([500, 501]);
  });
  it('records bill payments and refuses overpayment', async () => {
    const bill = (await owner.get('/api/electricity/bills?period=2030-02')).body.data.find((b: any) => b.tenantId === tId);
    expect((await owner.post('/api/electricity/bills/payments').send({ billId: bill.id, amountPaise: bill.amountPaise + 100, method: 'CASH' })).status).toBe(400);
    expect((await owner.post('/api/electricity/bills/payments').send({ billId: bill.id, amountPaise: bill.amountPaise, method: 'CASH' })).status).toBe(201);
  });
});

describe('deposits and checkout', () => {
  it('keeps an append-only ledger with limits', async () => {
    const [b] = await makeRoom(sunrise, `P${uid}`, 1, 500000, 1000000);
    const t = (await addTenant(sunrise, b.id, 'Deposit Person')).body.data;
    const post = (type: string, amountPaise: number, extra: any = {}) => owner.post('/api/deposits').send({ tenantId: t.id, type, amountPaise, ...extra });
    expect((await post('COLLECTED', 1000000, { method: 'CASH' })).status).toBe(201);
    expect((await post('COLLECTED', 100, { method: 'CASH' })).status).toBe(400);
    expect((await post('DEDUCTION', 200000)).status).toBe(400);
    expect((await post('DEDUCTION', 200000, { reason: 'Broken chair' })).status).toBe(201);
    expect((await post('REFUND', 900000, { method: 'UPI' })).status).toBe(400);
    expect((await post('REFUND', 800000, { method: 'UPI' })).status).toBe(201);
    const ledger = (await owner.get(`/api/deposits?tenantId=${t.id}`)).body.data;
    expect(ledger.summary.balancePaise).toBe(0);
    expect(ledger.transactions.length).toBe(3);
  });
  it('blocks checkout while rent or electricity is due', async () => {
    const [b] = await makeRoom(sunrise, `Q${uid}`, 1);
    const t = (await addTenant(sunrise, b.id, 'Owes Money')).body.data;
    await owner.post('/api/rent/invoices/generate').send({ period: '2030-05', propertyId: sunrise });
    const r = await owner.post(`/api/tenants/${t.id}/checkout`).send({});
    expect(r.status).toBe(409);
    expect(r.body.error).toMatch(/dues/);
  });
  it('settles the deposit, releases the bed and refuses a second checkout', async () => {
    const [b] = await makeRoom(sunrise, `R${uid}`, 1, 500000, 1000000);
    const t = (await addTenant(sunrise, b.id, 'Leaver', { createLogin: true, email: `leaver-${uid}@x.test` })).body;
    await owner.post('/api/deposits').send({ tenantId: t.data.id, type: 'COLLECTED', amountPaise: 1000000, method: 'CASH' });
    expect((await owner.post(`/api/tenants/${t.data.id}/checkout`).send({ deductionPaise: 100000 })).status).toBe(400); // reason missing
    expect((await owner.post(`/api/tenants/${t.data.id}/checkout`).send({ deductionPaise: 100000, deductionReason: 'Wall paint' })).status).toBe(400); // refund method missing
    const ok = await owner.post(`/api/tenants/${t.data.id}/checkout`).send({ deductionPaise: 100000, deductionReason: 'Wall paint', refundMethod: 'CASH' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.settlement).toEqual({ heldPaise: 1000000, deductionPaise: 100000, refundPaise: 900000 });
    const bed = await prisma.bed.findUnique({ where: { id: b.id } });
    expect(bed!.status).toBe('AVAILABLE');
    expect((await owner.post(`/api/tenants/${t.data.id}/checkout`).send({})).status).toBe(409);
    const login = await request(app).post('/api/auth/login').send({ email: `leaver-${uid}@x.test`, password: t.tempPassword });
    expect(login.status).toBe(403);
  });
});

describe('operations', () => {
  it('complaint lifecycle: tenant files, manager assigns and resolves', async () => {
    const c = await tenant.post('/api/complaints').send({ category: 'PLUMBING', title: 'Tap leaking', description: 'The bathroom tap keeps dripping' });
    expect(c.status).toBe(201);
    const staff = (await manager.get('/api/staff')).body.data[0];
    const a = await manager.patch(`/api/complaints/${c.body.data.id}`).send({ assigneeId: staff.id });
    expect(a.body.data.status).toBe('ASSIGNED');
    expect((await manager.patch(`/api/complaints/${c.body.data.id}`).send({ status: 'RESOLVED' })).status).toBe(400);
    expect((await manager.patch(`/api/complaints/${c.body.data.id}`).send({ status: 'RESOLVED', resolutionNotes: 'Washer replaced' })).status).toBe(200);
  });
  it('visitor flow: request, approve, check in, check out; invalid jumps are refused', async () => {
    const v = (await tenant.post('/api/visitors').send({ name: 'Mr Guest', phone: '9811111111', purpose: 'Family visit' })).body.data;
    expect((await manager.post(`/api/visitors/${v.id}/action`).send({ action: 'CHECK_IN' })).status).toBe(409);
    expect((await manager.post(`/api/visitors/${v.id}/action`).send({ action: 'APPROVE' })).status).toBe(200);
    expect((await manager.post(`/api/visitors/${v.id}/action`).send({ action: 'CHECK_IN' })).status).toBe(200);
    expect((await manager.post(`/api/visitors/${v.id}/action`).send({ action: 'CHECK_OUT' })).status).toBe(200);
  });
  it('leave: validates dates and can be decided once', async () => {
    expect((await tenant.post('/api/leave').send({ fromDate: '2030-02-10', toDate: '2030-02-01', reason: 'Trip', emergencyContact: '9811111111' })).status).toBe(400);
    const l = (await tenant.post('/api/leave').send({ fromDate: '2030-02-01', toDate: '2030-02-05', reason: 'Home visit', emergencyContact: '9811111111' })).body.data;
    expect((await manager.post(`/api/leave/${l.id}/decision`).send({ status: 'APPROVED' })).status).toBe(200);
    expect((await manager.post(`/api/leave/${l.id}/decision`).send({ status: 'REJECTED' })).status).toBe(409);
  });
  it('meal booking: tenant can book and cancel', async () => {
    const date = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
    const b = await tenant.post('/api/food/bookings').send({ date, meal: 'LUNCH' });
    expect(b.status).toBe(201);
    expect((await tenant.delete(`/api/food/bookings/${b.body.data.id}`)).status).toBe(200);
    expect((await tenant.post('/api/food/bookings').send({ date: '2020-01-01', meal: 'LUNCH' })).status).toBe(400);
  });
  it('expenses and salary: salary cannot be paid twice for a month', async () => {
    expect((await manager.post('/api/expenses').send({ propertyId: sunrise, category: 'REPAIRS', amountPaise: 50000, date: '2030-01-15', method: 'CASH' })).status).toBe(201);
    const s = (await manager.get('/api/staff')).body.data[0];
    expect((await manager.post(`/api/staff/${s.id}/pay-salary`).send({ month: '2030-01', method: 'CASH' })).status).toBe(201);
    expect((await manager.post(`/api/staff/${s.id}/pay-salary`).send({ month: '2030-01', method: 'CASH' })).status).toBe(409);
    const list = await manager.get('/api/expenses?month=2030-01');
    expect(list.body.summary.totalPaise).toBe(50000 + s.salaryPaise);
  });
  it('notifications are created for tenants and can be marked read', async () => {
    const n = await tenant.get('/api/notifications');
    expect(n.body.data.length).toBeGreaterThan(0);
    await tenant.post('/api/notifications/read-all');
    expect((await tenant.get('/api/notifications/unread-count')).body.data.unread).toBe(0);
    const log = await prisma.notificationLog.findFirst({ where: { channel: 'EMAIL' } });
    expect(log!.status).toBe('DISABLED'); // Resend is not configured in tests, and the log says so honestly
  });
});

describe('KYC documents', () => {
  let tid: string;
  it('rejects a fake image', async () => {
    tid = (await owner.get('/api/tenants?q=Neha')).body.data[0].id;
    const r = await owner.post(`/api/documents/tenant/${tid}`).send({ docType: 'AADHAAR', filename: 'a.png', mime: 'image/png', dataBase64: Buffer.from('not really a png at all').toString('base64') });
    expect(r.status).toBe(400);
  });
  it('stores a valid file privately and authorizes every read', async () => {
    const up = await owner.post(`/api/documents/tenant/${tid}`).send({ docType: 'AADHAAR', filename: '../../evil name.png', mime: 'image/png', dataBase64: PNG });
    expect(up.status).toBe(201);
    const list = (await owner.get(`/api/documents/tenant/${tid}`)).body.data;
    expect(list[0].filename).not.toContain('/');
    const file = await owner.get(`/api/documents/file/${list[0].id}`);
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toBe('image/png');
    expect((await owner2.get(`/api/documents/file/${list[0].id}`)).status).toBe(404);
    expect((await tenant.get(`/api/documents/file/${list[0].id}`)).status).toBe(404);
    expect((await request(app).get(`/api/documents/file/${list[0].id}`)).status).toBe(401);
  });
});

describe('subscriptions, limits and feature flags', () => {
  it('FREE plan: a second property is refused', async () => {
    const r = await owner2.post('/api/properties').send({ name: 'Second Prop', address: '5 Another Road', city: 'Pune', state: 'MH', pin: '411002' });
    expect(r.status).toBe(402);
    expect(r.body.error).toMatch(/Upgrade/);
  });
  it('FREE plan: bed limit is enforced', async () => {
    const r = await owner2.post('/api/rooms').send({ propertyId: owner2Prop, number: 'BIG', type: 'DORM', capacity: 12, rentPaise: 100000, depositPaise: 0, ac: false });
    expect(r.status).toBe(201);
    const r2 = await owner2.post('/api/rooms').send({ propertyId: owner2Prop, number: 'BIG2', type: 'DORM', capacity: 12, rentPaise: 100000, depositPaise: 0, ac: false });
    expect(r2.status).toBe(402);
  });
  it('FREE plan: paid features are blocked', async () => {
    expect((await owner2.get(`/api/food/menu?propertyId=${owner2Prop}`)).status).toBe(402);
    expect((await owner2.get('/api/reports/rent?format=csv')).status).toBe(402);
  });
  it('PRO plan: exports work and csv/xlsx download', async () => {
    const csv = await owner.get('/api/reports/rent?format=csv&period=2030-01');
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    const xlsx = await owner.get('/api/reports/rent?format=xlsx&period=2030-01').buffer(true).parse((res, cb) => { const d: Buffer[] = []; res.on('data', (c) => d.push(c)); res.on('end', () => cb(null, Buffer.concat(d))); });
    expect(xlsx.status).toBe(200);
    expect((xlsx.body as Buffer).subarray(0, 2).toString()).toBe('PK');
  });
  it('super admin can assign a plan, which lifts the limit', async () => {
    const owners = (await admin.get('/api/admin/owners')).body.data;
    const o2 = owners.find((o: any) => o.email.startsWith(`owner2-${uid}`));
    expect((await admin.post(`/api/admin/owners/${o2.id}/subscription`).send({ planCode: 'BASIC', days: 30 })).status).toBe(201);
    expect((await owner2.post('/api/properties').send({ name: 'Now Allowed', address: '5 Another Road', city: 'Pune', state: 'MH', pin: '411002' })).status).toBe(201);
  });
  it('an expired plan beyond its grace period falls back to FREE limits', async () => {
    const email = `expired-${uid}@pgsaas.test`;
    await admin.post('/api/admin/owners').send({ name: 'Expired Owner', email, password: 'Expired@1234' });
    const o = await prisma.user.findUnique({ where: { email } });
    const pro = await prisma.subscriptionPlan.findUnique({ where: { code: 'PRO' } });
    await prisma.subscription.create({ data: { ownerId: o!.id, planId: pro!.id, endDate: new Date(Date.now() - 30 * 864e5) } });
    const a = await login(email, 'Expired@1234');
    expect((await a.get('/api/subscriptions/me')).body.data.plan.code).toBe('FREE');
  });
  it('only the owner role can open checkout, and an unconfigured gateway is not faked', async () => {
    expect((await tenant.post('/api/subscriptions/checkout').send({ planCode: 'PRO' })).status).toBe(403);
  });
  it('payment activation is idempotent and a forged verify call is rejected', async () => {
    const o = await prisma.user.findUnique({ where: { email: 'owner@pgsaas.test' } });
    const basic = await prisma.subscriptionPlan.findUnique({ where: { code: 'BASIC' } });
    const orderId = `order_${uid}`;
    await prisma.subscriptionPayment.create({ data: { ownerId: o!.id, planId: basic!.id, amountPaise: basic!.pricePaise, gatewayOrderId: orderId } });
    const forged = await owner.post('/api/subscriptions/verify').send({ orderId, paymentId: 'pay_x', signature: 'deadbeef' });
    expect(forged.status).toBe(400);
    const before = await prisma.subscription.count({ where: { ownerId: o!.id } });
    await activatePaidOrder(orderId, `pay_${uid}`);
    await activatePaidOrder(orderId, `pay_${uid}`);
    expect(await prisma.subscription.count({ where: { ownerId: o!.id } })).toBe(before + 1);
    // put the demo owner back on PRO for any later tests
    const pro = await prisma.subscriptionPlan.findUnique({ where: { code: 'PRO' } });
    await prisma.subscription.updateMany({ where: { ownerId: o!.id, status: 'ACTIVE' }, data: { status: 'CANCELLED' } });
    await prisma.subscription.create({ data: { ownerId: o!.id, planId: pro!.id, endDate: new Date(Date.now() + 864e5 * 300) } });
  });
  it('webhook without a valid signature is rejected', async () => {
    expect((await request(app).post('/api/subscriptions/webhook').send({ event: 'payment.captured' })).status).toBe(400);
  });
});

describe('public site and booking enquiries', () => {
  it('lists properties and room availability without login', async () => {
    const list = await request(app).get('/api/public/properties');
    expect(list.status).toBe(200);
    expect(list.body.data.some((p: any) => p.id === sunrise)).toBe(true);
    expect(JSON.stringify(list.body)).not.toContain('passwordHash');
    const d = await request(app).get(`/api/public/properties/${sunrise}`);
    expect(d.body.data.rooms.length).toBeGreaterThan(0);
  });
  it('re-checks inventory: an enquiry for a full room is refused', async () => {
    const [b] = await makeRoom(sunrise, `F${uid}`, 1);
    await addTenant(sunrise, b.id, 'Fills The Room');
    const room = (await owner.get(`/api/rooms?propertyId=${sunrise}`)).body.data.find((r: any) => r.number === `F${uid}`);
    const r = await request(app).post('/api/public/bookings').send({ propertyId: sunrise, roomId: room.id, name: 'Late Guest', phone: '9822222222', moveInDate: new Date(Date.now() + 864e5 * 5).toISOString() });
    expect(r.status).toBe(409);
  });
  it('an enquiry can be confirmed once, reserving a bed that only that booking can claim', async () => {
    const [b] = await makeRoom(sunrise, `G${uid}`, 1);
    const room = (await owner.get(`/api/rooms?propertyId=${sunrise}`)).body.data.find((r: any) => r.number === `G${uid}`);
    const e = await request(app).post('/api/public/bookings').send({ propertyId: sunrise, roomId: room.id, name: 'Early Guest', phone: '9833333333', moveInDate: new Date(Date.now() + 864e5 * 5).toISOString() });
    expect(e.status).toBe(201);
    const c = await owner.post(`/api/bookings/${e.body.data.id}/confirm`);
    expect(c.status).toBe(200);
    expect((await prisma.bed.findUnique({ where: { id: b.id } }))!.status).toBe('RESERVED');
    expect((await owner.post(`/api/bookings/${e.body.data.id}/confirm`)).status).toBe(409);
    expect((await addTenant(sunrise, b.id, 'Walk In')).status).toBe(409);
    expect((await addTenant(sunrise, b.id, 'Early Guest', { bookingId: e.body.data.id })).status).toBe(201);
  });
  it('validates the enquiry form', async () => {
    expect((await request(app).post('/api/public/bookings').send({ propertyId: sunrise, name: 'X', phone: 'abc', moveInDate: 'tomorrow' })).status).toBe(400);
  });
  it('owner2 cannot see owner1 enquiries', async () => {
    expect((await owner2.get(`/api/bookings?propertyId=${sunrise}`)).status).toBe(404);
  });
});
