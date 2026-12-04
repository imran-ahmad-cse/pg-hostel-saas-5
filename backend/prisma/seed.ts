import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

// Plans are data, editable by the Super Admin later. These are only starting values.
const plans = [
  { code: 'FREE', name: 'Free', pricePaise: 0, durationDays: 36500, maxProperties: 1, maxBeds: 20, features: ['bookings'], trialDays: 0 },
  { code: 'BASIC', name: 'Basic', pricePaise: 49900, durationDays: 30, maxProperties: 2, maxBeds: 60, features: ['bookings', 'food', 'kyc'], trialDays: 14 },
  { code: 'PRO', name: 'Pro', pricePaise: 149900, durationDays: 30, maxProperties: 10, maxBeds: 500, features: ['bookings', 'food', 'kyc', 'exports'], trialDays: 14 },
  { code: 'ENTERPRISE', name: 'Enterprise', pricePaise: 499900, durationDays: 30, maxProperties: 100, maxBeds: 10000, features: ['bookings', 'food', 'kyc', 'exports'], trialDays: 30 },
];

async function main() {
  for (const p of plans) {
    await prisma.subscriptionPlan.upsert({ where: { code: p.code }, update: {}, create: { ...p, features: JSON.stringify(p.features) } });
  }
  if ((await prisma.user.count({ where: { role: 'SUPER_ADMIN' } })) > 0) { console.log('Seed: plans ready, Super Admin already exists'); return; }

  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  const name = (process.env.ADMIN_NAME || 'Platform Admin').trim();
  const fail = (msg: string) => { console.error(`\n[setup needed] ${msg}\n`); process.exit(1); };
  if (!email || !password) fail('No Super Admin exists yet.\nOpen backend/.env, fill in ADMIN_EMAIL and ADMIN_PASSWORD (8+ characters with letters and numbers), then run the command again.\nOnly the Super Admin can create owner accounts, so this first account is required.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail('ADMIN_EMAIL in backend/.env is not a valid email address.');
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) fail('ADMIN_PASSWORD must be at least 8 characters with letters and numbers.');
  await prisma.user.create({ data: { email, name, role: 'SUPER_ADMIN', status: 'ACTIVE', passwordHash: await bcrypt.hash(password, 10) } });
  console.log(`Seed: Super Admin created (${email}). You can now delete ADMIN_PASSWORD from backend/.env.`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
