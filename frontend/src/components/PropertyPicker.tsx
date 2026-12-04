import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';

// Lets staff with several properties choose one; with a single property it stays out of the way.
export function useProperty() {
  const q = useQuery({ queryKey: ['properties'], queryFn: () => api('/properties') });
  const list: any[] = q.data?.data || [];
  const [sel, setSel] = useState('');
  const id = sel || list[0]?.id || '';
  const picker = list.length > 1 ? (
    <select className="input !w-auto" value={id} onChange={(e) => setSel(e.target.value)} aria-label="Property">
      {list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  ) : null;
  return { id, list, picker, loading: q.isLoading };
}

export const toBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(new Error('Could not read the file'));
    r.readAsDataURL(file);
  });
