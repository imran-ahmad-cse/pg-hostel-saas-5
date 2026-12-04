import { Navigate, Route, Routes } from 'react-router-dom';
import { ReactNode } from 'react';
import { Role, useAuth } from './context/AuthContext';
import { Spinner } from './components/ui';
import AppLayout from './layouts/AppLayout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Properties from './pages/Properties';
import Tenants from './pages/Tenants';
import Rent from './pages/Rent';
import Owners from './pages/Owners';
import Account from './pages/Account';
import PublicLayout from './layouts/PublicLayout';
import { Home, Listings, PropertyDetail } from './pages/Public';
import Electricity from './pages/Electricity';
import Deposits from './pages/Deposits';
import Complaints from './pages/Complaints';
import Visitors from './pages/Visitors';
import Leave from './pages/Leave';
import Food from './pages/Food';
import Staff from './pages/Staff';
import Expenses from './pages/Expenses';
import Reports from './pages/Reports';
import Bookings from './pages/Bookings';
import Subscription from './pages/Subscription';
import Plans from './pages/Plans';
import Notifications from './pages/Notifications';
import Managers from './pages/Managers';
import { ForgotPassword, ResetPassword } from './pages/ForgotPassword';
import { useLang } from './i18n';

function Guard({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export default function App() {
  const { user, loading } = useAuth();
  const { lang } = useLang();
  if (loading) return <Spinner />;
  const staff: Role[] = ['OWNER', 'MANAGER'];
  const all: Role[] = [...staff, 'TENANT'];
  const g = (roles: Role[], el: ReactNode) => <Guard roles={roles}>{el}</Guard>;
  return (
    <Routes key={lang}>
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
      <Route path="/" element={user ? <AppLayout /> : <PublicLayout />}>
        <Route index element={user ? <Dashboard /> : <Home />} />
        <Route path="listings" element={<Listings />} />
        <Route path="listings/:id" element={<PropertyDetail />} />
        <Route path="properties" element={g(staff, <Properties />)} />
        <Route path="tenants" element={g(staff, <Tenants />)} />
        <Route path="rent" element={g(all, <Rent />)} />
        <Route path="electricity" element={g(all, <Electricity />)} />
        <Route path="deposits" element={g(all, <Deposits />)} />
        <Route path="complaints" element={g(all, <Complaints />)} />
        <Route path="visitors" element={g(all, <Visitors />)} />
        <Route path="leave" element={g(all, <Leave />)} />
        <Route path="food" element={g(all, <Food />)} />
        <Route path="staff" element={g(staff, <Staff />)} />
        <Route path="expenses" element={g(staff, <Expenses />)} />
        <Route path="bookings" element={g(staff, <Bookings />)} />
        <Route path="reports" element={g(staff, <Reports />)} />
        <Route path="subscription" element={g(['OWNER'], <Subscription />)} />
        <Route path="managers" element={g(['OWNER'], <Managers />)} />
        <Route path="owners" element={g(['SUPER_ADMIN'], <Owners />)} />
        <Route path="plans" element={g(['SUPER_ADMIN'], <Plans />)} />
        <Route path="notifications" element={g(['OWNER', 'MANAGER', 'TENANT'], <Notifications />)} />
        <Route path="account" element={<Guard><Account /></Guard>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
