import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { ErrorNote, Field, fieldErrors } from '../components/ui';

export default function Register() {
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '' });
  const [error, setError] = useState<any>(null);
  const [done, setDone] = useState('');
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const fe = fieldErrors(error);

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError(null);
    try { const r = await api('/auth/register', { method: 'POST', body: f }); setDone(r.data.message); } catch (err) { setError(err); }
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-bold">Create an owner account</h1>
        <p className="mt-1 text-sm text-muted">The platform admin reviews each new owner before they can sign in.</p>
        {done ? (
          <div className="mt-6 space-y-4"><p className="rounded-lg bg-green-100 px-3 py-2 text-sm text-green-800 dark:bg-green-950 dark:text-green-300">{done}</p><Link to="/login" className="btn-primary w-full">Back to sign in</Link></div>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <Field label="Full name" error={fe.name}><input className="input" required value={f.name} onChange={set('name')} /></Field>
            <Field label="Email" error={fe.email}><input className="input" type="email" required value={f.email} onChange={set('email')} /></Field>
            <Field label="Mobile (optional)" error={fe.phone}><input className="input" value={f.phone} onChange={set('phone')} /></Field>
            <Field label="Password" error={fe.password}><input className="input" type="password" required value={f.password} onChange={set('password')} placeholder="8+ characters, letters and numbers" /></Field>
            {!Object.keys(fe).length && <ErrorNote error={error} />}
            <button className="btn-primary w-full">Create account</button>
            <p className="text-sm text-muted">Already registered? <Link className="font-semibold text-brand-600 hover:underline" to="/login">Sign in</Link></p>
          </form>
        )}
      </div>
    </div>
  );
}
