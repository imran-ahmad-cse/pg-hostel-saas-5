import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Trash2, Upload } from 'lucide-react';
import { api } from '../lib/api';
import { toBase64 } from './PropertyPicker';
import { ErrorNote, IconButton, Spinner } from './ui';

// Photos or receipts for one record. Files are private and only open through the logged-in session.
export function Attachments({ kind, entityId, canEdit, imagesOnly }: { kind: 'property' | 'complaint' | 'expense'; entityId: string; canEdit: boolean; imagesOnly?: boolean }) {
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const key = ['att', kind, entityId];
  const list = useQuery({ queryKey: key, queryFn: () => api(`/attachments/${kind}/${entityId}`) });
  const up = useMutation({ mutationFn: async () => api(`/attachments/${kind}/${entityId}`, { method: 'POST', body: { filename: file!.name, mime: file!.type, dataBase64: await toBase64(file!) } }), onSuccess: () => { setFile(null); qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ['properties'] }); } });
  const del = useMutation({ mutationFn: (id: string) => api(`/attachments/file/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: key }) });
  const items: any[] = list.data?.data || [];
  return (
    <div className="space-y-3">
      {list.isLoading ? <Spinner /> : items.length === 0 ? <p className="text-sm text-muted">Nothing attached yet.</p> : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {items.map((a) => (
            <div key={a.id} className="overflow-hidden rounded-lg border border-line">
              {a.mime.startsWith('image/') ? <a href={`/api/attachments/file/${a.id}`} target="_blank" rel="noreferrer"><img src={`/api/attachments/file/${a.id}`} alt={a.filename} className="h-28 w-full object-cover" /></a>
                : <a href={`/api/attachments/file/${a.id}`} target="_blank" rel="noreferrer" className="flex h-28 items-center justify-center gap-2 text-sm"><FileText className="h-5 w-5" />PDF</a>}
              <div className="flex items-center justify-between gap-2 px-2 py-1.5"><span className="truncate text-xs text-muted">{a.filename}</span>{canEdit && <IconButton icon={Trash2} label="Delete" tone="danger" onClick={() => confirm('Remove this file?') && del.mutate(a.id)} />}</div>
            </div>
          ))}
        </div>
      )}
      {canEdit && (
        <form onSubmit={(e) => { e.preventDefault(); up.mutate(); }} className="flex flex-wrap items-center gap-2">
          <input className="input !w-auto flex-1" type="file" accept={imagesOnly ? 'image/jpeg,image/png' : 'image/jpeg,image/png,application/pdf'} onChange={(e) => setFile(e.target.files?.[0] || null)} aria-label="Choose a file" />
          <button className="btn-primary" disabled={!file || up.isPending}><Upload className="h-4 w-4" />Upload</button>
        </form>
      )}
      <ErrorNote error={up.error || del.error} />
    </div>
  );
}
