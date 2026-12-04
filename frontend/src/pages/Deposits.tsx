import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, qs } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useProperty } from '../components/PropertyPicker';
import { date, inr, label } from '../lib/format';
import { Badge, Empty, ErrorNote, Field, Modal, PageHeader, Spinner, Stat, StatusBadge } from '../components/ui';

const tone = (t: string) => (t === 'COLLECTED' ? 'green' : t === 'DEDUCTION' ? 'red' : 'blue') as any;

function Ledger({ data }: { data: any }) {
  const s = data.summary;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><Stat label="Agreed" value={inr(s.agreedPaise)} /><Stat label="Collected" value={inr(s.collectedPaise)} /><Stat label="Deducted" value={inr(s.deductionsPaise)} /><Stat label="Held now" value={inr(s.balancePaise)} /></div>
      <div className="card">{data.transactions.length === 0 ? <Empty title="No deposit entries yet" /> : data.transactions.map((t: any) => (
        <div key={t.id} className="flex items-center justify-between border-b border-line px-4 py-3 text-sm last:border-0">
          <span><Badge tone={tone(t.type)}>{label(t.type)}</Badge> <span className="ml-2 text-muted">{date(t.createdAt)}{t.reason ? ` · ${t.reason}` : ''}{t.method ? ` · ${label(t.method)}` : ''}</span></span><b>{inr(t.amountPaise)}</b>
        </div>))}</div>
      <p className="text-xs text-muted">Entries cannot be edited or deleted. A mistake is corrected with a new entry.</p>
    </div>
  );
}

function Record({ tenant, onDone }: { tenant: any; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ type: 'COLLECTED', amount: '', reason: '', method: 'CASH' });
  const m = useMutation({ mutationFn: () => api('/deposits', { method: 'POST', body: { tenantId: tenant.id, type: f.type, amountPaise: Math.round(Number(f.amount) * 100), reason: f.reason || undefined, method: f.type === 'DEDUCTION' ? undefined : f.method } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['deposits'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); onDone(); } });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <p className="text-sm text-muted">{tenant.name} · held {inr(tenant.balancePaise)} of {inr(tenant.agreedPaise)}</p>
      <Field label="Entry type"><select className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="COLLECTED">Collect deposit</option><option value="DEDUCTION">Deduction (damage, dues)</option><option value="REFUND">Refund to tenant</option></select></Field>
      <Field label="Amount (₹)"><input className="input" type="number" step="0.01" min="1" required value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
      {f.type === 'DEDUCTION' ? <Field label="Reason"><input className="input" required value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field> :
        <Field label="Method"><select className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}><option value="CASH">Cash</option><option value="UPI">UPI</option><option value="BANK_TRANSFER">Bank transfer</option></select></Field>}
      <ErrorNote error={m.error} /><button className="btn-primary w-full" disabled={m.isPending}>Save entry</button>
    </form>
  );
}

export default function Deposits() {
  const { user } = useAuth();
  const [modal, setModal] = useState<any>(null);
  const { id: propertyId, picker } = useProperty();
  const staff = user!.role !== 'TENANT';
  const mine = useQuery({ queryKey: ['deposits', 'mine'], queryFn: () => api('/deposits/mine'), enabled: !staff });
  const list = useQuery({ queryKey: ['deposits', propertyId], queryFn: () => api('/deposits' + qs({ propertyId })), enabled: staff && !!propertyId });
  const ledger = useQuery({ queryKey: ['deposits', 'ledger', modal?.id], queryFn: () => api('/deposits' + qs({ tenantId: modal.id })), enabled: modal?.t === 'ledger' });

  if (!staff) return (<><PageHeader title="My deposit" sub="What you paid and what is held." />{mine.isLoading ? <Spinner /> : mine.error ? <ErrorNote error={mine.error} /> : <Ledger data={mine.data.data} />}</>);
  const rows = list.data?.data || [];
  return (
    <>
      <PageHeader title="Deposits" sub="Security deposits are a liability you hold, not income.">{picker}</PageHeader>
      {list.data && <div className="mb-4"><Stat label="Deposit liability (held for tenants)" value={inr(list.data.totals.liabilityPaise)} /></div>}
      <ErrorNote error={list.error} />
      <div className="card overflow-x-auto">
        {list.isLoading ? <Spinner /> : rows.length === 0 ? <Empty title="No tenants yet" /> : (
          <table className="w-full"><thead className="border-b border-line"><tr><th className="th">Tenant</th><th className="th">Agreed</th><th className="th">Collected</th><th className="th">Deducted</th><th className="th">Refunded</th><th className="th">Held</th><th className="th" /></tr></thead>
            <tbody>{rows.map((r: any) => (
              <tr key={r.id} className="border-b border-line last:border-0"><td className="td"><p className="font-semibold">{r.name}</p><StatusBadge status={r.status} /></td><td className="td">{inr(r.agreedPaise)}</td><td className="td">{inr(r.collectedPaise)}</td><td className="td">{inr(r.deductionsPaise)}</td><td className="td">{inr(r.refundedPaise)}</td><td className="td font-semibold">{inr(r.balancePaise)}</td>
                <td className="td whitespace-nowrap text-right"><button className="btn-ghost !px-3 !py-1.5" onClick={() => setModal({ ...r, t: 'ledger' })}>Ledger</button> <button className="btn-primary !px-3 !py-1.5" onClick={() => setModal({ ...r, t: 'record' })}>Add entry</button></td></tr>))}</tbody></table>
        )}
      </div>
      {modal?.t === 'record' && <Modal title="Deposit entry" onClose={() => setModal(null)}><Record tenant={modal} onDone={() => setModal(null)} /></Modal>}
      {modal?.t === 'ledger' && <Modal title={`${modal.name}: deposit ledger`} onClose={() => setModal(null)}>{ledger.isLoading ? <Spinner /> : ledger.data && <Ledger data={ledger.data.data} />}</Modal>}
    </>
  );
}
