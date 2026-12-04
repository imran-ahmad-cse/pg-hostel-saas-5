import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { date, inr } from '../lib/format';
import { Badge, ErrorNote, PageHeader, Spinner } from '../components/ui';

declare global { interface Window { Razorpay?: any } }
const loadRazorpay = () => new Promise<boolean>((resolve) => {
  if (window.Razorpay) return resolve(true);
  const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js';
  s.onload = () => resolve(true); s.onerror = () => resolve(false); document.body.appendChild(s);
});

const Bar = ({ used, max, label }: { used: number; max: number; label: string }) => (
  <div><div className="flex justify-between text-sm"><span>{label}</span><span className="text-muted">{used} of {max}</span></div><div className="mt-1 h-2 rounded-full bg-line"><div className="h-2 rounded-full bg-brand-600" style={{ width: `${Math.min(100, (used / max) * 100)}%` }} /></div></div>
);
const FEATURE: Record<string, string> = { bookings: 'Public booking enquiries', food: 'Food and mess', kyc: 'KYC document storage', exports: 'Excel, CSV and reports' };

export default function Subscription() {
  const qc = useQueryClient();
  const [msg, setMsg] = useState('');
  const me = useQuery({ queryKey: ['sub-me'], queryFn: () => api('/subscriptions/me') });
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => api('/subscriptions/plans') });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['sub-me'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); };
  const downgrade = useMutation({ mutationFn: () => api('/subscriptions/downgrade-free', { method: 'POST' }), onSuccess: refresh });
  const upgrade = useMutation({
    mutationFn: async (code: string) => {
      const c = (await api('/subscriptions/checkout', { method: 'POST', body: { planCode: code } })).data;
      if (!(await loadRazorpay())) throw new Error('Could not load the payment window. Check your connection.');
      await new Promise<void>((resolve, reject) => {
        const rz = new window.Razorpay({ key: c.keyId, amount: c.amountPaise, currency: 'INR', order_id: c.orderId, name: 'PG Manager', description: `${c.planName} plan`,
          handler: async (r: any) => { try { await api('/subscriptions/verify', { method: 'POST', body: { orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature } }); setMsg('Payment verified. Your plan is active.'); resolve(); } catch (e) { reject(e); } },
          modal: { ondismiss: () => reject(new Error('Payment window closed. You have not been charged.')) } });
        rz.open();
      });
    }, onSuccess: refresh,
  });
  if (me.isLoading || plans.isLoading) return <Spinner />;
  const s = me.data.data;
  return (
    <>
      <PageHeader title="Subscription" sub="Your plan, limits and billing." />
      <ErrorNote error={me.error || downgrade.error || upgrade.error} />
      {msg && <p className="mb-4 rounded-lg bg-green-100 px-3 py-2 text-sm text-green-800 dark:bg-green-950 dark:text-green-300">{msg}</p>}
      {(s.expired || s.inGrace) && <p className="mb-4 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-700">{s.expired ? 'Your plan has expired and the Free plan limits now apply.' : 'Your plan has ended. You are in the grace period. Renew to keep your features.'}</p>}
      <div className="card mb-6 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm text-muted">Current plan</p><p className="text-2xl font-bold">{s.plan.name} {s.isTrial && <Badge tone="blue">Trial</Badge>}</p></div>
          <p className="text-sm text-muted">{s.endDate ? `${s.daysLeft >= 0 ? `Renews or ends ${date(s.endDate)} (${s.daysLeft} days)` : `Ended ${date(s.endDate)}`}` : 'No expiry'}</p></div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2"><Bar label="Properties" used={s.usage.properties} max={s.plan.maxProperties} /><Bar label="Beds" used={s.usage.beds} max={s.plan.maxBeds} /></div>
      </div>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {plans.data.data.map((p: any) => { const current = p.code === s.plan.code; return (
          <div key={p.id} className={`card flex flex-col p-4 ${current ? 'border-brand-600 ring-2 ring-brand-600/30' : ''}`}>
            <p className="font-bold">{p.name}</p><p className="mt-1 text-2xl font-bold">{p.pricePaise ? inr(p.pricePaise) : 'Free'}<span className="text-sm font-normal text-muted">{p.pricePaise ? ` / ${p.durationDays} days` : ''}</span></p>
            <ul className="mt-3 flex-1 space-y-1 text-sm"><li>Up to {p.maxProperties} properties</li><li>Up to {p.maxBeds} beds</li>{p.features.map((f: string) => <li key={f}>{FEATURE[f] || f}</li>)}</ul>
            {current ? <span className="mt-4 text-center text-sm font-semibold text-brand-600">Current plan</span> : p.pricePaise === 0 ? <button className="btn-ghost mt-4" disabled={downgrade.isPending} onClick={() => confirm('Switch to the Free plan? Paid features will stop working.') && downgrade.mutate()}>Switch to Free</button>
              : s.onlinePaymentsEnabled ? <button className="btn-primary mt-4" disabled={upgrade.isPending} onClick={() => { setMsg(''); upgrade.mutate(p.code); }}>Pay {inr(p.pricePaise)}</button> : <p className="mt-4 text-xs text-muted">Online payment is not set up on this platform yet. Ask the platform admin to activate this plan.</p>}
          </div>); })}
      </div>
      <h2 className="mb-2 mt-8 font-semibold">Payment history</h2>
      <div className="card">{s.payments.length === 0 ? <p className="p-4 text-sm text-muted">No payments yet.</p> : s.payments.map((p: any) => <div key={p.id} className="flex justify-between border-b border-line px-4 py-3 text-sm last:border-0"><span>{date(p.createdAt)}</span><span>{inr(p.amountPaise)} · <Badge tone={p.status === 'PAID' ? 'green' : p.status === 'FAILED' ? 'red' : 'amber'}>{p.status.toLowerCase()}</Badge></span></div>)}</div>
    </>
  );
}
