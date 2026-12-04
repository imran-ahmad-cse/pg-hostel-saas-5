import { FormEvent, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { LanguageToggle } from '../i18n';
import { ErrorNote, Field, fieldErrors } from '../components/ui';

export function ForgotPassword() {
  const [email, setEmail] = useState(''); const [msg, setMsg] = useState(''); const [error, setError] = useState<any>(null); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => { e.preventDefault(); setBusy(true); setError(null); try { setMsg((await api('/auth/forgot', { method: 'POST', body: { email } })).data.message); } catch (err) { setError(err); } finally { setBusy(false); } };
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="mb-4 flex justify-end"><LanguageToggle /></div>
        <h1 className="text-2xl font-bold">Reset your password</h1>
        <p className="mt-1 text-sm text-muted">Enter your account email and we will send you a link.</p>
        {msg ? <div className="mt-6 space-y-4"><p className="rounded-lg bg-green-100 px-3 py-2 text-sm text-green-800 dark:bg-green-950 dark:text-green-300">{msg}</p><Link to="/login" className="btn-primary w-full">Back to sign in</Link></div> : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <Field label="Email"><input className="input" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            <ErrorNote error={error} /><button className="btn-primary w-full" disabled={busy}>Send reset link</button>
            <Link to="/login" className="block text-center text-sm font-semibold text-brand-600 hover:underline">Back to sign in</Link>
          </form>
        )}
      </div>
    </div>
  );
}

export function ResetPassword() {
  const [sp] = useSearchParams(); const token = sp.get('token') || '';
  const [pw, setPw] = useState(''); const [msg, setMsg] = useState(''); const [error, setError] = useState<any>(null); const [busy, setBusy] = useState(false);
  const fe = fieldErrors(error);
  const submit = async (e: FormEvent) => { e.preventDefault(); setBusy(true); setError(null); try { setMsg((await api('/auth/reset', { method: 'POST', body: { token, newPassword: pw } })).data.message); } catch (err) { setError(err); } finally { setBusy(false); } };
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-bold">Choose a new password</h1>
        {!token ? <p className="mt-4 text-sm">This link is incomplete. <Link className="font-semibold text-brand-600 underline" to="/forgot-password">Request a new one</Link>.</p> : msg ? <div className="mt-6 space-y-4"><p className="rounded-lg bg-green-100 px-3 py-2 text-sm text-green-800 dark:bg-green-950 dark:text-green-300">{msg}</p><Link to="/login" className="btn-primary w-full">Sign in</Link></div> : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <Field label="New password" error={fe.newPassword}><input className="input" type="password" required autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="8+ characters, letters and numbers" /></Field>
            {!Object.keys(fe).length && <ErrorNote error={error} />}<button className="btn-primary w-full" disabled={busy}>Update password</button>
          </form>
        )}
      </div>
    </div>
  );
}
