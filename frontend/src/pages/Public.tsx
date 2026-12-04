import { FormEvent, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { MapPin, Search } from 'lucide-react';
import { api, qs } from '../lib/api';
import { date, inr, label } from '../lib/format';
import { Badge, Empty, ErrorNote, Field, Spinner, fieldErrors } from '../components/ui';
import { tr } from '../i18n';

function Card({ p }: { p: any }) {
  return (
    <Link to={`/listings/${p.id}`} className="card block overflow-hidden transition-colors hover:border-brand-500">
      {p.coverPhotoId ? <img src={`/api/public/photos/${p.coverPhotoId}`} alt={p.name} className="h-40 w-full object-cover" loading="lazy" /> : <div className="flex h-40 items-center justify-center bg-brand-50 text-sm text-muted">No photo yet</div>}
      <div className="p-4">
      <p className="text-lg font-semibold">{p.name}</p>
      <p className="mt-1 flex items-center gap-1 text-sm text-muted"><MapPin className="h-4 w-4" />{p.city}, {p.state}</p>
      <div className="mt-3 flex items-center justify-between">
        <span className="text-sm">{p.minRentPaise ? <>from <b className="text-lg text-brand-600">{inr(p.minRentPaise)}</b>/month</> : 'Pricing on request'}</span>
        <Badge tone={p.bedsAvailable ? 'green' : 'gray'}>{p.bedsAvailable ? `${p.bedsAvailable} beds free` : 'Full'}</Badge>
      </div>
      {p.amenities.length > 0 && <p className="mt-2 truncate text-xs text-muted">{p.amenities.join(' · ')}</p>}
      </div>
    </Link>
  );
}

export function Home() {
  const nav = useNavigate(); const [city, setCity] = useState('');
  const q = useQuery({ queryKey: ['public-props', ''], queryFn: () => api('/public/properties') });
  return (
    <>
      <section className="rounded-2xl bg-brand-600 p-8 text-white sm:p-12">
        <h1 className="max-w-xl text-3xl font-bold leading-tight sm:text-4xl">{tr('Find a PG you will actually like living in.')}</h1>
        <p className="mt-2 max-w-xl text-white/80">See real availability, rent and deposit before you call.</p>
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); nav('/listings' + qs({ city })); }} className="mt-6 flex max-w-lg gap-2">
          <input className="input !border-transparent" placeholder="Search by city, e.g. Delhi" value={city} onChange={(e) => setCity(e.target.value)} aria-label="City" />
          <button className="btn !bg-white !text-brand-700"><Search className="h-4 w-4" />Search</button>
        </form>
      </section>
      <h2 className="mb-3 mt-8 text-xl font-bold">{tr('Available now')}</h2>
      {q.isLoading ? <Spinner /> : q.data?.data.length === 0 ? <Empty title="No listings yet" /> : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{q.data?.data.slice(0, 6).map((p: any) => <Card key={p.id} p={p} />)}</div>}
    </>
  );
}

export function Listings() {
  const [sp, setSp] = useSearchParams(); const city = sp.get('city') || '';
  const [input, setInput] = useState(city);
  const q = useQuery({ queryKey: ['public-props', city], queryFn: () => api('/public/properties' + qs({ city })) });
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">{tr('PGs and hostels')}</h1>
      <form onSubmit={(e) => { e.preventDefault(); setSp(input ? { city: input } : {}); }} className="mb-6 flex max-w-md gap-2"><input className="input" placeholder="City" value={input} onChange={(e) => setInput(e.target.value)} aria-label="City" /><button className="btn-primary">Search</button></form>
      <ErrorNote error={q.error} />
      {q.isLoading ? <Spinner /> : q.data?.data.length === 0 ? <div className="card"><Empty title="Nothing found" hint="Try another city." /></div> : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{q.data?.data.map((p: any) => <Card key={p.id} p={p} />)}</div>}
    </>
  );
}

export function PropertyDetail() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ['public-prop', id], queryFn: () => api(`/public/properties/${id}`) });
  const [f, setF] = useState({ roomId: '', name: '', phone: '', email: '', moveInDate: '', message: '' });
  const m = useMutation({ mutationFn: () => api('/public/bookings', { method: 'POST', body: { propertyId: id, roomId: f.roomId || undefined, name: f.name, phone: f.phone, email: f.email, moveInDate: f.moveInDate, message: f.message || undefined } }) });
  const fe = fieldErrors(m.error);
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorNote error={q.error} />;
  const p = q.data.data;
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2">
        <h1 className="text-2xl font-bold">{p.name}</h1>
        <p className="mt-1 flex items-center gap-1 text-muted"><MapPin className="h-4 w-4" />{p.address}, {p.city}, {p.state} {p.pin}</p>
        {p.description && <p className="mt-3">{p.description}</p>}
        {p.amenities.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{p.amenities.map((a: string) => <Badge key={a} tone="blue">{a}</Badge>)}</div>}
        {p.photoIds.length > 0 && <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">{p.photoIds.map((id: string) => <img key={id} src={`/api/public/photos/${id}`} alt={p.name} className="h-36 w-full rounded-lg object-cover" loading="lazy" />)}</div>}
        <h2 className="mb-2 mt-6 font-semibold">{tr('Rooms and pricing')}</h2>
        <div className="card overflow-x-auto"><table className="w-full"><thead className="border-b border-line"><tr><th className="th">Room</th><th className="th">Rent</th><th className="th">Deposit</th><th className="th">Availability</th></tr></thead>
          <tbody>{p.rooms.map((r: any) => <tr key={r.id} className="border-b border-line last:border-0"><td className="td">Room {r.number}<p className="text-xs text-muted">{label(r.type)} · {r.ac ? 'AC' : 'Non-AC'}</p></td><td className="td">{inr(r.rentPaise)}/mo</td><td className="td">{inr(r.depositPaise)}</td><td className="td"><Badge tone={r.bedsAvailable ? 'green' : 'gray'}>{r.bedsAvailable ? `${r.bedsAvailable} of ${r.totalBeds} free` : 'Full'}</Badge></td></tr>)}</tbody></table></div>
        {p.contactPhone && <p className="mt-4 text-sm">Call: <b>{p.contactPhone}</b></p>}
      </div>
      <div className="card h-fit p-5">
        <h2 className="font-semibold">{tr('Send an enquiry')}</h2>
        {m.isSuccess ? <p className="mt-3 rounded-lg bg-green-100 px-3 py-2 text-sm text-green-800 dark:bg-green-950 dark:text-green-300">{m.data.data.message}</p> : (
          <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="mt-3 space-y-3">
            <Field label="Room (optional)"><select className="input" value={f.roomId} onChange={(e) => setF({ ...f, roomId: e.target.value })}><option value="">Any room</option>{p.rooms.filter((r: any) => r.bedsAvailable).map((r: any) => <option key={r.id} value={r.id}>Room {r.number} · {inr(r.rentPaise)}</option>)}</select></Field>
            <Field label="Your name" error={fe.name}><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="Mobile" error={fe.phone}><input className="input" required value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
            <Field label="Email (optional)" error={fe.email}><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
            <Field label="Move-in date" error={fe.moveInDate}><input className="input" type="date" required min={new Date().toISOString().slice(0, 10)} value={f.moveInDate} onChange={(e) => setF({ ...f, moveInDate: e.target.value })} /></Field>
            <Field label="Message (optional)"><textarea className="input" rows={3} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></Field>
            {!Object.keys(fe).length && <ErrorNote error={m.error} />}
            <button className="btn-primary w-full" disabled={m.isPending}>Send enquiry</button>
            <p className="text-xs text-muted">The owner confirms availability before a bed is held for you. {date(new Date())}</p>
          </form>
        )}
      </div>
    </div>
  );
}
