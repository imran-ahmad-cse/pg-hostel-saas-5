import crypto from 'crypto';
import { env, integrations } from './env';
import { AppError } from './http';

export async function createOrder(amountPaise: number, receipt: string, notes: Record<string, string>) {
  if (!integrations.razorpay()) throw new AppError(503, 'Online payments are not configured. Ask the platform admin to activate your plan.');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(`${env.razorpay.keyId}:${env.razorpay.keySecret}`).toString('base64') },
    body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt, notes }),
  });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new AppError(502, `Payment provider error: ${body?.error?.description || res.status}`);
  return body as { id: string; amount: number };
}

const safeEq = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

// Checkout callback signature: HMAC_SHA256(order_id|payment_id, key_secret)
export const verifyPaymentSignature = (orderId: string, paymentId: string, signature: string) =>
  safeEq(crypto.createHmac('sha256', env.razorpay.keySecret).update(`${orderId}|${paymentId}`).digest('hex'), signature || '');

// Webhook signature: HMAC_SHA256(raw body, webhook_secret)
export const verifyWebhookSignature = (raw: Buffer, signature: string) =>
  !!env.razorpay.webhookSecret && safeEq(crypto.createHmac('sha256', env.razorpay.webhookSecret).update(raw).digest('hex'), signature || '');
