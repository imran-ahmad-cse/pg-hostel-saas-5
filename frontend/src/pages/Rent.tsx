import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, qs } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { currentPeriod, date, inr, label, monthLabel } from '../lib/format';
import { Empty, ErrorNote, Field, Modal, PageHeader, Spinner, StatusBadge } from '../components/ui';

function PayForm({ invoice, onDone }: { invoice: any; onDone: () => void }) {
  const qc = useQueryClient();
  const [amount, setAmount] = useState(String(invoice.balancePaise / 100));
  const [method, setMethod] = useState('CASH');
  const [reference, setReference] = useState('');
  const m = useMutation({
    mutationFn: () => api('/rent/payments', { method: 'POST', body: { invoiceId: invoice.id, amountPaise: Math.round(Number(amount) * 100), method, reference } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['invoices'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); onDone(); },
  });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <p className="text-sm text-muted">{invoice.tenant.name} · {monthLabel(invoice.period)} · balance {inr(invoice.balancePaise)}</p>
      <Field label="Amount received (₹)"><input className="input" type="number" min="1" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
      <Field label="Method"><select className="input" value={method} onChange={(e) => setMethod(e.target.value)}><option value="CASH">Cash</option><option value="UPI">UPI</option><option value="BANK_TRANSFER">Bank transfer</option></select></Field>
      <Field label="Reference / transaction ID (optional)"><input className="input" value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
      <p className="text-xs text-muted">Payments cannot be edited or deleted once recorded.</p>
      <ErrorNote error={m.error} />
      <button className="btn-primary w-full" disabled={m.isPending}>Record payment</button>
    </form>
  );
}

export default function Rent() {
  const { user } = useAuth();
  const staff = user!.role !== 'TENANT';
  const qc = useQueryClient();
  const [period, setPeriod] = useState(staff ? currentPeriod() : '');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [pay, setPay] = useState<any>(null);
  const [notice, setNotice] = useState('');
  const list = useQuery({ queryKey: ['invoices', period, status, page], queryFn: () => api('/rent/invoices' + qs({ period, status, page })) });
  const gen = useMutation({
    mutationFn: () => api('/rent/invoices/generate', { method: 'POST', body: { period } }),
    onSuccess: (r) => { setNotice(`${r.data.created} invoice(s) created, ${r.data.skipped} already existed.`); qc.invalidateQueries({ queryKey: ['invoices'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); },
  });
  const rows = list.data?.data || []; const meta = list.data?.meta;

  return (
    <>
      <PageHeader title={staff ? 'Rent' : 'My rent'} sub={staff ? 'Generate monthly invoices and record payments.' : 'Your invoices and payment history.'}>
        {staff && <button className="btn-primary" disabled={gen.isPending || !period} onClick={() => { setNotice(''); gen.mutate(); }}>Generate invoices for {period ? monthLabel(period) : 'month'}</button>}
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <input className="input !w-auto" type="month" value={period} onChange={(e) => { setPeriod(e.target.value); setPage(1); }} aria-label="Month" />
        <select className="input !w-auto" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Status">
          <option value="">All statuses</option><option value="UNPAID">Unpaid</option><option value="PARTIAL">Partly paid</option><option value="PAID">Paid</option><option value="OVERDUE">Overdue</option>
        </select>
        {period && <button className="btn-ghost" onClick={() => setPeriod('')}>All months</button>}
      </div>
      {notice && <p className="mb-4 rounded-lg bg-blue-100 px-3 py-2 text-sm text-blue-800 dark:bg-blue-950 dark:text-blue-300">{notice}</p>}
      <ErrorNote error={list.error || gen.error} />
      <div className="card overflow-x-auto">
        {list.isLoading ? <Spinner /> : rows.length === 0 ? <Empty title="No invoices found" hint={staff ? 'Generate invoices for the selected month.' : 'Invoices appear here when your owner generates them.'} /> : (
          <table className="w-full">
            <thead className="border-b border-line"><tr><th className="th">Invoice</th>{staff && <th className="th">Tenant</th>}<th className="th">Due</th><th className="th">Amount</th><th className="th">Balance</th><th className="th">Status</th>{staff && <th className="th" />}</tr></thead>
            <tbody>
              {rows.map((i: any) => (
                <tr key={i.id} className="border-b border-line last:border-0 align-top">
                  <td className="td"><p className="font-semibold">{monthLabel(i.period)}</p><p className="text-xs text-muted">{i.number}</p></td>
                  {staff && <td className="td">{i.tenant.name}<p className="text-xs text-muted">{i.tenant.bed ? `Room ${i.tenant.bed.room.number} · ${i.tenant.bed.label}` : ''}</p></td>}
                  <td className="td">{date(i.dueDate)}</td><td className="td">{inr(i.amountPaise)}</td>
                  <td className="td font-semibold">{inr(i.balancePaise)}{i.payments.length > 0 && <p className="text-xs font-normal text-muted">{i.payments.map((p: any) => `${inr(p.amountPaise)} ${label(p.method)}`).join(', ')}</p>}</td>
                  <td className="td"><StatusBadge status={i.displayStatus} /></td>
                  {staff && <td className="td text-right">{i.balancePaise > 0 && i.status !== 'CANCELLED' && <button className="btn-primary !px-3 !py-1.5" onClick={() => setPay(i)}>Record payment</button>}</td>}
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
      {!staff && <p className="mt-4 text-sm text-muted">To pay, hand over cash or send a UPI/bank transfer to your owner. They will record it here.</p>}
      {pay && <Modal title="Record payment" onClose={() => setPay(null)}><PayForm invoice={pay} onDone={() => setPay(null)} /></Modal>}
    </>
  );
}
