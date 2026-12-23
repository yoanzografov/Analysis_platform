import React from 'react';
import { Globe } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';

interface Props {
  compact?: boolean;
  className?: string;
}

export default function LanguageToggle({ compact = false, className = '' }: Props) {
  const { lang, setLang } = useLanguage();

  return (
    <div
      role="group"
      aria-label="Language"
      className={`inline-flex items-center h-9 p-0.5 rounded-xl bg-card border border-border shadow-xs shrink-0 select-none ${className}`}
      title={lang === 'en' ? 'Switch language (EN / BG)' : 'Смяна на езика (EN / BG)'}
    >
      {!compact && (
        <Globe className="w-3.5 h-3.5 text-ink-faint ml-2 mr-1 hidden sm:block shrink-0" />
      )}
      <button
        type="button"
        onClick={() => setLang('en')}
        aria-pressed={lang === 'en'}
        className={`h-full px-2 rounded-[9px] text-[11px] font-black tracking-wide transition-all cursor-pointer ${
          lang === 'en'
            ? 'bg-indigo-600 text-white shadow-2xs'
            : 'text-ink-muted hover:text-ink'
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLang('bg')}
        aria-pressed={lang === 'bg'}
        className={`h-full px-2 rounded-[9px] text-[11px] font-black tracking-wide transition-all cursor-pointer ${
          lang === 'bg'
            ? 'bg-indigo-600 text-white shadow-2xs'
            : 'text-ink-muted hover:text-ink'
        }`}
      >
        BG
      </button>
    </div>
  );
}
