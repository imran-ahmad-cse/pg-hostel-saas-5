import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Paperclip, Pencil, Plus, Trash2 } from 'lucide-react';
import { Attachments } from '../components/Attachments';
import { api, qs } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { date, label } from '../lib/format';
import { Actions, Badge, Empty, ErrorNote, Field, IconButton, Modal, PageHeader, Spinner, fieldErrors } from '../components/ui';

const tone = (s: string) => ({ OPEN: 'amber', ASSIGNED: 'blue', IN_PROGRESS: 'blue', RESOLVED: 'green', REJECTED: 'gray' } as any)[s] || 'gray';

function Create({ initial, onDone }: { initial?: any; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ category: initial?.category ?? 'PLUMBING', title: initial?.title ?? '', description: initial?.description ?? '', priority: initial?.priority ?? 'MEDIUM' });
  const m = useMutation({ mutationFn: () => (initial ? api(`/complaints/${initial.id}/mine`, { method: 'PUT', body: f }) : api('/complaints', { method: 'POST', body: f })), onSuccess: () => { qc.invalidateQueries({ queryKey: ['complaints'] }); onDone(); } });
  const fe = fieldErrors(m.error);
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Category"><select className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{['PLUMBING', 'ELECTRICITY', 'CLEANING', 'WIFI', 'FURNITURE', 'OTHER'].map((c) => <option key={c} value={c}>{label(c)}</option>)}</select></Field>
        <Field label="Priority"><select className="input" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}><option value="LOW">Low</option><option value="MEDIUM">Medium</option><option value="HIGH">High</option></select></Field>
      </div>
      <Field label="Title" error={fe.title}><input className="input" required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
      <Field label="What is the problem?" error={fe.description}><textarea className="input" rows={4} required value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      {!Object.keys(fe).length && <ErrorNote error={m.error} />}
      <button className="btn-primary w-full" disabled={m.isPending}>{initial ? 'Save' : 'Submit complaint'}</button>
    </form>
  );
}

function Manage({ c, onDone }: { c: any; onDone: () => void }) {
  const qc = useQueryClient();
  const staff = useQuery({ queryKey: ['staff', c.propertyId], queryFn: () => api('/staff' + qs({ propertyId: c.propertyId })) });
  const [f, setF] = useState({ status: c.status, assigneeId: c.assignee?.id || '', resolutionNotes: c.resolutionNotes || '' });
  const m = useMutation({ mutationFn: () => api(`/complaints/${c.id}`, { method: 'PATCH', body: { status: f.status, assigneeId: f.assigneeId || null, resolutionNotes: f.resolutionNotes || undefined } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['complaints'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); onDone(); } });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <p className="text-sm"><b>{c.title}</b><br /><span className="text-muted">{c.description}</span></p>
      <Field label="Assign to"><select className="input" value={f.assigneeId} onChange={(e) => setF({ ...f, assigneeId: e.target.value })}><option value="">Unassigned</option>{staff.data?.data.filter((s: any) => s.status === 'ACTIVE').map((s: any) => <option key={s.id} value={s.id}>{s.name} · {s.role}</option>)}</select></Field>
      <Field label="Status"><select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'REJECTED'].map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></Field>
      <Field label="Resolution notes (needed to resolve or reject)"><textarea className="input" rows={3} value={f.resolutionNotes} onChange={(e) => setF({ ...f, resolutionNotes: e.target.value })} /></Field>
      <ErrorNote error={m.error} /><button className="btn-primary w-full" disabled={m.isPending}>Save</button>
    </form>
  );
}

export default function Complaints() {
  const { user } = useAuth();
  const tenant = user!.role === 'TENANT';
  const qc2 = useQueryClient();
  const [status, setStatus] = useState(''); const [modal, setModal] = useState<any>(null);
  const q = useQuery({ queryKey: ['complaints', status], queryFn: () => api('/complaints' + qs({ status })) });
  const del = useMutation({ mutationFn: (id: string) => api(`/complaints/${id}`, { method: 'DELETE' }), onSuccess: () => qc2.invalidateQueries({ queryKey: ['complaints'] }) });
  const rows = q.data?.data || [];
  return (
    <>
      <PageHeader title="Complaints" sub={tenant ? 'Report a problem and follow its progress.' : 'Assign staff and update progress.'}>
        {tenant && <button className="btn-primary" onClick={() => setModal({ t: 'new' })}><Plus className="h-4 w-4" />New complaint</button>}
      </PageHeader>
      <div className="mb-4"><select className="input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">All</option>{['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'REJECTED'].map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></div>
      <ErrorNote error={q.error || del.error} />
      {q.isLoading ? <Spinner /> : rows.length === 0 ? <div className="card"><Empty title="No complaints" /></div> : (
        <div className="space-y-3">{rows.map((c: any) => (
          <div key={c.id} className="card p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><p className="font-semibold">{c.title}</p><p className="text-sm text-muted">{label(c.category)} · {c.priority.toLowerCase()} priority · {date(c.createdAt)}{!tenant && ` · ${c.tenant.name}`}</p></div>
              <Badge tone={tone(c.status)}>{label(c.status)}</Badge>
            </div>
            <p className="mt-2 text-sm">{c.description}</p>
            {c.assignee && <p className="mt-1 text-sm text-muted">Assigned to {c.assignee.name}</p>}
            {c.resolutionNotes && <p className="mt-1 text-sm text-muted">Note: {c.resolutionNotes}</p>}
            <div className="mt-3"><Actions>
              <IconButton icon={Paperclip} label="Photos" onClick={() => setModal({ t: 'files', c })} />
              {tenant && c.status === 'OPEN' && <><IconButton icon={Pencil} label="Edit" onClick={() => setModal({ t: 'edit', c })} /><IconButton icon={Trash2} label="Delete" tone="danger" onClick={() => confirm('Withdraw this complaint?') && del.mutate(c.id)} /></>}
              {!tenant && <button className="btn-ghost !py-1.5" onClick={() => setModal({ t: 'manage', c })}>Update</button>}
            </Actions></div>
          </div>))}</div>
      )}
      {modal?.t === 'edit' && <Modal title="Edit" onClose={() => setModal(null)}><Create initial={modal.c} onDone={() => setModal(null)} /></Modal>}
      {modal?.t === 'files' && <Modal title="Photos" onClose={() => setModal(null)}><Attachments kind="complaint" entityId={modal.c.id} canEdit={!tenant || modal.c.status === 'OPEN'} /></Modal>}
      {modal?.t === 'new' && <Modal title="New complaint" onClose={() => setModal(null)}><Create onDone={() => setModal(null)} /></Modal>}
      {modal?.t === 'manage' && <Modal title="Update complaint" onClose={() => setModal(null)}><Manage c={modal.c} onDone={() => setModal(null)} /></Modal>}
    </>
  );
}
