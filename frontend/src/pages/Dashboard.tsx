import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { date, inr, label, monthLabel } from '../lib/format';
import { Empty, ErrorNote, PageHeader, Spinner, Stat } from '../components/ui';

export default function Dashboard() {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ['dashboard'], queryFn: () => api('/dashboard') });
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorNote error={q.error} />;
  const d = q.data.data;

  if (d.role === 'SUPER_ADMIN') return (
    <>
      <PageHeader title="Platform overview" sub="Owners and properties across the platform." />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Active owners" value={d.owners} />
        <Stat label="Waiting for approval" value={d.pending} tone={d.pending ? 'red' : undefined} />
        <Stat label="Suspended" value={d.suspended} />
        <Stat label="Properties" value={d.properties} />
      </div>
      {d.pending > 0 && <p className="mt-4 text-sm"><Link to="/owners" className="font-semibold text-brand-600 hover:underline">Review {d.pending} pending owner{d.pending > 1 ? 's' : ''}</Link></p>}
    </>
  );

  if (d.role === 'TENANT') {
    if (!d.tenant) return <Empty title="No stay found" hint="Your owner has not linked a room to this account yet." />;
    const t = d.tenant;
    return (
      <>
        <PageHeader title={`Hi ${t.name.split(' ')[0]}`} sub={`${t.property} · Room ${t.room ?? '-'} · Bed ${t.bed ?? '-'}`} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Stat label="Pending rent" value={inr(d.outstandingPaise)} tone={d.outstandingPaise ? 'red' : undefined} />
          <Stat label="Next due date" value={d.nextDue ? date(d.nextDue.dueDate) : 'All clear'} hint={d.nextDue ? `${monthLabel(d.nextDue.period)} · ${inr(d.nextDue.balancePaise)}` : undefined} />
          <Stat label="Monthly rent" value={inr(t.rentPaise)} hint={`Deposit agreed ${inr(t.depositPaise)}`} />
          <Stat label="Electricity due" value={inr(d.electricityDuePaise)} tone={d.electricityDuePaise ? 'red' : undefined} />
          <Stat label="Deposit held for you" value={inr(d.depositHeldPaise)} />
          <Stat label="Open complaints" value={d.openComplaints} />
        </div>
        <div className="card mt-6">
          <h2 className="border-b border-line px-4 py-3 font-semibold">Recent payments</h2>
          {d.recentPayments.length === 0 ? <Empty title="No payments yet" /> : d.recentPayments.map((p: any) => (
            <div key={p.id} className="flex justify-between border-b border-line px-4 py-3 text-sm last:border-0">
              <span>{monthLabel(p.period)} · {label(p.method)}</span><span className="font-semibold">{inr(p.amountPaise)}</span>
            </div>
          ))}
        </div>
        <p className="mt-4 text-sm"><Link to="/rent" className="font-semibold text-brand-600 hover:underline">See all invoices</Link></p>
      </>
    );
  }

  return (
    <>
      <PageHeader title={`Welcome, ${user!.name.split(' ')[0]}`} sub="Live numbers from your properties." />
      {d.planWarning && <p className="mb-4 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-700">{d.planWarning} <Link className="font-semibold underline" to="/subscription">Subscription</Link></p>}
      {d.properties === 0 ? <Empty title="No properties yet" hint="Add your first property from the Properties page." /> : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label="Occupancy" value={`${d.occupancyPct}%`} hint={`${d.occupiedBeds} of ${d.totalBeds} beds`} />
            <Stat label="Available / reserved beds" value={`${d.availableBeds} / ${d.reservedBeds}`} />
            <Stat label="Rent billed this month" value={inr(d.expectedPaise)} />
            <Stat label="Rent collected (cash)" value={inr(d.collectedPaise)} />
            <Stat label="Electricity collected" value={inr(d.electricityCollectedPaise)} />
            <Stat label="Expenses this month" value={inr(d.expensesPaise)} />
            <Stat label="Net operating income" value={inr(d.netOperatingPaise)} hint="cash in minus expenses" tone={d.netOperatingPaise < 0 ? 'red' : undefined} />
            <Stat label="Rent receivable" value={inr(d.outstandingPaise)} />
            <Stat label="Electricity receivable" value={inr(d.electricityReceivablePaise)} />
            <Stat label="Overdue rent" value={inr(d.overduePaise)} tone={d.overduePaise ? 'red' : undefined} />
            <Stat label="Deposits held (liability)" value={inr(d.depositLiabilityPaise)} hint="not income" />
            <Stat label="Active tenants" value={d.activeTenants} />
            <Stat label="Open complaints" value={d.openComplaints} tone={d.openComplaints ? 'red' : undefined} />
            <Stat label="New enquiries" value={d.newBookings} />
          </div>
          <div className="mt-6 grid gap-4 lg:grid-cols-5">
            <div className="card p-4 lg:col-span-3">
              <h2 className="mb-3 font-semibold">Rent collected vs expenses, last 6 months</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={d.collections.map((c: any) => ({ m: monthLabel(c.month), v: c.paise / 100, e: c.expensePaise / 100 }))}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--line))" vertical={false} />
                    <XAxis dataKey="m" tick={{ fill: 'rgb(var(--muted))', fontSize: 12 }} />
                    <YAxis tick={{ fill: 'rgb(var(--muted))', fontSize: 12 }} width={56} />
                    <Tooltip formatter={(v: number) => inr(v * 100)} contentStyle={{ background: 'rgb(var(--surface))', border: '1px solid rgb(var(--line))', borderRadius: 8 }} />
                    <Bar dataKey="v" name="Rent collected" fill="rgb(var(--brand-600))" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="e" name="Expenses" fill="rgb(var(--muted))" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="card lg:col-span-2">
              <h2 className="border-b border-line px-4 py-3 font-semibold">Recent payments</h2>
              {d.recentPayments.length === 0 ? <Empty title="No payments yet" /> : d.recentPayments.map((p: any) => (
                <div key={p.id} className="flex justify-between border-b border-line px-4 py-3 text-sm last:border-0">
                  <span>{p.invoice.tenant.name}<span className="block text-xs text-muted">{monthLabel(p.invoice.period)} · {label(p.method)}</span></span>
                  <span className="font-semibold">{inr(p.amountPaise)}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </>
  );
}
