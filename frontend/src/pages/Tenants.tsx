import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { api, qs } from '../lib/api';
import { date, inr } from '../lib/format';
import { Empty, ErrorNote, Field, Modal, PageHeader, Spinner, StatusBadge, fieldErrors } from '../components/ui';

const today = () => new Date().toISOString().slice(0, 10);

function BedSelect({ propertyId, value, onChange }: { propertyId: string; value: string; onChange: (v: string) => void }) {
  const beds = useQuery({ queryKey: ['beds-free', propertyId], queryFn: () => api('/beds' + qs({ propertyId, status: 'AVAILABLE' })), enabled: !!propertyId });
  return (
    <select className="input" required value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{beds.isLoading ? 'Loading…' : (beds.data?.data.length ? 'Choose a bed' : 'No beds available')}</option>
      {beds.data?.data.map((b: any) => <option key={b.id} value={b.id}>Room {b.room.number} · Bed {b.label} · {inr(b.room.rentPaise)}/mo</option>)}
    </select>
  );
}

function AddTenant({ properties, onDone }: { properties: any[]; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ propertyId: properties[0]?.id || '', bedId: '', name: '', phone: '', email: '', joiningDate: today(), createLogin: true });
  const m = useMutation({ mutationFn: () => api('/tenants', { method: 'POST', body: f }), onSuccess: () => { ['tenants', 'beds-free', 'dashboard', 'properties', 'rooms'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); } });
  const fe = fieldErrors(m.error);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  if (m.isSuccess) return (
    <div className="space-y-4">
      <p className="rounded-lg bg-green-100 px-3 py-2 text-sm text-green-800 dark:bg-green-950 dark:text-green-300">Tenant added and bed allocated.</p>
      {m.data.tempPassword && (
        <div className="rounded-lg border border-line p-3 text-sm">
          <p className="font-semibold">Tenant login</p>
          <p className="mt-1">Email: {f.email}</p><p>Temporary password: <code className="font-mono font-semibold">{m.data.tempPassword}</code></p>
          <p className="mt-2 text-xs text-muted">Shown once. Share it with the tenant and ask them to change it from Account.</p>
        </div>
      )}
      <button className="btn-primary w-full" onClick={onDone}>Done</button>
    </div>
  );
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <Field label="Property"><select className="input" value={f.propertyId} onChange={(e) => setF({ ...f, propertyId: e.target.value, bedId: '' })}>{properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <Field label="Bed" error={fe.bedId}><BedSelect propertyId={f.propertyId} value={f.bedId} onChange={(v) => setF({ ...f, bedId: v })} /></Field>
      <Field label="Full name" error={fe.name}><input className="input" required value={f.name} onChange={set('name')} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Mobile" error={fe.phone}><input className="input" required value={f.phone} onChange={set('phone')} /></Field>
        <Field label="Joining date" error={fe.joiningDate}><input className="input" type="date" required value={f.joiningDate} onChange={set('joiningDate')} /></Field>
      </div>
      <Field label="Email" error={fe.email}><input className="input" type="email" value={f.email} onChange={set('email')} /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.createLogin} onChange={set('createLogin')} />Create a tenant portal login (needs email)</label>
      <p className="text-xs text-muted">Rent and deposit are taken from the room's price.</p>
      {!Object.keys(fe).length && <ErrorNote error={m.error} />}
      <button className="btn-primary w-full" disabled={m.isPending}>Add tenant</button>
    </form>
  );
}

function Transfer({ tenant, onDone }: { tenant: any; onDone: () => void }) {
  const qc = useQueryClient();
  const [bedId, setBedId] = useState('');
  const m = useMutation({ mutationFn: () => api(`/tenants/${tenant.id}/transfer`, { method: 'POST', body: { bedId } }), onSuccess: () => { ['tenants', 'beds-free', 'rooms', 'properties'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); onDone(); } });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <p className="text-sm text-muted">Move {tenant.name} from Room {tenant.bed?.room.number} · Bed {tenant.bed?.label}. Rent stays unchanged.</p>
      <Field label="New bed"><BedSelect propertyId={tenant.propertyId} value={bedId} onChange={setBedId} /></Field>
      <ErrorNote error={m.error} />
      <button className="btn-primary w-full" disabled={m.isPending || !bedId}>Transfer tenant</button>
    </form>
  );
}

export default function Tenants() {
  const qc = useQueryClient();
  const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [page, setPage] = useState(1);
  const [modal, setModal] = useState<'add' | null>(null); const [transfer, setTransfer] = useState<any>(null);
  const props = useQuery({ queryKey: ['properties'], queryFn: () => api('/properties') });
  const list = useQuery({ queryKey: ['tenants', q, status, page], queryFn: () => api('/tenants' + qs({ q, status, page })) });
  const checkout = useMutation({
    mutationFn: (id: string) => api(`/tenants/${id}/checkout`, { method: 'POST' }),
    onSuccess: () => ['tenants', 'beds-free', 'rooms', 'properties', 'dashboard'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })),
  });
  const rows = list.data?.data || []; const meta = list.data?.meta;
  const properties = props.data?.data || [];

  return (
    <>
      <PageHeader title="Tenants" sub="Register tenants, move beds and check them out.">
        <button className="btn-primary" disabled={!properties.length} onClick={() => setModal('add')}><Plus className="h-4 w-4" />Add tenant</button>
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-[200px] flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted" /><input className="input !pl-9" placeholder="Search name, phone or email" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
        <select className="input !w-auto" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Filter by status">
          <option value="">All statuses</option><option value="ACTIVE">Active</option><option value="NOTICE_PERIOD">Notice period</option><option value="CHECKED_OUT">Checked out</option>
        </select>
      </div>
      <ErrorNote error={list.error || checkout.error} />
      <div className="card overflow-x-auto">
        {list.isLoading ? <Spinner /> : rows.length === 0 ? <Empty title="No tenants found" hint="Add a tenant to allocate a bed." /> : (
          <table className="w-full">
            <thead className="border-b border-line"><tr><th className="th">Tenant</th><th className="th">Room / bed</th><th className="th">Rent</th><th className="th">Joined</th><th className="th">Status</th><th className="th" /></tr></thead>
            <tbody>
              {rows.map((t: any) => (
                <tr key={t.id} className="border-b border-line last:border-0">
                  <td className="td"><p className="font-semibold">{t.name}</p><p className="text-xs text-muted">{t.phone}</p></td>
                  <td className="td">{t.bed ? `${t.bed.room.number} · ${t.bed.label}` : '—'}<p className="text-xs text-muted">{t.property.name}</p></td>
                  <td className="td">{inr(t.rentPaise)}</td><td className="td">{date(t.joiningDate)}</td><td className="td"><StatusBadge status={t.status} /></td>
                  <td className="td whitespace-nowrap text-right">
                    {t.status !== 'CHECKED_OUT' && <>
                      <button className="btn-ghost !px-3 !py-1.5" onClick={() => setTransfer(t)}>Move bed</button>{' '}
                      <button className="btn-danger !px-3 !py-1.5" disabled={checkout.isPending} onClick={() => confirm(`Check out ${t.name}? Their bed will be released.`) && checkout.mutate(t.id)}>Check out</button>
                    </>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {meta && meta.total > meta.pageSize && (
        <div className="mt-4 flex items-center justify-between text-sm">
          <span className="text-muted">Page {meta.page} of {Math.ceil(meta.total / meta.pageSize)}</span>
          <div className="flex gap-2"><button className="btn-ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><button className="btn-ghost" disabled={page * meta.pageSize >= meta.total} onClick={() => setPage(page + 1)}>Next</button></div>
        </div>
      )}
      {modal === 'add' && <Modal title="Add tenant" onClose={() => setModal(null)}><AddTenant properties={properties} onDone={() => setModal(null)} /></Modal>}
      {transfer && <Modal title="Move to another bed" onClose={() => setTransfer(null)}><Transfer tenant={transfer} onDone={() => setTransfer(null)} /></Modal>}
    </>
  );
}
