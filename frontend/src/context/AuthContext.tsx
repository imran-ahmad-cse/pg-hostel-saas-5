import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { api } from '../lib/api';

export type Role = 'SUPER_ADMIN' | 'OWNER' | 'MANAGER' | 'TENANT';
export interface User { id: string; name: string; email: string; role: Role; phone?: string; permissions?: string[] }

interface Ctx { user: User | null; loading: boolean; login: (e: string, p: string) => Promise<void>; logout: () => Promise<void> }
const AuthCtx = createContext<Ctx>(null as any);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<{ data: User }>('/auth/me').then((r) => setUser(r.data)).catch(() => setUser(null)).finally(() => setLoading(false));
  }, []);

  const login = async (email: string, password: string) => {
    const r = await api<{ data: User }>('/auth/login', { method: 'POST', body: { email, password } });
    setUser(r.data);
  };
  const logout = async () => {
    try { await api('/auth/logout', { method: 'POST' }); } finally { setUser(null); }
  };
  return <AuthCtx.Provider value={{ user, loading, login, logout }}>{children}</AuthCtx.Provider>;
}
