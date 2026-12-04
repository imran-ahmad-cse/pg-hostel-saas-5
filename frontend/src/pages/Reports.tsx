import { useState } from 'react';
import { Download } from 'lucide-react';
import { useProperty } from '../components/PropertyPicker';
import { api, qs } from '../lib/api';
import { currentPeriod } from '../lib/format';
import { ErrorNote, PageHeader } from '../components/ui';

const REPORTS = [['rent', 'Rent invoices', 'Every invoice for the month with paid and balance'], ['payments', 'Rent payments', 'Cash collected in the month'], ['electricity', 'Electricity bills', 'Bills with units and rate'], ['tenants', 'Tenant list', 'All tenants with room and status'], ['expenses', 'Expenses', 'Spending by category'], ['deposits', 'Deposit ledger summary', 'Held, deducted and refunded per tenant']];

export default function Reports() {
  const { id: propertyId, picker } = useProperty();
  const [period, setPeriod] = useState(currentPeriod());
  const [error, setError] = useState<any>(null);
  // Probe first so a plan restriction shows a clear message instead of a broken download.
  const download = async (type: string, format: 'csv' | 'xlsx') => {
    setError(null);
    try { await api(`/reports/${type}` + qs({ format: 'json', period, propertyId })); window.location.href = `/api/reports/${type}` + qs({ format, period, propertyId }); } catch (e) { setError(e); }
  };
  return (
    <>
      <PageHeader title="Reports" sub="Download Excel or CSV files for your accountant.">{picker}<input className="input !w-auto" type="month" value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Month" /></PageHeader>
      <ErrorNote error={error} />
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {REPORTS.map(([k, t, d]) => (
          <div key={k} className="card flex items-center justify-between gap-3 p-4"><div><p className="font-semibold">{t}</p><p className="text-sm text-muted">{d}</p></div>
            <div className="flex gap-2"><button className="btn-primary !px-3" onClick={() => download(k, 'xlsx')}><Download className="h-4 w-4" />Excel</button><button className="btn-ghost !px-3" onClick={() => download(k, 'csv')}>CSV</button></div></div>))}
      </div>
      <p className="mt-4 text-sm text-muted">Invoice, receipt and electricity bill PDFs are on the Rent and Electricity pages.</p>
    </>
  );
}
