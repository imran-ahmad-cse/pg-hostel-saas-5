import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, qs } from '../lib/api';
import { useProperty } from '../components/PropertyPicker';
import { date, label } from '../lib/format';
import { Badge, Empty, ErrorNote, PageHeader, Spinner } from '../components/ui';

export default function Bookings() {
  const qc = useQueryClient();
  const { id: propertyId, picker } = useProperty();
  const [status, setStatus] = useState('');
  const q = useQuery({ queryKey: ['bookings', propertyId, status], queryFn: () => api('/bookings' + qs({ propertyId, status })), enabled: !!propertyId });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['bookings'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); qc.invalidateQueries({ queryKey: ['beds-free'] }); };
  const set = useMutation({ mutationFn: (v: any) => api(`/bookings/${v.id}`, { method: 'PATCH', body: { status: v.status } }), onSuccess: refresh });
  const confirm = useMutation({ mutationFn: (id: string) => api(`/bookings/${id}/confirm`, { method: 'POST' }), onSuccess: refresh });
  const rows = q.data?.data || [];
  const tone = (s: string) => ({ NEW: 'amber', CONTACTED: 'blue', CONFIRMED: 'green', CONVERTED: 'green', CANCELLED: 'gray' } as any)[s] || 'gray';
  return (
    <>
      <PageHeader title="Booking enquiries" sub="People who enquired from your public listing.">{picker}<select className="input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">All</option>{['NEW', 'CONTACTED', 'CONFIRMED', 'CONVERTED', 'CANCELLED'].map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></PageHeader>
      <ErrorNote error={q.error || set.error || confirm.error} />
      <div className="card overflow-x-auto">
        {q.isLoading ? <Spinner /> : rows.length === 0 ? <Empty title="No enquiries yet" hint="They appear here when someone fills the form on your public listing." /> : (
          <table className="w-full"><thead className="border-b border-line"><tr><th className="th">Guest</th><th className="th">Room</th><th className="th">Move-in</th><th className="th">Message</th><th className="th">Status</th><th className="th" /></tr></thead>
            <tbody>{rows.map((b: any) => (<tr key={b.id} className="border-b border-line last:border-0 align-top"><td className="td"><p className="font-semibold">{b.name}</p><p className="text-xs text-muted">{b.phone}{b.email ? ` · ${b.email}` : ''}</p></td><td className="td">{b.room ? `Room ${b.room.number}` : 'Any'}</td><td className="td">{date(b.moveInDate)}</td><td className="td max-w-xs">{b.message}</td><td className="td"><Badge tone={tone(b.status)}>{label(b.status)}</Badge></td>
              <td className="td whitespace-nowrap text-right">{b.status === 'NEW' && <button className="btn-ghost !px-3 !py-1.5" onClick={() => set.mutate({ id: b.id, status: 'CONTACTED' })}>Mark contacted</button>} {['NEW', 'CONTACTED'].includes(b.status) && <button className="btn-primary !px-3 !py-1.5" disabled={confirm.isPending} onClick={() => confirm.mutate(b.id)}>Confirm and hold a bed</button>} {['NEW', 'CONTACTED', 'CONFIRMED'].includes(b.status) && <button className="btn-danger !px-3 !py-1.5" onClick={() => set.mutate({ id: b.id, status: 'CANCELLED' })}>Cancel</button>}</td></tr>))}</tbody></table>
        )}
      </div>
      <p className="mt-3 text-sm text-muted">After confirming, add the person on the Tenants page and pick this booking to move them into the held bed.</p>
    </>
  );
}
