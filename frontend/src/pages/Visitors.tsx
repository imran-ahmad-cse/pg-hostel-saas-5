import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import QRCode from 'qrcode';
import { Camera, Plus, QrCode, ScanLine, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { label } from '../lib/format';
import { Actions, Badge, Empty, ErrorNote, Field, IconButton, Modal, PageHeader, Spinner, fieldErrors } from '../components/ui';

const tone = (s: string) => ({ PENDING: 'amber', APPROVED: 'blue', CHECKED_IN: 'green', CHECKED_OUT: 'gray', REJECTED: 'red' } as any)[s] || 'gray';
const dt = (d?: string) => (d ? new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');

function Pass({ v }: { v: any }) {
  const [src, setSrc] = useState('');
  useEffect(() => { QRCode.toDataURL(v.qrCode, { width: 240, margin: 1 }).then(setSrc); }, [v.qrCode]);
  return (
    <div className="text-center">
      <p className="text-sm text-muted">Show this QR at the gate</p>
      {src && <img src={src} alt={`QR pass for ${v.name}`} className="mx-auto my-3 h-56 w-56 rounded-lg border border-line bg-white p-2" />}
      <p className="font-semibold">{v.name}</p><p className="font-mono text-xs text-muted">{v.qrCode}</p>
      <p className="mt-2 text-xs text-muted">The same code checks the visitor in at the gate and out when they leave.</p>
    </div>
  );
}

// Staff scan: type or paste the pass code, or use the camera where the browser supports QR detection.
function Scan({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const [code, setCode] = useState(''); const [camera, setCamera] = useState(false); const video = useRef<HTMLVideoElement>(null);
  const m = useMutation({ mutationFn: (c: string) => api('/visitors/scan', { method: 'POST', body: { code: c } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['visitors'] }) });
  const canCamera = typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;
  useEffect(() => {
    if (!camera) return;
    let stop = false; let stream: MediaStream | undefined;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (video.current) { video.current.srcObject = stream; await video.current.play(); }
        const det = new (window as any).BarcodeDetector({ formats: ['qr_code'] });
        const tick = async () => {
          if (stop || !video.current) return;
          try { const found = await det.detect(video.current); if (found[0]?.rawValue) { setCamera(false); setCode(found[0].rawValue); m.mutate(found[0].rawValue); return; } } catch {}
          requestAnimationFrame(tick);
        };
        tick();
      } catch { setCamera(false); }
    })();
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, [camera]);
  const r = m.data;
  return (
    <div className="space-y-3">
      <form onSubmit={(e) => { e.preventDefault(); m.mutate(code.trim()); }} className="space-y-3">
        <Field label="Enter pass code"><input className="input font-mono" required autoFocus value={code} onChange={(e) => setCode(e.target.value)} /></Field>
        {camera && <video ref={video} className="w-full rounded-lg bg-black" muted playsInline />}
        <div className="flex gap-2"><button className="btn-primary flex-1" disabled={m.isPending || !code.trim()}><ScanLine className="h-4 w-4" />Check in or out</button>{canCamera && <button type="button" className="btn-ghost" onClick={() => setCamera(!camera)}><Camera className="h-4 w-4" />{camera ? 'Stop' : 'Camera'}</button>}</div>
      </form>
      <ErrorNote error={m.error} />
      {r && <p className="rounded-lg bg-green-100 px-3 py-2 text-sm text-green-800 dark:bg-green-950 dark:text-green-300">{r.data.name} visiting {r.data.tenant.name}: {r.action === 'CHECKED_IN' ? 'checked in' : 'checked out'}.</p>}
      <button className="btn-ghost w-full" onClick={onDone}>Close</button>
    </div>
  );
}

export default function Visitors() {
  const { user } = useAuth();
  const tenant = user!.role === 'TENANT';
  const qc = useQueryClient();
  const [modal, setModal] = useState<{ t: string; v?: any } | null>(null);
  const [f, setF] = useState({ name: '', phone: '', purpose: '' });
  const q = useQuery({ queryKey: ['visitors'], queryFn: () => api('/visitors') });
  const refresh = () => qc.invalidateQueries({ queryKey: ['visitors'] });
  const create = useMutation({ mutationFn: () => api('/visitors', { method: 'POST', body: f }), onSuccess: () => { refresh(); setModal(null); setF({ name: '', phone: '', purpose: '' }); } });
  const act = useMutation({ mutationFn: (v: { id: string; action: string }) => api(`/visitors/${v.id}/action`, { method: 'POST', body: { action: v.action } }), onSuccess: refresh });
  const del = useMutation({ mutationFn: (id: string) => api(`/visitors/${id}`, { method: 'DELETE' }), onSuccess: refresh });
  const fe = fieldErrors(create.error);
  const rows = q.data?.data || [];
  const next: Record<string, [string, string][]> = { PENDING: [['APPROVE', 'Approve'], ['REJECT', 'Reject']], APPROVED: [['CHECK_IN', 'Check in']], CHECKED_IN: [['CHECK_OUT', 'Check out']] };
  return (
    <>
      <PageHeader title="Visitors" sub={tenant ? 'Tell the front desk who is coming.' : 'Approve and log visitors.'}>
        {tenant ? <button className="btn-primary" onClick={() => setModal({ t: 'new' })}><Plus className="h-4 w-4" />Expect a visitor</button> : <button className="btn-primary" onClick={() => setModal({ t: 'scan' })}><ScanLine className="h-4 w-4" />Scan visitor pass</button>}
      </PageHeader>
      <ErrorNote error={q.error || act.error || del.error} />
      <div className="card overflow-x-auto">
        {q.isLoading ? <Spinner /> : rows.length === 0 ? <Empty title="No visitors yet" /> : (
          <table className="w-full"><thead className="border-b border-line"><tr><th className="th">Visitor</th>{!tenant && <th className="th">Visiting</th>}<th className="th">Purpose</th><th className="th">In</th><th className="th">Out</th><th className="th">Status</th><th className="th" /></tr></thead>
            <tbody>{rows.map((v: any) => (
              <tr key={v.id} className="border-b border-line last:border-0"><td className="td"><p className="font-semibold">{v.name}</p><p className="text-xs text-muted">{v.phone}</p></td>{!tenant && <td className="td">{v.tenant.name}</td>}<td className="td">{v.purpose}</td><td className="td">{dt(v.entryAt)}</td><td className="td">{dt(v.exitAt)}</td><td className="td"><Badge tone={tone(v.status)}>{label(v.status)}</Badge></td>
                <td className="td"><Actions>
                  {tenant && v.qrCode && ['APPROVED', 'CHECKED_IN'].includes(v.status) && <IconButton icon={QrCode} label="Show QR pass" tone="primary" onClick={() => setModal({ t: 'pass', v })} />}
                  {!tenant && (next[v.status] || []).map(([a, t]) => <button key={a} className={a === 'REJECT' ? 'btn-danger !px-3 !py-1.5' : 'btn-primary !px-3 !py-1.5'} disabled={act.isPending} onClick={() => act.mutate({ id: v.id, action: a })}>{t}</button>)}
                  {v.status !== 'CHECKED_IN' && v.status !== 'CHECKED_OUT' && <IconButton icon={Trash2} label="Delete" tone="danger" onClick={() => confirm(tenant ? 'Cancel this visit?' : 'Delete this record?') && del.mutate(v.id)} />}
                </Actions></td></tr>))}</tbody></table>
        )}
      </div>
      {modal?.t === 'new' && <Modal title="Expect a visitor" onClose={() => setModal(null)}>
        <form onSubmit={(e) => { e.preventDefault(); create.mutate(); }} className="space-y-3">
          <Field label="Visitor name" error={fe.name}><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Visitor phone" error={fe.phone}><input className="input" required value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="Purpose" error={fe.purpose}><input className="input" required value={f.purpose} onChange={(e) => setF({ ...f, purpose: e.target.value })} /></Field>
          {!Object.keys(fe).length && <ErrorNote error={create.error} />}<button className="btn-primary w-full" disabled={create.isPending}>Send request</button>
        </form></Modal>}
      {modal?.t === 'pass' && <Modal title="QR pass" onClose={() => setModal(null)}><Pass v={modal.v} /></Modal>}
      {modal?.t === 'scan' && <Modal title="Scan visitor pass" onClose={() => setModal(null)}><Scan onDone={() => setModal(null)} /></Modal>}
    </>
  );
}
