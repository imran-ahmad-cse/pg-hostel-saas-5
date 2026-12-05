import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ErrorNote, Field } from '../components/ui';

const demos = [
  ['Super Admin', 'admin@pgsaas.test', 'Admin@12345'],
  ['Owner', 'owner@pgsaas.test', 'Owner@12345'],
  ['Manager', 'manager@pgsaas.test', 'Manager@12345'],
  ['Tenant', 'tenant@pgsaas.test', 'Tenant@12345'],
];

// The left panel is a floor plan of beds: the one memorable element on an otherwise quiet screen.
const tiles = ['o', 'o', 'a', 'o', 'o', 'o', 'a', 'o', 'm', 'o', 'o', 'a', 'o', 'o', 'o', 'o', 'a', 'o', 'o', 'm', 'o', 'a', 'o', 'o'];

export default function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try { await login(email, password); } catch (err) { setError(err); setBusy(false); }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-brand-600 p-10 text-white lg:flex">
        <div>
          <h1 className="max-w-md text-4xl font-bold leading-tight">Every bed filled. Every rupee accounted for.</h1>
          <p className="mt-3 max-w-md text-white/80">Run rooms, tenants and rent for all your PGs from one place.</p>
        </div>
        <div>
          <div className="grid max-w-md grid-cols-6 gap-2" aria-hidden>
            {tiles.map((t, i) => (
              <div key={i} className={`h-12 rounded-md ${t === 'o' ? 'bg-white' : t === 'a' ? 'border-2 border-dashed border-white/80' : 'bg-white/30'}`} />
            ))}
          </div>
          <p className="mt-3 text-sm text-white/80">Solid: occupied. Dashed: available. Faded: under maintenance.</p>
        </div>
      </div>

      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <h2 className="text-2xl font-bold">Sign in</h2>
          <p className="mt-1 text-sm text-muted">Use the email and password your PG owner or the platform gave you.</p>
          <form onSubmit={submit} className="mt-6 space-y-4">
            <Field label="Email"><input className="input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            <Field label="Password"><input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
            <ErrorNote error={error} />
            <button className="btn-primary w-full" disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Sign in</button>
          </form>
          <p className="mt-4 text-sm text-muted">New PG owner? <Link className="font-semibold text-brand-600 hover:underline" to="/register">Create an account</Link></p>

          {import.meta.env.DEV && (
            <div className="mt-8 rounded-xl border border-dashed border-line p-4">
              <p className="text-sm font-semibold">Demo accounts (development only)</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {demos.map(([name, e, p]) => (
                  <button key={name} type="button" className="btn-ghost !py-1.5" onClick={() => { setEmail(e); setPassword(p); }}>{name}</button>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted">Click one to fill the form, then sign in.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
