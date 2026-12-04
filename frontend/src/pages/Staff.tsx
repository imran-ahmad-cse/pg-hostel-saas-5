import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2, Wallet } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useProperty } from '../components/PropertyPicker';
import { currentPeriod, date, inr, label } from '../lib/format';
import { Actions, Empty, ErrorNote, Field, IconButton, Modal, PageHeader, Spinner, StatusBadge, fieldErrors } from '../components/ui';

const today = () => new Date().toISOString().slice(0, 10);
const STATUSES = ['PRESENT', 'ABSENT', 'HALF_DAY', 'LEAVE'];

function StaffForm({ propertyId, initial, onDone }: { propertyId: string; initial?: any; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ name: initial?.name ?? '', phone: initial?.phone ?? '', role: initial?.role ?? '', salary: initial ? initial.salaryPaise / 100 : '', joiningDate: initial ? initial.joiningDate.slice(0, 10) : today() });
  const body = { name: f.name, phone: f.phone, role: f.role, salaryPaise: Math.round(Number(f.salary) * 100), joiningDate: f.joiningDate };
  const m = useMutation({ mutationFn: () => (initial ? api(`/staff/${initial.id}`, { method: 'PUT', body }) : api('/staff', { method: 'POST', body: { propertyId, ...body } })), onSuccess: () => { qc.invalidateQueries({ queryKey: ['staff'] }); onDone(); } });
  const fe = fieldErrors(m.error);
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <Field label="Name" error={fe.name}><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3"><Field label="Role" error={fe.role}><input className="input" required placeholder="Cook, Guard…" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} /></Field><Field label="Phone" error={fe.phone}><input className="input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label="Salary (₹/month)"><input className="input" type="number" min="0" required value={f.salary} onChange={(e) => setF({ ...f, salary: e.target.value })} /></Field><Field label="Joining date"><input className="input" type="date" required value={f.joiningDate} onChange={(e) => setF({ ...f, joiningDate: e.target.value })} /></Field></div>
      {!Object.keys(fe).length && <ErrorNote error={m.error} />}<button className="btn-primary w-full" disabled={m.isPending}>Save</button>
    </form>
  );
}

function AttendanceTab({ propertyId }: { propertyId: string }) {
  const qc = useQueryClient();
  const [day, setDay] = useState(today()); const [month, setMonth] = useState(currentPeriod());
  const list = useQuery({ queryKey: ['attendance', propertyId, day], queryFn: () => api('/staff/attendance' + qs({ propertyId, date: day })), enabled: !!propertyId });
  const sum = useQuery({ queryKey: ['attendance-sum', propertyId, month], queryFn: () => api('/staff/attendance/summary' + qs({ propertyId, month })), enabled: !!propertyId });
  const mark = useMutation({ mutationFn: (v: { id: string; status: string }) => api(`/staff/${v.id}/attendance`, { method: 'PUT', body: { date: day, status: v.status } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['attendance'] }); qc.invalidateQueries({ queryKey: ['attendance-sum'] }); } });
  return (
    <div className="space-y-6">
      <div>
        <div className="mb-3 flex items-center gap-2"><input className="input !w-auto" type="date" max={today()} value={day} onChange={(e) => setDay(e.target.value)} aria-label="Date" /></div>
        <ErrorNote error={list.error || mark.error} />
        <div className="card overflow-x-auto">{list.isLoading ? <Spinner /> : !list.data?.data.length ? <Empty title="No staff yet" /> : (
          <table className="w-full"><thead className="border-b border-line"><tr><th className="th">Name</th><th className="th">Mark attendance</th></tr></thead>
            <tbody>{list.data.data.map((s: any) => (<tr key={s.id} className="border-b border-line last:border-0"><td className="td"><p className="font-semibold">{s.name}</p><p className="text-xs text-muted">{s.role}</p></td>
              <td className="td"><div className="flex flex-wrap gap-1.5">{STATUSES.map((st) => <button key={st} className={s.status === st ? 'btn-primary !px-3 !py-1' : 'btn-ghost !px-3 !py-1'} aria-pressed={s.status === st} onClick={() => mark.mutate({ id: s.id, status: st })}>{label(st)}</button>)}</div></td></tr>))}</tbody></table>)}</div>
      </div>
      <div>
        <div className="mb-3 flex items-center gap-2"><h2 className="font-semibold">Monthly summary</h2><input className="input !w-auto" type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month" /></div>
        <div className="card overflow-x-auto">{sum.isLoading ? <Spinner /> : (
          <table className="w-full"><thead className="border-b border-line"><tr><th className="th">Name</th><th className="th">Present</th><th className="th">Half day</th><th className="th">Absent</th><th className="th">Leave</th></tr></thead>
            <tbody>{sum.data?.data.map((s: any) => <tr key={s.id} className="border-b border-line last:border-0"><td className="td font-semibold">{s.name}</td><td className="td">{s.present}</td><td className="td">{s.halfDay}</td><td className="td">{s.absent}</td><td className="td">{s.leave}</td></tr>)}</tbody></table>)}</div>
      </div>
    </div>
  );
}

export default function Staff() {
  const qc = useQueryClient();
  const { id: propertyId, picker } = useProperty();
  const [tab, setTab] = useState<'staff' | 'attendance'>('staff');
  const [modal, setModal] = useState<{ t: string; s?: any } | null>(null);
  const [pay, setPay] = useState({ month: currentPeriod(), method: 'CASH' });
  const q = useQuery({ queryKey: ['staff', propertyId], queryFn: () => api('/staff' + qs({ propertyId })), enabled: !!propertyId });
  const done = () => { qc.invalidateQueries({ queryKey: ['staff'] }); qc.invalidateQueries({ queryKey: ['expenses'] }); setModal(null); };
  const salary = useMutation({ mutationFn: () => api(`/staff/${modal!.s.id}/pay-salary`, { method: 'POST', body: pay }), onSuccess: done });
  const toggle = useMutation({ mutationFn: (s: any) => api(`/staff/${s.id}`, { method: 'PATCH', body: { status: s.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' } }), onSuccess: done });
  const del = useMutation({ mutationFn: (id: string) => api(`/staff/${id}`, { method: 'DELETE' }), onSuccess: done });
  const rows = q.data?.data || [];
  return (
    <>
      <PageHeader title="Staff" sub="Cooks, cleaners, guards and their salaries.">{picker}<button className="btn-primary" disabled={!propertyId} onClick={() => setModal({ t: 'form' })}><Plus className="h-4 w-4" />Add staff</button></PageHeader>
      <div className="mb-4 flex gap-2">{(['staff', 'attendance'] as const).map((t) => <button key={t} onClick={() => setTab(t)} className={tab === t ? 'btn-primary' : 'btn-ghost'}>{t === 'staff' ? 'Staff' : 'Attendance'}</button>)}</div>
      {tab === 'attendance' ? <AttendanceTab propertyId={propertyId} /> : (
        <>
          <ErrorNote error={q.error || toggle.error || del.error} />
          <div className="card overflow-x-auto">
            {q.isLoading ? <Spinner /> : rows.length === 0 ? <Empty title="No staff yet" /> : (
              <table className="w-full"><thead className="border-b border-line"><tr><th className="th">Name</th><th className="th">Role</th><th className="th">Salary / month</th><th className="th">Joined</th><th className="th">Status</th><th className="th" /></tr></thead>
                <tbody>{rows.map((s: any) => (<tr key={s.id} className="border-b border-line last:border-0"><td className="td"><p className="font-semibold">{s.name}</p><p className="text-xs text-muted">{s.phone}</p></td><td className="td">{s.role}</td><td className="td">{inr(s.salaryPaise)}</td><td className="td">{date(s.joiningDate)}</td><td className="td"><StatusBadge status={s.status} /></td>
                  <td className="td"><Actions>
                    {s.status === 'ACTIVE' && <IconButton icon={Wallet} label="Pay salary" tone="primary" onClick={() => setModal({ t: 'pay', s })} />}
                    <IconButton icon={Pencil} label="Edit" onClick={() => setModal({ t: 'form', s })} />
                    <button className="btn-ghost !px-3 !py-1.5" onClick={() => toggle.mutate(s)}>{s.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}</button>
                    <IconButton icon={Trash2} label="Delete" tone="danger" onClick={() => confirm(`Delete ${s.name}?`) && del.mutate(s.id)} />
                  </Actions></td></tr>))}</tbody></table>
            )}
          </div>
        </>
      )}
      {modal?.t === 'form' && <Modal title={modal.s ? 'Edit staff' : 'Add staff'} onClose={() => setModal(null)}><StaffForm propertyId={propertyId} initial={modal.s} onDone={() => setModal(null)} /></Modal>}
      {modal?.t === 'pay' && <Modal title={`Pay salary: ${modal.s.name}`} onClose={() => setModal(null)}>
        <form onSubmit={(e) => { e.preventDefault(); salary.mutate(); }} className="space-y-3">
          <p className="text-sm text-muted">{inr(modal.s.salaryPaise)} will be recorded as a salary expense.</p>
          <Field label="Month"><input className="input" type="month" required value={pay.month} onChange={(e) => setPay({ ...pay, month: e.target.value })} /></Field>
          <Field label="Method"><select className="input" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}><option value="CASH">Cash</option><option value="UPI">UPI</option><option value="BANK_TRANSFER">Bank transfer</option></select></Field>
          <ErrorNote error={salary.error} /><button className="btn-primary w-full" disabled={salary.isPending}>Record salary</button></form></Modal>}
    </>
  );
}
