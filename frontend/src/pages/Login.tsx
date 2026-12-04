import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ErrorNote, Field } from '../components/ui';
import { LanguageToggle, tr } from '../i18n';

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
          <h1 className="max-w-md text-4xl font-bold leading-tight">{tr('Every bed filled. Every rupee accounted for.')}</h1>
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
          <div className="mb-4 flex justify-end"><LanguageToggle /></div>
          <h2 className="text-2xl font-bold">{tr('Sign in')}</h2>
          <p className="mt-1 text-sm text-muted">Use the email and password you were given.</p>
          <form onSubmit={submit} className="mt-6 space-y-4">
            <Field label="Email"><input className="input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            <Field label="Password"><input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
            <ErrorNote error={error} />
            <button className="btn-primary w-full" disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{tr('Sign in')}</button>
            <Link className="block text-center text-sm font-semibold text-brand-600 hover:underline" to="/forgot-password">{tr('Forgot password?')}</Link>
          </form>
          <p className="mt-6 text-sm text-muted">Accounts are created by your administrator. If you need access, ask them to add you.</p>
        </div>
      </div>
    </div>
  );
}
