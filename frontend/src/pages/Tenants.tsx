import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, FileText, LogOut, Pencil, Plus, Search } from 'lucide-react';
import { api, qs } from '../lib/api';
import { toBase64 } from '../components/PropertyPicker';
import { date, inr, label } from '../lib/format';
import { Actions, Empty, ErrorNote, Field, IconButton, Modal, PageHeader, Spinner, StatusBadge, fieldErrors } from '../components/ui';

const today = () => new Date().toISOString().slice(0, 10);
const refreshAll = (qc: any) => ['tenants', 'beds-free', 'dashboard', 'properties', 'rooms', 'deposits', 'bookings'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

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
  const [f, setF] = useState<any>({ propertyId: properties[0]?.id || '', bedId: '', bookingId: '', name: '', phone: '', email: '', joiningDate: today(), createLogin: true, idType: '', idNumber: '', guardianName: '', guardianPhone: '' });
  const bookings = useQuery({ queryKey: ['bookings', f.propertyId, 'CONFIRMED'], queryFn: () => api('/bookings' + qs({ propertyId: f.propertyId, status: 'CONFIRMED' })), enabled: !!f.propertyId });
  const m = useMutation({ mutationFn: () => api('/tenants', { method: 'POST', body: { ...f, bookingId: f.bookingId || undefined, idType: f.idType || undefined, idNumber: f.idNumber || undefined } }), onSuccess: () => refreshAll(qc) });
  const fe = fieldErrors(m.error);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const pickBooking = (id: string) => {
    const b = bookings.data?.data.find((x: any) => x.id === id);
    setF(b ? { ...f, bookingId: id, bedId: b.bedId, name: b.name, phone: b.phone, email: b.email || '' } : { ...f, bookingId: '', bedId: '' });
  };

  if (m.isSuccess) return (
    <div className="space-y-4">
      <p className="rounded-lg bg-green-100 px-3 py-2 text-sm text-green-800 dark:bg-green-950 dark:text-green-300">Tenant added and bed allocated. Add the deposit under Deposits when it is collected.</p>
      {m.data.tempPassword && (
        <div className="rounded-lg border border-line p-3 text-sm"><p className="font-semibold">Tenant login</p><p className="mt-1">Email: {f.email}</p><p>Temporary password: <code className="font-mono font-semibold">{m.data.tempPassword}</code></p><p className="mt-2 text-xs text-muted">Shown once. Share it with the tenant and ask them to change it from Account.</p></div>
      )}
      <button className="btn-primary w-full" onClick={onDone}>Done</button>
    </div>
  );
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <Field label="Property"><select className="input" value={f.propertyId} onChange={(e) => setF({ ...f, propertyId: e.target.value, bedId: '', bookingId: '' })}>{properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      {!!bookings.data?.data.length && <Field label="From a confirmed booking (optional)"><select className="input" value={f.bookingId} onChange={(e) => pickBooking(e.target.value)}><option value="">Not from a booking</option>{bookings.data.data.map((b: any) => <option key={b.id} value={b.id}>{b.name} · move-in {date(b.moveInDate)}</option>)}</select></Field>}
      <Field label="Bed" error={fe.bedId}>{f.bookingId ? <p className="input bg-bg text-muted">Held for this booking</p> : <BedSelect propertyId={f.propertyId} value={f.bedId} onChange={(v) => setF({ ...f, bedId: v })} />}</Field>
      <Field label="Full name" error={fe.name}><input className="input" required value={f.name} onChange={set('name')} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Mobile" error={fe.phone}><input className="input" required value={f.phone} onChange={set('phone')} /></Field>
        <Field label="Joining date" error={fe.joiningDate}><input className="input" type="date" required value={f.joiningDate} onChange={set('joiningDate')} /></Field>
        <Field label="Government ID type"><select className="input" value={f.idType} onChange={set('idType')}><option value="">Not collected</option>{['AADHAAR', 'PAN', 'PASSPORT', 'DRIVING_LICENSE', 'VOTER_ID'].map((t) => <option key={t} value={t}>{label(t)}</option>)}</select></Field>
        <Field label="ID number" error={fe.idNumber}><input className="input" value={f.idNumber} onChange={set('idNumber')} /></Field>
        <Field label="Guardian name"><input className="input" value={f.guardianName} onChange={set('guardianName')} /></Field>
        <Field label="Guardian phone" error={fe.guardianPhone}><input className="input" value={f.guardianPhone} onChange={set('guardianPhone')} /></Field>
      </div>
      <Field label="Email" error={fe.email}><input className="input" type="email" value={f.email} onChange={set('email')} /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.createLogin} onChange={set('createLogin')} />Create a tenant portal login (needs email)</label>
      <p className="text-xs text-muted">Rent and deposit come from the room's price. Only the last 4 characters of the ID number are stored; upload the ID itself as a private document afterwards.</p>
      {!Object.keys(fe).length && <ErrorNote error={m.error} />}
      <button className="btn-primary w-full" disabled={m.isPending}>Add tenant</button>
    </form>
  );
}

function Transfer({ tenant, onDone }: { tenant: any; onDone: () => void }) {
  const qc = useQueryClient();
  const [bedId, setBedId] = useState('');
  const m = useMutation({ mutationFn: () => api(`/tenants/${tenant.id}/transfer`, { method: 'POST', body: { bedId } }), onSuccess: () => { refreshAll(qc); onDone(); } });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <p className="text-sm text-muted">Move {tenant.name} from Room {tenant.bed?.room.number} · Bed {tenant.bed?.label}. Rent stays unchanged.</p>
      <Field label="New bed"><BedSelect propertyId={tenant.propertyId} value={bedId} onChange={setBedId} /></Field>
      <ErrorNote error={m.error} />
      <button className="btn-primary w-full" disabled={m.isPending || !bedId}>Transfer tenant</button>
    </form>
  );
}

// Checkout: dues must be clear, then deductions and the refund are settled against the deposit ledger.
function Checkout({ tenant, onDone }: { tenant: any; onDone: () => void }) {
  const qc = useQueryClient();
  const ledger = useQuery({ queryKey: ['deposits', 'ledger', tenant.id], queryFn: () => api('/deposits' + qs({ tenantId: tenant.id })) });
  const [f, setF] = useState({ deduction: '0', reason: '', method: 'CASH' });
  const m = useMutation({ mutationFn: () => api(`/tenants/${tenant.id}/checkout`, { method: 'POST', body: { deductionPaise: Math.round(Number(f.deduction || 0) * 100), deductionReason: f.reason || undefined, refundMethod: f.method } }), onSuccess: () => refreshAll(qc) });
  if (ledger.isLoading) return <Spinner />;
  const held = ledger.data?.data.summary.balancePaise ?? 0;
  const ded = Math.round(Number(f.deduction || 0) * 100);
  if (m.isSuccess) { const s = m.data.data.settlement; return (
    <div className="space-y-3"><p className="rounded-lg bg-green-100 px-3 py-2 text-sm text-green-800 dark:bg-green-950 dark:text-green-300">{tenant.name} is checked out and the bed is free again.</p>
      <div className="card p-3 text-sm"><p>Deposit held: {inr(s.heldPaise)}</p><p>Deductions: {inr(s.deductionPaise)}</p><p className="font-bold">Refunded: {inr(s.refundPaise)}</p></div><button className="btn-primary w-full" onClick={onDone}>Done</button></div>); }
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <p className="text-sm text-muted">Rent and electricity dues must be cleared first. Deposit currently held: <b className="text-ink">{inr(held)}</b></p>
      <Field label="Deductions (₹) for damage or other dues"><input className="input" type="number" min="0" step="0.01" value={f.deduction} onChange={(e) => setF({ ...f, deduction: e.target.value })} /></Field>
      {ded > 0 && <Field label="Reason for deduction"><input className="input" required value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>}
      {held - ded > 0 && <Field label="Refund method"><select className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}><option value="CASH">Cash</option><option value="UPI">UPI</option><option value="BANK_TRANSFER">Bank transfer</option></select></Field>}
      <p className="rounded-lg bg-brand-50 p-3 text-sm">Refund to tenant: <b>{inr(Math.max(0, held - ded))}</b></p>
      <ErrorNote error={m.error} />
      <button className="btn-danger w-full" disabled={m.isPending}>Finalize checkout and release bed</button>
    </form>
  );
}

function EditTenant({ tenant, onDone }: { tenant: any; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<any>({ name: tenant.name, phone: tenant.phone, email: tenant.email ?? '', guardianName: tenant.guardianName ?? '', guardianPhone: tenant.guardianPhone ?? '', idType: tenant.idType ?? '', idNumber: '', status: tenant.status });
  const body: any = { name: f.name, phone: f.phone, email: f.email, guardianName: f.guardianName, guardianPhone: f.guardianPhone, status: f.status, ...(f.idType ? { idType: f.idType } : {}), ...(f.idNumber ? { idNumber: f.idNumber } : {}) };
  const m = useMutation({ mutationFn: () => api(`/tenants/${tenant.id}`, { method: 'PATCH', body: body }), onSuccess: () => { refreshAll(qc); onDone(); } });
  const fe = fieldErrors(m.error); const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <Field label="Full name" error={fe.name}><input className="input" required value={f.name} onChange={set('name')} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Mobile" error={fe.phone}><input className="input" required value={f.phone} onChange={set('phone')} /></Field>
        <Field label="Email" error={fe.email}><input className="input" type="email" value={f.email} onChange={set('email')} /></Field>
        <Field label="Guardian name"><input className="input" value={f.guardianName} onChange={set('guardianName')} /></Field>
        <Field label="Guardian phone" error={fe.guardianPhone}><input className="input" value={f.guardianPhone} onChange={set('guardianPhone')} /></Field>
        <Field label="Government ID type"><select className="input" value={f.idType} onChange={set('idType')}><option value="">Not collected</option>{['AADHAAR', 'PAN', 'PASSPORT', 'DRIVING_LICENSE', 'VOTER_ID'].map((t) => <option key={t} value={t}>{label(t)}</option>)}</select></Field>
        <Field label="New ID number (leave empty to keep)" error={fe.idNumber}><input className="input" value={f.idNumber} onChange={set('idNumber')} /></Field>
      </div>
      <Field label="Status"><select className="input" value={f.status} onChange={set('status')}><option value="ACTIVE">Active</option><option value="NOTICE_PERIOD">Notice period</option></select></Field>
      {!Object.keys(fe).length && <ErrorNote error={m.error} />}<button className="btn-primary w-full" disabled={m.isPending}>Save</button>
    </form>
  );
}

function Documents({ tenant }: { tenant: any }) {
  const qc = useQueryClient();
  const [docType, setDocType] = useState('AADHAAR'); const [file, setFile] = useState<File | null>(null);
  const list = useQuery({ queryKey: ['docs', tenant.id], queryFn: () => api(`/documents/tenant/${tenant.id}`) });
  const up = useMutation({ mutationFn: async () => api(`/documents/tenant/${tenant.id}`, { method: 'POST', body: { docType, filename: file!.name, mime: file!.type, dataBase64: await toBase64(file!) } }), onSuccess: () => { setFile(null); qc.invalidateQueries({ queryKey: ['docs', tenant.id] }); } });
  const del = useMutation({ mutationFn: (id: string) => api(`/documents/file/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['docs', tenant.id] }) });
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Private files. Only people with access to this property can open them, and each view is logged. JPG, PNG or PDF, up to 5 MB.</p>
      {list.isLoading ? <Spinner /> : !list.data?.data.length ? <Empty title="No documents yet" /> : list.data.data.map((d: any) => (
        <div key={d.id} className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-sm"><span><b>{label(d.docType)}</b> · {d.filename} · {Math.round(d.size / 1024)} KB</span>
          <span className="flex gap-2"><a className="btn-ghost !px-3 !py-1" href={`/api/documents/file/${d.id}`} target="_blank" rel="noreferrer"><FileText className="h-4 w-4" />View</a><button className="btn-danger !px-3 !py-1" onClick={() => confirm('Delete this document?') && del.mutate(d.id)}>Delete</button></span></div>))}
      <form onSubmit={(e) => { e.preventDefault(); up.mutate(); }} className="space-y-3 border-t border-line pt-4">
        <div className="grid grid-cols-2 gap-3"><Field label="Document type"><select className="input" value={docType} onChange={(e) => setDocType(e.target.value)}>{['AADHAAR', 'PAN', 'PASSPORT', 'DRIVING_LICENSE', 'PHOTO', 'AGREEMENT', 'OTHER'].map((t) => <option key={t} value={t}>{label(t)}</option>)}</select></Field>
          <Field label="File"><input className="input" type="file" accept="image/jpeg,image/png,application/pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} /></Field></div>
        <ErrorNote error={up.error || del.error} />
        <button className="btn-primary w-full" disabled={!file || up.isPending}>Upload</button>
      </form>
    </div>
  );
}

export default function Tenants() {
  const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [page, setPage] = useState(1);
  const [modal, setModal] = useState<{ t: string; tenant?: any } | null>(null);
  const props = useQuery({ queryKey: ['properties'], queryFn: () => api('/properties') });
  const list = useQuery({ queryKey: ['tenants', q, status, page], queryFn: () => api('/tenants' + qs({ q, status, page })) });
  const rows = list.data?.data || []; const meta = list.data?.meta; const properties = props.data?.data || [];
  const close = () => setModal(null);
  return (
    <>
      <PageHeader title="Tenants" sub="Register tenants, move beds, store KYC and check them out.">
        <button className="btn-primary" disabled={!properties.length} onClick={() => setModal({ t: 'add' })}><Plus className="h-4 w-4" />Add tenant</button>
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-[200px] flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted" /><input className="input !pl-9" placeholder="Search name, phone or email" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
        <select className="input !w-auto" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Filter by status"><option value="">All statuses</option><option value="ACTIVE">Active</option><option value="NOTICE_PERIOD">Notice period</option><option value="CHECKED_OUT">Checked out</option></select>
      </div>
      <ErrorNote error={list.error} />
      <div className="card overflow-x-auto">
        {list.isLoading ? <Spinner /> : rows.length === 0 ? <Empty title="No tenants found" hint="Add a tenant to allocate a bed." /> : (
          <table className="w-full"><thead className="border-b border-line"><tr><th className="th">Tenant</th><th className="th">Room / bed</th><th className="th">Rent</th><th className="th">Joined</th><th className="th">Status</th><th className="th" /></tr></thead>
            <tbody>{rows.map((t: any) => (
              <tr key={t.id} className="border-b border-line last:border-0">
                <td className="td"><p className="font-semibold">{t.name}</p><p className="text-xs text-muted">{t.phone}{t.idType ? ` · ${label(t.idType)} ••${t.idLast4}` : ''}</p></td>
                <td className="td">{t.bed ? `${t.bed.room.number} · ${t.bed.label}` : '—'}<p className="text-xs text-muted">{t.property.name}</p></td>
                <td className="td">{inr(t.rentPaise)}</td><td className="td">{date(t.joiningDate)}</td><td className="td"><StatusBadge status={t.status} /></td>
                <td className="td"><Actions>
                  <IconButton icon={FileText} label="Documents" onClick={() => setModal({ t: 'docs', tenant: t })} />
                  {t.status !== 'CHECKED_OUT' && <>
                    <IconButton icon={Pencil} label="Edit" onClick={() => setModal({ t: 'edit', tenant: t })} />
                    <IconButton icon={ArrowRightLeft} label="Move bed" onClick={() => setModal({ t: 'move', tenant: t })} />
                    <IconButton icon={LogOut} label="Check out" tone="danger" onClick={() => setModal({ t: 'out', tenant: t })} />
                  </>}
                </Actions></td>
              </tr>))}</tbody></table>
        )}
      </div>
      {meta && meta.total > meta.pageSize && (
        <div className="mt-4 flex items-center justify-between text-sm"><span className="text-muted">Page {meta.page} of {Math.ceil(meta.total / meta.pageSize)}</span>
          <div className="flex gap-2"><button className="btn-ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><button className="btn-ghost" disabled={page * meta.pageSize >= meta.total} onClick={() => setPage(page + 1)}>Next</button></div></div>
      )}
      {modal?.t === 'add' && <Modal title="Add tenant" onClose={close}><AddTenant properties={properties} onDone={close} /></Modal>}
      {modal?.t === 'edit' && <Modal title="Edit" onClose={close}><EditTenant tenant={modal.tenant} onDone={close} /></Modal>}
      {modal?.t === 'move' && <Modal title="Move to another bed" onClose={close}><Transfer tenant={modal.tenant} onDone={close} /></Modal>}
      {modal?.t === 'out' && <Modal title={`Check out ${modal.tenant.name}`} onClose={close}><Checkout tenant={modal.tenant} onDone={close} /></Modal>}
      {modal?.t === 'docs' && <Modal title={`${modal.tenant.name}: documents`} onClose={close}><Documents tenant={modal.tenant} /></Modal>}
    </>
  );
}
