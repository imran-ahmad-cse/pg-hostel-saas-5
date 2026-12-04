import { createContext, useContext, useState, ReactNode } from 'react';
import { hi } from './hi';

export type Lang = 'en' | 'hi';
let current: Lang = (() => { try { return (localStorage.getItem('lang') as Lang) || 'en'; } catch { return 'en'; } })();

// Plain function so helpers like label() and UI components can translate without hooks.
// English text is the key; anything not in the Hindi dictionary falls back to English.
export const tr = (s: string): string => (current === 'hi' && typeof s === 'string' ? hi[s] ?? s : s);

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: 'en', setLang: () => {} });
export const useLang = () => useContext(Ctx);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(current);
  current = lang; // set during render so children translate with the right language
  const setLang = (l: Lang) => { try { localStorage.setItem('lang', l); } catch {} current = l; setLangState(l); document.documentElement.lang = l; };
  return <Ctx.Provider value={{ lang, setLang }}>{children}</Ctx.Provider>;
}

export function LanguageToggle() {
  const { lang, setLang } = useLang();
  return (
    <select className="input !w-auto !py-1.5" value={lang} onChange={(e) => setLang(e.target.value as Lang)} aria-label="Language">
      <option value="en">English</option>
      <option value="hi">हिन्दी</option>
    </select>
  );
}
