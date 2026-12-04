import { ReactNode, useEffect } from 'react';
import { Loader2, X, type LucideIcon } from 'lucide-react';
import { tr } from '../i18n';

type Tone = 'green' | 'amber' | 'blue' | 'red' | 'gray';
const tones: Record<Tone, string> = {
  green: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300',
  amber: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  blue: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
  red: 'bg-brand-100 text-brand-700 dark:text-brand-800',
  gray: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};
export const Badge = ({ tone = 'gray', children }: { tone?: Tone; children: ReactNode }) => (
  <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${tones[tone]}`}>{children}</span>
);

// Semantic status colours: green paid, amber pending, blue info, red overdue/danger
const statusTone: Record<string, Tone> = {
  PAID: 'green', ACTIVE: 'green', AVAILABLE: 'green', UNPAID: 'amber', PARTIAL: 'amber', PENDING: 'amber', RESERVED: 'amber',
  NOTICE_PERIOD: 'amber', OCCUPIED: 'blue', OVERDUE: 'red', SUSPENDED: 'red', CANCELLED: 'gray', CHECKED_OUT: 'gray', MAINTENANCE: 'gray', BLOCKED: 'gray',
};
export const StatusBadge = ({ status }: { status: string }) => (
  <Badge tone={statusTone[status] || 'gray'}>{tr(status === 'PARTIAL' ? 'Partly paid' : status.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()))}</Badge>
);

export const Spinner = () => <div className="flex justify-center py-12 text-brand-600"><Loader2 className="h-6 w-6 animate-spin" aria-label="Loading" /></div>;

export const Empty = ({ title, hint }: { title: string; hint?: string }) => (
  <div className="px-6 py-12 text-center"><p className="font-semibold">{tr(title)}</p>{hint && <p className="mt-1 text-sm text-muted">{tr(hint)}</p>}</div>
);

export const ErrorNote = ({ error }: { error: any }) => error ? (
  <p role="alert" className="rounded-lg border border-brand-600/30 bg-brand-50 px-3 py-2 text-sm text-brand-700">{error.message || String(error)}</p>
) : null;

export const PageHeader = ({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) => (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
    <div><h1 className="text-2xl font-bold tracking-tight">{tr(title)}</h1>{sub && <p className="mt-1 text-sm text-muted">{tr(sub)}</p>}</div>
    <div className="flex gap-2">{children}</div>
  </div>
);

export const Stat = ({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: 'red' }) => (
  <div className="card p-4">
    <p className="text-sm text-muted">{tr(label)}</p>
    <p className={`mt-1 text-2xl font-bold ${tone === 'red' ? 'text-brand-600' : ''}`}>{value}</p>
    {hint && <p className="mt-0.5 text-xs text-muted">{tr(hint)}</p>}
  </div>
);

export function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{tr(label)}</span>
      {children}
      {error && <span className="mt-1 block text-xs text-brand-600">{error}</span>}
    </label>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={tr(title)} className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-surface p-5 shadow-xl sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{tr(title)}</h2>
          <button onClick={onClose} className="rounded-md p-1 text-muted hover:bg-brand-50" aria-label={tr('Close')}><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const fieldErrors = (e: any): Record<string, string> =>
  Object.fromEntries(Object.entries(e?.details || {}).map(([k, v]: any) => [k, v[0]]));

// Icon buttons for table and card actions. The label is the accessible name and the hover tooltip.
export function IconButton({ icon: Icon, label, onClick, tone = 'default', disabled, href }: { icon: LucideIcon; label: string; onClick?: () => void; tone?: 'default' | 'danger' | 'primary'; disabled?: boolean; href?: string }) {
  const cls = `inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${tone === 'danger' ? 'border-brand-600/40 text-brand-600 hover:bg-brand-50' : tone === 'primary' ? 'border-brand-600 bg-brand-600 text-white hover:bg-brand-700' : 'border-line text-ink hover:bg-brand-50'}`;
  const text = tr(label);
  if (href) return <a className={cls} href={href} target="_blank" rel="noreferrer" aria-label={text} title={text}><Icon className="h-4 w-4" /></a>;
  return <button type="button" className={cls} onClick={onClick} disabled={disabled} aria-label={text} title={text}><Icon className="h-4 w-4" /></button>;
}
export const Actions = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center justify-end gap-1.5">{children}</div>;
