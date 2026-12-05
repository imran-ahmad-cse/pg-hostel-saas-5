import { prisma } from './prisma';
import { AuthUser } from '../middleware/auth';
import { AppError } from './http';

// Property-level authorization. SUPER_ADMIN deliberately gets no customer data access.
export async function accessiblePropertyIds(u: AuthUser): Promise<string[]> {
  if (u.role === 'OWNER') {
    const rows = await prisma.property.findMany({ where: { ownerId: u.id, deletedAt: null }, select: { id: true } });
    return rows.map((r) => r.id);
  }
  if (u.role === 'MANAGER') {
    const rows = await prisma.propertyMember.findMany({
      where: { userId: u.id, property: { deletedAt: null, ownerId: u.ownerId ?? '' } },
      select: { propertyId: true },
    });
    return rows.map((r) => r.propertyId);
  }
  if (u.role === 'TENANT') {
    const t = await prisma.tenant.findUnique({ where: { userId: u.id }, select: { propertyId: true } });
    return t ? [t.propertyId] : [];
  }
  return [];
}

export async function assertProperty(u: AuthUser, propertyId: string) {
  const ids = await accessiblePropertyIds(u);
  if (!propertyId || !ids.includes(propertyId)) throw new AppError(404, 'Property not found');
}
