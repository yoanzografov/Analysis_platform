import React, { useState, useEffect, useCallback } from 'react';
import { Search, Download, ArrowUpDown, ChevronLeft, ChevronRight, SlidersHorizontal, RefreshCw } from 'lucide-react';
import {
  HubStockRow,
  HUB_MARKETS,
  fmtCompactMoney,
  fmtCompactNum,
  fmtPrice,
  fmtPct,
  fmtRatio,
  exportCsv,
} from './types';
import { useLanguage } from '../../contexts/LanguageContext';

type ViewTab = 'overview' | 'performance' | 'dividends' | 'price' | 'profile';

interface AllStocksViewProps {
  onSelectSymbol: (symbol: string, meta?: { name?: string; price?: number | null; changePct?: number | null; currency?: string; sector?: string }) => void;
  onOpenScreener: () => void;
  initialMarket?: string;
  initialExchange?: string;
  initialSector?: string;
  initialIndustry?: string;
  headingOverride?: string;
}

export default function AllStocksView({
  onSelectSymbol,
  onOpenScreener,
  initialMarket = 'america',
  initialExchange = '',
  initialSector = '',
  initialIndustry = '',
  headingOverride,
}: AllStocksViewProps) {
  const { tx } = useLanguage();
  const [market, setMarket] = useState(initialMarket);
  const [exchange, setExchange] = useState(initialExchange);
  const [sector, setSector] = useState(initialSector);
  const [industry, setIndustry] = useState(initialIndustry);
  const [viewTab, setViewTab] = useState<ViewTab>('overview');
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
    setMarket(initialMarket);
    setExchange(initialExchange);
    setSector(initialSector);
    setIndustry(initialIndustry);
    setPage(1);
  }, [initialMarket, initialExchange, initialSector, initialIndustry]);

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
      const res = await fetch('/api/stocks-hub/screener', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          market,
          exchange,
          sector,
          industry,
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
      setError(e?.message || tx('Грешка при зареждане на акциите', 'Error loading stocks'));
    } finally {
      setLoading(false);
    }
  }, [market, exchange, sector, industry, debouncedSearch, sortBy, sortOrder, page, pageSize]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortOrder(o => (o === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortOrder('desc');
    }
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  const handleExport = () => {
    exportCsv(
      `rayves-stocks-${market}-p${page}.csv`,
      ['Symbol', 'Company Name', 'Exchange', 'Industry', 'Price', 'Change %', 'Market Cap', 'P/E', 'Div Yield %', '1Y Return %'],
      rows.map(r => [r.symbol, r.name, r.exchange, r.industry, r.price, r.changePct, r.marketCap, r.pe, r.divYield, r.perf1Y])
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
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-ink tracking-tight">
            {headingOverride || tx('Всички акции (All Stock Symbols)', 'All Stock Symbols')}
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            {totalCount.toLocaleString('en-US')} {tx('активни акции на живо', 'live active stocks')}
            {exchange ? ` · ${tx('Борса:', 'Exchange:')} ${exchange}` : ''}
            {sector ? ` · ${tx('Сектор:', 'Sector:')} ${sector}` : ''}
            {industry ? ` · ${tx('Индустрия:', 'Industry:')} ${industry}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={market}
            onChange={e => {
              setMarket(e.target.value);
              setExchange('');
              setPage(1);
            }}
            className="px-3 py-1.5 rounded-lg border border-border bg-card text-xs font-bold text-ink outline-none focus:border-indigo-500 cursor-pointer"
          >
            {HUB_MARKETS.map(m => (
              <option key={m.value} value={m.value} className="bg-bg text-ink">{m.label}</option>
            ))}
          </select>

          <button
            type="button"
            onClick={onOpenScreener}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Screener →</span>
          </button>

          <button
            type="button"
            onClick={handleExport}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-card-hover text-xs font-bold text-ink-muted hover:text-ink transition-colors cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* View Tabs & Quick Find */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-card/60 border border-border rounded-xl p-2.5">
        <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
          {([
            ['overview', 'Overview'],
            ['performance', 'Performance'],
            ['dividends', 'Dividends'],
            ['price', 'Price'],
            ['profile', 'Profile'],
          ] as Array<[ViewTab, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setViewTab(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                viewTab === id
                  ? 'bg-indigo-600 text-white shadow-xs'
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
              placeholder={tx('Търси тикер или компания...', 'Search ticker or company...')}
              className="pl-8 pr-3 py-1.5 rounded-lg border border-border bg-bg text-xs text-ink placeholder:text-ink-faint outline-none focus:border-indigo-500 w-52 sm:w-64"
            />
          </div>
          <button
            type="button"
            onClick={loadData}
            className="p-1.5 rounded-lg border border-border bg-bg text-ink-muted hover:text-ink cursor-pointer"
            title={tx('Опресни', 'Refresh')}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-indigo-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-bg/70 border-b border-border">
              <tr>
                <SortTh col="name" label="Symbol" align="left" />
                <th className="px-3 py-2.5 text-left text-[11px] font-bold uppercase tracking-wider text-ink-muted">Company</th>
                {viewTab === 'overview' && (
                  <>
                    <th className="px-3 py-2.5 text-left text-[11px] font-bold uppercase tracking-wider text-ink-muted">Industry</th>
                    <SortTh col="marketCap" label="Market Cap" />
                    <SortTh col="price" label="Price" />
                    <SortTh col="changePct" label="1D %" />
                    <SortTh col="pe" label="P/E" />
                    <SortTh col="revenue" label="Revenue" />
                  </>
                )}
                {viewTab === 'performance' && (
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
                {viewTab === 'dividends' && (
                  <>
                    <SortTh col="price" label="Price" />
                    <SortTh col="dividend" label="Annual Div" />
                    <SortTh col="divYield" label="Div Yield" />
                    <SortTh col="payoutRatio" label="Payout Ratio" />
                    <SortTh col="marketCap" label="Market Cap" />
                  </>
                )}
                {viewTab === 'price' && (
                  <>
                    <SortTh col="price" label="Price" />
                    <SortTh col="changePct" label="% Change" />
                    <SortTh col="volume" label="Volume" />
                    <th className="px-3 py-2.5 text-right text-[11px] font-bold uppercase tracking-wider text-ink-muted">52W Low</th>
                    <th className="px-3 py-2.5 text-right text-[11px] font-bold uppercase tracking-wider text-ink-muted">52W High</th>
                    <SortTh col="marketCap" label="Market Cap" />
                  </>
                )}
                {viewTab === 'profile' && (
                  <>
                    <th className="px-3 py-2.5 text-left text-[11px] font-bold uppercase tracking-wider text-ink-muted">Exchange</th>
                    <th className="px-3 py-2.5 text-left text-[11px] font-bold uppercase tracking-wider text-ink-muted">Sector</th>
                    <th className="px-3 py-2.5 text-left text-[11px] font-bold uppercase tracking-wider text-ink-muted">Industry</th>
                    <th className="px-3 py-2.5 text-left text-[11px] font-bold uppercase tracking-wider text-ink-muted">Country</th>
                    <SortTh col="employees" label="Employees" />
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {loading && rows.length === 0 ? (
                Array.from({ length: 10 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td colSpan={9} className="px-3 py-3">
                      <div className="h-4 bg-border/40 rounded w-full" />
                    </td>
                  </tr>
                ))
              ) : error ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-amber-400 font-medium">{error}</td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-ink-muted">{tx('Няма намерени акции по тези критерии.', 'No stocks found matching your criteria.')}</td>
                </tr>
              ) : (
                rows.map(r => (
                  <tr
                    key={`${r.tvSymbol}-${r.symbol}`}
                    onClick={() => onSelectSymbol(r.symbol, { name: r.name, price: r.price, changePct: r.changePct, currency: r.currency, sector: r.sector })}
                    className="hover:bg-indigo-500/8 transition-colors cursor-pointer"
                  >
                    <td className="px-3 py-2.5 font-mono font-black text-indigo-400 whitespace-nowrap">{r.symbol}</td>
                    <td className="px-3 py-2.5 font-semibold text-ink max-w-[240px] truncate" title={r.name}>{r.name}</td>
                    {viewTab === 'overview' && (
                      <>
                        <td className="px-3 py-2.5 text-ink-muted max-w-[180px] truncate">{r.industry}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtCompactMoney(r.marketCap, r.currency)}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtPrice(r.price, r.currency)}</td>
                        <td className={`px-3 py-2.5 text-right font-mono font-bold ${(r.changePct || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {fmtPct(r.changePct)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtRatio(r.pe)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtCompactMoney(r.revenue, r.currency)}</td>
                      </>
                    )}
                    {viewTab === 'performance' && (
                      <>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtPrice(r.price, r.currency)}</td>
                        {[r.changePct, r.perf1W, r.perf1M, r.perf6M, r.perfYtd, r.perf1Y, r.perf5Y].map((v, i) => (
                          <td key={i} className={`px-3 py-2.5 text-right font-mono font-bold ${v == null ? 'text-ink-faint' : v >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {fmtPct(v)}
                          </td>
                        ))}
                      </>
                    )}
                    {viewTab === 'dividends' && (
                      <>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtPrice(r.price, r.currency)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-ink">{r.dividend != null ? fmtPrice(r.dividend, r.currency) : '—'}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-400">{r.divYield != null ? fmtPct(r.divYield, false) : '—'}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{r.payoutRatio != null ? fmtPct(r.payoutRatio, false) : '—'}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-ink">{fmtCompactMoney(r.marketCap, r.currency)}</td>
                      </>
                    )}
                    {viewTab === 'price' && (
                      <>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtPrice(r.price, r.currency)}</td>
                        <td className={`px-3 py-2.5 text-right font-mono font-bold ${(r.changePct || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {fmtPct(r.changePct)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtCompactNum(r.volume)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtPrice(r.low52, r.currency)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtPrice(r.high52, r.currency)}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtCompactMoney(r.marketCap, r.currency)}</td>
                      </>
                    )}
                    {viewTab === 'profile' && (
                      <>
                        <td className="px-3 py-2.5 font-mono text-ink-muted">{r.exchange}</td>
                        <td className="px-3 py-2.5 text-ink-muted">{r.sector}</td>
                        <td className="px-3 py-2.5 text-ink-muted max-w-[180px] truncate">{r.industry}</td>
                        <td className="px-3 py-2.5 text-ink-muted">{r.country}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtCompactNum(r.employees)}</td>
                      </>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-t border-border bg-bg/40 text-xs">
          <div className="flex items-center gap-2 text-ink-muted">
            <span>{tx('Страница', 'Page')} <strong className="text-ink">{page}</strong> {tx('от', 'of')} <strong className="text-ink">{totalPages}</strong></span>
            <select
              value={pageSize}
              onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }}
              className="px-2 py-1 rounded border border-border bg-card text-ink text-xs font-bold cursor-pointer"
            >
              {[25, 50, 100, 200].map(n => <option key={n} value={n} className="bg-bg">{n} {tx('реда', 'rows')}</option>)}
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
