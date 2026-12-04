import { prisma } from './lib/prisma';
import { notify, notifyTenant } from './lib/notify';
import { inr } from './lib/scope';
import { lockRow } from './lib/lock';

// Reminders run on a timer. Each uses a dedupe key so a user gets at most one per day per item.
export async function runReminders() {
  const today = new Date().toISOString().slice(0, 10);
  const soon = new Date(Date.now() + 7 * 864e5);
  const subs = await prisma.subscription.findMany({ where: { status: 'ACTIVE', endDate: { not: null, lt: soon } }, include: { plan: true } });
  for (const s of subs) {
    const ended = s.endDate! < new Date();
    await notify(s.ownerId, ended ? 'Subscription ended' : 'Subscription ending soon', ended ? `Your ${s.plan.name} plan ended on ${s.endDate!.toDateString()}. There is a ${s.plan.graceDays}-day grace period.` : `Your ${s.plan.name} plan ends on ${s.endDate!.toDateString()}.`, `sub-${s.id}-${today}`);
  }
  const overdue = await prisma.invoice.findMany({ where: { status: { in: ['UNPAID', 'PARTIAL'] }, dueDate: { lt: new Date() } }, take: 500 });
  for (const i of overdue) await notifyTenant(i.tenantId, 'Rent overdue', `Your rent for ${i.period} has ${inr(i.amountPaise - i.paidPaise)} pending.`, `overdue-${i.id}-${today}`);
}

// One-time automatic late fee per overdue invoice, when the property has a flat late fee configured.
export async function applyLateFees() {
  const props = await prisma.property.findMany({ where: { lateFeeFlatPaise: { gt: 0 }, deletedAt: null }, select: { id: true, lateFeeFlatPaise: true } });
  for (const p of props) {
    const overdue = await prisma.invoice.findMany({ where: { propertyId: p.id, kind: 'RENT', status: { in: ['UNPAID', 'PARTIAL'] }, dueDate: { lt: new Date() }, adjustments: { none: { auto: true } } }, take: 500 });
    for (const inv of overdue) {
      await prisma.$transaction(async (tx) => {
        await lockRow(tx, 'Invoice', inv.id);
        const cur = await tx.invoice.findUnique({ where: { id: inv.id }, include: { adjustments: { where: { auto: true } } } });
        if (!cur || cur.status === 'PAID' || cur.status === 'CANCELLED' || cur.adjustments.length) return;
        await tx.invoiceAdjustment.create({ data: { invoiceId: cur.id, type: 'LATE_FEE', amountPaise: p.lateFeeFlatPaise, reason: 'Automatic late fee for overdue rent', auto: true } });
        await tx.invoice.update({ where: { id: cur.id }, data: { amountPaise: cur.amountPaise + p.lateFeeFlatPaise } });
      });
      await notifyTenant(inv.tenantId, 'Late fee added', `A late fee of ${inr(p.lateFeeFlatPaise)} was added to your ${inv.period} rent.`);
    }
  }
}

export function startJobs() {
  const run = () => applyLateFees().then(runReminders).catch((e) => console.error('reminder job failed', e));
  setTimeout(run, 5000);
  setInterval(run, 6 * 60 * 60 * 1000);
}
