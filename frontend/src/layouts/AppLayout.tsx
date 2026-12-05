import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { BedDouble, Building2, Home, IndianRupee, LogOut, Menu, Moon, Sun, UserCircle, Users, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const nav = {
  SUPER_ADMIN: [['/', 'Overview', Home], ['/owners', 'Owners', Users], ['/account', 'Account', UserCircle]],
  OWNER: [['/', 'Dashboard', Home], ['/properties', 'Properties', Building2], ['/tenants', 'Tenants', Users], ['/rent', 'Rent', IndianRupee], ['/account', 'Account', UserCircle]],
  MANAGER: [['/', 'Dashboard', Home], ['/properties', 'Properties', Building2], ['/tenants', 'Tenants', Users], ['/rent', 'Rent', IndianRupee], ['/account', 'Account', UserCircle]],
  TENANT: [['/', 'My stay', Home], ['/rent', 'My rent', IndianRupee], ['/account', 'Account', UserCircle]],
} as const;

export default function AppLayout() {
  const { user, logout } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [dark, setDark] = useState(document.documentElement.classList.contains('dark'));

  const toggleTheme = () => {
    const next = !dark;
    document.documentElement.classList.toggle('dark', next);
    try { localStorage.setItem('theme', next ? 'dark' : 'light'); } catch {}
    setDark(next);
  };
  const signOut = async () => { await logout(); qc.clear(); navigate('/login'); };

  const links = (
    <nav className="flex flex-col gap-1 p-3">
      {nav[user!.role].map(([to, text, Icon]) => (
        <NavLink key={to} to={to} end={to === '/'} onClick={() => setOpen(false)}
          className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors ${isActive ? 'bg-brand-600 text-white' : 'text-ink hover:bg-brand-50'}`}>
          <Icon className="h-4 w-4" />{text}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen lg:flex">
      <aside className="hidden w-60 shrink-0 border-r border-line bg-surface lg:block">
        <div className="flex items-center gap-2 px-5 py-5 text-lg font-bold"><BedDouble className="h-6 w-6 text-brand-600" />PG Manager</div>
        {links}
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <aside className="relative h-full w-64 bg-surface">
            <div className="flex items-center justify-between px-5 py-5 text-lg font-bold">
              <span className="flex items-center gap-2"><BedDouble className="h-6 w-6 text-brand-600" />PG Manager</span>
              <button onClick={() => setOpen(false)} aria-label="Close menu"><X className="h-5 w-5" /></button>
            </div>
            {links}
          </aside>
        </div>
      )}

      <div className="min-w-0 flex-1">
        <header className="flex items-center justify-between border-b border-line bg-surface px-4 py-3">
          <button className="rounded-md p-1.5 hover:bg-brand-50 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu className="h-5 w-5" /></button>
          <div className="hidden text-sm text-muted lg:block">Signed in as <span className="font-semibold text-ink">{user!.name}</span> · {user!.role.replace('_', ' ').toLowerCase()}</div>
          <div className="flex items-center gap-2">
            <button onClick={toggleTheme} className="btn-ghost !px-2.5" aria-label="Toggle dark mode">{dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}</button>
            <button onClick={signOut} className="btn-ghost"><LogOut className="h-4 w-4" />Sign out</button>
          </div>
        </header>
        <main className="mx-auto max-w-6xl p-4 sm:p-6"><Outlet /></main>
      </div>
    </div>
  );
}
