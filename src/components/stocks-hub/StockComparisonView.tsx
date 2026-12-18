import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  Legend,
} from 'recharts';
import { Plus, X, ArrowLeftRight, TrendingUp, Download, Search, Shield } from 'lucide-react';
import { fmtCompactMoney, fmtPrice, fmtPct, fmtRatio, exportCsv } from './types';

const LINE_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#a855f7'];

type AssetClass = 'Stock' | 'ETF' | 'Commodity' | 'Crypto' | 'Bond' | 'Index';

const ASSET_CLASS_META: Record<AssetClass, { labelBg: string; cls: string }> = {
  Stock: { labelBg: 'Акция', cls: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30' },
  ETF: { labelBg: 'ETF', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  Commodity: { labelBg: 'Суровина', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  Crypto: { labelBg: 'Крипто', cls: 'bg-purple-500/15 text-purple-300 border-purple-500/30' },
  Bond: { labelBg: 'Облигация', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  Index: { labelBg: 'Индекс', cls: 'bg-slate-500/15 text-slate-300 border-slate-500/30' },
};

const QUICK_ADD_CATEGORIES: Array<{
  id: string;
  label: string;
  items: Array<{ symbol: string; label: string }>;
}> = [
  {
    id: 'stocks',
    label: 'Акции',
    items: [
      { symbol: 'NVDA', label: 'NVDA' },
      { symbol: 'AAPL', label: 'AAPL' },
      { symbol: 'MSFT', label: 'MSFT' },
      { symbol: 'GOOGL', label: 'GOOGL' },
      { symbol: 'AMZN', label: 'AMZN' },
      { symbol: 'BRK.B', label: 'BRK.B' },
      { symbol: 'ETR:SAP', label: 'SAP (DE)' },
      { symbol: 'ASML', label: 'ASML' },
    ],
  },
  {
    id: 'etfs',
    label: 'ETF',
    items: [
      { symbol: 'SPY', label: 'SPY (S&P 500)' },
      { symbol: 'QQQ', label: 'QQQ (Nasdaq)' },
      { symbol: 'VOO', label: 'VOO' },
      { symbol: 'SCHD', label: 'SCHD (Div)' },
      { symbol: 'SXR8.DE', label: 'SXR8.DE (EUR)' },
      { symbol: 'VWCE.DE', label: 'VWCE.DE (World)' },
      { symbol: 'IWDA.AS', label: 'IWDA.AS' },
    ],
  },
  {
    id: 'commodities',
    label: 'Суровини',
    items: [
      { symbol: 'GC=F', label: 'Злато (GC=F)' },
      { symbol: 'SI=F', label: 'Сребро (SI=F)' },
      { symbol: 'CL=F', label: 'Петрол WTI (CL=F)' },
      { symbol: 'BZ=F', label: 'Brent (BZ=F)' },
      { symbol: 'HG=F', label: 'Мед (HG=F)' },
      { symbol: 'NG=F', label: 'Природен газ (NG=F)' },
      { symbol: 'GLD', label: 'GLD (Gold ETF)' },
    ],
  },
  {
    id: 'crypto',
    label: 'Крипто',
    items: [
      { symbol: 'BTC-USD', label: 'Bitcoin (BTC)' },
      { symbol: 'ETH-USD', label: 'Ethereum (ETH)' },
      { symbol: 'SOL-USD', label: 'Solana (SOL)' },
      { symbol: 'BNB-USD', label: 'BNB' },
      { symbol: 'XRP-USD', label: 'XRP' },
      { symbol: 'ADA-USD', label: 'Cardano (ADA)' },
    ],
  },
  {
    id: 'bonds',
    label: 'Облигации',
    items: [
      { symbol: 'TLT', label: 'TLT (US 20Y+)' },
      { symbol: 'IEF', label: 'IEF (US 7-10Y)' },
      { symbol: 'SHY', label: 'SHY (US 1-3Y)' },
      { symbol: 'BND', label: 'BND (Total Bond)' },
      { symbol: 'AGG', label: 'AGG (US Agg)' },
      { symbol: 'HYG', label: 'HYG (High Yield)' },
      { symbol: 'LQD', label: 'LQD (Corp IG)' },
      { symbol: 'TIP', label: 'TIP (TIPS)' },
      { symbol: 'EUNA.DE', label: 'EUNA.DE (EUR Bond)' },
      { symbol: '^TNX', label: 'US 10Y Yield' },
    ],
  },
];

const POPULAR_COMPARISONS: Array<{ label: string; symbols: string[] }> = [
  { label: 'SPY vs Злато vs BTC vs Облигации (TLT)', symbols: ['SPY', 'GC=F', 'BTC-USD', 'TLT'] },
  { label: 'All-Weather: SPY vs GC=F vs TLT', symbols: ['SPY', 'GC=F', 'TLT'] },
  { label: 'NVDA vs SPY vs BTC-USD', symbols: ['NVDA', 'SPY', 'BTC-USD'] },
  { label: 'EU Портфолио: SXR8 vs VWCE vs EUNA', symbols: ['SXR8.DE', 'VWCE.DE', 'EUNA.DE'] },
  { label: 'Крипто vs Злато: BTC vs ETH vs GC=F', symbols: ['BTC-USD', 'ETH-USD', 'GC=F'] },
  { label: 'Облигации: TLT vs BND vs HYG vs SPY', symbols: ['TLT', 'BND', 'HYG', 'SPY'] },
  { label: 'Суровини: Злато vs Сребро vs Петрол', symbols: ['GC=F', 'SI=F', 'CL=F'] },
  { label: 'AAPL vs NVDA', symbols: ['AAPL', 'NVDA'] },
];

type ChartMode = 'return' | '10k' | 'price';
type CompareTab = 'overview' | 'risk' | 'performance' | 'valuation' | 'financials' | 'dividends';

interface SearchHit {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  exchange: string;
}

interface StockComparisonViewProps {
  onSelectSymbol: (symbol: string, meta?: { name?: string; price?: number | null; changePct?: number | null; currency?: string; sector?: string }) => void;
}

export default function StockComparisonView({ onSelectSymbol }: StockComparisonViewProps) {
  const [symbols, setSymbols] = useState<string[]>(['SPY', 'GC=F', 'BTC-USD', 'TLT']);
  const [tickerInput, setTickerInput] = useState('');
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeQuickCat, setActiveQuickCat] = useState<string>('commodities');
  const [range, setRange] = useState<'1m' | '3m' | '6m' | 'ytd' | '1y' | '3y' | '5y' | '10y'>('1y');
  const [chartMode, setChartMode] = useState<ChartMode>('return');
  const [tableTab, setTableTab] = useState<CompareTab>('overview');
  const [data, setData] = useState<{ stocks: any[]; chartSeries: any[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, []);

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
      setData({ stocks: [], chartSeries: [] });
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/stocks-hub/compare?symbols=${encodeURIComponent(symbols.join(','))}&range=${range}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setData({ stocks: json.stocks || [], chartSeries: json.chartSeries || [] });
      // Sync resolved aliases back into pills if user typed GOLD -> GC=F or BTC -> BTC-USD
      if (Array.isArray(json.symbols) && json.symbols.join(',') !== symbols.join(',')) {
        setSymbols(json.symbols);
      }
    } catch (e: any) {
      setError(e?.message || 'Грешка при сравнението');
    } finally {
      setLoading(false);
    }
  }, [symbols, range]);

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

  const stocks = data?.stocks || [];
  const chartSeries = data?.chartSeries || [];

  const perfBarData = stocks.map((s, idx) => ({
    symbol: s.symbol,
    YTD: s.perfYtd ?? 0,
    '1Y': s.perf1Y ?? 0,
    '5Y': s.perf5Y ?? 0,
    color: LINE_COLORS[idx % LINE_COLORS.length],
  }));

  const currentQuickCat = QUICK_ADD_CATEGORIES.find(c => c.id === activeQuickCat) || QUICK_ADD_CATEGORIES[0];

  const renderAssetBadge = (cls?: string) => {
    const key = (cls as AssetClass) || 'Stock';
    const meta = ASSET_CLASS_META[key] || ASSET_CLASS_META.Stock;
    return (
      <span className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${meta.cls}`}>
        {meta.labelBg}
      </span>
    );
  };

  const canOpenExplorer = (s: any) => s.assetClass === 'Stock' || s.assetClass === 'ETF' || (s.assetClass === 'Bond' && !String(s.symbol).startsWith('^')) || (s.assetClass === 'Commodity' && !String(s.symbol).endsWith('=F'));

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-ink tracking-tight flex items-center gap-2">
            <ArrowLeftRight className="w-5 h-5 text-indigo-400" />
            <span>
              Multi-Asset Comparison Tool{symbols.length > 0 ? `: ${symbols.join(' vs. ')}` : ''}
            </span>
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Сравни до 6 актива от всички класове едновременно — Акции, ETF, Суровини, Крипто и Облигации.
          </p>
        </div>

        {stocks.length > 0 && (
          <button
            type="button"
            onClick={() => exportCsv(
              `rayves-compare-${symbols.join('-')}.csv`,
              ['Symbol', 'Asset Class', 'Name', 'Price', '1D %', `${range.toUpperCase()} Return %`, 'CAGR %', 'Volatility %', 'Max Drawdown %', 'Div/Yield %', 'YTD %', '1Y %', '5Y %'],
              stocks.map(s => [s.symbol, s.assetClass, s.name, s.price, s.changePct, s.rangeReturnPct, s.cagrPct, s.volatilityPct, s.maxDrawdownPct, s.divYield, s.perfYtd, s.perf1Y, s.perf5Y])
            )}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-card-hover text-xs font-bold text-ink-muted hover:text-ink cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
        )}
      </div>

      {/* Ticker Pill Bar + Multi-Asset Search + Quick-Add Categories */}
      <div className="rounded-xl border border-border bg-card p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {symbols.map((sym, idx) => {
            const st = stocks.find(x => x.symbol === sym);
            const meta = st?.assetClass ? ASSET_CLASS_META[st.assetClass as AssetClass] : null;
            return (
              <span
                key={sym}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono font-black"
                style={{
                  borderColor: `${LINE_COLORS[idx % LINE_COLORS.length]}66`,
                  backgroundColor: `${LINE_COLORS[idx % LINE_COLORS.length]}1a`,
                  color: LINE_COLORS[idx % LINE_COLORS.length],
                }}
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: LINE_COLORS[idx % LINE_COLORS.length] }} />
                <span>{sym}</span>
                {meta && <span className="text-[9px] opacity-80 font-sans uppercase">({meta.labelBg})</span>}
                <button
                  type="button"
                  onClick={() => removeSymbol(sym)}
                  className="hover:opacity-75 cursor-pointer"
                  aria-label={`Премахни ${sym}`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            );
          })}

          {symbols.length < 6 && (
            <div ref={searchWrapRef} className="relative">
              <form
                onSubmit={e => {
                  e.preventDefault();
                  addSymbol(tickerInput);
                }}
                className="inline-flex items-center gap-1.5"
              >
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-ink-faint absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={tickerInput}
                    onFocus={() => setSearchOpen(true)}
                    onChange={e => {
                      setTickerInput(e.target.value);
                      setSearchOpen(true);
                    }}
                    placeholder="Търси: NVDA, SPY, Злато, BTC, TLT..."
                    className="pl-8 pr-3 py-1 rounded-lg border border-border bg-bg text-xs text-ink outline-none focus:border-indigo-500 w-64 sm:w-72"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Добави
                </button>
              </form>

              {searchOpen && searchHits.length > 0 && (
                <div className="absolute left-0 top-full mt-1.5 z-50 w-80 sm:w-96 max-h-72 overflow-y-auto rounded-xl border border-border bg-bg shadow-2xl divide-y divide-border/40">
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
                          {already ? 'Добавен' : '+ Добави'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 5-Asset-Class Quick Add Picker */}
        <div className="pt-2 border-t border-border/50 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-ink-faint mr-1">Бързо добавяне:</span>
            {QUICK_ADD_CATEGORIES.map(cat => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveQuickCat(cat.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                  activeQuickCat === cat.id
                    ? 'bg-indigo-600 text-white'
                    : 'bg-bg border border-border text-ink-muted hover:text-ink'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {currentQuickCat.items.map(it => {
              const active = symbols.includes(it.symbol);
              return (
                <button
                  key={it.symbol}
                  type="button"
                  disabled={!active && symbols.length >= 6}
                  onClick={() => (active ? removeSymbol(it.symbol) : addSymbol(it.symbol))}
                  className={`px-2.5 py-1 rounded-md border text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-40 ${
                    active
                      ? 'border-indigo-500 bg-indigo-500/20 text-indigo-300'
                      : 'border-border bg-bg hover:border-indigo-500/40 text-ink-muted hover:text-ink'
                  }`}
                >
                  {active ? '✓ ' : '+ '}{it.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Popular Cross-Asset Presets */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border/50">
          <span className="text-[10px] font-bold uppercase tracking-wider text-ink-faint mr-1">Готови сравнения:</span>
          {POPULAR_COMPARISONS.map(preset => (
            <button
              key={preset.label}
              type="button"
              onClick={() => setSymbols(preset.symbols)}
              className="px-2 py-0.5 rounded-md border border-border bg-bg hover:border-indigo-500/50 hover:text-indigo-400 text-[11px] font-bold text-ink-muted transition-colors cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive Chart Card */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 bg-bg p-1 rounded-lg border border-border">
            {([
              ['return', 'Total Return (%)'],
              ['10k', 'Growth of $10K'],
              ['price', 'Price'],
            ] as Array<[ChartMode, string]>).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => setChartMode(m)}
                className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer transition-colors ${
                  chartMode === m ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {(['1m', '3m', '6m', 'ytd', '1y', '3y', '5y', '10y'] as const).map(r => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-bold uppercase cursor-pointer transition-colors ${
                  range === r
                    ? 'bg-indigo-600 text-white'
                    : 'bg-bg border border-border text-ink-muted hover:text-ink'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <div className="h-[350px] w-full">
          {loading ? (
            <div className="h-full flex items-center justify-center text-xs text-ink-muted animate-pulse">
              Зареждане на реални исторически данни за всички активи...
            </div>
          ) : error ? (
            <div className="h-full flex items-center justify-center text-xs text-amber-400">{error}</div>
          ) : chartSeries.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-ink-muted">
              Добави поне един актив за графика.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartSeries} margin={{ top: 10, right: 16, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" />
                <XAxis dataKey="date" tick={{ fill: '#94a3b8', fontSize: 11 }} minTickGap={40} />
                <YAxis
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  tickFormatter={(v: number) =>
                    chartMode === 'return'
                      ? `${v > 0 ? '+' : ''}${v}%`
                      : chartMode === '10k'
                        ? `$${(v / 1000).toFixed(1)}k`
                        : `${v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v}`
                  }
                  width={64}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                  formatter={(value: any, name: string) => {
                    const sym = name.split('_')[0];
                    const v = Number(value);
                    if (chartMode === 'return') return [`${v > 0 ? '+' : ''}${v.toFixed(2)}%`, sym];
                    if (chartMode === '10k') return [`$${v.toLocaleString('en-US', { maximumFractionDigits: 0 })}`, sym];
                    return [v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), sym];
                  }}
                />
                <Legend formatter={(val: string) => val.split('_')[0]} />
                {symbols.map((sym, idx) => (
                  <Line
                    key={sym}
                    type="monotone"
                    dataKey={`${sym}_${chartMode}`}
                    name={`${sym}_${chartMode}`}
                    stroke={LINE_COLORS[idx % LINE_COLORS.length]}
                    strokeWidth={2.2}
                    dot={false}
                    connectNulls
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Comparison Table */}
      {stocks.length > 0 && (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-border bg-bg/50">
            <h3 className="text-sm font-black text-ink uppercase tracking-tight flex items-center gap-2">
              <Shield className="w-4 h-4 text-indigo-400" />
              <span>Сравнителна таблица</span>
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
                  <th className="px-3 py-2.5 text-left">Актив</th>
                  <th className="px-3 py-2.5 text-left">Клас</th>
                  <th className="px-3 py-2.5 text-left">Име</th>
                  {tableTab === 'overview' && (
                    <>
                      <th className="px-3 py-2.5 text-right">Цена</th>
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
                      <th className="px-3 py-2.5 text-right">CAGR (Год.)</th>
                      <th className="px-3 py-2.5 text-right">Волатилност (Год.)</th>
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
                      <th className="px-3 py-2.5 text-right">Цена</th>
                      <th className="px-3 py-2.5 text-right">Годишен дивидент</th>
                      <th className="px-3 py-2.5 text-right">Доходност (Yield)</th>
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
                      title={clickable ? 'Отвори пълния анализ' : `${s.name} (${s.symbol})`}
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

      {/* Return Comparison Bar Chart */}
      {perfBarData.length > 0 && (
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-black text-ink uppercase tracking-tight">Сравнение на доходността (YTD / 1Y / 5Y)</h3>
          </div>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={perfBarData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" />
                <XAxis dataKey="symbol" tick={{ fill: '#94a3b8', fontSize: 11, fontWeight: 700 }} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={(v: number) => `${v}%`} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: 10, fontSize: 12 }}
                  formatter={(v: any) => [`${Number(v) > 0 ? '+' : ''}${Number(v).toFixed(2)}%`]}
                />
                <Legend />
                <Bar dataKey="YTD" fill="#6366f1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="1Y" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="5Y" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
