import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../context/AuthContext';
import App from '../App';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function mockFetch(handlers: Record<string, (init?: RequestInit) => { status?: number; body: any }>) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method || 'GET'} ${url}`;
    const h = handlers[key];
    const r = h ? h(init) : { status: 404, body: { error: 'Not found' } };
    return { ok: (r.status ?? 200) < 400, status: r.status ?? 200, text: async () => JSON.stringify(r.body) } as Response;
  }));
}

const renderApp = (path = '/login') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>
  </QueryClientProvider>
);

describe('login workflow', () => {
  it('shows an error for a wrong password and stays on the form', async () => {
    mockFetch({ 'GET /api/auth/me': () => ({ status: 401, body: { error: 'Please sign in' } }), 'POST /api/auth/login': () => ({ status: 401, body: { error: 'Email or password is incorrect' } }) });
    renderApp();
    await userEvent.type(await screen.findByLabelText('Email'), 'a@b.test');
    await userEvent.type(screen.getByLabelText('Password'), 'wrongpass');
    await userEvent.click(screen.getByRole('button', { name: /^sign in$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect');
  });

  it('signs a tenant in and shows the tenant dashboard, then signs out', async () => {
    let signedIn = false;
    mockFetch({
      'GET /api/auth/me': () => (signedIn ? { body: { data: { id: '1', name: 'Rahul Sharma', email: 't@x.test', role: 'TENANT' } } } : { status: 401, body: { error: 'x' } }),
      'POST /api/auth/login': () => { signedIn = true; return { body: { data: { id: '1', name: 'Rahul Sharma', email: 't@x.test', role: 'TENANT' } } }; },
      'GET /api/dashboard': () => ({ body: { data: { role: 'TENANT', tenant: { name: 'Rahul Sharma', property: 'Sunrise', room: '101', bed: 'A', rentPaise: 650000, depositPaise: 1300000 }, outstandingPaise: 650000, electricityDuePaise: 0, depositHeldPaise: 1300000, openComplaints: 0, nextDue: null, recentPayments: [] } } }),
      'GET /api/notifications/unread-count': () => ({ body: { data: { unread: 2 } } }),
      'POST /api/auth/logout': () => { signedIn = false; return { body: { data: {} } }; },
    });
    renderApp();
    await userEvent.type(await screen.findByLabelText('Email'), 't@x.test');
    await userEvent.type(screen.getByLabelText('Password'), 'Tenant@12345');
    await userEvent.click(screen.getByRole('button', { name: /^sign in$/i }));
    await waitFor(() => expect(screen.getByText(/Hi Rahul/)).toBeTruthy());
    expect(screen.getByText('₹6,500')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /sign out/i }));
    await waitFor(() => expect(screen.getByRole('button', { name: /^sign in$/i })).toBeTruthy());
  });

  it('keeps a signed-out visitor on the public site for protected pages', async () => {
    mockFetch({ 'GET /api/auth/me': () => ({ status: 401, body: { error: 'x' } }), 'GET /api/public/properties': () => ({ body: { data: [] } }) });
    renderApp('/tenants');
    await waitFor(() => expect(screen.getByRole('button', { name: /^sign in$/i })).toBeTruthy());
  });
});
