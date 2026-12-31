import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  ResponsiveContainer,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  Legend,
  LabelList,
} from 'recharts';
import ComparisonInteractiveChart from './ComparisonInteractiveChart';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  X,
  ArrowLeftRight,
  TrendingUp,
  Download,
  Search,
  Shield,
  ChevronDown,
  Star,
  Bookmark,
  SlidersHorizontal,
  Trash2,
  Check,
} from 'lucide-react';
import { fmtCompactMoney, fmtPrice, fmtPct, fmtRatio, exportCsv } from './types';

const LINE_COLORS = ['#3b82f6', '#f97316', '#9333ea', '#10b981', '#ec4899', '#06b6d4'];

type AssetClass = 'Stock' | 'ETF' | 'Commodity' | 'Crypto' | 'Bond' | 'Index';

const ASSET_CLASS_STYLE: Record<AssetClass, string> = {
  Stock: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  ETF: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  Commodity: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  Crypto: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  Bond: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  Index: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
};

type MetricFormat = 'pct' | 'pctSigned' | 'money' | 'price' | 'ratio' | 'shares';

interface MetricDef {
  id: string;
  label: string;
  format: MetricFormat;
  group: string;
}

const COMPARE_METRICS: MetricDef[] = [
  // Price & Return (exact StockAnalysis order at top)
  { id: 'total_return', label: 'Total Return (%)', format: 'pctSigned', group: 'Price & Return' },
  { id: 'growth_10k', label: 'Growth of $10K', format: 'price', group: 'Price & Return' },
  { id: 'price_pct', label: 'Stock Price (%)', format: 'pctSigned', group: 'Price & Return' },
  { id: 'price', label: 'Stock Price', format: 'price', group: 'Price & Return' },
  { id: 'drawdown', label: 'Drawdown (%)', format: 'pctSigned', group: 'Price & Return' },
  { id: 'market_cap', label: 'Market Cap', format: 'money', group: 'Valuation' },
  { id: 'market_cap_growth', label: 'Market Cap Growth (%)', format: 'pctSigned', group: 'Valuation' },
  { id: 'dividend_yield', label: 'Dividend Yield', format: 'pct', group: 'Dividends' },
  { id: 'dividends_ttm', label: 'Dividends (TTM)', format: 'price', group: 'Dividends' },
  // Fundamentals
  { id: 'revenue', label: 'Revenue', format: 'money', group: 'Financials' },
  { id: 'revenue_growth', label: 'Revenue Growth (%)', format: 'pctSigned', group: 'Financials' },
  { id: 'gross_profit', label: 'Gross Profit', format: 'money', group: 'Financials' },
  { id: 'operating_income', label: 'Operating Income', format: 'money', group: 'Financials' },
  { id: 'net_income', label: 'Net Income', format: 'money', group: 'Financials' },
  { id: 'net_income_growth', label: 'Net Income Growth (%)', format: 'pctSigned', group: 'Financials' },
  { id: 'fcf', label: 'Free Cash Flow', format: 'money', group: 'Financials' },
  { id: 'eps', label: 'EPS (Diluted)', format: 'price', group: 'Financials' },
  // Margins
  { id: 'gross_margin', label: 'Gross Margin (%)', format: 'pct', group: 'Margins' },
  { id: 'oper_margin', label: 'Operating Margin (%)', format: 'pct', group: 'Margins' },
  { id: 'net_margin', label: 'Profit Margin (%)', format: 'pct', group: 'Margins' },
  { id: 'fcf_margin', label: 'FCF Margin (%)', format: 'pct', group: 'Margins' },
  // Valuation Multiples
  { id: 'pe', label: 'PE Ratio', format: 'ratio', group: 'Valuation' },
  { id: 'ps', label: 'PS Ratio', format: 'ratio', group: 'Valuation' },
  { id: 'pb', label: 'PB Ratio', format: 'ratio', group: 'Valuation' },
  { id: 'pfcf', label: 'P/FCF Ratio', format: 'ratio', group: 'Valuation' },
  // Balance & Returns
  { id: 'roe', label: 'Return on Equity (ROE)', format: 'pct', group: 'Efficiency' },
  { id: 'roa', label: 'Return on Assets (ROA)', format: 'pct', group: 'Efficiency' },
  { id: 'cash', label: 'Total Cash', format: 'money', group: 'Balance Sheet' },
  { id: 'debt', label: 'Total Debt', format: 'money', group: 'Balance Sheet' },
  { id: 'shares', label: 'Shares Outstanding', format: 'shares', group: 'Balance Sheet' },
];

type CompareRange = '1m' | '3m' | '6m' | 'ytd' | '1y' | '3y' | '5y' | '10y' | 'max' | 'all';
type CompareTab = 'overview' | 'risk' | 'performance' | 'valuation' | 'financials' | 'dividends';

interface SavedComparison {
  id: string;
  name: string;
  symbols: string[];
  metric: string;
  range: CompareRange;
}

interface SearchHit {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  exchange: string;
}

interface StockComparisonViewProps {
  onSelectSymbol: (symbol: string, meta?: { name?: string; price?: number | null; changePct?: number | null; currency?: string; sector?: string }) => void;
}

function formatMetricVal(val: number | null | undefined, fmt: MetricFormat, compact = false): string {
  if (val == null || !Number.isFinite(val)) return '—';
  switch (fmt) {
    case 'pctSigned':
      return `${val > 0 ? '+' : ''}${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
    case 'pct':
      return `${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
    case 'money': {
      const sign = val < 0 ? '-' : '';
      const abs = Math.abs(val);
      if (abs >= 1e12) return `${sign}$${(abs / 1e12).toFixed(2)}T`;
      if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
      if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
      return `${sign}$${abs.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
    }
    case 'shares': {
      const abs = Math.abs(val);
      if (abs >= 1e9) return `${(abs / 1e9).toFixed(2)}B`;
      if (abs >= 1e6) return `${(abs / 1e6).toFixed(1)}M`;
      return abs.toLocaleString('en-US');
    }
    case 'ratio':
      return `${val.toFixed(2)}x`;
    case 'price':
    default:
      if (compact && Math.abs(val) >= 10000) {
        return `$${(val / 1000).toFixed(1)}k`;
      }
      return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}

export default function StockComparisonView({ onSelectSymbol }: StockComparisonViewProps) {
  const { tx } = useLanguage();
  const [symbols, setSymbols] = useState<string[]>(['AAPL', 'SXR8.DE', 'GC=F']);
  const [tickerInput, setTickerInput] = useState('');
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);

  const [metric, setMetric] = useState<string>('price_pct');
  const [metricMenuOpen, setMetricMenuOpen] = useState(false);
  const [metricSearch, setMetricSearch] = useState('');
  const [favMetrics, setFavMetrics] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('rayves_compare_fav_metrics');
      return raw ? JSON.parse(raw) : ['total_return', 'price_pct'];
    } catch {
      return ['total_return', 'price_pct'];
    }
  });

  const [savedMenuOpen, setSavedMenuOpen] = useState(false);
  const [saveNameInput, setSaveNameInput] = useState('');
  const [savedList, setSavedList] = useState<SavedComparison[]>(() => {
    try {
      const raw = localStorage.getItem('rayves_compare_saved');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [optionsMenuOpen, setOptionsMenuOpen] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [showEndBadges, setShowEndBadges] = useState(true);
  const [logScale, setLogScale] = useState(false);
  const [showDots, setShowDots] = useState(false);

  const [range, setRange] = useState<CompareRange>('5y');
  const [tableTab, setTableTab] = useState<CompareTab>('overview');
  const [data, setData] = useState<{ stocks: any[]; chartSeries: any[]; latestValues: Record<string, number | null> } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const searchWrapRef = useRef<HTMLDivElement>(null);
  const metricWrapRef = useRef<HTMLDivElement>(null);
  const savedWrapRef = useRef<HTMLDivElement>(null);
  const optionsWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (searchWrapRef.current && !searchWrapRef.current.contains(t)) setSearchOpen(false);
      if (metricWrapRef.current && !metricWrapRef.current.contains(t)) setMetricMenuOpen(false);
      if (savedWrapRef.current && !savedWrapRef.current.contains(t)) setSavedMenuOpen(false);
      if (optionsWrapRef.current && !optionsWrapRef.current.contains(t)) setOptionsMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, []);

  useEffect(() => {
    try { localStorage.setItem('rayves_compare_fav_metrics', JSON.stringify(favMetrics)); } catch {}
  }, [favMetrics]);

  useEffect(() => {
    try { localStorage.setItem('rayves_compare_saved', JSON.stringify(savedList)); } catch {}
  }, [savedList]);

  useEffect(() => {
    const q = tickerInput.trim();
    if (!searchOpen && !q) return;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/stocks-hub/search-assets?q=${encodeURIComponent(q)}`);
        if (res.ok) {
          const j = await res.json();
          setSearchHits(j.results || []);
        }
      } catch {}
    }, 200);
    return () => clearTimeout(t);
  }, [tickerInput, searchOpen]);

  const loadComparison = useCallback(async () => {
    if (symbols.length === 0) {
      setData({ stocks: [], chartSeries: [], latestValues: {} });
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/stocks-hub/compare?symbols=${encodeURIComponent(symbols.join(','))}&range=${range}&metric=${encodeURIComponent(metric)}`
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setData({
        stocks: json.stocks || [],
        chartSeries: json.chartSeries || [],
        latestValues: json.latestValues || {},
      });
      if (Array.isArray(json.symbols) && json.symbols.join(',') !== symbols.join(',')) {
        setSymbols(json.symbols);
      }
    } catch (e: any) {
      setError(e?.message || tx('Грешка при сравнението', 'Comparison error'));
    } finally {
      setLoading(false);
    }
  }, [symbols, range, metric]);

  useEffect(() => {
    loadComparison();
  }, [loadComparison]);

  const addSymbol = (raw: string) => {
    const clean = raw.trim().toUpperCase();
    if (!clean || symbols.includes(clean) || symbols.length >= 6) return;
    setSymbols(prev => [...prev, clean]);
    setTickerInput('');
    setSearchOpen(false);
  };

  const removeSymbol = (sym: string) => {
    setSymbols(prev => prev.filter(s => s !== sym));
  };

  const toggleFavMetric = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setFavMetrics(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const handleSaveComparison = (e: React.FormEvent) => {
    e.preventDefault();
    const label = saveNameInput.trim() || symbols.join(' vs ');
    if (!label || symbols.length === 0) return;
    const next: SavedComparison = {
      id: `${Date.now()}`,
      name: label,
      symbols: [...symbols],
      metric,
      range,
    };
    setSavedList(prev => [next, ...prev.slice(0, 19)]);
    setSaveNameInput('');
  };

  const activeMetricDef = COMPARE_METRICS.find(m => m.id === metric) || COMPARE_METRICS[0];
  const filteredMetrics = COMPARE_METRICS.filter(m => {
    const q = metricSearch.trim().toLowerCase();
    if (!q) return true;
    return m.label.toLowerCase().includes(q) || m.group.toLowerCase().includes(q);
  }).sort((a, b) => {
    // Keep favorites prioritized when searching is empty? No, preserve natural StockAnalysis order with star highlight
    return 0;
  });

  const stocks = data?.stocks || [];
  const chartSeries = data?.chartSeries || [];
  const latestValues = data?.latestValues || {};

  const chartSeriesConfig = symbols.map((sym, idx) => ({
    symbol: sym,
    color: LINE_COLORS[idx % LINE_COLORS.length],
  }));

  const perfBarData = stocks.map((s, idx) => ({
    symbol: s.symbol,
    YTD: s.perfYtd ?? 0,
    '1Y': s.perf1Y ?? 0,
    '5Y': s.perf5Y ?? 0,
    color: LINE_COLORS[idx % LINE_COLORS.length],
  }));

  const assetClassLabel = (key: AssetClass): string => {
    switch (key) {
      case 'Stock': return tx('Акция', 'Stock');
      case 'ETF': return 'ETF';
      case 'Commodity': return tx('Суровина', 'Commodity');
      case 'Crypto': return tx('Крипто', 'Crypto');
      case 'Bond': return tx('Облигация', 'Bond');
      case 'Index': return tx('Индекс', 'Index');
    }
  };

  const renderAssetBadge = (cls?: string) => {
    const key = (cls as AssetClass) || 'Stock';
    const style = ASSET_CLASS_STYLE[key] || ASSET_CLASS_STYLE.Stock;
    return (
      <span className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${style}`}>
        {assetClassLabel(key)}
      </span>
    );
  };

  const canOpenExplorer = (s: any) =>
    s.assetClass === 'Stock' ||
    s.assetClass === 'ETF' ||
    (s.assetClass === 'Bond' && !String(s.symbol).startsWith('^')) ||
    (s.assetClass === 'Commodity' && !String(s.symbol).endsWith('=F'));

  const handleDownloadChartCsv = () => {
    if (chartSeries.length === 0) return;
    exportCsv(
      `rayves-${metric}-${symbols.join('-')}-${range}.csv`,
      ['Date', ...symbols],
      chartSeries.map(row => [row.date, ...symbols.map(s => row[s] ?? '')])
    );
  };

  return (
    <div className="space-y-4">
      {/* Page Heading */}
      <div>
        <h2 className="text-xl font-black text-ink tracking-tight flex items-center gap-2">
          <ArrowLeftRight className="w-5 h-5 text-indigo-400" />
          <span>
            Compare{symbols.length > 0 ? `: ${symbols.join(' vs. ')}` : ' Assets'}
          </span>
        </h2>
        <p className="text-xs text-ink-muted mt-0.5">
          {tx('Сравни до 6 актива — Акции, ETF, Суровини, Крипто и Облигации по 30 реални метрики.', 'Compare up to 6 assets — Stocks, ETFs, Commodities, Crypto, and Bonds across 30 live metrics.')}
        </p>
      </div>

      {/* ─── TOP TOOLBAR (StockAnalysis 1:1 Layout: Wide Search Left + Metric Dropdown + Saved + Options Right) ─── */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap lg:flex-nowrap items-center gap-2">
          {/* Wide Search Box on the Left */}
          <div ref={searchWrapRef} className="relative flex-1 min-w-[240px]">
            <form
              onSubmit={e => {
                e.preventDefault();
                addSymbol(tickerInput);
              }}
              className="w-full"
            >
              <Search className="w-4 h-4 text-ink-faint absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={tickerInput}
                disabled={symbols.length >= 6}
                onFocus={() => setSearchOpen(true)}
                onChange={e => {
                  setTickerInput(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder={
                  symbols.length >= 6
                    ? tx('Максимум 6 актива — премахни някой, за да добавиш нов', 'Maximum 6 assets — remove one to add another')
                    : tx('Търси актив (AAPL, SXR8.DE, Злато, BTC, TLT, облигации...)', 'Search asset (AAPL, SXR8.DE, Gold, BTC, TLT, bonds...)')
                }
                className="w-full pl-9 pr-4 py-2 rounded-lg border border-border bg-card text-xs sm:text-sm text-ink placeholder:text-ink-faint outline-none focus:border-indigo-500 transition-colors disabled:opacity-60"
              />
            </form>

            {searchOpen && searchHits.length > 0 && symbols.length < 6 && (
              <div className="absolute left-0 top-full mt-1.5 z-50 w-full max-w-md max-h-72 overflow-y-auto rounded-xl border border-border bg-bg shadow-2xl divide-y divide-border/40">
                {searchHits.map(hit => {
                  const already = symbols.includes(hit.symbol);
                  return (
                    <button
                      key={hit.symbol}
                      type="button"
                      disabled={already}
                      onClick={() => addSymbol(hit.symbol)}
                      className="w-full px-3 py-2 text-left hover:bg-indigo-500/10 flex items-center justify-between gap-2 text-xs cursor-pointer disabled:opacity-45"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-black text-indigo-400">{hit.symbol}</span>
                          {renderAssetBadge(hit.assetClass)}
                        </div>
                        <div className="text-[11px] text-ink-muted truncate mt-0.5">{hit.name}</div>
                      </div>
                      <span className="text-[10px] font-bold text-ink-faint shrink-0">
                        {already ? tx('Добавен', 'Added') : tx('+ Добави', '+ Add')}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 1. Searchable Metric Dropdown (exact screenshot design!) */}
          <div ref={metricWrapRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setMetricMenuOpen(v => !v);
                setSavedMenuOpen(false);
                setOptionsMenuOpen(false);
              }}
              className="inline-flex items-center justify-between gap-2 px-3.5 py-2 rounded-lg border border-border bg-card hover:bg-card-hover text-xs sm:text-sm font-bold text-ink cursor-pointer min-w-[175px] transition-colors"
            >
              <span className="truncate">{activeMetricDef.label}</span>
              <ChevronDown className={`w-4 h-4 text-ink-muted shrink-0 transition-transform ${metricMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {metricMenuOpen && (
              <div className="absolute right-0 top-full mt-1.5 z-50 w-64 rounded-xl border border-border bg-bg shadow-2xl overflow-hidden">
                <div className="p-2 border-b border-border/70">
                  <input
                    type="text"
                    autoFocus
                    value={metricSearch}
                    onChange={e => setMetricSearch(e.target.value)}
                    placeholder="Quick search..."
                    className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-card text-xs text-ink placeholder:text-ink-faint outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="max-h-80 overflow-y-auto py-1">
                  {filteredMetrics.length === 0 ? (
                    <div className="px-3 py-4 text-center text-xs text-ink-faint">{tx('Няма съвпадения', 'No matches')}</div>
                  ) : (
                    filteredMetrics.map(m => {
                      const isActive = m.id === metric;
                      const isFav = favMetrics.includes(m.id);
                      return (
                        <div
                          key={m.id}
                          onClick={() => {
                            setMetric(m.id);
                            setMetricMenuOpen(false);
                            setMetricSearch('');
                          }}
                          className={`px-3 py-2 text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            isActive
                              ? 'bg-indigo-500/15 text-indigo-400 font-bold'
                              : 'text-ink hover:bg-card-hover font-medium'
                          }`}
                        >
                          <span className="truncate">{m.label}</span>
                          <button
                            type="button"
                            onClick={e => toggleFavMetric(m.id, e)}
                            className={`p-0.5 rounded hover:bg-card cursor-pointer ${isFav ? 'text-amber-400' : 'text-ink-faint/40 hover:text-ink-muted'}`}
                            title={isFav ? tx('Премахни от любими', 'Remove from favorites') : tx('Отбележи като любима', 'Mark as favorite')}
                          >
                            <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-400' : ''}`} />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 2. Saved Dropdown */}
          <div ref={savedWrapRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setSavedMenuOpen(v => !v);
                setMetricMenuOpen(false);
                setOptionsMenuOpen(false);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border bg-card hover:bg-card-hover text-xs sm:text-sm font-bold text-ink cursor-pointer transition-colors"
            >
              <Bookmark className="w-3.5 h-3.5 text-ink-muted" />
              <span>Saved</span>
              <ChevronDown className={`w-4 h-4 text-ink-muted transition-transform ${savedMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {savedMenuOpen && (
              <div className="absolute right-0 top-full mt-1.5 z-50 w-72 rounded-xl border border-border bg-bg shadow-2xl p-3 space-y-2.5">
                <form onSubmit={handleSaveComparison} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={saveNameInput}
                    onChange={e => setSaveNameInput(e.target.value)}
                    placeholder={tx('Име на сравнението...', 'Comparison name...')}
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-border bg-card text-xs text-ink outline-none focus:border-indigo-500"
                  />
                  <button
                    type="submit"
                    disabled={symbols.length === 0}
                    className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
                  >
                    {tx('Запази', 'Save')}
                  </button>
                </form>

                {savedList.length === 0 ? (
                  <p className="text-[11px] text-ink-faint text-center py-2">
                    {tx('Нямаш запазени сравнения. Запази текущото отгоре.', 'No saved comparisons yet. Save the current one above.')}
                  </p>
                ) : (
                  <div className="max-h-56 overflow-y-auto space-y-1 border-t border-border/60 pt-2">
                    {savedList.map(item => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-card-hover text-xs group"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSymbols(item.symbols);
                            setMetric(item.metric);
                            setRange(item.range);
                            setSavedMenuOpen(false);
                          }}
                          className="text-left min-w-0 flex-1 cursor-pointer"
                        >
                          <div className="font-bold text-ink truncate">{item.name}</div>
                          <div className="text-[10px] text-ink-faint font-mono truncate">
                            {item.symbols.join(', ')} · {item.range.toUpperCase()}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSavedList(prev => prev.filter(x => x.id !== item.id))}
                          className="text-ink-faint hover:text-rose-400 cursor-pointer p-1"
                          title={tx('Изтрий', 'Delete')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 3. Options Dropdown */}
          <div ref={optionsWrapRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setOptionsMenuOpen(v => !v);
                setMetricMenuOpen(false);
                setSavedMenuOpen(false);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border bg-card hover:bg-card-hover text-xs sm:text-sm font-bold text-ink cursor-pointer transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-ink-muted" />
              <span>Options</span>
              <ChevronDown className={`w-4 h-4 text-ink-muted transition-transform ${optionsMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {optionsMenuOpen && (
              <div className="absolute right-0 top-full mt-1.5 z-50 w-56 rounded-xl border border-border bg-bg shadow-2xl p-2 space-y-1 text-xs">
                {[
                  { label: tx('Логаритмична скала (Log)', 'Logarithmic Scale (Log)'), val: logScale, toggle: () => setLogScale(v => !v) },
                  { label: tx('Мрежа (Gridlines)', 'Gridlines'), val: showGrid, toggle: () => setShowGrid(v => !v) },
                  { label: tx('Крайни стойности вдясно', 'Right-Side End Badges'), val: showEndBadges, toggle: () => setShowEndBadges(v => !v) },
                  { label: tx('Точки по линията', 'Data Point Dots'), val: showDots, toggle: () => setShowDots(v => !v) },
                ].map(opt => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={opt.toggle}
                    className="w-full px-2.5 py-2 rounded-lg hover:bg-card-hover flex items-center justify-between gap-2 text-ink font-medium cursor-pointer"
                  >
                    <span>{opt.label}</span>
                    <span className={`w-4 h-4 rounded flex items-center justify-center border ${opt.val ? 'bg-indigo-600 border-indigo-500 text-white' : 'border-border'}`}>
                      {opt.val && <Check className="w-3 h-3" />}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Row 2: Outlined Colored Ticker Chips (exact screenshot style!) */}
        {symbols.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {symbols.map((sym, idx) => {
              const color = LINE_COLORS[idx % LINE_COLORS.length];
              return (
                <span
                  key={sym}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border-[1.5px] bg-card text-xs font-mono font-black text-ink shadow-2xs"
                  style={{ borderColor: color }}
                >
                  <span>{sym}</span>
                  <button
                    type="button"
                    onClick={() => removeSymbol(sym)}
                    className="text-ink-muted hover:text-ink cursor-pointer"
                    aria-label={tx(`Премахни ${sym}`, `Remove ${sym}`)}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* ─── INTERACTIVE CHART CARD (StockAnalysis Style) ─── */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {/* Timeframe Strip + Download */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-border/70">
          <div className="flex items-center gap-1 flex-wrap">
            {(['1m', '3m', '6m', 'ytd', '1y', '3y', '5y', '10y', 'max', 'all'] as CompareRange[]).map(r => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`px-2.5 py-1 rounded-md text-xs font-mono font-bold uppercase cursor-pointer transition-colors ${
                  range === r
                    ? 'bg-indigo-600/20 text-indigo-400 border border-indigo-500/40'
                    : 'text-ink-muted hover:text-ink hover:bg-card-hover border border-transparent'
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleDownloadChartCsv}
            disabled={chartSeries.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-border bg-bg hover:bg-card-hover text-xs font-bold text-ink-muted hover:text-ink cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download</span>
          </button>
        </div>

        {/* Chart Header: Legend Left + Centered Metric Title */}
        <div className="px-4 pt-3 pb-1 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            {symbols.map((sym, idx) => (
              <div key={sym} className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-ink">
                <span className="w-3 h-3 rounded-xs shrink-0" style={{ backgroundColor: LINE_COLORS[idx % LINE_COLORS.length] }} />
                <span>{sym}</span>
              </div>
            ))}
          </div>

          <div className="text-sm font-black text-ink tracking-tight">
            {activeMetricDef.label}
          </div>

          <div className="hidden sm:block text-[11px] font-mono text-ink-faint">
            {range.toUpperCase()}
          </div>
        </div>

        {/* Interactive Stocks-Style SVG Chart (Drag-to-Measure + Right-Axis Value Badges + Crosshair) */}
        <ComparisonInteractiveChart
          data={chartSeries}
          series={chartSeriesConfig}
          latestValues={latestValues}
          formatValue={(v, compact) => formatMetricVal(v, activeMetricDef.format, compact)}
          metricLabel={activeMetricDef.label}
          isPercentageMetric={activeMetricDef.format === 'pct' || activeMetricDef.format === 'pctSigned'}
          showGrid={showGrid}
          showEndBadges={showEndBadges}
          logScale={logScale}
          showDots={showDots}
          loading={loading}
          error={error}
        />
      </div>

      {/* ─── COMPARISON TABLE ─── */}
      {stocks.length > 0 && (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-border bg-bg/50">
            <h3 className="text-sm font-black text-ink uppercase tracking-tight flex items-center gap-2">
              <Shield className="w-4 h-4 text-indigo-400" />
              <span>{tx('Сравнителна таблица', 'Comparison Table')}</span>
            </h3>
            <div className="flex items-center gap-1 overflow-x-auto">
              {([
                ['overview', 'Overview'],
                ['risk', 'Risk & Return'],
                ['performance', 'Performance'],
                ['valuation', 'Valuation'],
                ['financials', 'Financials'],
                ['dividends', 'Dividends / Yield'],
              ] as Array<[CompareTab, string]>).map(([t, label]) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTableTab(t)}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer whitespace-nowrap ${
                    tableTab === t ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink hover:bg-card-hover'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-bg/40 border-b border-border text-ink-muted uppercase text-[11px]">
                <tr>
                  <th className="px-3 py-2.5 text-left">{tx('Актив', 'Asset')}</th>
                  <th className="px-3 py-2.5 text-left">{tx('Клас', 'Class')}</th>
                  <th className="px-3 py-2.5 text-left">{tx('Име', 'Name')}</th>
                  {tableTab === 'overview' && (
                    <>
                      <th className="px-3 py-2.5 text-right">{tx('Цена', 'Price')}</th>
                      <th className="px-3 py-2.5 text-right">1D %</th>
                      <th className="px-3 py-2.5 text-right">{range.toUpperCase()} Return</th>
                      <th className="px-3 py-2.5 text-right">Max DD ({range.toUpperCase()})</th>
                      <th className="px-3 py-2.5 text-right">Yield / Div</th>
                      <th className="px-3 py-2.5 text-right">Market Cap</th>
                    </>
                  )}
                  {tableTab === 'risk' && (
                    <>
                      <th className="px-3 py-2.5 text-right">{range.toUpperCase()} Return</th>
                      <th className="px-3 py-2.5 text-right">{tx('CAGR (Год.)', 'CAGR (Ann.)')}</th>
                      <th className="px-3 py-2.5 text-right">{tx('Волатилност (Год.)', 'Volatility (Ann.)')}</th>
                      <th className="px-3 py-2.5 text-right">Max Drawdown</th>
                      <th className="px-3 py-2.5 text-right">Sharpe (~4% Rf)</th>
                      <th className="px-3 py-2.5 text-right">52W Low / High</th>
                    </>
                  )}
                  {tableTab === 'performance' && (
                    <>
                      <th className="px-3 py-2.5 text-right">1W</th>
                      <th className="px-3 py-2.5 text-right">1M</th>
                      <th className="px-3 py-2.5 text-right">6M</th>
                      <th className="px-3 py-2.5 text-right">YTD</th>
                      <th className="px-3 py-2.5 text-right">1Y</th>
                      <th className="px-3 py-2.5 text-right">3Y</th>
                      <th className="px-3 py-2.5 text-right">5Y</th>
                    </>
                  )}
                  {tableTab === 'valuation' && (
                    <>
                      <th className="px-3 py-2.5 text-right">Ent. Value</th>
                      <th className="px-3 py-2.5 text-right">P/E</th>
                      <th className="px-3 py-2.5 text-right">Fwd P/E</th>
                      <th className="px-3 py-2.5 text-right">P/S</th>
                      <th className="px-3 py-2.5 text-right">P/B</th>
                      <th className="px-3 py-2.5 text-right">P/FCF</th>
                    </>
                  )}
                  {tableTab === 'financials' && (
                    <>
                      <th className="px-3 py-2.5 text-right">Revenue</th>
                      <th className="px-3 py-2.5 text-right">Net Income</th>
                      <th className="px-3 py-2.5 text-right">FCF</th>
                      <th className="px-3 py-2.5 text-right">Oper Margin</th>
                      <th className="px-3 py-2.5 text-right">Net Margin</th>
                      <th className="px-3 py-2.5 text-right">ROE</th>
                    </>
                  )}
                  {tableTab === 'dividends' && (
                    <>
                      <th className="px-3 py-2.5 text-right">{tx('Цена', 'Price')}</th>
                      <th className="px-3 py-2.5 text-right">{tx('Годишен дивидент', 'Annual Dividend')}</th>
                      <th className="px-3 py-2.5 text-right">{tx('Доходност (Yield)', 'Yield')}</th>
                      <th className="px-3 py-2.5 text-right">Payout Ratio</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {stocks.map((s, idx) => {
                  const clickable = canOpenExplorer(s);
                  return (
                    <tr
                      key={s.symbol}
                      onClick={() => {
                        if (clickable) {
                          onSelectSymbol(s.symbol, { name: s.name, price: s.price, changePct: s.changePct, currency: s.currency, sector: s.sector });
                        }
                      }}
                      className={`${clickable ? 'hover:bg-indigo-500/8 cursor-pointer' : 'hover:bg-card-hover/40'} transition-colors`}
                      title={clickable ? tx('Отвори пълния анализ', 'Open full analysis') : `${s.name} (${s.symbol})`}
                    >
                      <td className="px-3 py-2.5 font-mono font-black whitespace-nowrap" style={{ color: LINE_COLORS[idx % LINE_COLORS.length] }}>
                        {s.symbol}
                      </td>
                      <td className="px-3 py-2.5">{renderAssetBadge(s.assetClass)}</td>
                      <td className="px-3 py-2.5 font-semibold text-ink max-w-[200px] truncate">{s.name}</td>

                      {tableTab === 'overview' && (
                        <>
                          <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">
                            {s.symbol.startsWith('^') && s.assetClass === 'Bond'
                              ? (s.price != null ? `${s.price.toFixed(2)}%` : '—')
                              : fmtPrice(s.price, s.currency)}
                          </td>
                          <td className={`px-3 py-2.5 text-right font-mono font-bold ${(s.changePct || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{fmtPct(s.changePct)}</td>
                          <td className={`px-3 py-2.5 text-right font-mono font-bold ${(s.rangeReturnPct || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{fmtPct(s.rangeReturnPct)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-rose-400">{s.maxDrawdownPct != null ? `${s.maxDrawdownPct.toFixed(2)}%` : '—'}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-emerald-400">{s.divYield != null ? fmtPct(s.divYield, false) : '—'}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtCompactMoney(s.marketCap, s.currency)}</td>
                        </>
                      )}

                      {tableTab === 'risk' && (
                        <>
                          <td className={`px-3 py-2.5 text-right font-mono font-bold ${(s.rangeReturnPct || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{fmtPct(s.rangeReturnPct)}</td>
                          <td className={`px-3 py-2.5 text-right font-mono font-bold ${(s.cagrPct || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{fmtPct(s.cagrPct)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-amber-300">{s.volatilityPct != null ? `${s.volatilityPct.toFixed(2)}%` : '—'}</td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold text-rose-400">{s.maxDrawdownPct != null ? `${s.maxDrawdownPct.toFixed(2)}%` : '—'}</td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtRatio(s.sharpeRatio)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-muted whitespace-nowrap">
                            {s.low52 != null && s.high52 != null ? `${fmtPrice(s.low52, s.currency)} – ${fmtPrice(s.high52, s.currency)}` : '—'}
                          </td>
                        </>
                      )}

                      {tableTab === 'performance' && (
                        <>
                          {[s.perf1W, s.perf1M, s.perf6M, s.perfYtd, s.perf1Y, s.perf3Y, s.perf5Y].map((v, i) => (
                            <td key={i} className={`px-3 py-2.5 text-right font-mono font-bold ${v == null ? 'text-ink-faint' : v >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {fmtPct(v)}
                            </td>
                          ))}
                        </>
                      )}

                      {tableTab === 'valuation' && (
                        <>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtCompactMoney(s.ev, s.currency)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink">{fmtRatio(s.pe)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtRatio(s.forwardPe)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtRatio(s.ps)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtRatio(s.pb)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtRatio(s.pfcf)}</td>
                        </>
                      )}

                      {tableTab === 'financials' && (
                        <>
                          <td className="px-3 py-2.5 text-right font-mono text-ink">{fmtCompactMoney(s.revenue, s.currency)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink">{fmtCompactMoney(s.netIncome, s.currency)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtCompactMoney(s.fcf, s.currency)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtPct(s.operMargin, false)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtPct(s.netMargin, false)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtPct(s.roe, false)}</td>
                        </>
                      )}

                      {tableTab === 'dividends' && (
                        <>
                          <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtPrice(s.price, s.currency)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink">{s.dividend != null ? fmtPrice(s.dividend, s.currency) : '—'}</td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-400">{s.divYield != null ? fmtPct(s.divYield, false) : '—'}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{s.payoutRatio != null ? fmtPct(s.payoutRatio, false) : '—'}</td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Return Comparison Bar Chart (1:1 Stocks Financials BarChart style) */}
      {perfBarData.length > 0 && (
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-black text-ink uppercase tracking-tight">{tx('Сравнение на доходността (YTD / 1Y / 5Y)', 'Performance Comparison (YTD / 1Y / 5Y)')}</h3>
          </div>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={perfBarData} margin={{ top: 24, right: 12, left: 6, bottom: 0 }}>
                <CartesianGrid strokeDasharray="2 3" stroke="rgba(148,163,184,0.14)" vertical={false} />
                <XAxis dataKey="symbol" stroke="var(--color-ink-faint)" fontSize={11} tickLine={false} />
                <YAxis stroke="var(--color-ink-faint)" fontSize={10} tickLine={false} tickFormatter={(v: number) => `${v}%`} width={50} />
                <Tooltip
                  cursor={{ fill: 'rgba(99, 102, 241, 0.08)' }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload || !payload.length) return null;
                    return (
                      <div className="bg-stone-950/95 border border-indigo-500/40 rounded-xl px-3 py-2 shadow-xl text-xs space-y-1">
                        <div className="font-mono font-black text-white border-b border-stone-800 pb-1">{label}</div>
                        {payload.map((entry: any) => {
                          const v = Number(entry.value);
                          return (
                            <div key={entry.dataKey} className="flex items-center justify-between gap-3">
                              <span className="inline-flex items-center gap-1.5 text-stone-300 font-bold">
                                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color }} />
                                {entry.dataKey}
                              </span>
                              <span className={`font-mono font-black ${v >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                {v > 0 ? '+' : ''}{v.toFixed(2)}%
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  }}
                />
                <Legend />
                <Bar dataKey="YTD" fill="#6366f1" radius={[5, 5, 0, 0]} maxBarSize={38}>
                  <LabelList
                    dataKey="YTD"
                    position="top"
                    fill="var(--color-ink-muted)"
                    fontSize={10}
                    fontWeight="bold"
                    formatter={(v: any) => `${Number(v) > 0 ? '+' : ''}${Number(v).toFixed(0)}%`}
                  />
                </Bar>
                <Bar dataKey="1Y" fill="#10b981" radius={[5, 5, 0, 0]} maxBarSize={38}>
                  <LabelList
                    dataKey="1Y"
                    position="top"
                    fill="var(--color-ink-muted)"
                    fontSize={10}
                    fontWeight="bold"
                    formatter={(v: any) => `${Number(v) > 0 ? '+' : ''}${Number(v).toFixed(0)}%`}
                  />
                </Bar>
                <Bar dataKey="5Y" fill="#f97316" radius={[5, 5, 0, 0]} maxBarSize={38}>
                  <LabelList
                    dataKey="5Y"
                    position="top"
                    fill="var(--color-ink-muted)"
                    fontSize={10}
                    fontWeight="bold"
                    formatter={(v: any) => `${Number(v) > 0 ? '+' : ''}${Number(v).toFixed(0)}%`}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
