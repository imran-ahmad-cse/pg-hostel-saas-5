import { FormEvent, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { ErrorNote, Field, PageHeader, fieldErrors } from '../components/ui';

export default function Account() {
  const { user } = useAuth();
  const [f, setF] = useState({ currentPassword: '', newPassword: '' });
  const m = useMutation({ mutationFn: () => api('/auth/change-password', { method: 'POST', body: f }), onSuccess: () => setF({ currentPassword: '', newPassword: '' }) });
  const fe = fieldErrors(m.error);
  return (
    <>
      <PageHeader title="Account" sub={`${user!.name} · ${user!.email}`} />
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="card max-w-md space-y-3 p-5">
        <h2 className="font-semibold">Change password</h2>
        <Field label="Current password"><input className="input" type="password" autoComplete="current-password" required value={f.currentPassword} onChange={(e) => setF({ ...f, currentPassword: e.target.value })} /></Field>
        <Field label="New password" error={fe.newPassword}><input className="input" type="password" autoComplete="new-password" required value={f.newPassword} onChange={(e) => setF({ ...f, newPassword: e.target.value })} placeholder="8+ characters, letters and numbers" /></Field>
        {!Object.keys(fe).length && <ErrorNote error={m.error} />}
        {m.isSuccess && <p className="rounded-lg bg-green-100 px-3 py-2 text-sm text-green-800 dark:bg-green-950 dark:text-green-300">{m.data.data.message}</p>}
        <button className="btn-primary" disabled={m.isPending}>Update password</button>
      </form>
    </>
  );
}
