import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { date, inr } from '../lib/format';
import { Empty, ErrorNote, Field, Modal, PageHeader, Spinner, Stat } from '../components/ui';

const FEATURES = ['bookings', 'food', 'kyc', 'exports'];

function Edit({ plan, onDone }: { plan: any; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<any>({ ...plan, price: plan.pricePaise / 100 });
  const m = useMutation({ mutationFn: () => api(`/admin/plans/${plan.id}`, { method: 'PUT', body: { name: f.name, pricePaise: Math.round(Number(f.price) * 100), durationDays: Number(f.durationDays), maxProperties: Number(f.maxProperties), maxBeds: Number(f.maxBeds), features: f.features, trialDays: Number(f.trialDays), graceDays: Number(f.graceDays), active: f.active } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-plans'] }); onDone(); } });
  const n = (k: string, l: string) => <Field label={l}><input className="input" type="number" min="0" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">{n('price', 'Price (₹)')}{n('durationDays', 'Duration (days)')}{n('maxProperties', 'Max properties')}{n('maxBeds', 'Max beds')}{n('trialDays', 'Trial days')}{n('graceDays', 'Grace days')}</div>
      <fieldset><legend className="mb-1 text-sm font-medium">Features</legend><div className="flex flex-wrap gap-3">{FEATURES.map((x) => <label key={x} className="flex items-center gap-1 text-sm"><input type="checkbox" checked={f.features.includes(x)} onChange={(e) => setF({ ...f, features: e.target.checked ? [...f.features, x] : f.features.filter((y: string) => y !== x) })} />{x}</label>)}</div></fieldset>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />Available to owners</label>
      <ErrorNote error={m.error} /><button className="btn-primary w-full" disabled={m.isPending}>Save plan</button>
    </form>
  );
}

export default function Plans() {
  const [edit, setEdit] = useState<any>(null);
  const plans = useQuery({ queryKey: ['admin-plans'], queryFn: () => api('/admin/plans') });
  const stats = useQuery({ queryKey: ['admin-stats'], queryFn: () => api('/admin/stats') });
  const logs = useQuery({ queryKey: ['admin-logs'], queryFn: () => api('/admin/audit-logs') });
  const s = stats.data?.data;
  return (
    <>
      <PageHeader title="Plans and platform" sub="Edit prices and limits here. Nothing is hardcoded." />
      {s && <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4"><Stat label="Subscription revenue" value={inr(s.subscriptionRevenuePaise)} hint={`${s.paidCount} payments`} /><Stat label="Active owners" value={s.owners} /><Stat label="Properties" value={s.properties} /><Stat label="Active tenants" value={s.activeTenants} /></div>}
      <ErrorNote error={plans.error} />
      <div className="card overflow-x-auto">{plans.isLoading ? <Spinner /> : (
        <table className="w-full"><thead className="border-b border-line"><tr><th className="th">Plan</th><th className="th">Price</th><th className="th">Limits</th><th className="th">Features</th><th className="th" /></tr></thead>
          <tbody>{plans.data.data.map((p: any) => <tr key={p.id} className="border-b border-line last:border-0"><td className="td font-semibold">{p.name} <span className="text-xs text-muted">{p.code}{!p.active && ' · hidden'}</span></td><td className="td">{inr(p.pricePaise)} / {p.durationDays}d</td><td className="td">{p.maxProperties} props · {p.maxBeds} beds</td><td className="td text-sm">{p.features.join(', ') || '—'}</td><td className="td text-right"><button className="btn-ghost !px-3 !py-1.5" onClick={() => setEdit(p)}>Edit</button></td></tr>)}</tbody></table>)}</div>
      <h2 className="mb-2 mt-8 font-semibold">Audit log</h2>
      <div className="card">{logs.isLoading ? <Spinner /> : logs.data.data.length === 0 ? <Empty title="No activity yet" /> : logs.data.data.slice(0, 40).map((l: any) => <div key={l.id} className="flex justify-between border-b border-line px-4 py-2 text-sm last:border-0"><span>{l.action} <span className="text-muted">{l.entity}</span></span><span className="text-muted">{date(l.createdAt)}</span></div>)}</div>
      {edit && <Modal title={`Edit ${edit.name}`} onClose={() => setEdit(null)}><Edit plan={edit} onDone={() => setEdit(null)} /></Modal>}
    </>
  );
}
