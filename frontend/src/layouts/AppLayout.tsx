import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, BedDouble, Bell, Building2, CalendarDays, CreditCard, DoorOpen, UserPlus, Home, Inbox, IndianRupee, LogOut, Menu, MessageSquare, Moon, Receipt, ShieldCheck, Sun, UserCircle, UserCog, Users, Utensils, Wallet, X, Zap } from 'lucide-react';
import { api } from '../lib/api';
import { LanguageToggle, tr } from '../i18n';
import { useAuth } from '../context/AuthContext';

const staffNav = [['/', 'Dashboard', Home], ['/properties', 'Properties', Building2], ['/tenants', 'Tenants', Users], ['/rent', 'Rent', IndianRupee], ['/electricity', 'Electricity', Zap], ['/deposits', 'Deposits', Wallet], ['/complaints', 'Complaints', MessageSquare], ['/visitors', 'Visitors', DoorOpen], ['/leave', 'Leave', CalendarDays], ['/food', 'Food', Utensils], ['/staff', 'Staff', UserCog], ['/expenses', 'Expenses', Receipt], ['/bookings', 'Enquiries', Inbox], ['/reports', 'Reports', BarChart3], ['/notifications', 'Notifications', Bell]] as const;
const nav = {
  SUPER_ADMIN: [['/', 'Overview', Home], ['/owners', 'Owners', Users], ['/plans', 'Plans', ShieldCheck], ['/account', 'Account', UserCircle]],
  OWNER: [...staffNav, ['/managers', 'Managers', UserPlus], ['/subscription', 'Subscription', CreditCard], ['/account', 'Account', UserCircle]],
  MANAGER: [...staffNav, ['/account', 'Account', UserCircle]],
  TENANT: [['/', 'My stay', Home], ['/rent', 'My rent', IndianRupee], ['/electricity', 'Electricity', Zap], ['/deposits', 'Deposit', Wallet], ['/complaints', 'Complaints', MessageSquare], ['/visitors', 'Visitors', DoorOpen], ['/leave', 'Leave', CalendarDays], ['/food', 'Meals', Utensils], ['/notifications', 'Notifications', Bell], ['/account', 'Account', UserCircle]],
} as const;

export default function AppLayout() {
  const { user, logout } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const unread = useQuery({ queryKey: ['unread'], queryFn: () => api('/notifications/unread-count'), enabled: user!.role !== 'SUPER_ADMIN', refetchInterval: 60000 });
  const [dark, setDark] = useState(document.documentElement.classList.contains('dark'));

  const toggleTheme = () => {
    const next = !dark;
    document.documentElement.classList.toggle('dark', next);
    try { localStorage.setItem('theme', next ? 'dark' : 'light'); } catch {}
    setDark(next);
  };
  const signOut = async () => { await logout(); qc.clear(); navigate('/login'); };

  // Managers only see the features their owner switched on (the server enforces this too).
  const NEEDS: Record<string, string> = { '/tenants': 'tenants', '/rent': 'rent', '/electricity': 'electricity', '/deposits': 'deposits', '/complaints': 'complaints', '/visitors': 'visitors', '/leave': 'leave', '/food': 'food', '/staff': 'staff', '/expenses': 'expenses', '/enquiries': 'bookings', '/bookings': 'bookings', '/reports': 'reports' };
  const visible = (nav[user!.role] as readonly any[]).filter(([to]) => user!.role !== 'MANAGER' || !NEEDS[to] || user!.permissions?.includes(NEEDS[to]));
  const links = (
    <nav className="flex max-h-[calc(100vh-80px)] flex-col gap-1 overflow-y-auto p-3">
      {visible.map(([to, text, Icon]) => (
        <NavLink key={to} to={to} end={to === '/'} onClick={() => setOpen(false)}
          className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors ${isActive ? 'bg-brand-600 text-white' : 'text-ink hover:bg-brand-50'}`}>
          <Icon className="h-4 w-4" />{tr(text)}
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
            {user!.role !== 'SUPER_ADMIN' && <NavLink to="/notifications" className="btn-ghost relative !px-2.5" aria-label="Notifications"><Bell className="h-4 w-4" />{!!unread.data?.data.unread && <span className="absolute -right-1 -top-1 rounded-full bg-brand-600 px-1.5 text-[10px] font-bold text-white">{unread.data.data.unread}</span>}</NavLink>}
            <LanguageToggle />
            <button onClick={toggleTheme} className="btn-ghost !px-2.5" aria-label="Toggle dark mode">{dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}</button>
            <button onClick={signOut} className="btn-ghost"><LogOut className="h-4 w-4" />{tr('Sign out')}</button>
          </div>
        </header>
        <main className="mx-auto max-w-6xl p-4 sm:p-6"><Outlet /></main>
      </div>
    </div>
  );
}
