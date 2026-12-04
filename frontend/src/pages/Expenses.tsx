import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Paperclip, Pencil, Plus, Trash2 } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useProperty } from '../components/PropertyPicker';
import { Attachments } from '../components/Attachments';
import { currentPeriod, date, inr, label } from '../lib/format';
import { Actions, Empty, ErrorNote, Field, IconButton, Modal, PageHeader, Spinner, Stat, fieldErrors } from '../components/ui';

const CATS = ['ELECTRICITY', 'WATER', 'INTERNET', 'REPAIRS', 'CLEANING', 'FOOD', 'SALARY', 'RENT', 'OTHER'];

function ExpenseForm({ propertyId, initial, onDone }: { propertyId: string; initial?: any; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ category: initial?.category ?? 'REPAIRS', amount: initial ? initial.amountPaise / 100 : '', date: initial ? initial.date.slice(0, 10) : new Date().toISOString().slice(0, 10), method: initial?.method ?? 'CASH', note: initial?.note ?? '' });
  const body = { category: f.category, amountPaise: Math.round(Number(f.amount) * 100), date: f.date, method: f.method, note: f.note || undefined };
  const m = useMutation({ mutationFn: () => (initial ? api(`/expenses/${initial.id}`, { method: 'PUT', body }) : api('/expenses', { method: 'POST', body: { propertyId, ...body } })), onSuccess: () => { qc.invalidateQueries({ queryKey: ['expenses'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); onDone(); } });
  const fe = fieldErrors(m.error);
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <div className="grid grid-cols-2 gap-3"><Field label="Category"><select className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATS.map((c) => <option key={c} value={c}>{label(c)}</option>)}</select></Field><Field label="Amount (₹)" error={fe.amountPaise}><input className="input" type="number" min="1" step="0.01" required value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
        <Field label="Date"><input className="input" type="date" required value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field><Field label="Paid by"><select className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}><option value="CASH">Cash</option><option value="UPI">UPI</option><option value="BANK_TRANSFER">Bank transfer</option></select></Field></div>
      <Field label="Note"><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      {!Object.keys(fe).length && <ErrorNote error={m.error} />}<button className="btn-primary w-full" disabled={m.isPending}>Save</button>
    </form>
  );
}

export default function Expenses() {
  const qc = useQueryClient();
  const { id: propertyId, picker } = useProperty();
  const [month, setMonth] = useState(currentPeriod());
  const [modal, setModal] = useState<{ t: string; e?: any } | null>(null);
  const q = useQuery({ queryKey: ['expenses', propertyId, month], queryFn: () => api('/expenses' + qs({ propertyId, month })), enabled: !!propertyId });
  const del = useMutation({ mutationFn: (id: string) => api(`/expenses/${id}`, { method: 'DELETE' }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['expenses'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); } });
  const rows = q.data?.data || []; const sum = q.data?.summary;
  const isSalary = (e: any) => e.category === 'SALARY' && e.note?.startsWith('Salary ');
  return (
    <>
      <PageHeader title="Expenses" sub="Everything you spend to run the property.">{picker}<input className="input !w-auto" type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month" /><button className="btn-primary" disabled={!propertyId} onClick={() => setModal({ t: 'form' })}><Plus className="h-4 w-4" />Add expense</button></PageHeader>
      {sum && <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4"><Stat label="Total this month" value={inr(sum.totalPaise)} />{Object.entries(sum.byCategory).slice(0, 3).map(([k, v]: any) => <Stat key={k} label={label(k)} value={inr(v)} />)}</div>}
      <ErrorNote error={q.error || del.error} />
      <div className="card overflow-x-auto">
        {q.isLoading ? <Spinner /> : rows.length === 0 ? <Empty title="No expenses this month" /> : (
          <table className="w-full"><thead className="border-b border-line"><tr><th className="th">Date</th><th className="th">Category</th><th className="th">Note</th><th className="th">Method</th><th className="th text-right">Amount</th><th className="th" /></tr></thead>
            <tbody>{rows.map((e: any) => (<tr key={e.id} className="border-b border-line last:border-0"><td className="td">{date(e.date)}</td><td className="td">{label(e.category)}</td><td className="td">{e.note}</td><td className="td">{label(e.method)}</td><td className="td text-right font-semibold">{inr(e.amountPaise)}</td>
              <td className="td"><Actions>
                <IconButton icon={Paperclip} label="Receipts" onClick={() => setModal({ t: 'receipts', e })} />
                {!isSalary(e) && <IconButton icon={Pencil} label="Edit" onClick={() => setModal({ t: 'form', e })} />}
                <IconButton icon={Trash2} label="Delete" tone="danger" onClick={() => confirm('Delete this expense? The change is logged.') && del.mutate(e.id)} />
              </Actions></td></tr>))}</tbody></table>
        )}
      </div>
      {modal?.t === 'form' && <Modal title={modal.e ? 'Edit expense' : 'Add expense'} onClose={() => setModal(null)}><ExpenseForm propertyId={propertyId} initial={modal.e} onDone={() => setModal(null)} /></Modal>}
      {modal?.t === 'receipts' && <Modal title="Receipts" onClose={() => setModal(null)}><p className="mb-3 text-sm text-muted">Attach a photo or PDF of the bill (up to 3).</p><Attachments kind="expense" entityId={modal.e.id} canEdit /></Modal>}
    </>
  );
}
