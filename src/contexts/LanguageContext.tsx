import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type AppLanguage = 'en' | 'bg';

const STORAGE_KEY = 'rayves_lang';

export function getCurrentLanguage(): AppLanguage {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'bg' || saved === 'en') return saved;
  } catch {}
  return 'en';
}

export function txStatic(bg: string, en: string, lang: AppLanguage = getCurrentLanguage()): string {
  return lang === 'en' ? en : bg;
}

function parseDateValue(date: Date | string | number): Date {
  if (date instanceof Date) return date;
  if (typeof date === 'string') {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
    if (match) {
      return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    }
  }
  return new Date(date);
}

export interface LanguageContextValue {
  lang: AppLanguage;
  isEn: boolean;
  isBg: boolean;
  locale: 'en-US' | 'bg-BG';
  setLang: (next: AppLanguage) => void;
  toggleLang: () => void;
  tx: (bg: string, en: string) => string;
  formatDate: (date: Date | string | number, opts?: Intl.DateTimeFormatOptions) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'en',
  isEn: true,
  isBg: false,
  locale: 'en-US',
  setLang: () => {},
  toggleLang: () => {},
  tx: (_bg, en) => en,
  formatDate: (date, opts) => {
    const d = parseDateValue(date);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', opts);
  },
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<AppLanguage>(() => getCurrentLanguage());

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch {}
  }, [lang]);

  // Sync across tabs in the same browser
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && (e.newValue === 'en' || e.newValue === 'bg')) {
        setLangState(e.newValue);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setLang = useCallback((next: AppLanguage) => {
    setLangState(next);
  }, []);

  const toggleLang = useCallback(() => {
    setLangState(prev => (prev === 'en' ? 'bg' : 'en'));
  }, []);

  const locale: 'en-US' | 'bg-BG' = lang === 'en' ? 'en-US' : 'bg-BG';

  const tx = useCallback(
    (bg: string, en: string) => (lang === 'en' ? en : bg),
    [lang]
  );

  const formatDate = useCallback(
    (date: Date | string | number, opts?: Intl.DateTimeFormatOptions) => {
      const d = parseDateValue(date);
      if (Number.isNaN(d.getTime())) return '';
      return d.toLocaleDateString(locale, opts);
    },
    [locale]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      lang,
      isEn: lang === 'en',
      isBg: lang === 'bg',
      locale,
      setLang,
      toggleLang,
      tx,
      formatDate,
    }),
    [lang, locale, setLang, toggleLang, tx, formatDate]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
