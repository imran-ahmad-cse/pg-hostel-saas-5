import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { inr } from '../lib/format';
import { Badge, Empty, ErrorNote, Field, Modal, PageHeader, Spinner, StatusBadge, fieldErrors } from '../components/ui';

function PropertyForm({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ name: '', address: '', city: '', state: '', pin: '', contactPhone: '' });
  const m = useMutation({ mutationFn: () => api('/properties', { method: 'POST', body: f }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['properties'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); onDone(); } });
  const fe = fieldErrors(m.error);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <Field label="Property name" error={fe.name}><input className="input" required value={f.name} onChange={set('name')} /></Field>
      <Field label="Address" error={fe.address}><input className="input" required value={f.address} onChange={set('address')} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="City" error={fe.city}><input className="input" required value={f.city} onChange={set('city')} /></Field>
        <Field label="State" error={fe.state}><input className="input" required value={f.state} onChange={set('state')} /></Field>
        <Field label="PIN code" error={fe.pin}><input className="input" required value={f.pin} onChange={set('pin')} inputMode="numeric" maxLength={6} /></Field>
        <Field label="Contact phone" error={fe.contactPhone}><input className="input" value={f.contactPhone} onChange={set('contactPhone')} /></Field>
      </div>
      {!Object.keys(fe).length && <ErrorNote error={m.error} />}
      <button className="btn-primary w-full" disabled={m.isPending}>Save property</button>
    </form>
  );
}

function RoomForm({ propertyId, onDone }: { propertyId: string; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ number: '', type: 'DOUBLE', capacity: 2, rent: 6000, deposit: 12000, ac: false });
  const m = useMutation({
    mutationFn: () => api('/rooms', { method: 'POST', body: { propertyId, number: f.number, type: f.type, capacity: Number(f.capacity), rentPaise: Math.round(Number(f.rent) * 100), depositPaise: Math.round(Number(f.deposit) * 100), ac: f.ac } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['rooms', propertyId] }); qc.invalidateQueries({ queryKey: ['properties'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); onDone(); },
  });
  const fe = fieldErrors(m.error);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Room number" error={fe.number}><input className="input" required value={f.number} onChange={set('number')} /></Field>
        <Field label="Type"><select className="input" value={f.type} onChange={set('type')}><option value="SINGLE">Single</option><option value="DOUBLE">Double</option><option value="TRIPLE">Triple</option><option value="DORM">Dormitory</option></select></Field>
        <Field label="Beds in room" error={fe.capacity}><input className="input" type="number" min={1} max={12} value={f.capacity} onChange={set('capacity')} /></Field>
        <Field label="Rent per bed (₹/month)" error={fe.rentPaise}><input className="input" type="number" min={1} value={f.rent} onChange={set('rent')} /></Field>
        <Field label="Deposit per bed (₹)" error={fe.depositPaise}><input className="input" type="number" min={0} value={f.deposit} onChange={set('deposit')} /></Field>
        <label className="flex items-end gap-2 pb-2 text-sm font-medium"><input type="checkbox" checked={f.ac} onChange={set('ac')} />Air-conditioned</label>
      </div>
      {!Object.keys(fe).length && <ErrorNote error={m.error} />}
      <button className="btn-primary w-full" disabled={m.isPending}>Add room and create beds</button>
    </form>
  );
}

export default function Properties() {
  const { user } = useAuth();
  const isOwner = user!.role === 'OWNER';
  const [selected, setSelected] = useState<string | null>(null);
  const [modal, setModal] = useState<'property' | 'room' | null>(null);
  const props = useQuery({ queryKey: ['properties'], queryFn: () => api('/properties') });
  const list = props.data?.data || [];
  const current = selected || list[0]?.id;
  const rooms = useQuery({ queryKey: ['rooms', current], queryFn: () => api('/rooms' + qs({ propertyId: current })), enabled: !!current });

  if (props.isLoading) return <Spinner />;
  return (
    <>
      <PageHeader title="Properties" sub="Properties, rooms and beds you can access.">
        {isOwner && <button className="btn-primary" onClick={() => setModal('property')}><Plus className="h-4 w-4" />Add property</button>}
      </PageHeader>
      <ErrorNote error={props.error} />
      {list.length === 0 ? <div className="card"><Empty title="No properties yet" hint={isOwner ? 'Add a property, then add rooms to create beds.' : 'Ask the owner to assign you to a property.'} /></div> : (
        <>
          <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((p: any) => (
              <button key={p.id} onClick={() => setSelected(p.id)} className={`card p-4 text-left transition-colors ${current === p.id ? 'border-brand-600 ring-2 ring-brand-600/30' : 'hover:border-brand-500'}`}>
                <p className="font-semibold">{p.name}</p>
                <p className="text-sm text-muted">{p.city}, {p.state} {p.pin}</p>
                <p className="mt-2 text-sm">{p.stats.rooms} rooms · {p.stats.occupied}/{p.stats.beds} beds occupied</p>
              </button>
            ))}
          </div>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Rooms</h2>
            {isOwner && <button className="btn-ghost" onClick={() => setModal('room')}><Plus className="h-4 w-4" />Add room</button>}
          </div>
          {rooms.isLoading ? <Spinner /> : (rooms.data?.data.length === 0 ? <div className="card"><Empty title="No rooms yet" hint="Add a room to create its beds." /></div> : (
            <div className="grid gap-3 md:grid-cols-2">
              {rooms.data?.data.map((r: any) => (
                <div key={r.id} className="card p-4">
                  <div className="flex items-start justify-between">
                    <div><p className="font-semibold">Room {r.number}</p><p className="text-sm text-muted">{r.type.toLowerCase()} · {r.ac ? 'AC' : 'Non-AC'}</p></div>
                    <div className="text-right text-sm"><p className="font-semibold">{inr(r.rentPaise)}/mo</p><p className="text-muted">Deposit {inr(r.depositPaise)}</p></div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {r.beds.map((b: any) => (
                      <div key={b.id} className="rounded-lg border border-line px-3 py-2 text-sm">
                        <span className="font-semibold">Bed {b.label}</span>
                        <div className="mt-1"><StatusBadge status={b.status} /></div>
                        {b.tenant && <p className="mt-1 text-xs text-muted">{b.tenant.name}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </>
      )}
      {modal === 'property' && <Modal title="Add property" onClose={() => setModal(null)}><PropertyForm onDone={() => setModal(null)} /></Modal>}
      {modal === 'room' && current && <Modal title="Add room" onClose={() => setModal(null)}><RoomForm propertyId={current} onDone={() => setModal(null)} /></Modal>}
    </>
  );
}
