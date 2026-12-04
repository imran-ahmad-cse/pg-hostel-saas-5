import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { env, integrations } from '../lib/env';
import { AppError, asyncHandler, audit, parse } from '../lib/http';
import { authenticate, requireRole } from '../middleware/auth';
import { effectivePlan, usage } from '../lib/plan';
import { createOrder, verifyPaymentSignature, verifyWebhookSignature } from '../lib/razorpay';
import { notify } from '../lib/notify';

const router = Router();

// Idempotent: safe to call from both the checkout callback and the webhook, any number of times.
export async function activatePaidOrder(orderId: string, paymentId: string) {
  return prisma.$transaction(async (tx) => {
    const pay = await tx.subscriptionPayment.findUnique({ where: { gatewayOrderId: orderId } });
    if (!pay) throw new AppError(404, 'Unknown order');
    if (pay.status === 'PAID') return { already: true, ownerId: pay.ownerId };
    const plan = await tx.subscriptionPlan.findUnique({ where: { id: pay.planId } });
    if (!plan) throw new AppError(404, 'Plan not found');
    await tx.subscriptionPayment.update({ where: { id: pay.id }, data: { status: 'PAID', gatewayPaymentId: paymentId, paidAt: new Date() } });
    await tx.subscription.updateMany({ where: { ownerId: pay.ownerId, status: 'ACTIVE' }, data: { status: 'CANCELLED' } });
    await tx.subscription.create({ data: { ownerId: pay.ownerId, planId: plan.id, endDate: new Date(Date.now() + plan.durationDays * 864e5) } });
    return { already: false, ownerId: pay.ownerId };
  });
}

// Razorpay webhook (public, signature-verified against the raw body).
router.post('/webhook', asyncHandler(async (req, res) => {
  const raw: Buffer | undefined = (req as any).rawBody;
  if (!raw || !verifyWebhookSignature(raw, String(req.headers['x-razorpay-signature'] || ''))) throw new AppError(400, 'Invalid signature');
  const ev = req.body;
  if (ev?.event === 'payment.captured' || ev?.event === 'order.paid') {
    const pay = ev.payload?.payment?.entity;
    if (pay?.order_id && pay?.id) {
      try { await activatePaidOrder(pay.order_id, pay.id); } catch (e) { if (!(e instanceof AppError && e.status === 404)) throw e; }
    }
  }
  res.json({ received: true });
}));

router.use(authenticate);

router.get('/plans', asyncHandler(async (_req, res) => {
  const plans = await prisma.subscriptionPlan.findMany({ where: { active: true }, orderBy: { pricePaise: 'asc' } });
  res.json({ data: plans.map((p) => ({ ...p, features: JSON.parse(p.features) })) });
}));

router.get('/me', requireRole('OWNER'), asyncHandler(async (req, res) => {
  const [p, u, payments] = await Promise.all([
    effectivePlan(req.user!.id), usage(req.user!.id),
    prisma.subscriptionPayment.findMany({ where: { ownerId: req.user!.id }, orderBy: { createdAt: 'desc' }, take: 20 }),
  ]);
  const daysLeft = p.endDate ? Math.ceil((+p.endDate - Date.now()) / 864e5) : null;
  res.json({ data: { plan: { ...p.plan, features: p.features }, isTrial: p.isTrial, endDate: p.endDate, daysLeft, inGrace: p.inGrace, expired: p.expired, usage: u, payments, onlinePaymentsEnabled: integrations.razorpay() } });
}));

router.post('/checkout', requireRole('OWNER'), asyncHandler(async (req, res) => {
  const { planCode } = parse(z.object({ planCode: z.string() }), req.body);
  const plan = await prisma.subscriptionPlan.findFirst({ where: { code: planCode, active: true } });
  if (!plan) throw new AppError(404, 'Plan not found');
  if (plan.pricePaise === 0) throw new AppError(400, 'This plan is free. Use "Switch to free" instead.');
  const row = await prisma.subscriptionPayment.create({ data: { ownerId: req.user!.id, planId: plan.id, amountPaise: plan.pricePaise } });
  try {
    const order = await createOrder(plan.pricePaise, row.id.slice(0, 40), { subscriptionPaymentId: row.id });
    await prisma.subscriptionPayment.update({ where: { id: row.id }, data: { gatewayOrderId: order.id } });
    res.status(201).json({ data: { orderId: order.id, amountPaise: plan.pricePaise, keyId: env.razorpay.keyId, planName: plan.name } });
  } catch (e) { await prisma.subscriptionPayment.update({ where: { id: row.id }, data: { status: 'FAILED' } }); throw e; }
}));

// Never trusts the browser: the signature is verified with the secret key on the server.
router.post('/verify', requireRole('OWNER'), asyncHandler(async (req, res) => {
  const b = parse(z.object({ orderId: z.string(), paymentId: z.string(), signature: z.string() }), req.body);
  const pay = await prisma.subscriptionPayment.findUnique({ where: { gatewayOrderId: b.orderId } });
  if (!pay || pay.ownerId !== req.user!.id) throw new AppError(404, 'Order not found');
  if (!verifyPaymentSignature(b.orderId, b.paymentId, b.signature)) throw new AppError(400, 'Payment could not be verified');
  const r = await activatePaidOrder(b.orderId, b.paymentId);
  if (!r.already) await notify(req.user!.id, 'Subscription activated', 'Your payment was verified and your plan is active.');
  res.json({ data: { activated: true } });
}));

router.post('/downgrade-free', requireRole('OWNER'), asyncHandler(async (req, res) => {
  const free = await prisma.subscriptionPlan.findUnique({ where: { code: 'FREE' } });
  const u = await usage(req.user!.id);
  if (u.properties > free!.maxProperties || u.beds > free!.maxBeds) throw new AppError(409, `The Free plan allows ${free!.maxProperties} property and ${free!.maxBeds} beds. You currently use ${u.properties} and ${u.beds}.`);
  await prisma.subscription.updateMany({ where: { ownerId: req.user!.id, status: 'ACTIVE' }, data: { status: 'CANCELLED' } });
  await audit(prisma, req.user!.id, 'DOWNGRADE_FREE', 'Subscription');
  res.json({ data: { ok: true } });
}));

export default router;
