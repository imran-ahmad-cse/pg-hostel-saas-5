import 'dotenv/config';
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

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Demo seeding is disabled in production');
  }

  await upsertUser('admin@pgsaas.test', 'Platform Admin', 'SUPER_ADMIN', 'Admin@12345');
  const owner = await upsertUser('owner@pgsaas.test', 'Anita Kapoor', 'OWNER', 'Owner@12345', { phone: '9810000001' });
  const manager = await upsertUser('manager@pgsaas.test', 'Vikram Rao', 'MANAGER', 'Manager@12345', { ownerId: owner.id, phone: '9810000002' });

  if (await prisma.property.findFirst({ where: { ownerId: owner.id } })) { console.log('Seed: demo data already present'); return; }

  const p = await prisma.property.create({ data: { ownerId: owner.id, name: 'Sunrise PG for Men', address: '14, Shakti Nagar Main Road', city: 'Delhi', state: 'Delhi', pin: '110007', contactPhone: '9810000001', description: 'Demo property (development seed data)' } });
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
  for (const t of tenants) {
    const bedId = bedIds[t.key];
    await prisma.bed.update({ where: { id: bedId }, data: { status: 'OCCUPIED' } });
    const tenant = await prisma.tenant.create({ data: { propertyId: p.id, bedId, userId: t.userId, name: t.name, phone: t.phone, joiningDate: joined, rentPaise: t.rent, depositPaise: t.rent * 2 } });
    await prisma.bedAllocation.create({ data: { tenantId: tenant.id, bedId, startDate: joined } });
    for (const off of [-1, 0]) {
      const per = period(off); const [y, m] = per.split('-').map(Number);
      const paidInFull = off === -1 && t.name !== 'Karan Mehta';
      const inv = await prisma.invoice.create({ data: { number: `INV-${y}${String(m).padStart(2, '0')}-${t.key}`, tenantId: tenant.id, propertyId: p.id, period: per, dueDate: new Date(Date.UTC(y, m - 1, 5, 18, 29)), amountPaise: t.rent, paidPaise: paidInFull ? t.rent : 0, status: paidInFull ? 'PAID' : 'UNPAID' } });
      if (paidInFull) await prisma.payment.create({ data: { invoiceId: inv.id, amountPaise: t.rent, method: 'UPI', reference: 'SEED-UPI', recordedById: manager.id } });
    }
  }
  console.log('Seed: demo owner, manager, tenant, property, rooms and invoices created');
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
