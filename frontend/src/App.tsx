import { Navigate, Route, Routes } from 'react-router-dom';
import { ReactNode } from 'react';
import { Role, useAuth } from './context/AuthContext';
import { Spinner } from './components/ui';
import AppLayout from './layouts/AppLayout';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import Properties from './pages/Properties';
import Tenants from './pages/Tenants';
import Rent from './pages/Rent';
import Owners from './pages/Owners';
import Account from './pages/Account';

function Guard({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export default function App() {
  const { user } = useAuth();
  const staff: Role[] = ['OWNER', 'MANAGER'];
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
      <Route path="/register" element={user ? <Navigate to="/" replace /> : <Register />} />
      <Route element={<Guard><AppLayout /></Guard>}>
        <Route index element={<Dashboard />} />
        <Route path="properties" element={<Guard roles={staff}><Properties /></Guard>} />
        <Route path="tenants" element={<Guard roles={staff}><Tenants /></Guard>} />
        <Route path="rent" element={<Guard roles={[...staff, 'TENANT']}><Rent /></Guard>} />
        <Route path="owners" element={<Guard roles={['SUPER_ADMIN']}><Owners /></Guard>} />
        <Route path="account" element={<Account />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
