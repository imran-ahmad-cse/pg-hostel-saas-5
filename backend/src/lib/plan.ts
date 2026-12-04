import { prisma } from './prisma';
import { AppError } from './http';

export type Feature = 'bookings' | 'food' | 'kyc' | 'exports';

// The plan that applies to an owner right now. No subscription, or one that ended beyond its grace period, falls back to FREE.
export async function effectivePlan(ownerId: string) {
  const sub = await prisma.subscription.findFirst({ where: { ownerId, status: 'ACTIVE' }, orderBy: { createdAt: 'desc' }, include: { plan: true } });
  const free = await prisma.subscriptionPlan.findUnique({ where: { code: 'FREE' } });
  let plan = free!, expired = false, inGrace = false, endDate: Date | null = null, isTrial = false;
  if (sub) {
    endDate = sub.endDate; isTrial = sub.isTrial;
    const graceEnd = sub.endDate ? new Date(+sub.endDate + sub.plan.graceDays * 864e5) : null;
    if (!sub.endDate || new Date() <= graceEnd!) { plan = sub.plan; inGrace = !!sub.endDate && new Date() > sub.endDate; }
    else expired = true;
  }
  return { plan, features: JSON.parse(plan.features || '[]') as string[], expired, inGrace, endDate, isTrial, subscriptionId: sub?.id ?? null };
}

export async function assertFeature(ownerId: string | null, feature: Feature) {
  if (!ownerId) throw new AppError(403, 'No owner account found');
  const p = await effectivePlan(ownerId);
  if (!p.features.includes(feature)) throw new AppError(402, `Your ${p.plan.name} plan does not include this feature. Upgrade under Subscription.`);
}

export async function usage(ownerId: string) {
  const [properties, beds] = await Promise.all([
    prisma.property.count({ where: { ownerId, deletedAt: null } }),
    prisma.bed.count({ where: { room: { property: { ownerId, deletedAt: null } } } }),
  ]);
  return { properties, beds };
}

export async function assertLimit(ownerId: string | null, kind: 'properties' | 'beds', adding = 1) {
  if (!ownerId) throw new AppError(403, 'No owner account found');
  const [p, u] = await Promise.all([effectivePlan(ownerId), usage(ownerId)]);
  const limit = kind === 'properties' ? p.plan.maxProperties : p.plan.maxBeds;
  if (u[kind] + adding > limit) throw new AppError(402, `Your ${p.plan.name} plan allows up to ${limit} ${kind}. Upgrade under Subscription to add more.`);
}
