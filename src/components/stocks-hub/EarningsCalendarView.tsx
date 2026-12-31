import React, { useState, useEffect, useMemo } from 'react';
import { Calendar, Search, Download } from 'lucide-react';
import { HUB_MARKETS, fmtCompactMoney, fmtPrice, fmtPct, exportCsv } from './types';
import { useLanguage } from '../../contexts/LanguageContext';

interface EarningsItem {
  symbol: string;
  name: string;
  exchange: string;
  currency: string;
  marketCap: number | null;
  price: number | null;
  changePct: number | null;
  date: string;
  timestamp: number;
  timeOfDay: string;
  epsForecast: number | null;
  revForecast: number | null;
  sector: string;
}

interface Props {
  onSelectSymbol: (symbol: string, meta?: any) => void;
}

export default function EarningsCalendarView({ onSelectSymbol }: Props) {
  const { locale, tx } = useLanguage();
  const [market, setMarket] = useState('america');
  const [viewMode, setViewMode] = useState<'daily' | 'weekly'>('daily');
  const [minMcap, setMinMcap] = useState(500e6);
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<EarningsItem[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/stocks-hub/earnings-calendar?market=${market}&minMcap=${minMcap}`)
      .then(r => r.json())
      .then(j => {
        const list: EarningsItem[] = j.items || [];
        setItems(list);
        const dates = Array.from(new Set(list.map(i => i.date))).sort();
        const todayIso = new Date().toISOString().slice(0, 10);
        const firstUpcoming = dates.find(d => d >= todayIso) || dates[0] || '';
        setSelectedDate(firstUpcoming);
      })
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, [market, minMcap]);

  const filteredAll = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(i => i.symbol.toLowerCase().includes(q) || i.name.toLowerCase().includes(q));
  }, [items, search]);

  const dateBuckets = useMemo(() => {
    const m = new Map<string, EarningsItem[]>();
    for (const it of filteredAll) {
      if (!m.has(it.date)) m.set(it.date, []);
      m.get(it.date)!.push(it);
    }
    return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [filteredAll]);

  const dailyRows = useMemo(() => {
    if (!selectedDate) return filteredAll.slice(0, 100);
    return filteredAll.filter(i => i.date === selectedDate);
  }, [filteredAll, selectedDate]);

  const fmtDayLabel = (iso: string) => {
    const d = new Date(`${iso}T12:00:00Z`);
    return d.toLocaleDateString(locale, { weekday: 'short', day: '2-digit', month: 'short' });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-ink tracking-tight flex items-center gap-2">
            <Calendar className="w-5 h-5 text-indigo-400" />
            <span>{tx('Календар на отчетите (Earnings Calendar)', 'Earnings Calendar')}</span>
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            {tx(
              'Предстоящи финансови отчети за следващите 3 седмици с прогнози за EPS и Revenue.',
              'Upcoming earnings reports for the next 3 weeks with EPS and Revenue forecasts.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={market}
            onChange={e => setMarket(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-border bg-card text-xs font-bold text-ink cursor-pointer"
          >
            {HUB_MARKETS.map(m => <option key={m.value} value={m.value} className="bg-bg">{m.label}</option>)}
          </select>

          <select
            value={minMcap}
            onChange={e => setMinMcap(Number(e.target.value))}
            className="px-3 py-1.5 rounded-lg border border-border bg-card text-xs font-bold text-ink cursor-pointer"
          >
            <option value={100e6} className="bg-bg">MCap &gt; $100M</option>
            <option value={500e6} className="bg-bg">MCap &gt; $500M</option>
            <option value={2e9} className="bg-bg">MCap &gt; $2B</option>
            <option value={10e9} className="bg-bg">MCap &gt; $10B</option>
          </select>

          <div className="flex items-center p-0.5 rounded-lg border border-border bg-card">
            <button
              type="button"
              onClick={() => setViewMode('daily')}
              className={`px-3 py-1 rounded-md text-xs font-bold cursor-pointer ${viewMode === 'daily' ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink'}`}
            >
              Daily
            </button>
            <button
              type="button"
              onClick={() => setViewMode('weekly')}
              className={`px-3 py-1 rounded-md text-xs font-bold cursor-pointer ${viewMode === 'weekly' ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink'}`}
            >
              Weekly
            </button>
          </div>
        </div>
      </div>

      {/* Search + Export */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-ink-faint absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={tx('Потърси компания или тикер...', 'Search company or ticker...')}
            className="pl-8 pr-3 py-1.5 rounded-lg border border-border bg-card text-xs text-ink outline-none focus:border-indigo-500 w-64"
          />
        </div>

        <button
          type="button"
          onClick={() => exportCsv(
            `rayves-earnings-${market}.csv`,
            ['Date', 'Symbol', 'Company', 'Market Cap', 'EPS Forecast', 'Revenue Forecast', 'Price'],
            filteredAll.map(i => [i.date, i.symbol, i.name, i.marketCap, i.epsForecast, i.revForecast, i.price])
          )}
          disabled={filteredAll.length === 0}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-card-hover text-xs font-bold text-ink cursor-pointer disabled:opacity-40"
        >
          <Download className="w-3.5 h-3.5" /> CSV
        </button>
      </div>

      {loading ? (
        <div className="h-64 rounded-xl border border-border bg-card/50 animate-pulse" />
      ) : dateBuckets.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-xs text-ink-muted">
          {tx('Няма намерени предстоящи отчети за избраните филтри.', 'No upcoming earnings reports found for the selected filters.')}
        </div>
      ) : viewMode === 'daily' ? (
        <div className="space-y-3">
          {/* Date Strip */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
            <button
              type="button"
              onClick={() => setSelectedDate('')}
              className={`px-3 py-2 rounded-xl border text-left shrink-0 cursor-pointer transition-colors ${
                selectedDate === ''
                  ? 'border-indigo-500 bg-indigo-600 text-white'
                  : 'border-border bg-card hover:bg-card-hover text-ink'
              }`}
            >
              <div className="text-[11px] font-black">{tx('Всички дати', 'All Dates')}</div>
              <div className={`text-[10px] ${selectedDate === '' ? 'text-indigo-100' : 'text-ink-faint'}`}>{filteredAll.length} {tx('отчета', 'reports')}</div>
            </button>
            {dateBuckets.map(([d, arr]) => (
              <button
                key={d}
                type="button"
                onClick={() => setSelectedDate(d)}
                className={`px-3 py-2 rounded-xl border text-left shrink-0 cursor-pointer transition-colors ${
                  selectedDate === d
                    ? 'border-indigo-500 bg-indigo-600 text-white'
                    : 'border-border bg-card hover:bg-card-hover text-ink'
                }`}
              >
                <div className="text-[11px] font-black capitalize">{fmtDayLabel(d)}</div>
                <div className={`text-[10px] ${selectedDate === d ? 'text-indigo-100' : 'text-ink-faint'}`}>{arr.length} {tx('отчета', 'reports')}</div>
              </button>
            ))}
          </div>

          {/* Daily Table */}
          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-bg/70 border-b border-border text-[11px] uppercase text-ink-muted">
                  <tr>
                    <th className="px-3 py-2.5 text-left">{tx('Дата', 'Date')}</th>
                    <th className="px-3 py-2.5 text-left">Symbol</th>
                    <th className="px-3 py-2.5 text-left">Company</th>
                    <th className="px-3 py-2.5 text-right">Market Cap</th>
                    <th className="px-3 py-2.5 text-right">Price</th>
                    <th className="px-3 py-2.5 text-right">1D %</th>
                    <th className="px-3 py-2.5 text-right">EPS Forecast</th>
                    <th className="px-3 py-2.5 text-right">Revenue Forecast</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {dailyRows.map(r => (
                    <tr
                      key={`${r.date}-${r.symbol}`}
                      onClick={() => onSelectSymbol(r.symbol, { name: r.name, price: r.price, changePct: r.changePct, currency: r.currency, sector: r.sector })}
                      className="hover:bg-indigo-500/8 cursor-pointer transition-colors"
                    >
                      <td className="px-3 py-2.5 font-mono text-ink-muted whitespace-nowrap">{r.date}</td>
                      <td className="px-3 py-2.5 font-mono font-black text-indigo-400">{r.symbol}</td>
                      <td className="px-3 py-2.5 font-semibold text-ink max-w-[220px] truncate">{r.name}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtCompactMoney(r.marketCap, r.currency)}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtPrice(r.price, r.currency)}</td>
                      <td className={`px-3 py-2.5 text-right font-mono font-bold ${(r.changePct || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{fmtPct(r.changePct)}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-ink">{r.epsForecast != null ? fmtPrice(r.epsForecast, r.currency) : '—'}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtCompactMoney(r.revForecast, r.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* Weekly Cards Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
          {dateBuckets.slice(0, 10).map(([d, arr]) => (
            <div key={d} className="rounded-xl border border-border bg-card p-3 space-y-2">
              <div className="flex items-center justify-between border-b border-border/60 pb-2">
                <span className="text-xs font-black text-ink capitalize">{fmtDayLabel(d)}</span>
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300">{arr.length}</span>
              </div>
              <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {arr.slice(0, 18).map(it => (
                  <button
                    key={it.symbol}
                    type="button"
                    onClick={() => onSelectSymbol(it.symbol, { name: it.name, price: it.price, changePct: it.changePct, currency: it.currency })}
                    className="w-full text-left p-1.5 rounded-lg hover:bg-indigo-500/10 transition-colors cursor-pointer flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-mono font-black text-indigo-400">{it.symbol}</div>
                      <div className="text-[10px] text-ink-faint truncate">{it.name}</div>
                    </div>
                    <div className="text-[10px] font-mono text-ink-muted shrink-0">{fmtCompactMoney(it.marketCap, it.currency)}</div>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
