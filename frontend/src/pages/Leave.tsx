import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { date, label } from '../lib/format';
import { Actions, Badge, Empty, ErrorNote, Field, IconButton, Modal, PageHeader, Spinner, fieldErrors } from '../components/ui';

export default function Leave() {
  const { user } = useAuth();
  const tenant = user!.role === 'TENANT';
  const qc = useQueryClient();
  const [add, setAdd] = useState(false);
  const [f, setF] = useState({ fromDate: '', toDate: '', reason: '', emergencyContact: '' });
  const q = useQuery({ queryKey: ['leave'], queryFn: () => api('/leave') });
  const refresh = () => qc.invalidateQueries({ queryKey: ['leave'] });
  const create = useMutation({ mutationFn: () => api('/leave', { method: 'POST', body: f }), onSuccess: () => { refresh(); setAdd(false); } });
  const decide = useMutation({ mutationFn: (v: { id: string; status: string }) => api(`/leave/${v.id}/decision`, { method: 'POST', body: { status: v.status } }), onSuccess: refresh });
  const cancel = useMutation({ mutationFn: (id: string) => api(`/leave/${id}`, { method: 'DELETE' }), onSuccess: refresh });
  const fe = fieldErrors(create.error);
  const rows = q.data?.data || [];
  return (
    <>
      <PageHeader title="Leave" sub={tenant ? 'Tell us when you will be away.' : 'Approve or reject leave requests.'}>
        {tenant && <button className="btn-primary" onClick={() => setAdd(true)}><Plus className="h-4 w-4" />Request leave</button>}
      </PageHeader>
      <ErrorNote error={q.error || decide.error || cancel.error} />
      <div className="card overflow-x-auto">
        {q.isLoading ? <Spinner /> : rows.length === 0 ? <Empty title="No leave requests" /> : (
          <table className="w-full"><thead className="border-b border-line"><tr>{!tenant && <th className="th">Tenant</th>}<th className="th">Dates</th><th className="th">Reason</th><th className="th">Emergency contact</th><th className="th">Status</th><th className="th" /></tr></thead>
            <tbody>{rows.map((l: any) => (
              <tr key={l.id} className="border-b border-line last:border-0">{!tenant && <td className="td">{l.tenant.name}</td>}<td className="td">{date(l.fromDate)} to {date(l.toDate)}</td><td className="td">{l.reason}</td><td className="td">{l.emergencyContact}</td><td className="td"><Badge tone={l.status === 'APPROVED' ? 'green' : l.status === 'REJECTED' ? 'red' : 'amber'}>{label(l.status)}</Badge></td>
                <td className="td"><Actions>
                  {!tenant && l.status === 'PENDING' && <><button className="btn-primary !px-3 !py-1.5" onClick={() => decide.mutate({ id: l.id, status: 'APPROVED' })}>Approve</button><button className="btn-danger !px-3 !py-1.5" onClick={() => decide.mutate({ id: l.id, status: 'REJECTED' })}>Reject</button></>}
                  {tenant && l.status === 'PENDING' && <IconButton icon={Trash2} label="Cancel" tone="danger" onClick={() => confirm('Cancel this leave request?') && cancel.mutate(l.id)} />}
                </Actions></td></tr>))}</tbody></table>
        )}
      </div>
      {add && <Modal title="Request leave" onClose={() => setAdd(false)}>
        <form onSubmit={(e) => { e.preventDefault(); create.mutate(); }} className="space-y-3">
          <div className="grid grid-cols-2 gap-3"><Field label="From" error={fe.fromDate}><input className="input" type="date" required value={f.fromDate} onChange={(e) => setF({ ...f, fromDate: e.target.value })} /></Field><Field label="To" error={fe.toDate}><input className="input" type="date" required value={f.toDate} onChange={(e) => setF({ ...f, toDate: e.target.value })} /></Field></div>
          <Field label="Reason" error={fe.reason}><input className="input" required value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
          <Field label="Emergency contact number" error={fe.emergencyContact}><input className="input" required value={f.emergencyContact} onChange={(e) => setF({ ...f, emergencyContact: e.target.value })} /></Field>
          {!Object.keys(fe).length && <ErrorNote error={create.error} />}<button className="btn-primary w-full" disabled={create.isPending}>Send request</button>
        </form></Modal>}
    </>
  );
}
