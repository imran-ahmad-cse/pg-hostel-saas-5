import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

// Creates a Super Admin, or resets the password of an existing one, from ADMIN_EMAIL / ADMIN_PASSWORD in backend/.env.
const prisma = new PrismaClient();
async function main() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  const name = (process.env.ADMIN_NAME || 'Platform Admin').trim();
  if (!email || password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (8+ characters, letters and numbers) in backend/.env first.'); process.exit(1);
  }
  const passwordHash = await bcrypt.hash(password, 10);
  const u = await prisma.user.upsert({
    where: { email },
    update: { passwordHash, role: 'SUPER_ADMIN', status: 'ACTIVE', failedLogins: 0, lockedUntil: null },
    create: { email, name, role: 'SUPER_ADMIN', status: 'ACTIVE', passwordHash },
  });
  await prisma.refreshToken.updateMany({ where: { userId: u.id, revokedAt: null }, data: { revokedAt: new Date() } });
  console.log(`Super Admin ready: ${u.email}. Delete ADMIN_PASSWORD from backend/.env now.`);
}
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
