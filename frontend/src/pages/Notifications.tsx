import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { Badge, Empty, ErrorNote, PageHeader, Spinner } from '../components/ui';

const when = (d: string) => new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function Notifications() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['notifications'], queryFn: () => api('/notifications') });
  const logs = useQuery({ queryKey: ['notification-logs'], queryFn: () => api('/notifications/logs'), enabled: user!.role === 'OWNER' });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['notifications'] }); qc.invalidateQueries({ queryKey: ['unread'] }); };
  const readAll = useMutation({ mutationFn: () => api('/notifications/read-all', { method: 'POST' }), onSuccess: refresh });
  const pref = useMutation({ mutationFn: (b: any) => api('/notifications/preferences', { method: 'PATCH', body: b }), onSuccess: refresh });
  if (q.isLoading) return <Spinner />;
  const items = q.data?.data || []; const p = q.data?.preferences; const ch = q.data?.channels;
  return (
    <>
      <PageHeader title="Notifications"><button className="btn-ghost" onClick={() => readAll.mutate()} disabled={!q.data?.unread}>Mark all read</button></PageHeader>
      <ErrorNote error={q.error || pref.error} />
      <div className="card mb-6 p-4">
        <p className="mb-2 font-semibold">How should we reach you?</p>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!p?.notifyEmail} onChange={(e) => pref.mutate({ notifyEmail: e.target.checked })} />Email {!ch?.email && <Badge tone="gray">Not set up on this platform</Badge>}</label>
        <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={!!p?.notifyWhatsapp} onChange={(e) => pref.mutate({ notifyWhatsapp: e.target.checked })} />WhatsApp {!ch?.whatsapp && <Badge tone="gray">Not set up on this platform</Badge>}</label>
        <p className="mt-2 text-xs text-muted">In-app alerts are always on. Email and WhatsApp only send when the platform has them configured.</p>
      </div>
      <div className="card">{items.length === 0 ? <Empty title="Nothing yet" hint="Alerts about rent, payments, complaints and more appear here." /> : items.map((n: any) => (
        <div key={n.id} className="flex items-start gap-3 border-b border-line px-4 py-3 last:border-0">{!n.readAt && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-600" aria-label="Unread" />}<div className="min-w-0 flex-1"><p className="text-sm font-semibold">{n.title}</p><p className="text-sm text-muted">{n.body}</p></div><span className="shrink-0 text-xs text-muted">{when(n.createdAt)}</span></div>))}</div>
      {user!.role === 'OWNER' && (
        <>
          <h2 className="mb-2 mt-8 font-semibold">Delivery log</h2>
          <div className="card overflow-x-auto">{!logs.data?.data.length ? <Empty title="No delivery attempts yet" /> : (
            <table className="w-full"><thead className="border-b border-line"><tr><th className="th">When</th><th className="th">Channel</th><th className="th">To</th><th className="th">Message</th><th className="th">Result</th></tr></thead>
              <tbody>{logs.data.data.map((l: any) => <tr key={l.id} className="border-b border-line last:border-0"><td className="td">{when(l.createdAt)}</td><td className="td">{l.channel}</td><td className="td">{l.recipient}</td><td className="td">{l.subject}</td><td className="td"><Badge tone={l.status === 'SENT' ? 'green' : l.status === 'FAILED' ? 'red' : 'gray'}>{l.status.toLowerCase()}</Badge>{l.error && <p className="text-xs text-muted">{l.error}</p>}</td></tr>)}</tbody></table>)}</div>
        </>
      )}
    </>
  );
}
