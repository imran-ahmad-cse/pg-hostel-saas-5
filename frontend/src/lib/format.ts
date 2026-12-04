import { tr } from '../i18n';
const inrFmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
export const inr = (paise: number) => inrFmt.format((paise || 0) / 100).replace(/\.00$/, '');
export const date = (d: string | Date) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
export const monthLabel = (p: string) => new Date(p + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
export const currentPeriod = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
export const label = (s: string) => tr(s.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()));
