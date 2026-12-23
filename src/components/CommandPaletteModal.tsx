import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  X,
  Home,
  BarChart2,
  PieChart,
  Table,
  Bell,
  Briefcase,
  Calendar,
  Newspaper,
  Sparkles,
  Scale,
  ArrowRight,
  Loader2,
} from 'lucide-react';
import { Stock } from '../types';
import { GLOBAL_TICKERS_CATALOG } from '../utils/globalTickersCatalog';
import { useLanguage } from '../contexts/LanguageContext';

type MainTab = 'home' | 'table' | 'stocks' | 'etf' | 'alerts' | 'portfolio' | 'news' | 'ai';

interface RemoteHit {
  ticker: string;
  companyName: string;
  exchange: string;
  quoteType: string;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  stocks: Stock[];
  onSelectStock: (stock: Stock) => void;
  onSwitchTab: (tab: MainTab) => void;
  onOpenCalendar: () => void;
  onOpenDcf: () => void;
}

const NAV_ACTIONS: Array<{ id: string; labelBg: string; labelEn: string; hintBg: string; hintEn: string; icon: React.ReactNode; action: 'tab' | 'calendar' | 'dcf'; tab?: MainTab }> = [
  { id: 'home', labelBg: 'Home (Начало)', labelEn: 'Home', hintBg: 'Табло и пазарен преглед', hintEn: 'Dashboard & market overview', icon: <Home className="w-4 h-4 text-indigo-400" />, action: 'tab', tab: 'home' },
  { id: 'stocks', labelBg: 'Stocks Deep Analysis', labelEn: 'Stocks Deep Analysis', hintBg: '9-табов фундаментален анализ', hintEn: '9-tab fundamental analysis', icon: <BarChart2 className="w-4 h-4 text-blue-400" />, action: 'tab', tab: 'stocks' },
  { id: 'etf', labelBg: 'ETF Screener & Explorer', labelEn: 'ETF Screener & Explorer', hintBg: 'US & UCITS ETF фондове', hintEn: 'US & UCITS ETF funds', icon: <PieChart className="w-4 h-4 text-purple-400" />, action: 'tab', tab: 'etf' },
  { id: 'table', labelBg: 'Interactive Table', labelEn: 'Interactive Table', hintBg: 'Таблица с всички активи', hintEn: 'Full stock screening table', icon: <Table className="w-4 h-4 text-indigo-400" />, action: 'tab', tab: 'table' },
  { id: 'portfolio', labelBg: 'Portfolio Tracker', labelEn: 'Portfolio Tracker', hintBg: 'Проследяване на портфейл', hintEn: 'Track holdings & dividends', icon: <Briefcase className="w-4 h-4 text-emerald-400" />, action: 'tab', tab: 'portfolio' },
  { id: 'alerts', labelBg: 'Price Alerts', labelEn: 'Price Alerts', hintBg: 'Ценови известия', hintEn: 'Custom price triggers', icon: <Bell className="w-4 h-4 text-amber-400" />, action: 'tab', tab: 'alerts' },
  { id: 'calendar', labelBg: 'Economic Calendar', labelEn: 'Economic Calendar', hintBg: 'Макроикономически събития', hintEn: 'Macroeconomic events', icon: <Calendar className="w-4 h-4 text-indigo-400" />, action: 'calendar' },
  { id: 'news', labelBg: 'News', labelEn: 'News', hintBg: 'Пазарни новини', hintEn: 'Market & company news', icon: <Newspaper className="w-4 h-4 text-sky-400" />, action: 'tab', tab: 'news' },
  { id: 'ai', labelBg: 'AI Анализ (MASTER PROMPT 5.0)', labelEn: 'AI Analysis (MASTER PROMPT 5.0)', hintBg: 'Институционален AI анализ', hintEn: 'Institutional AI research', icon: <Sparkles className="w-4 h-4 text-amber-400" />, action: 'tab', tab: 'ai' },
  { id: 'dcf', labelBg: 'DCF Калкулатор', labelEn: 'DCF Calculator', hintBg: 'Справедлива стойност', hintEn: 'Intrinsic fair value', icon: <Scale className="w-4 h-4 text-blue-400" />, action: 'dcf' },
];

export default function CommandPaletteModal({
  isOpen,
  onClose,
  stocks,
  onSelectStock,
  onSwitchTab,
  onOpenCalendar,
  onOpenDcf,
}: Props) {
  const { tx } = useLanguage();
  const [query, setQuery] = useState('');
  const [remoteHits, setRemoteHits] = useState<RemoteHit[]>([]);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setRemoteHits([]);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    const q = query.trim();
    if (!isOpen || q.length < 2) {
      setRemoteHits([]);
      setRemoteLoading(false);
      return;
    }
    let cancelled = false;
    setRemoteLoading(true);
    const timer = setTimeout(() => {
      fetch(`/api/stock-search?q=${encodeURIComponent(q)}`)
        .then(r => (r.ok ? r.json() : null))
        .then(json => {
          if (!cancelled && Array.isArray(json?.results)) {
            setRemoteHits(json.results.slice(0, 6));
          }
        })
        .catch(() => {
          if (!cancelled) setRemoteHits([]);
        })
        .finally(() => {
          if (!cancelled) setRemoteLoading(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, isOpen]);

  const cleanQ = query.trim().toUpperCase();

  const localStocks = useMemo(() => {
    if (!cleanQ) return stocks.slice(0, 5);
    const fromTable = stocks.filter(
      s => s.ticker.toUpperCase().includes(cleanQ) || (s.companyName || '').toUpperCase().includes(cleanQ)
    );
    const seen = new Set(fromTable.map(s => s.ticker.toUpperCase()));
    const fromCat = GLOBAL_TICKERS_CATALOG.filter(
      c => !seen.has(c.ticker) && (c.ticker.includes(cleanQ) || c.companyName.toUpperCase().includes(cleanQ))
    ).map<Stock>(c => ({
      watch: '',
      ticker: c.ticker,
      companyName: c.companyName,
      date: '',
      priceOfCalc: null,
      dailyChangePct: 0,
      currentPrice: c.price || 0,
      fairPrice: null,
      difference: null,
      buySell: 'ДРУГИ',
      marketCap: 0,
      peRatio: null,
      eps: null,
      profileLink: '',
      dividend: '-',
      signal: 'Hold',
      low52: null,
      high52: null,
      sector: c.sector,
    }));
    return [...fromTable, ...fromCat].slice(0, 6);
  }, [stocks, cleanQ]);

  const filteredNav = useMemo(() => {
    if (!cleanQ) return NAV_ACTIONS;
    return NAV_ACTIONS.filter(
      a =>
        a.labelBg.toUpperCase().includes(cleanQ) ||
        a.labelEn.toUpperCase().includes(cleanQ) ||
        a.hintBg.toUpperCase().includes(cleanQ) ||
        a.hintEn.toUpperCase().includes(cleanQ)
    );
  }, [cleanQ]);

  if (!isOpen) return null;

  const pickStock = (s: Stock) => {
    onSelectStock(s);
    onClose();
  };

  const pickRemote = (r: RemoteHit) => {
    onSelectStock({
      watch: '',
      ticker: r.ticker,
      companyName: r.companyName,
      date: '',
      priceOfCalc: null,
      dailyChangePct: 0,
      currentPrice: 0,
      fairPrice: null,
      difference: null,
      buySell: 'ДРУГИ',
      marketCap: 0,
      peRatio: null,
      eps: null,
      profileLink: r.exchange || '',
      dividend: '-',
      signal: 'Hold',
      low52: null,
      high52: null,
      sector: r.quoteType === 'ETF' ? 'ETF' : undefined,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-start justify-center bg-black/70 backdrop-blur-sm pt-16 sm:pt-24 px-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-border bg-card shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        onClick={e => e.stopPropagation()}
      >
        {/* Search Input */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-border/70 bg-bg/50">
          <Search className="w-4 h-4 text-indigo-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={tx('Търси акция, ETF, или секция (напр. NVDA, SXR8.DE, 6638.T, Calendar)...', 'Search stock, ETF, or section (e.g. NVDA, SXR8.DE, Calendar)...')}
            className="flex-1 bg-transparent text-sm font-medium text-ink placeholder:text-ink-faint focus:outline-none"
          />
          {remoteLoading && <Loader2 className="w-4 h-4 animate-spin text-indigo-400 shrink-0" />}
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-card-hover text-ink-muted hover:text-ink cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-[65vh] overflow-y-auto p-2 space-y-3">
          {localStocks.length > 0 && (
            <div className="space-y-1">
              <div className="px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-ink-faint">
                {tx('Активи и каталог', 'Stocks & Catalog')}
              </div>
              {localStocks.map(s => (
                <button
                  key={s.ticker}
                  type="button"
                  onClick={() => pickStock(s)}
                  className="w-full px-3 py-2 rounded-xl hover:bg-card-hover flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono font-black text-xs text-indigo-400 min-w-[68px] shrink-0">
                      {s.ticker}
                    </span>
                    <span className="text-xs font-semibold text-ink truncate">{s.companyName}</span>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-ink-faint shrink-0" />
                </button>
              ))}
            </div>
          )}

          {remoteHits.length > 0 && (
            <div className="space-y-1 pt-1 border-t border-border/50">
              <div className="px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-ink-faint">
                {tx('Глобални борси (Yahoo Finance)', 'Global Exchanges (Yahoo Finance)')}
              </div>
              {remoteHits.map(r => (
                <button
                  key={r.ticker}
                  type="button"
                  onClick={() => pickRemote(r)}
                  className="w-full px-3 py-2 rounded-xl hover:bg-card-hover flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono font-black text-xs text-sky-400 min-w-[68px] shrink-0">
                      {r.ticker}
                    </span>
                    <span className="text-xs font-semibold text-ink truncate">{r.companyName}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {r.quoteType === 'ETF' && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-400 font-bold">
                        ETF
                      </span>
                    )}
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-border/50 text-ink-faint">
                      {r.exchange}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}

          {filteredNav.length > 0 && (
            <div className="space-y-1 pt-1 border-t border-border/50">
              <div className="px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-ink-faint">
                {tx('Бърза навигация', 'Quick Navigation')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                {filteredNav.map(item => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.action === 'tab' && item.tab) onSwitchTab(item.tab);
                      else if (item.action === 'calendar') onOpenCalendar();
                      else if (item.action === 'dcf') onOpenDcf();
                      onClose();
                    }}
                    className="px-3 py-2 rounded-xl hover:bg-card-hover flex items-center gap-2.5 text-left cursor-pointer transition-colors"
                  >
                    <span className="shrink-0">{item.icon}</span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-ink truncate">{tx(item.labelBg, item.labelEn)}</div>
                      <div className="text-[10px] text-ink-faint truncate">{tx(item.hintBg, item.hintEn)}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Hint */}
        <div className="px-4 py-2 border-t border-border/60 bg-bg/40 flex items-center justify-between text-[10px] text-ink-faint">
          <span>{tx('Бърз достъп до активи, ETF-и и инструменти', 'Quick access to stocks, ETFs, and tools')}</span>
          <span className="font-mono">{tx('ESC за затваряне', 'ESC to close')}</span>
        </div>
      </div>
    </div>
  );
}
