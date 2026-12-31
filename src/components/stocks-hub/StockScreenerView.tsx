import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  SlidersHorizontal,
  Plus,
  X,
  Download,
  ArrowUpDown,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
} from 'lucide-react';
import {
  HubStockRow,
  HUB_MARKETS,
  fmtCompactMoney,
  fmtCompactNum,
  fmtPrice,
  fmtPct,
  fmtRatio,
  analystBadge,
  exportCsv,
} from './types';
import { useLanguage } from '../../contexts/LanguageContext';

type ScreenerTab = 'general' | 'performance' | 'analysts' | 'dividends' | 'financials' | 'valuation';

interface ActiveFilter {
  id: string;
  field: string;
  op: 'gt' | 'lt' | 'between';
  value: number | [number, number];
}

const FILTER_CATALOG: Array<{ field: string; label: string; unit: string; defaultOp: 'gt' | 'lt'; defaultVal: number; scale?: number }> = [
  { field: 'marketCap', label: 'Market Cap ($B)', unit: 'B', defaultOp: 'gt', defaultVal: 10, scale: 1e9 },
  { field: 'price', label: 'Stock Price', unit: '$', defaultOp: 'gt', defaultVal: 10 },
  { field: 'pe', label: 'P/E Ratio (TTM)', unit: 'x', defaultOp: 'lt', defaultVal: 25 },
  { field: 'ps', label: 'P/S Ratio', unit: 'x', defaultOp: 'lt', defaultVal: 5 },
  { field: 'pb', label: 'P/B Ratio', unit: 'x', defaultOp: 'lt', defaultVal: 4 },
  { field: 'pfcf', label: 'P/FCF Ratio', unit: 'x', defaultOp: 'lt', defaultVal: 20 },
  { field: 'divYield', label: 'Dividend Yield (%)', unit: '%', defaultOp: 'gt', defaultVal: 2.5 },
  { field: 'payoutRatio', label: 'Payout Ratio (%)', unit: '%', defaultOp: 'lt', defaultVal: 70 },
  { field: 'roe', label: 'ROE (%)', unit: '%', defaultOp: 'gt', defaultVal: 15 },
  { field: 'netMargin', label: 'Net Margin (%)', unit: '%', defaultOp: 'gt', defaultVal: 12 },
  { field: 'operMargin', label: 'Operating Margin (%)', unit: '%', defaultOp: 'gt', defaultVal: 15 },
  { field: 'revGrowth', label: 'Revenue Growth YoY (%)', unit: '%', defaultOp: 'gt', defaultVal: 10 },
  { field: 'perf1Y', label: '1Y Return (%)', unit: '%', defaultOp: 'gt', defaultVal: 15 },
  { field: 'perfYtd', label: 'YTD Return (%)', unit: '%', defaultOp: 'gt', defaultVal: 10 },
  { field: 'ptUpsidePct', label: 'Analyst Upside (%)', unit: '%', defaultOp: 'gt', defaultVal: 15 },
  { field: 'volume', label: 'Volume (M)', unit: 'M', defaultOp: 'gt', defaultVal: 1, scale: 1e6 },
];

const SECTORS = [
  '',
  'Electronic Technology',
  'Technology Services',
  'Finance',
  'Health Technology',
  'Retail Trade',
  'Consumer Non-Durables',
  'Consumer Services',
  'Energy Minerals',
  'Producer Manufacturing',
  'Industrial Services',
  'Utilities',
  'Transportation',
  'Communications',
  'Non-Energy Minerals',
];

interface StockScreenerViewProps {
  onSelectSymbol: (symbol: string, meta?: { name?: string; price?: number | null; changePct?: number | null; currency?: string; sector?: string }) => void;
}

export default function StockScreenerView({ onSelectSymbol }: StockScreenerViewProps) {
  const { tx } = useLanguage();
  const [market, setMarket] = useState('america');

  const popularScreens = [
    { id: '', label: tx('Всички акции (Без пресет)', 'All Stocks (No Preset)') },
    { id: 'mega_cap', label: tx('🏆 Mega-Cap Лидери ($200B+)', '🏆 Mega-Cap Leaders ($200B+)') },
    { id: 'undervalued', label: tx('💎 Подценени Value (P/E 3–15, Margin > 5%)', '💎 Undervalued Value (P/E 3–15, Margin > 5%)') },
    { id: 'high_quality', label: tx('⭐ Високо качество (ROE > 20%, Margin > 15%)', '⭐ High Quality (ROE > 20%, Margin > 15%)') },
    { id: 'dividend_champions', label: tx('💰 Дивидентни шампиони (Yield 2.5–12%)', '💰 Dividend Champions (Yield 2.5–12%)') },
    { id: 'hyper_growth', label: tx('🚀 Висок растеж (Revenue > +20% YoY)', '🚀 High Growth (Revenue > +20% YoY)') },
    { id: 'strong_buy', label: tx('📈 Strong Buy Анализатори (Upside > 10%)', '📈 Strong Buy Analysts (Upside > 10%)') },
    { id: 'near_52w_high', label: tx('🔥 Моментум Лидери (1Y > +25%)', '🔥 Momentum Leaders (1Y > +25%)') },
  ];
  const [preset, setPreset] = useState('');
  const [sector, setSector] = useState('');
  const [filters, setFilters] = useState<ActiveFilter[]>([]);
  const [showFilters, setShowFilters] = useState(true);
  const [newFilterField, setNewFilterField] = useState('pe');
  const [tab, setTab] = useState<ScreenerTab>('general');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sortBy, setSortBy] = useState('marketCap');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [rows, setRows] = useState<HubStockRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const apiFilters = filters.map(f => {
        const meta = FILTER_CATALOG.find(c => c.field === f.field);
        const scale = meta?.scale || 1;
        return {
          field: f.field,
          op: f.op,
          value: Array.isArray(f.value) ? [f.value[0] * scale, f.value[1] * scale] : f.value * scale,
        };
      });
      const res = await fetch('/api/stocks-hub/screener', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          market,
          preset,
          sector,
          filters: apiFilters,
          search: debouncedSearch,
          sortBy,
          sortOrder,
          page,
          pageSize,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setRows(json.rows || []);
      setTotalCount(json.totalCount || 0);
    } catch (e: any) {
      setError(e?.message || tx('Грешка при скрийнера', 'Screener error'));
    } finally {
      setLoading(false);
    }
  }, [market, preset, sector, filters, debouncedSearch, sortBy, sortOrder, page, pageSize]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const addFilter = () => {
    const meta = FILTER_CATALOG.find(c => c.field === newFilterField);
    if (!meta) return;
    setFilters(prev => [
      ...prev,
      { id: `${meta.field}-${Date.now()}`, field: meta.field, op: meta.defaultOp, value: meta.defaultVal },
    ]);
    setPage(1);
  };

  const updateFilter = (id: string, patch: Partial<ActiveFilter>) => {
    setFilters(prev => prev.map(f => (f.id === id ? { ...f, ...patch } : f)));
    setPage(1);
  };

  const removeFilter = (id: string) => {
    setFilters(prev => prev.filter(f => f.id !== id));
    setPage(1);
  };

  const resetAll = () => {
    setPreset('');
    setSector('');
    setFilters([]);
    setSearchInput('');
    setSortBy('marketCap');
    setSortOrder('desc');
    setPage(1);
  };

  const toggleSort = (col: string) => {
    if (sortBy === col) setSortOrder(o => (o === 'desc' ? 'asc' : 'desc'));
    else { setSortBy(col); setSortOrder('desc'); }
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  const handleExport = () => {
    exportCsv(
      `rayves-screener-${market}.csv`,
      ['Symbol', 'Company', 'Market Cap', 'Price', '1D %', 'P/E', 'P/S', 'P/B', 'Div Yield %', 'ROE %', 'Net Margin %', 'Rev Growth %', '1Y %'],
      rows.map(r => [r.symbol, r.name, r.marketCap, r.price, r.changePct, r.pe, r.ps, r.pb, r.divYield, r.roe, r.netMargin, r.revGrowth, r.perf1Y])
    );
  };

  const SortTh = ({ col, label, align = 'right' }: { col: string; label: string; align?: 'left' | 'right' }) => (
    <th
      onClick={() => toggleSort(col)}
      className={`px-3 py-2.5 text-[11px] font-bold uppercase tracking-wider text-ink-muted cursor-pointer hover:text-ink select-none whitespace-nowrap ${
        align === 'left' ? 'text-left' : 'text-right'
      }`}
    >
      <span className={`inline-flex items-center gap-1 ${align === 'right' ? 'justify-end' : ''}`}>
        {label}
        <ArrowUpDown className={`w-3 h-3 ${sortBy === col ? 'text-indigo-400' : 'opacity-40'}`} />
      </span>
    </th>
  );

  return (
    <div className="space-y-4">
      {/* Header + Top Preset Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-ink tracking-tight flex items-center gap-2">
            <SlidersHorizontal className="w-5 h-5 text-indigo-400" />
            <span>Stock Screener</span>
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            {tx(
              `Филтрирай ${totalCount.toLocaleString('en-US')} акции в реално време по оценка, рентабилност, дивиденти и растеж.`,
              `Screen ${totalCount.toLocaleString('en-US')} live stocks by valuation, profitability, dividends, and growth.`
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={market}
            onChange={e => { setMarket(e.target.value); setPage(1); }}
            className="px-3 py-1.5 rounded-lg border border-border bg-card text-xs font-bold text-ink cursor-pointer"
          >
            {HUB_MARKETS.map(m => <option key={m.value} value={m.value} className="bg-bg">{m.label}</option>)}
          </select>

          <select
            value={preset}
            onChange={e => { setPreset(e.target.value); setPage(1); }}
            className="px-3 py-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 text-xs font-bold text-indigo-300 cursor-pointer"
          >
            {popularScreens.map(p => <option key={p.id} value={p.id} className="bg-bg text-ink">{p.label}</option>)}
          </select>

          <button
            type="button"
            onClick={() => setShowFilters(v => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-card-hover text-xs font-bold text-ink cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-400" />
            <span>{tx('Филтри', 'Filters')} ({filters.length + (sector ? 1 : 0) + (preset ? 1 : 0)})</span>
          </button>

          {(filters.length > 0 || sector || preset || searchInput) && (
            <button
              type="button"
              onClick={resetAll}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-300 text-xs font-bold cursor-pointer hover:bg-rose-500/20"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{tx('Изчисти', 'Reset')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Filter Builder Drawer */}
      {showFilters && (
        <div className="rounded-xl border border-border bg-card/80 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-ink-muted font-bold">{tx('Сектор:', 'Sector:')}</span>
              <select
                value={sector}
                onChange={e => { setSector(e.target.value); setPage(1); }}
                className="px-2.5 py-1.5 rounded-lg border border-border bg-bg text-xs font-semibold text-ink cursor-pointer"
              >
                <option value="">{tx('Всички сектори', 'All Sectors')}</option>
                {SECTORS.filter(Boolean).map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>

            <div className="h-5 w-px bg-border hidden sm:block" />

            <div className="flex items-center gap-1.5">
              <select
                value={newFilterField}
                onChange={e => setNewFilterField(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-border bg-bg text-xs font-semibold text-ink cursor-pointer"
              >
                {FILTER_CATALOG.map(c => (
                  <option key={c.field} value={c.field}>{c.label}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={addFilter}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{tx('Добави филтър', 'Add Filter')}</span>
              </button>
            </div>
          </div>

          {filters.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {filters.map(f => {
                const meta = FILTER_CATALOG.find(c => c.field === f.field);
                return (
                  <div key={f.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-indigo-500/35 bg-indigo-500/10 text-xs">
                    <span className="font-bold text-indigo-300">{meta?.label || f.field}</span>
                    <select
                      value={f.op}
                      onChange={e => updateFilter(f.id, { op: e.target.value as 'gt' | 'lt' })}
                      className="bg-bg border border-border rounded px-1.5 py-0.5 text-[11px] font-mono text-ink cursor-pointer"
                    >
                      <option value="gt">&gt;</option>
                      <option value="lt">&lt;</option>
                    </select>
                    <input
                      type="number"
                      step="any"
                      value={Array.isArray(f.value) ? f.value[0] : f.value}
                      onChange={e => updateFilter(f.id, { value: Number(e.target.value) })}
                      className="w-16 bg-bg border border-border rounded px-1.5 py-0.5 text-[11px] font-mono text-ink text-right"
                    />
                    <span className="text-[10px] text-ink-faint">{meta?.unit}</span>
                    <button
                      type="button"
                      onClick={() => removeFilter(f.id)}
                      className="text-ink-faint hover:text-rose-400 cursor-pointer ml-0.5"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[11px] text-ink-faint">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>{tx('Избери готова стратегия отгоре или добави собствени числови филтри (P/E, Market Cap, ROE, Dividend Yield и др.).', 'Choose a preset strategy above or add custom numeric filters (P/E, Market Cap, ROE, Dividend Yield, etc.).')}</span>
            </div>
          )}
        </div>
      )}

      {/* Results Toolbar & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-card/60 border border-border rounded-xl p-2.5">
        <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
          {([
            ['general', 'General'],
            ['valuation', 'Valuation'],
            ['financials', 'Financials'],
            ['performance', 'Performance'],
            ['dividends', 'Dividends'],
            ['analysts', 'Analysts'],
          ] as Array<[ScreenerTab, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                tab === id
                  ? 'bg-indigo-600 text-white'
                  : 'text-ink-muted hover:text-ink hover:bg-card-hover'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-ink-faint absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
              placeholder="Find..."
              className="pl-8 pr-3 py-1.5 rounded-lg border border-border bg-bg text-xs text-ink outline-none focus:border-indigo-500 w-44 sm:w-56"
            />
          </div>
          <button
            type="button"
            onClick={handleExport}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-bg hover:bg-card-hover text-xs font-bold text-ink-muted hover:text-ink cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Results Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-bg/70 border-b border-border">
              <tr>
                <SortTh col="name" label="Symbol" align="left" />
                <th className="px-3 py-2.5 text-left text-[11px] font-bold uppercase tracking-wider text-ink-muted">Company</th>
                <SortTh col="marketCap" label="Market Cap" />
                {tab === 'general' && (
                  <>
                    <SortTh col="price" label="Price" />
                    <SortTh col="changePct" label="1D %" />
                    <th className="px-3 py-2.5 text-left text-[11px] font-bold uppercase tracking-wider text-ink-muted">Industry</th>
                    <SortTh col="volume" label="Volume" />
                    <SortTh col="pe" label="P/E" />
                  </>
                )}
                {tab === 'valuation' && (
                  <>
                    <SortTh col="ev" label="Ent. Value" />
                    <SortTh col="pe" label="P/E" />
                    <SortTh col="ps" label="P/S" />
                    <SortTh col="pb" label="P/B" />
                    <SortTh col="pfcf" label="P/FCF" />
                  </>
                )}
                {tab === 'financials' && (
                  <>
                    <SortTh col="revenue" label="Revenue" />
                    <SortTh col="netIncome" label="Net Income" />
                    <SortTh col="fcf" label="FCF" />
                    <SortTh col="netMargin" label="Net Margin" />
                    <SortTh col="roe" label="ROE" />
                    <SortTh col="revGrowth" label="Rev YoY" />
                  </>
                )}
                {tab === 'performance' && (
                  <>
                    <SortTh col="price" label="Price" />
                    <SortTh col="changePct" label="1D" />
                    <SortTh col="perf1W" label="1W" />
                    <SortTh col="perf1M" label="1M" />
                    <SortTh col="perf6M" label="6M" />
                    <SortTh col="perfYtd" label="YTD" />
                    <SortTh col="perf1Y" label="1Y" />
                    <SortTh col="perf5Y" label="5Y" />
                  </>
                )}
                {tab === 'dividends' && (
                  <>
                    <SortTh col="price" label="Price" />
                    <SortTh col="dividend" label="Dividend" />
                    <SortTh col="divYield" label="Div Yield" />
                    <SortTh col="payoutRatio" label="Payout" />
                  </>
                )}
                {tab === 'analysts' && (
                  <>
                    <SortTh col="recommend" label="Rating" />
                    <SortTh col="price" label="Price" />
                    <th className="px-3 py-2.5 text-right text-[11px] font-bold uppercase tracking-wider text-ink-muted">Price Target</th>
                    <SortTh col="ptUpsidePct" label="PT Upside" />
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {loading && rows.length === 0 ? (
                Array.from({ length: 10 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td colSpan={10} className="px-3 py-3"><div className="h-4 bg-border/40 rounded w-full" /></td>
                  </tr>
                ))
              ) : error ? (
                <tr><td colSpan={10} className="px-4 py-8 text-center text-amber-400">{error}</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={10} className="px-4 py-8 text-center text-ink-muted">{tx('Няма акции, отговарящи на всички филтри. Опитай да разхлабиш критериите.', 'No stocks match all filters. Try relaxing your criteria.')}</td></tr>
              ) : (
                rows.map(r => {
                  const badge = analystBadge(r.recommend);
                  return (
                    <tr
                      key={`${r.tvSymbol}-${r.symbol}`}
                      onClick={() => onSelectSymbol(r.symbol, { name: r.name, price: r.price, changePct: r.changePct, currency: r.currency, sector: r.sector })}
                      className="hover:bg-indigo-500/8 transition-colors cursor-pointer"
                    >
                      <td className="px-3 py-2.5 font-mono font-black text-indigo-400 whitespace-nowrap">{r.symbol}</td>
                      <td className="px-3 py-2.5 font-semibold text-ink max-w-[220px] truncate" title={r.name}>{r.name}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtCompactMoney(r.marketCap, r.currency)}</td>

                      {tab === 'general' && (
                        <>
                          <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtPrice(r.price, r.currency)}</td>
                          <td className={`px-3 py-2.5 text-right font-mono font-bold ${(r.changePct || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {fmtPct(r.changePct)}
                          </td>
                          <td className="px-3 py-2.5 text-ink-muted max-w-[160px] truncate">{r.industry}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtCompactNum(r.volume)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtRatio(r.pe)}</td>
                        </>
                      )}

                      {tab === 'valuation' && (
                        <>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtCompactMoney(r.ev, r.currency)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink">{fmtRatio(r.pe)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtRatio(r.ps)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtRatio(r.pb)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtRatio(r.pfcf)}</td>
                        </>
                      )}

                      {tab === 'financials' && (
                        <>
                          <td className="px-3 py-2.5 text-right font-mono text-ink">{fmtCompactMoney(r.revenue, r.currency)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink">{fmtCompactMoney(r.netIncome, r.currency)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtCompactMoney(r.fcf, r.currency)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtPct(r.netMargin, false)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtPct(r.roe, false)}</td>
                          <td className={`px-3 py-2.5 text-right font-mono font-bold ${(r.revGrowth || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {fmtPct(r.revGrowth)}
                          </td>
                        </>
                      )}

                      {tab === 'performance' && (
                        <>
                          <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtPrice(r.price, r.currency)}</td>
                          {[r.changePct, r.perf1W, r.perf1M, r.perf6M, r.perfYtd, r.perf1Y, r.perf5Y].map((v, i) => (
                            <td key={i} className={`px-3 py-2.5 text-right font-mono font-bold ${v == null ? 'text-ink-faint' : v >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {fmtPct(v)}
                            </td>
                          ))}
                        </>
                      )}

                      {tab === 'dividends' && (
                        <>
                          <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtPrice(r.price, r.currency)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink">{r.dividend != null ? fmtPrice(r.dividend, r.currency) : '—'}</td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-400">{r.divYield != null ? fmtPct(r.divYield, false) : '—'}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{r.payoutRatio != null ? fmtPct(r.payoutRatio, false) : '—'}</td>
                        </>
                      )}

                      {tab === 'analysts' && (
                        <>
                          <td className="px-3 py-2.5 text-right">
                            <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${badge.cls}`}>{badge.label}</span>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtPrice(r.price, r.currency)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink">{fmtPrice(r.priceTarget, r.currency)}</td>
                          <td className={`px-3 py-2.5 text-right font-mono font-bold ${(r.ptUpsidePct || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {fmtPct(r.ptUpsidePct)}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-t border-border bg-bg/40 text-xs">
          <div className="flex items-center gap-2 text-ink-muted">
            <span>{tx('Общо:', 'Total:')} <strong className="text-ink">{totalCount.toLocaleString('en-US')}</strong> · {tx('Стр.', 'Page')} <strong className="text-ink">{page}/{totalPages}</strong></span>
            <select
              value={pageSize}
              onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }}
              className="px-2 py-1 rounded border border-border bg-card text-ink text-xs font-bold cursor-pointer"
            >
              {[25, 50, 100].map(n => <option key={n} value={n} className="bg-bg">{n} {tx('реда', 'rows')}</option>)}
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage(p => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-card hover:bg-card-hover text-ink disabled:opacity-40 cursor-pointer font-bold"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> {tx('Предишна', 'Previous')}
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-card hover:bg-card-hover text-ink disabled:opacity-40 cursor-pointer font-bold"
            >
              {tx('Следваща', 'Next')} <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
