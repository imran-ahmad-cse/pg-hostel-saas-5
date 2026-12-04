import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Star, Trash2 } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useProperty } from '../components/PropertyPicker';
import { label } from '../lib/format';
import { Actions, Badge, Empty, ErrorNote, Field, IconButton, Modal, PageHeader, Spinner } from '../components/ui';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MEALS = ['BREAKFAST', 'LUNCH', 'DINNER'];

function Rate({ date, meal, onDone }: { date: string; meal: string; onDone: () => void }) {
  const qc = useQueryClient();
  const [rating, setRating] = useState(5); const [comment, setComment] = useState('');
  const m = useMutation({ mutationFn: () => api('/food/feedback', { method: 'POST', body: { date, meal, rating, comment: comment || undefined } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['feedback'] }); onDone(); } });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <p className="text-sm text-muted">{label(meal)} · {date}</p>
      <div className="flex gap-1" role="radiogroup" aria-label="Rating">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={() => setRating(n)}><Star className={`h-8 w-8 ${n <= rating ? 'fill-amber-400 text-amber-400' : 'text-muted'}`} /></button>)}</div>
      <Field label="Comment (optional)"><input className="input" value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
      <ErrorNote error={m.error} /><button className="btn-primary w-full" disabled={m.isPending}>Save</button>
    </form>
  );
}

function EditCell({ propertyId, dow, meal, cur, onDone }: any) {
  const qc = useQueryClient();
  const [items, setItems] = useState(cur?.items || ''); const [veg, setVeg] = useState(cur?.veg ?? true);
  const m = useMutation({ mutationFn: () => api('/food/menu', { method: 'PUT', body: { propertyId, dayOfWeek: dow, meal, items, veg } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['menu'] }); onDone(); } });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <p className="text-sm text-muted">{DAYS[dow]} · {label(meal)}</p>
      <Field label="Items"><input className="input" required value={items} onChange={(e) => setItems(e.target.value)} /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={veg} onChange={(e) => setVeg(e.target.checked)} />Vegetarian</label>
      <ErrorNote error={m.error} /><button className="btn-primary w-full" disabled={m.isPending}>Save</button>
    </form>
  );
}

export default function Food() {
  const { user } = useAuth();
  const tenant = user!.role === 'TENANT';
  const qc = useQueryClient();
  const { id: propertyId, picker } = useProperty();
  const [edit, setEdit] = useState<any>(null);
  const [rate, setRate] = useState<any>(null);
  const feedback = useQuery({ queryKey: ['feedback', propertyId], queryFn: () => api('/food/feedback' + qs({ propertyId })), enabled: tenant || !!propertyId });
  const delCell = useMutation({ mutationFn: (v: any) => api('/food/menu', { method: 'DELETE', body: { propertyId, dayOfWeek: v.dow, meal: v.meal } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['menu'] }) });
  const menu = useQuery({ queryKey: ['menu', propertyId], queryFn: () => api('/food/menu' + qs({ propertyId })), enabled: tenant || !!propertyId });
  const mine = useQuery({ queryKey: ['meal-bookings'], queryFn: () => api('/food/bookings'), enabled: tenant });
  const counts = useQuery({ queryKey: ['meal-counts', propertyId], queryFn: () => api('/food/bookings' + qs({ propertyId })), enabled: !tenant && !!propertyId });
  const book = useMutation({ mutationFn: (v: any) => api('/food/bookings', { method: 'POST', body: v }), onSuccess: () => qc.invalidateQueries({ queryKey: ['meal-bookings'] }) });
  const cancel = useMutation({ mutationFn: (id: string) => api(`/food/bookings/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['meal-bookings'] }) });
  const items: any[] = menu.data?.data || [];
  const cell = (dow: number, meal: string) => items.find((m) => m.dayOfWeek === dow && m.meal === meal);

  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(Date.now() + i * 864e5); return { date: d.toISOString().slice(0, 10), dow: d.getDay() }; });
  const booked = (date: string, meal: string) => mine.data?.data.find((b: any) => b.date === date && b.meal === meal);

  return (
    <>
      <PageHeader title="Food and mess" sub={tenant ? 'See the menu and book your meals.' : 'Set the weekly menu.'}>{!tenant && picker}</PageHeader>
      <ErrorNote error={menu.error || book.error || cancel.error} />
      {menu.isLoading ? <Spinner /> : menu.error ? null : tenant ? (
        <div className="space-y-3">{days.map((d) => (
          <div key={d.date} className="card p-4"><p className="mb-2 font-semibold">{DAYS[d.dow]} <span className="text-sm font-normal text-muted">{d.date}</span></p>
            <div className="grid gap-2 sm:grid-cols-3">{MEALS.map((m) => { const c = cell(d.dow, m); const b = booked(d.date, m); return (
              <div key={m} className="rounded-lg border border-line p-3 text-sm"><p className="text-xs font-semibold text-muted">{label(m)} {c && <Badge tone={c.veg ? 'green' : 'amber'}>{c.veg ? 'Veg' : 'Non-veg'}</Badge>}</p><p className="mt-1">{c?.items || 'Not set'}</p>
                {c && (b ? <div className="mt-2 flex gap-1.5"><button className="btn-ghost !py-1" onClick={() => cancel.mutate(b.id)}>Cancel booking</button>{d.date <= new Date().toISOString().slice(0, 10) && <IconButton icon={Star} label="Rate this meal" onClick={() => setRate({ date: d.date, meal: m })} />}</div> : <button className="btn-primary mt-2 !py-1" onClick={() => book.mutate({ date: d.date, meal: m })}>Book</button>)}</div>); })}</div></div>))}</div>
      ) : (
        <>
          {counts.data && <p className="mb-3 text-sm text-muted">Bookings today: {counts.data.data.length ? counts.data.data.map((c: any) => `${label(c.meal)} ${c.count}`).join(', ') : 'none'}</p>}
          <div className="card overflow-x-auto"><table className="w-full"><thead className="border-b border-line"><tr><th className="th">Day</th>{MEALS.map((m) => <th key={m} className="th">{label(m)}</th>)}</tr></thead>
            <tbody>{DAYS.map((d, i) => (<tr key={d} className="border-b border-line last:border-0"><td className="td font-semibold">{d}</td>{MEALS.map((m) => { const c = cell(i, m); return <td key={m} className="td"><div className="flex items-center gap-2"><button className="text-left hover:text-brand-600" onClick={() => setEdit({ dow: i, meal: m, cur: c })}>{c ? <>{c.items} <Badge tone={c.veg ? 'green' : 'amber'}>{c.veg ? 'Veg' : 'Non-veg'}</Badge></> : <span className="text-muted">Add</span>}</button>{c && <IconButton icon={Trash2} label="Delete" tone="danger" onClick={() => confirm('Remove this meal from the menu?') && delCell.mutate({ dow: i, meal: m })} />}</div></td>; })}</tr>))}</tbody></table>
            {!items.length && <Empty title="No menu yet" hint="Click a cell to add a meal." />}</div>
          {feedback.data && (
            <div className="mt-6"><h2 className="mb-2 font-semibold">Meal feedback, last 30 days</h2>
              <div className="mb-3 flex flex-wrap gap-3">{feedback.data.data.summary.length === 0 ? <p className="text-sm text-muted">No ratings yet.</p> : feedback.data.data.summary.map((s: any) => <div key={s.meal} className="card px-4 py-2 text-sm">{label(s.meal)}: <b>{s.average}</b> / 5 <span className="text-muted">({s.count})</span></div>)}</div>
              <div className="card">{feedback.data.data.recent.filter((r: any) => r.comment).map((r: any) => <div key={r.id} className="border-b border-line px-4 py-2 text-sm last:border-0"><b>{r.rating}★</b> {label(r.meal)} · {r.tenant}: {r.comment}</div>)}</div></div>
          )}
        </>
      )}
      {rate && <Modal title="Rate this meal" onClose={() => setRate(null)}><Rate {...rate} onDone={() => setRate(null)} /></Modal>}
      {edit && <Modal title="Edit meal" onClose={() => setEdit(null)}><EditCell propertyId={propertyId} {...edit} onDone={() => setEdit(null)} /></Modal>}
    </>
  );
}
