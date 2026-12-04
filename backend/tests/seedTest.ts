import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const period = (offset = 0) => {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

async function upsertUser(email: string, name: string, role: string, password: string, extra: any = {}) {
  const found = await prisma.user.findUnique({ where: { email } });
  if (found) return found;
  return prisma.user.create({ data: { email, name, role, passwordHash: await bcrypt.hash(password, 10), status: 'ACTIVE', ...extra } });
}

// TEST FIXTURE ONLY. Creates demo accounts and data for automated tests. Never run against a real database.
async function main() {
  await upsertUser('admin@pgsaas.test', 'Platform Admin', 'SUPER_ADMIN', 'Admin@12345');
  const owner = await upsertUser('owner@pgsaas.test', 'Anita Kapoor', 'OWNER', 'Owner@12345', { phone: '9810000001' });
  const manager = await upsertUser('manager@pgsaas.test', 'Vikram Rao', 'MANAGER', 'Manager@12345', { ownerId: owner.id, phone: '9810000002', permissions: JSON.stringify(['tenants', 'rent', 'electricity', 'deposits', 'complaints', 'visitors', 'leave', 'food', 'staff', 'expenses', 'bookings', 'reports']) });

  // Plans are data, editable by the Super Admin. Prices below are only starting values.
  const plans = [
    { code: 'FREE', name: 'Free', pricePaise: 0, durationDays: 36500, maxProperties: 1, maxBeds: 20, features: ['bookings'], trialDays: 0 },
    { code: 'BASIC', name: 'Basic', pricePaise: 49900, durationDays: 30, maxProperties: 2, maxBeds: 60, features: ['bookings', 'food', 'kyc'], trialDays: 14 },
    { code: 'PRO', name: 'Pro', pricePaise: 149900, durationDays: 30, maxProperties: 10, maxBeds: 500, features: ['bookings', 'food', 'kyc', 'exports'], trialDays: 14 },
    { code: 'ENTERPRISE', name: 'Enterprise', pricePaise: 499900, durationDays: 30, maxProperties: 100, maxBeds: 10000, features: ['bookings', 'food', 'kyc', 'exports'], trialDays: 30 },
  ];
  for (const pl of plans) {
    const f = JSON.stringify(pl.features);
    await prisma.subscriptionPlan.upsert({ where: { code: pl.code }, update: {}, create: { ...pl, features: f } });
  }
  if (!(await prisma.subscription.findFirst({ where: { ownerId: owner.id } }))) {
    const pro = await prisma.subscriptionPlan.findUnique({ where: { code: 'PRO' } });
    await prisma.subscription.create({ data: { ownerId: owner.id, planId: pro!.id, endDate: new Date(Date.now() + 365 * 864e5) } });
  }

  if (await prisma.property.findFirst({ where: { ownerId: owner.id } })) { console.log('Seed: demo data already present'); return; }

  const p = await prisma.property.create({ data: { ownerId: owner.id, name: 'Sunrise PG for Men', address: '14, Shakti Nagar Main Road', city: 'Delhi', state: 'Delhi', pin: '110007', contactPhone: '9810000001', description: 'Demo property (development seed data)', amenities: 'Wi-Fi, Laundry, CCTV, Meals', lateFeeFlatPaise: 20000, messRatePaise: 5000 } });
  await prisma.propertyMember.create({ data: { userId: manager.id, propertyId: p.id } });

  const defs = [['101', 'DOUBLE', 2, 650000, false], ['102', 'TRIPLE', 3, 500000, false], ['201', 'DOUBLE', 2, 800000, true], ['202', 'TRIPLE', 3, 550000, false], ['203', 'SINGLE', 1, 1000000, true]] as const;
  const bedIds: Record<string, string> = {};
  for (const [number, type, cap, rent, ac] of defs) {
    const room = await prisma.room.create({ data: { propertyId: p.id, number, type, capacity: cap, rentPaise: rent, depositPaise: rent * 2, ac } });
    for (let i = 0; i < cap; i++) {
      const bed = await prisma.bed.create({ data: { roomId: room.id, label: String.fromCharCode(65 + i) } });
      bedIds[`${number}${bed.label}`] = bed.id;
    }
  }

  const tenantUser = await upsertUser('tenant@pgsaas.test', 'Rahul Sharma', 'TENANT', 'Tenant@12345', { ownerId: owner.id, phone: '9810000003' });
  const joined = new Date(); joined.setMonth(joined.getMonth() - 2); joined.setDate(1);
  const tenants = [
    { key: '101A', name: 'Rahul Sharma', phone: '9810000003', userId: tenantUser.id, rent: 650000 },
    { key: '101B', name: 'Amit Verma', phone: '9810000004', userId: null, rent: 650000 },
    { key: '102A', name: 'Neha Singh', phone: '9810000005', userId: null, rent: 500000 },
    { key: '201A', name: 'Karan Mehta', phone: '9810000006', userId: null, rent: 800000 },
  ];
  const created: Record<string, any> = {};
  for (const t of tenants) {
    const bedId = bedIds[t.key];
    await prisma.bed.update({ where: { id: bedId }, data: { status: 'OCCUPIED' } });
    const tenant = await prisma.tenant.create({ data: { propertyId: p.id, bedId, userId: t.userId, name: t.name, phone: t.phone, joiningDate: joined, rentPaise: t.rent, depositPaise: t.rent * 2 } });
    created[t.key] = tenant;
    await prisma.bedAllocation.create({ data: { tenantId: tenant.id, bedId, startDate: joined } });
    await prisma.depositTransaction.create({ data: { tenantId: tenant.id, type: 'COLLECTED', amountPaise: t.rent * 2, method: 'CASH', recordedById: manager.id } });
    for (const off of [-1, 0]) {
      const per = period(off); const [y, m] = per.split('-').map(Number);
      const paidInFull = off === -1 && t.name !== 'Karan Mehta';
      const inv = await prisma.invoice.create({ data: { number: `INV-${y}${String(m).padStart(2, '0')}-${t.key}`, tenantId: tenant.id, propertyId: p.id, period: per, dueDate: new Date(Date.UTC(y, m - 1, 5, 18, 29)), amountPaise: t.rent, paidPaise: paidInFull ? t.rent : 0, status: paidInFull ? 'PAID' : 'UNPAID' } });
      if (paidInFull) await prisma.payment.create({ data: { invoiceId: inv.id, amountPaise: t.rent, method: 'UPI', reference: 'SEED-UPI', recordedById: manager.id } });
    }
  }
  // Electricity: one shared-by-room meter with a current-month reading, split between the two tenants in room 101.
  const room101 = await prisma.room.findFirst({ where: { propertyId: p.id, number: '101' } });
  const meter = await prisma.meter.create({ data: { propertyId: p.id, roomId: room101!.id, number: 'MTR-101', type: 'ROOM', installDate: joined, initialReading: 1000 } });
  const per = period(0); const total = Math.round(120 * 800) + 5000;
  const reading = await prisma.meterReading.create({ data: { meterId: meter.id, period: per, readingDate: new Date(), previousReading: 1000, currentReading: 1120, units: 120, ratePaise: 800, fixedPaise: 5000, totalPaise: total, recordedById: manager.id } });
  for (const key of ['101A', '101B']) await prisma.electricityBill.create({ data: { number: `EB-SEED-${key}`, readingId: reading.id, tenantId: created[key].id, propertyId: p.id, period: per, dueDate: new Date(Date.now() + 10 * 864e5), amountPaise: total / 2 } });
  await prisma.staff.create({ data: { propertyId: p.id, name: 'Ramesh Kumar', phone: '9810000010', role: 'Cook', salaryPaise: 1500000, joiningDate: joined } });
  await prisma.expense.create({ data: { propertyId: p.id, category: 'INTERNET', amountPaise: 80000, date: new Date(), method: 'UPI', note: 'Broadband (seed)', createdById: manager.id } });
  for (const meal of ['BREAKFAST', 'LUNCH', 'DINNER'] as const)
    for (let dow = 0; dow < 7; dow++) await prisma.foodMenu.create({ data: { propertyId: p.id, dayOfWeek: dow, meal, items: meal === 'BREAKFAST' ? 'Poha, tea' : meal === 'LUNCH' ? 'Dal, rice, roti, sabzi' : 'Roti, paneer, salad', veg: true } });
  await prisma.complaint.create({ data: { propertyId: p.id, tenantId: created['101A'].id, category: 'WIFI', title: 'Wi-Fi is slow at night', description: 'Speed drops after 10pm in room 101.' } });
  console.log('Seed: demo owner, manager, tenant, property, rooms and invoices created');
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
