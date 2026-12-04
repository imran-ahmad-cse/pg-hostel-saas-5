import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { FileText, Pencil, Plus, Trash2 } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useProperty, toBase64 } from '../components/PropertyPicker';
import { date, inr, monthLabel } from '../lib/format';
import { Actions, Empty, ErrorNote, Field, IconButton, Modal, PageHeader, Spinner, Stat, StatusBadge, fieldErrors } from '../components/ui';

const today = () => new Date().toISOString().slice(0, 10);

function AddMeter({ propertyId, onDone }: { propertyId: string; onDone: () => void }) {
  const qc = useQueryClient();
  const rooms = useQuery({ queryKey: ['rooms', propertyId], queryFn: () => api('/rooms' + qs({ propertyId })) });
  const [f, setF] = useState<any>({ number: '', type: 'ROOM', roomId: '', sharedRoomIds: [] as string[], installDate: today(), initialReading: 0 });
  const m = useMutation({ mutationFn: () => api('/electricity/meters', { method: 'POST', body: { ...f, propertyId, roomId: f.type === 'ROOM' ? f.roomId : undefined, initialReading: Number(f.initialReading) } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['meters'] }); onDone(); } });
  const fe = fieldErrors(m.error);
  const list = rooms.data?.data || [];
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <Field label="Meter number" error={fe.number}><input className="input" required value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} /></Field>
      <Field label="Type"><select className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="ROOM">Room meter</option><option value="SHARED">Shared meter</option></select></Field>
      {f.type === 'ROOM' ? (
        <Field label="Room"><select className="input" required value={f.roomId} onChange={(e) => setF({ ...f, roomId: e.target.value })}><option value="">Choose a room</option>{list.map((r: any) => <option key={r.id} value={r.id}>Room {r.number}</option>)}</select></Field>
      ) : (
        <fieldset><legend className="mb-1 text-sm font-medium">Rooms sharing this meter (none selected = whole property)</legend>
          <div className="flex flex-wrap gap-3">{list.map((r: any) => <label key={r.id} className="flex items-center gap-1 text-sm"><input type="checkbox" checked={f.sharedRoomIds.includes(r.id)} onChange={(e) => setF({ ...f, sharedRoomIds: e.target.checked ? [...f.sharedRoomIds, r.id] : f.sharedRoomIds.filter((x: string) => x !== r.id) })} />{r.number}</label>)}</div>
        </fieldset>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Install date"><input className="input" type="date" required value={f.installDate} onChange={(e) => setF({ ...f, installDate: e.target.value })} /></Field>
        <Field label="Initial reading" error={fe.initialReading}><input className="input" type="number" min={0} step="0.01" required value={f.initialReading} onChange={(e) => setF({ ...f, initialReading: e.target.value })} /></Field>
      </div>
      {!Object.keys(fe).length && <ErrorNote error={m.error} />}
      <button className="btn-primary w-full" disabled={m.isPending}>Add meter</button>
    </form>
  );
}

function EditMeter({ meter, onDone }: { meter: any; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ number: meter.number, status: meter.status });
  const m = useMutation({ mutationFn: () => api(`/electricity/meters/${meter.id}`, { method: 'PATCH', body: f }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['meters'] }); onDone(); } });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <Field label="Meter number"><input className="input" required value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} /></Field>
      <Field label="Status"><select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></select></Field>
      <ErrorNote error={m.error} /><button className="btn-primary w-full" disabled={m.isPending}>Save</button>
    </form>
  );
}

function Reading({ meter, isOwner, onDone }: { meter: any; isOwner: boolean; onDone: () => void }) {
  const qc = useQueryClient();
  const prevDefault = meter.readings[0]?.currentReading ?? meter.initialReading;
  const [f, setF] = useState<any>({ current: '', date: today(), rate: 8, fixed: 0, extra: 0, correct: false, prev: prevDefault, reason: '' });
  const [photo, setPhoto] = useState<File | null>(null);
  const previous = f.correct ? Number(f.prev) : prevDefault;
  const units = Math.max(0, Math.round((Number(f.current || 0) - previous) * 100) / 100);
  const total = Math.round(units * Number(f.rate) * 100) + Math.round(Number(f.fixed) * 100) + Math.round(Number(f.extra) * 100);
  const m = useMutation({
    mutationFn: async () => {
      const r = await api('/electricity/readings', { method: 'POST', body: { meterId: meter.id, currentReading: Number(f.current), readingDate: f.date, ratePaise: Math.round(Number(f.rate) * 100), fixedPaise: Math.round(Number(f.fixed) * 100), additionalPaise: Math.round(Number(f.extra) * 100), ...(f.correct ? { previousOverride: Number(f.prev), correctionReason: f.reason } : {}) } });
      if (photo) await api(`/electricity/readings/${r.data.id}/photo`, { method: 'POST', body: { mime: photo.type, dataBase64: await toBase64(photo) } });
      return r;
    },
    onSuccess: () => { ['meters', 'bills', 'usage', 'dashboard'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); },
  });
  if (m.isSuccess) return (
    <div className="space-y-3">
      <p className="rounded-lg bg-green-100 px-3 py-2 text-sm text-green-800 dark:bg-green-950 dark:text-green-300">Reading saved. {m.data.billsCreated} bill(s) created.</p>
      {m.data.warning && <p className="text-sm text-muted">{m.data.warning}</p>}
      <button className="btn-primary w-full" onClick={onDone}>Done</button>
    </div>
  );
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <p className="text-sm text-muted">Meter {meter.number}. Previous reading: <b className="text-ink">{previous}</b></p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Current reading"><input className="input" type="number" step="0.01" required value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} /></Field>
        <Field label="Reading date"><input className="input" type="date" required value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Rate per unit (₹)"><input className="input" type="number" step="0.01" min="0.01" required value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} /></Field>
        <Field label="Fixed charges (₹)"><input className="input" type="number" step="0.01" min="0" value={f.fixed} onChange={(e) => setF({ ...f, fixed: e.target.value })} /></Field>
        <Field label="Additional charges (₹)"><input className="input" type="number" step="0.01" min="0" value={f.extra} onChange={(e) => setF({ ...f, extra: e.target.value })} /></Field>
        <Field label="Meter photo (optional)"><input className="input" type="file" accept="image/png,image/jpeg" onChange={(e) => setPhoto(e.target.files?.[0] || null)} /></Field>
      </div>
      <div className="rounded-lg bg-brand-50 p-3 text-sm"><p>Units: <b>{units}</b> × ₹{f.rate} = {inr(Math.round(units * Number(f.rate) * 100))}</p><p className="mt-1 text-base font-bold">Total: {inr(total)}</p></div>
      {isOwner && (
        <div className="rounded-lg border border-line p-3">
          <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={f.correct} onChange={(e) => setF({ ...f, correct: e.target.checked })} />Authorized correction of the previous reading</label>
          {f.correct && <div className="mt-2 grid grid-cols-2 gap-3"><Field label="Previous reading"><input className="input" type="number" step="0.01" value={f.prev} onChange={(e) => setF({ ...f, prev: e.target.value })} /></Field><Field label="Reason (logged)"><input className="input" required minLength={5} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field></div>}
        </div>
      )}
      <ErrorNote error={m.error} />
      <button className="btn-primary w-full" disabled={m.isPending || !f.current}>Save reading and create bills</button>
    </form>
  );
}

function PayBill({ bill, onDone }: { bill: any; onDone: () => void }) {
  const qc = useQueryClient();
  const [amount, setAmount] = useState(String(bill.balancePaise / 100)); const [method, setMethod] = useState('CASH');
  const m = useMutation({ mutationFn: () => api('/electricity/bills/payments', { method: 'POST', body: { billId: bill.id, amountPaise: Math.round(Number(amount) * 100), method } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['bills'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); onDone(); } });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <p className="text-sm text-muted">{bill.tenant.name} · {monthLabel(bill.period)} · balance {inr(bill.balancePaise)}</p>
      <Field label="Amount received (₹)"><input className="input" type="number" step="0.01" min="1" required value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
      <Field label="Method"><select className="input" value={method} onChange={(e) => setMethod(e.target.value)}><option value="CASH">Cash</option><option value="UPI">UPI</option><option value="BANK_TRANSFER">Bank transfer</option></select></Field>
      <ErrorNote error={m.error} /><button className="btn-primary w-full" disabled={m.isPending}>Record payment</button>
    </form>
  );
}

function Calculator() {
  const [v, setV] = useState({ prev: '', cur: '', rate: '8', fixed: '0', extra: '0' });
  const units = Math.max(0, Number(v.cur || 0) - Number(v.prev || 0));
  const total = units * Number(v.rate) + Number(v.fixed) + Number(v.extra);
  return (
    <div className="card mb-6 p-4">
      <h2 className="mb-3 font-semibold">Bill calculator</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {(['prev', 'cur', 'rate', 'fixed', 'extra'] as const).map((k) => (
          <Field key={k} label={{ prev: 'Previous', cur: 'Current', rate: 'Rate ₹/unit', fixed: 'Fixed ₹', extra: 'Additional ₹' }[k]}>
            <input className="input" type="number" step="0.01" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
          </Field>
        ))}
      </div>
      <p className="mt-3 text-sm">{units.toFixed(2)} units × ₹{v.rate} + ₹{v.fixed} + ₹{v.extra} = <b className="text-lg text-brand-600">₹{total.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</b></p>
    </div>
  );
}

function Usage({ meter }: { meter: any }) {
  const q = useQuery({ queryKey: ['usage', meter.id], queryFn: () => api('/electricity/usage' + qs({ meterId: meter.id })) });
  if (q.isLoading) return <Spinner />;
  const rows = (q.data?.data || []).map((r: any) => ({ m: monthLabel(r.period), units: r.units }));
  if (!rows.length) return <Empty title="No readings yet" />;
  return (
    <div className="h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={rows}><CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--line))" vertical={false} /><XAxis dataKey="m" tick={{ fill: 'rgb(var(--muted))', fontSize: 12 }} /><YAxis tick={{ fill: 'rgb(var(--muted))', fontSize: 12 }} width={40} /><Tooltip contentStyle={{ background: 'rgb(var(--surface))', border: '1px solid rgb(var(--line))' }} /><Bar dataKey="units" name="Units" fill="rgb(var(--brand-600))" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>
  );
}

function BillsTable({ staff, propertyId }: { staff: boolean; propertyId?: string }) {
  const [period, setPeriod] = useState(''); const [pay, setPay] = useState<any>(null);
  const q = useQuery({ queryKey: ['bills', propertyId, period], queryFn: () => api('/electricity/bills' + qs({ propertyId, period })) });
  const rows = q.data?.data || [];
  return (
    <>
      <div className="mb-3"><input className="input !w-auto" type="month" value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Month" /></div>
      <div className="card overflow-x-auto">
        {q.isLoading ? <Spinner /> : rows.length === 0 ? <Empty title="No electricity bills yet" hint={staff ? 'Record a meter reading to create bills.' : 'Bills appear after your owner records the meter reading.'} /> : (
          <table className="w-full"><thead className="border-b border-line"><tr><th className="th">Month</th>{staff && <th className="th">Tenant</th>}<th className="th">Units</th><th className="th">Your share</th><th className="th">Balance</th><th className="th">Status</th><th className="th" /></tr></thead>
            <tbody>{rows.map((b: any) => (
              <tr key={b.id} className="border-b border-line last:border-0">
                <td className="td"><p className="font-semibold">{monthLabel(b.period)}</p><p className="text-xs text-muted">due {date(b.dueDate)}</p></td>
                {staff && <td className="td">{b.tenant.name}</td>}
                <td className="td">{b.reading.units} @ {inr(b.reading.ratePaise)}</td><td className="td">{inr(b.amountPaise)}</td><td className="td font-semibold">{inr(b.balancePaise)}</td><td className="td"><StatusBadge status={b.displayStatus} /></td>
                <td className="td whitespace-nowrap text-right"><a className="btn-ghost !px-3 !py-1.5" href={`/api/pdf/electricity/${b.id}`} target="_blank" rel="noreferrer"><FileText className="h-4 w-4" />PDF</a>{staff && b.balancePaise > 0 && <> <button className="btn-primary !px-3 !py-1.5" onClick={() => setPay(b)}>Record payment</button></>}</td>
              </tr>))}</tbody></table>
        )}
      </div>
      {pay && <Modal title="Record payment" onClose={() => setPay(null)}><PayBill bill={pay} onDone={() => setPay(null)} /></Modal>}
    </>
  );
}

export default function Electricity() {
  const { user } = useAuth();
  const staff = user!.role !== 'TENANT';
  const { id: propertyId, picker, loading } = useProperty();
  const [tab, setTab] = useState<'meters' | 'bills'>('meters');
  const [modal, setModal] = useState<any>(null);
  const qc = useQueryClient();
  const delMeter = useMutation({ mutationFn: (id: string) => api(`/electricity/meters/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['meters'] }) });
  const meters = useQuery({ queryKey: ['meters', propertyId], queryFn: () => api('/electricity/meters' + qs({ propertyId })), enabled: staff && !!propertyId });

  if (!staff) return (<><PageHeader title="Electricity" sub="Your electricity bills." /><BillsTable staff={false} /></>);
  if (loading) return <Spinner />;
  return (
    <>
      <PageHeader title="Electricity" sub="Meters, readings and bills.">{picker}{tab === 'meters' && propertyId && <button className="btn-primary" onClick={() => setModal({ t: 'meter' })}><Plus className="h-4 w-4" />Add meter</button>}</PageHeader>
      <div className="mb-4 flex gap-2">{(['meters', 'bills'] as const).map((t) => <button key={t} onClick={() => setTab(t)} className={tab === t ? 'btn-primary' : 'btn-ghost'}>{t === 'meters' ? 'Meters and readings' : 'Bills'}</button>)}</div>
      {tab === 'bills' ? <BillsTable staff propertyId={propertyId} /> : (
        <>
          <Calculator />
          <ErrorNote error={meters.error || delMeter.error} />
          {meters.isLoading ? <Spinner /> : (meters.data?.data.length === 0 ? <div className="card"><Empty title="No meters yet" hint="Add a meter for a room, or a shared meter." /></div> : (
            <div className="grid gap-3 md:grid-cols-2">
              {meters.data?.data.map((m: any) => (
                <div key={m.id} className="card p-4">
                  <div className="flex items-start justify-between"><div><p className="font-semibold">{m.number}</p><p className="text-sm text-muted">{m.type === 'ROOM' ? `Room ${m.room?.number}` : 'Shared meter'}</p></div>
                    <Stat label="Last reading" value={m.readings[0] ? m.readings[0].currentReading : m.initialReading} hint={m.readings[0] ? monthLabel(m.readings[0].period) : 'initial'} /></div>
                  <div className="mt-3 flex flex-wrap items-center gap-2"><button className="btn-primary" onClick={() => setModal({ t: 'reading', m })}>Record reading</button><button className="btn-ghost" onClick={() => setModal({ t: 'usage', m })}>Usage chart</button><span className="ml-auto"><Actions><IconButton icon={Pencil} label="Edit" onClick={() => setModal({ t: 'editmeter', m })} /><IconButton icon={Trash2} label="Delete" tone="danger" disabled={delMeter.isPending} onClick={() => confirm(`Delete meter ${m.number}?`) && delMeter.mutate(m.id)} /></Actions></span></div>
                </div>))}
            </div>
          ))}
        </>
      )}
      {modal?.t === 'meter' && <Modal title="Add meter" onClose={() => setModal(null)}><AddMeter propertyId={propertyId} onDone={() => setModal(null)} /></Modal>}
      {modal?.t === 'reading' && <Modal title="Record meter reading" onClose={() => setModal(null)}><Reading meter={modal.m} isOwner={user!.role === 'OWNER'} onDone={() => setModal(null)} /></Modal>}
      {modal?.t === 'editmeter' && <Modal title="Edit meter" onClose={() => setModal(null)}><EditMeter meter={modal.m} onDone={() => setModal(null)} /></Modal>}
      {modal?.t === 'usage' && <Modal title={`Usage: ${modal.m.number}`} onClose={() => setModal(null)}><Usage meter={modal.m} /></Modal>}
    </>
  );
}
