import { prisma } from './prisma';
import { env, integrations } from './env';

async function log(userId: string | null, channel: string, recipient: string | null, subject: string, status: string, error?: string) {
  await prisma.notificationLog.create({ data: { userId, channel, recipient, subject, status, error: error ?? null } });
}

async function withTimeout(url: string, init: RequestInit) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 8000);
  try { return await fetch(url, { ...init, signal: c.signal }); } finally { clearTimeout(t); }
}

// Creates the in-app notification (deduplicated by key) and attempts the optional channels.
// Delivery results are logged truthfully: SENT, FAILED, or DISABLED (not configured / user opted out).
export async function notify(userId: string | null | undefined, title: string, body: string, dedupeKey?: string) {
  if (!userId) return;
  try {
    if (dedupeKey && (await prisma.notification.findUnique({ where: { dedupeKey } }))) return;
    await prisma.notification.create({ data: { userId, title, body, dedupeKey: dedupeKey ?? null } });
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return;

    if (!user.notifyEmail) await log(userId, 'EMAIL', user.email, title, 'DISABLED', 'User turned email off');
    else if (!integrations.resend()) await log(userId, 'EMAIL', user.email, title, 'DISABLED', 'Resend is not configured');
    else {
      try {
        const res = await withTimeout('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${env.resend.key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: env.resend.from, to: [user.email], subject: title, text: body }) });
        await log(userId, 'EMAIL', user.email, title, res.ok ? 'SENT' : 'FAILED', res.ok ? undefined : `Provider returned ${res.status}`);
      } catch (e: any) { await log(userId, 'EMAIL', user.email, title, 'FAILED', e.message); }
    }

    if (!user.notifyWhatsapp) return;
    if (!integrations.whatsapp() || !user.phone) { await log(userId, 'WHATSAPP', user.phone, title, 'DISABLED', !user.phone ? 'No phone number on file' : 'WhatsApp is not configured'); return; }
    try {
      const to = user.phone.replace(/\D/g, '');
      const res = await withTimeout(`https://graph.facebook.com/v19.0/${env.whatsapp.phoneId}/messages`, { method: 'POST', headers: { Authorization: `Bearer ${env.whatsapp.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', to: to.length === 10 ? '91' + to : to, type: 'text', text: { body: `${title}\n${body}` } }) });
      await log(userId, 'WHATSAPP', user.phone, title, res.ok ? 'SENT' : 'FAILED', res.ok ? undefined : `Provider returned ${res.status}`);
    } catch (e: any) { await log(userId, 'WHATSAPP', user.phone, title, 'FAILED', e.message); }
  } catch (e) { console.error('notify failed', e); }
}

export async function notifyTenant(tenantId: string, title: string, body: string, dedupeKey?: string) {
  const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { userId: true } });
  await notify(t?.userId, title, body, dedupeKey);
}

export async function notifyPropertyOwner(propertyId: string, title: string, body: string) {
  const p = await prisma.property.findUnique({ where: { id: propertyId }, select: { ownerId: true } });
  await notify(p?.ownerId, title, body);
}

// Direct email (used for password reset). Returns what really happened; never claims success when disabled.
export async function sendEmail(userId: string | null, to: string, subject: string, text: string): Promise<'SENT' | 'FAILED' | 'DISABLED'> {
  if (!integrations.resend()) { await log(userId, 'EMAIL', to, subject, 'DISABLED', 'Resend is not configured'); return 'DISABLED'; }
  try {
    const res = await withTimeout('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${env.resend.key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: env.resend.from, to: [to], subject, text }) });
    await log(userId, 'EMAIL', to, subject, res.ok ? 'SENT' : 'FAILED', res.ok ? undefined : `Provider returned ${res.status}`);
    return res.ok ? 'SENT' : 'FAILED';
  } catch (e: any) { await log(userId, 'EMAIL', to, subject, 'FAILED', e.message); return 'FAILED'; }
}
