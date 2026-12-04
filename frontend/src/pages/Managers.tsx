import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { label } from '../lib/format';
import { Actions, Empty, ErrorNote, Field, IconButton, Modal, PageHeader, Spinner, StatusBadge, fieldErrors } from '../components/ui';

function Form({ initial, properties, all, onDone }: { initial?: any; properties: any[]; all: string[]; onDone: (r?: any) => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<any>({ name: initial?.name ?? '', email: initial?.email ?? '', phone: initial?.phone ?? '', propertyIds: initial?.propertyIds ?? [], permissions: initial?.permissions ?? ['tenants', 'rent', 'complaints', 'visitors'] });
  const toggle = (k: 'propertyIds' | 'permissions', v: string) => setF({ ...f, [k]: f[k].includes(v) ? f[k].filter((x: string) => x !== v) : [...f[k], v] });
  const m = useMutation({
    mutationFn: () => (initial ? api(`/managers/${initial.id}`, { method: 'PATCH', body: { name: f.name, phone: f.phone, propertyIds: f.propertyIds, permissions: f.permissions } }) : api('/managers', { method: 'POST', body: f })),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['managers'] }); onDone(r); },
  });
  const fe = fieldErrors(m.error);
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Full name" error={fe.name}><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Mobile" error={fe.phone}><input className="input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
      </div>
      <Field label="Email" error={fe.email}><input className="input" type="email" required disabled={!!initial} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
      <fieldset><legend className="mb-1 text-sm font-medium">Properties this manager can see</legend>
        <div className="flex flex-wrap gap-3">{properties.map((p) => <label key={p.id} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={f.propertyIds.includes(p.id)} onChange={() => toggle('propertyIds', p.id)} />{p.name}</label>)}</div>
        {fe.propertyIds && <span className="text-xs text-brand-600">{fe.propertyIds}</span>}
      </fieldset>
      <fieldset><legend className="mb-1 text-sm font-medium">Features this manager can use</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{all.map((k) => <label key={k} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={f.permissions.includes(k)} onChange={() => toggle('permissions', k)} />{label(k)}</label>)}</div>
        <div className="mt-2 flex gap-3 text-xs"><button type="button" className="font-semibold text-brand-600 hover:underline" onClick={() => setF({ ...f, permissions: [...all] })}>Select all</button><button type="button" className="font-semibold text-brand-600 hover:underline" onClick={() => setF({ ...f, permissions: [] })}>Clear</button></div>
      </fieldset>
      {!Object.keys(fe).length && <ErrorNote error={m.error} />}
      <button className="btn-primary w-full" disabled={m.isPending}>{initial ? 'Save' : 'Create manager'}</button>
    </form>
  );
}

export default function Managers() {
  const qc = useQueryClient();
  const [modal, setModal] = useState<{ t: string; item?: any; pw?: string } | null>(null);
  const list = useQuery({ queryKey: ['managers'], queryFn: () => api('/managers') });
  const props = useQuery({ queryKey: ['properties'], queryFn: () => api('/properties') });
  const done = () => qc.invalidateQueries({ queryKey: ['managers'] });
  const del = useMutation({ mutationFn: (id: string) => api(`/managers/${id}`, { method: 'DELETE' }), onSuccess: done });
  const status = useMutation({ mutationFn: (m: any) => api(`/managers/${m.id}`, { method: 'PATCH', body: { status: m.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' } }), onSuccess: done });
  const reset = useMutation({ mutationFn: (m: any) => api(`/managers/${m.id}/reset-password`, { method: 'POST' }), onSuccess: (r, m) => setModal({ t: 'pw', item: m, pw: r.tempPassword }) });
  const rows = list.data?.data || []; const propById = Object.fromEntries((props.data?.data || []).map((p: any) => [p.id, p.name]));
  return (
    <>
      <PageHeader title="Managers" sub="Add managers, choose their properties and what they may use.">
        <button className="btn-primary" disabled={!props.data?.data.length} onClick={() => setModal({ t: 'form' })}><Plus className="h-4 w-4" />Add manager</button>
      </PageHeader>
      <ErrorNote error={list.error || del.error || status.error || reset.error} />
      <div className="card overflow-x-auto">
        {list.isLoading ? <Spinner /> : rows.length === 0 ? <Empty title="No managers yet" hint="Managers see only the properties and features you give them." /> : (
          <table className="w-full"><thead className="border-b border-line"><tr><th className="th">Manager</th><th className="th">Properties</th><th className="th">Permissions</th><th className="th">Status</th><th className="th" /></tr></thead>
            <tbody>{rows.map((m: any) => (
              <tr key={m.id} className="border-b border-line last:border-0 align-top">
                <td className="td"><p className="font-semibold">{m.name}</p><p className="text-xs text-muted">{m.email}</p></td>
                <td className="td text-sm">{m.propertyIds.map((id: string) => propById[id]).filter(Boolean).join(', ') || '—'}</td>
                <td className="td max-w-xs text-xs text-muted">{m.permissions.map((p: string) => label(p)).join(', ') || 'None'}</td>
                <td className="td"><StatusBadge status={m.status} /></td>
                <td className="td"><Actions>
                  <IconButton icon={Pencil} label="Edit" onClick={() => setModal({ t: 'form', item: m })} />
                  <IconButton icon={KeyRound} label="Reset password" onClick={() => confirm(`Create a new temporary password for ${m.name}?`) && reset.mutate(m)} />
                  <button className="btn-ghost !px-3 !py-1.5" onClick={() => status.mutate(m)}>{m.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}</button>
                  <IconButton icon={Trash2} label="Delete" tone="danger" onClick={() => confirm(`Delete ${m.name}? This cannot be undone.`) && del.mutate(m.id)} />
                </Actions></td>
              </tr>))}</tbody></table>
        )}
      </div>
      {modal?.t === 'form' && <Modal title={modal.item ? 'Edit manager' : 'Add manager'} onClose={() => setModal(null)}>
        <Form initial={modal.item} properties={props.data?.data || []} all={list.data?.allPermissions || []} onDone={(r) => (r?.tempPassword ? setModal({ t: 'pw', item: { name: 'the new manager' }, pw: r.tempPassword }) : setModal(null))} /></Modal>}
      {modal?.t === 'pw' && <Modal title="Temporary password" onClose={() => setModal(null)}>
        <p className="text-sm">Share this with {modal.item.name}. It is shown only once, and they should change it from Account after signing in.</p>
        <p className="my-3 rounded-lg border border-line p-3 text-center font-mono text-lg font-semibold">{modal.pw}</p><button className="btn-primary w-full" onClick={() => setModal(null)}>Done</button></Modal>}
    </>
  );
}
