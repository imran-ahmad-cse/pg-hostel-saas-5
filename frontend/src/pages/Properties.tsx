import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image as ImageIcon, Pencil, Plus, Trash2 } from 'lucide-react';
import { api, qs } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { inr, label } from '../lib/format';
import { Attachments } from '../components/Attachments';
import { Actions, Empty, ErrorNote, Field, IconButton, Modal, PageHeader, Spinner, StatusBadge, fieldErrors } from '../components/ui';

const invalidate = (qc: any) => ['properties', 'rooms', 'dashboard', 'beds-free'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

function PropertyForm({ initial, onDone }: { initial?: any; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<any>({ name: initial?.name ?? '', address: initial?.address ?? '', city: initial?.city ?? '', state: initial?.state ?? '', pin: initial?.pin ?? '', contactPhone: initial?.contactPhone ?? '', amenities: initial?.amenities ?? '', lateFee: (initial?.lateFeeFlatPaise ?? 0) / 100, messRate: (initial?.messRatePaise ?? 0) / 100, listed: initial?.listed ?? true });
  const body = { name: f.name, address: f.address, city: f.city, state: f.state, pin: f.pin, contactPhone: f.contactPhone, amenities: f.amenities, ...(initial ? { listed: f.listed, lateFeeFlatPaise: Math.round(Number(f.lateFee) * 100), messRatePaise: Math.round(Number(f.messRate) * 100) } : {}) };
  const m = useMutation({ mutationFn: () => (initial ? api(`/properties/${initial.id}`, { method: 'PATCH', body }) : api('/properties', { method: 'POST', body })), onSuccess: () => { invalidate(qc); onDone(); } });
  const fe = fieldErrors(m.error);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <Field label="Property name" error={fe.name}><input className="input" required value={f.name} onChange={set('name')} /></Field>
      <Field label="Address" error={fe.address}><input className="input" required value={f.address} onChange={set('address')} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="City" error={fe.city}><input className="input" required value={f.city} onChange={set('city')} /></Field>
        <Field label="State" error={fe.state}><input className="input" required value={f.state} onChange={set('state')} /></Field>
        <Field label="PIN code" error={fe.pin}><input className="input" required value={f.pin} onChange={set('pin')} inputMode="numeric" maxLength={6} /></Field>
        <Field label="Contact phone" error={fe.contactPhone}><input className="input" value={f.contactPhone} onChange={set('contactPhone')} /></Field>
      </div>
      <Field label="Amenities (comma separated)" error={fe.amenities}><input className="input" placeholder="Wi-Fi, Laundry, CCTV, Meals" value={f.amenities} onChange={set('amenities')} /></Field>
      {initial && (
        <div className="grid grid-cols-2 gap-3 border-t border-line pt-3">
          <Field label="Late fee after due date (₹, 0 = off)" error={fe.lateFeeFlatPaise}><input className="input" type="number" min="0" step="1" value={f.lateFee} onChange={set('lateFee')} /></Field>
          <Field label="Mess price per meal (₹)" error={fe.messRatePaise}><input className="input" type="number" min="0" step="1" value={f.messRate} onChange={set('messRate')} /></Field>
          <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={f.listed} onChange={set('listed')} />Show on public website</label>
        </div>
      )}
      {!Object.keys(fe).length && <ErrorNote error={m.error} />}
      <button className="btn-primary w-full" disabled={m.isPending}>Save</button>
    </form>
  );
}

function RoomForm({ propertyId, initial, onDone }: { propertyId: string; initial?: any; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<any>({ number: initial?.number ?? '', type: initial?.type ?? 'DOUBLE', capacity: initial?.beds.length ?? 2, rent: (initial?.rentPaise ?? 600000) / 100, deposit: (initial?.depositPaise ?? 1200000) / 100, ac: initial?.ac ?? false });
  const body = { number: f.number, type: f.type, capacity: Number(f.capacity), rentPaise: Math.round(Number(f.rent) * 100), depositPaise: Math.round(Number(f.deposit) * 100), ac: f.ac };
  const m = useMutation({ mutationFn: () => (initial ? api(`/rooms/${initial.id}`, { method: 'PUT', body }) : api('/rooms', { method: 'POST', body: { propertyId, ...body } })), onSuccess: () => { invalidate(qc); onDone(); } });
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
      {initial && <p className="text-xs text-muted">New rent and deposit apply to future tenants. Existing tenants keep what they agreed. Reducing beds only removes free beds without history.</p>}
      {!Object.keys(fe).length && <ErrorNote error={m.error} />}
      <button className="btn-primary w-full" disabled={m.isPending}>{initial ? 'Save' : 'Add room and create beds'}</button>
    </form>
  );
}

export default function Properties() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const isOwner = user!.role === 'OWNER';
  const [selected, setSelected] = useState<string | null>(null);
  const [modal, setModal] = useState<{ t: string; item?: any } | null>(null);
  const props = useQuery({ queryKey: ['properties'], queryFn: () => api('/properties') });
  const list = props.data?.data || [];
  const current = selected && list.some((p: any) => p.id === selected) ? selected : list[0]?.id;
  const rooms = useQuery({ queryKey: ['rooms', current], queryFn: () => api('/rooms' + qs({ propertyId: current })), enabled: !!current });
  const delProp = useMutation({ mutationFn: (id: string) => api(`/properties/${id}`, { method: 'DELETE' }), onSuccess: () => { setSelected(null); invalidate(qc); } });
  const delRoom = useMutation({ mutationFn: (id: string) => api(`/rooms/${id}`, { method: 'DELETE' }), onSuccess: () => invalidate(qc) });
  const bedStatus = useMutation({ mutationFn: (v: { id: string; status: string }) => api(`/beds/${v.id}/status`, { method: 'PATCH', body: { status: v.status } }), onSuccess: () => invalidate(qc) });
  const close = () => setModal(null);
  const cur = list.find((p: any) => p.id === current);

  if (props.isLoading) return <Spinner />;
  return (
    <>
      <PageHeader title="Properties" sub="Properties, rooms and beds you can access.">
        {isOwner && <button className="btn-primary" onClick={() => setModal({ t: 'property' })}><Plus className="h-4 w-4" />Add property</button>}
      </PageHeader>
      <ErrorNote error={props.error || delProp.error || delRoom.error || bedStatus.error} />
      {list.length === 0 ? <div className="card"><Empty title="No properties yet" hint={isOwner ? 'Add a property, then add rooms to create beds.' : 'Ask the owner to assign you to a property.'} /></div> : (
        <>
          <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((p: any) => (
              <div key={p.id} className={`card p-4 ${current === p.id ? 'border-brand-600 ring-2 ring-brand-600/30' : ''}`}>
                <button className="block w-full text-left" onClick={() => setSelected(p.id)}>
                  <p className="font-semibold">{p.name}</p>
                  <p className="text-sm text-muted">{p.city}, {p.state} {p.pin}</p>
                  {p.amenities && <p className="mt-1 truncate text-xs text-muted">{p.amenities}</p>}
                  <p className="mt-2 text-sm">{p.stats.rooms} rooms · {p.stats.occupied}/{p.stats.beds} beds occupied</p>
                </button>
                {isOwner && <div className="mt-3"><Actions>
                  <IconButton icon={ImageIcon} label="Photos" onClick={() => setModal({ t: 'photos', item: p })} />
                  <IconButton icon={Pencil} label="Edit" onClick={() => setModal({ t: 'property', item: p })} />
                  <IconButton icon={Trash2} label="Delete" tone="danger" disabled={delProp.isPending} onClick={() => confirm(`Delete ${p.name}? It will disappear from lists and the public site. History is kept.`) && delProp.mutate(p.id)} />
                </Actions></div>}
              </div>
            ))}
          </div>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Rooms{cur ? ` · ${cur.name}` : ''}</h2>
            {isOwner && <button className="btn-ghost" onClick={() => setModal({ t: 'room' })}><Plus className="h-4 w-4" />Add room</button>}
          </div>
          {rooms.isLoading ? <Spinner /> : (rooms.data?.data.length === 0 ? <div className="card"><Empty title="No rooms yet" hint="Add a room to create its beds." /></div> : (
            <div className="grid gap-3 md:grid-cols-2">
              {rooms.data?.data.map((r: any) => (
                <div key={r.id} className="card p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div><p className="font-semibold">Room {r.number}</p><p className="text-sm text-muted">{label(r.type)} · {r.ac ? 'AC' : 'Non-AC'}</p></div>
                    <div className="text-right text-sm"><p className="font-semibold">{inr(r.rentPaise)}/mo</p><p className="text-muted">Deposit {inr(r.depositPaise)}</p></div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {r.beds.map((b: any) => (
                      <div key={b.id} className="rounded-lg border border-line px-3 py-2 text-sm">
                        <span className="font-semibold">Bed {b.label}</span>
                        <div className="mt-1"><StatusBadge status={b.status} /></div>
                        {b.tenant ? <p className="mt-1 text-xs text-muted">{b.tenant.name}</p> : (
                          <select className="input mt-1 !w-auto !px-1.5 !py-0.5 !text-xs" aria-label={`Bed ${b.label} status`} value={b.status} onChange={(e) => bedStatus.mutate({ id: b.id, status: e.target.value })}>
                            {['AVAILABLE', 'RESERVED', 'MAINTENANCE', 'BLOCKED'].map((s) => <option key={s} value={s}>{label(s)}</option>)}
                          </select>
                        )}
                      </div>
                    ))}
                  </div>
                  {isOwner && <div className="mt-3"><Actions>
                    <IconButton icon={Pencil} label="Edit" onClick={() => setModal({ t: 'room', item: r })} />
                    <IconButton icon={Trash2} label="Delete" tone="danger" disabled={delRoom.isPending} onClick={() => confirm(`Delete room ${r.number}?`) && delRoom.mutate(r.id)} />
                  </Actions></div>}
                </div>
              ))}
            </div>
          ))}
        </>
      )}
      {modal?.t === 'property' && <Modal title={modal.item ? 'Edit property' : 'Add property'} onClose={close}><PropertyForm initial={modal.item} onDone={close} /></Modal>}
      {modal?.t === 'room' && current && <Modal title={modal.item ? 'Edit room' : 'Add room'} onClose={close}><RoomForm propertyId={current} initial={modal.item} onDone={close} /></Modal>}
      {modal?.t === 'photos' && <Modal title={`Photos: ${modal.item.name}`} onClose={close}><p className="mb-3 text-sm text-muted">These show on your public listing. JPG or PNG, up to 8 photos, 5 MB each. The first photo is the cover.</p><Attachments kind="property" entityId={modal.item.id} canEdit imagesOnly /></Modal>}
    </>
  );
}
