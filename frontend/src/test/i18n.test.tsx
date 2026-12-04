import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Pencil } from 'lucide-react';
import { I18nProvider, tr, useLang } from '../i18n';
import { IconButton, PageHeader } from '../components/ui';
import { label } from '../lib/format';

afterEach(() => { cleanup(); try { localStorage.clear(); } catch {} });

function Switch() { const { setLang } = useLang(); return <button onClick={() => setLang('hi')}>go-hindi</button>; }

describe('language', () => {
  it('falls back to English for text without a translation', () => expect(tr('Totally untranslated sentence')).toBe('Totally untranslated sentence'));
  it('translates headings and enum labels after switching to Hindi', async () => {
    render(<I18nProvider><Switch /><PageHeader title="Tenants" sub="Approve and log visitors." /><p>{label('NOTICE_PERIOD')}</p></I18nProvider>);
    expect(screen.getByRole('heading', { name: 'Tenants' })).toBeTruthy();
    screen.getByText('go-hindi').click();
    expect(await screen.findByRole('heading', { name: 'किराएदार' })).toBeTruthy();
    expect(screen.getByText('नोटिस अवधि')).toBeTruthy();
  });
});

describe('icon buttons', () => {
  it('have an accessible name and fire their action', () => {
    let clicked = false;
    render(<IconButton icon={Pencil} label="Edit" onClick={() => { clicked = true; }} />);
    screen.getByRole('button', { name: 'Edit' }).click();
    expect(clicked).toBe(true);
  });
  it('can be disabled', () => {
    render(<IconButton icon={Pencil} label="Delete" tone="danger" disabled />);
    expect((screen.getByRole('button', { name: 'Delete' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
