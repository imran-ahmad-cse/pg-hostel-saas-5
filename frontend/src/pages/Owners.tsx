import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { api } from '../lib/api';
import { date } from '../lib/format';
import { Empty, ErrorNote, Field, Modal, PageHeader, Spinner, StatusBadge } from '../components/ui';

export default function Owners() {
  const qc = useQueryClient();
  const [add, setAdd] = useState(false);
  const [assign, setAssign] = useState<any>(null);
  const [plan, setPlan] = useState({ planCode: 'BASIC', days: '30', trial: false });
  const plans = useQuery({ queryKey: ['admin-plans'], queryFn: () => api('/admin/plans') });
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const list = useQuery({ queryKey: ['owners'], queryFn: () => api('/admin/owners') });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['owners'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); };
  const setStatus = useMutation({ mutationFn: (v: { id: string; status: string }) => api(`/admin/owners/${v.id}/status`, { method: 'PATCH', body: { status: v.status } }), onSuccess: refresh });
  const create = useMutation({ mutationFn: () => api('/admin/owners', { method: 'POST', body: f }), onSuccess: () => { refresh(); setAdd(false); setF({ name: '', email: '', password: '' }); } });
  const assignM = useMutation({ mutationFn: () => api(`/admin/owners/${assign.id}/subscription`, { method: 'POST', body: { planCode: plan.planCode, days: Number(plan.days), trial: plan.trial } }), onSuccess: () => { refresh(); setAssign(null); } });
  const rows = list.data?.data || [];

  return (
    <>
      <PageHeader title="Owners" sub="Approve, suspend and create PG owner accounts.">
        <button className="btn-primary" onClick={() => setAdd(true)}><Plus className="h-4 w-4" />Add owner</button>
      </PageHeader>
      <ErrorNote error={list.error || setStatus.error} />
      <div className="card overflow-x-auto">
        {list.isLoading ? <Spinner /> : rows.length === 0 ? <Empty title="No owners yet" /> : (
          <table className="w-full">
            <thead className="border-b border-line"><tr><th className="th">Owner</th><th className="th">Plan</th><th className="th">Usage</th><th className="th">Registered</th><th className="th">Status</th><th className="th" /></tr></thead>
            <tbody>
              {rows.map((o: any) => (
                <tr key={o.id} className="border-b border-line last:border-0">
                  <td className="td"><p className="font-semibold">{o.name}</p><p className="text-xs text-muted">{o.email}</p></td>
                  <td className="td">{o.plan}{o.planExpired && <span className="text-xs text-brand-600"> (expired)</span>}{o.planEnds && <p className="text-xs text-muted">to {date(o.planEnds)}</p>}</td><td className="td text-sm">{o.usage.properties} props · {o.usage.beds} beds</td><td className="td">{date(o.createdAt)}</td><td className="td"><StatusBadge status={o.status} /></td>
                  <td className="td text-right">
                    {o.status === 'ACTIVE' && <button className="btn-ghost !px-3 !py-1.5" onClick={() => setAssign(o)}>Plan</button>}{' '}
                    {o.status !== 'ACTIVE' && <button className="btn-primary !px-3 !py-1.5" onClick={() => setStatus.mutate({ id: o.id, status: 'ACTIVE' })}>{o.status === 'PENDING' ? 'Approve' : 'Reactivate'}</button>}
                    {o.status === 'ACTIVE' && <button className="btn-danger !px-3 !py-1.5" onClick={() => confirm(`Suspend ${o.name}? They will be signed out.`) && setStatus.mutate({ id: o.id, status: 'SUSPENDED' })}>Suspend</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {assign && (
        <Modal title={`Assign plan: ${assign.name}`} onClose={() => setAssign(null)}>
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); assignM.mutate(); }} className="space-y-3">
            <Field label="Plan"><select className="input" value={plan.planCode} onChange={(e) => setPlan({ ...plan, planCode: e.target.value })}>{plans.data?.data.map((p: any) => <option key={p.code} value={p.code}>{p.name}</option>)}</select></Field>
            <Field label="Days"><input className="input" type="number" min={1} value={plan.days} onChange={(e) => setPlan({ ...plan, days: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={plan.trial} onChange={(e) => setPlan({ ...plan, trial: e.target.checked })} />Mark as a trial</label>
            <ErrorNote error={assignM.error} /><button className="btn-primary w-full" disabled={assignM.isPending}>Assign (audited)</button>
          </form>
        </Modal>
      )}
      {add && (
        <Modal title="Add owner" onClose={() => setAdd(false)}>
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); create.mutate(); }} className="space-y-3">
            <Field label="Full name"><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="Email"><input className="input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
            <Field label="Temporary password"><input className="input" type="text" required minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} placeholder="8+ characters with a number" /></Field>
            <ErrorNote error={create.error} />
            <button className="btn-primary w-full" disabled={create.isPending}>Create owner</button>
          </form>
        </Modal>
      )}
    </>
  );
}
