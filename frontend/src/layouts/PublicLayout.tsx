import { Link, NavLink, Outlet } from 'react-router-dom';
import { BedDouble } from 'lucide-react';
import { LanguageToggle, tr } from '../i18n';

export default function PublicLayout() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link to="/" className="flex items-center gap-2 text-lg font-bold"><BedDouble className="h-6 w-6 text-brand-600" />PG Manager</Link>
          <nav className="flex items-center gap-2 text-sm font-semibold">
            <NavLink to="/listings" className="rounded-lg px-3 py-2 hover:bg-brand-50">{tr('Find a PG')}</NavLink>
            <LanguageToggle />
            <Link to="/login" className="btn-ghost">{tr('Sign in')}</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6"><Outlet /></main>
      <footer className="border-t border-line bg-surface py-6 text-center text-sm text-muted">© PG Manager. Run your PG, hostel or co-living property from one place.</footer>
    </div>
  );
}
