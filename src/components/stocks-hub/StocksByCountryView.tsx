import React, { useState, useEffect } from 'react';
import { Globe, Search, ArrowLeft } from 'lucide-react';
import { fmtCompactMoney, fmtCompactNum, fmtPct } from './types';
import AllStocksView from './AllStocksView';

interface CountryRow {
  market: string;
  country: string;
  labelBg: string;
  currency: string;
  companies: number;
  marketCap: number;
  revenue: number;
  profits: number;
  employees: number;
  change1D: number | null;
}

interface Props {
  onSelectSymbol: (symbol: string, meta?: any) => void;
  onOpenScreener: () => void;
}

export default function StocksByCountryView({ onSelectSymbol, onOpenScreener }: Props) {
  const [rows, setRows] = useState<CountryRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<CountryRow | null>(null);

  useEffect(() => {
    fetch('/api/stocks-hub/countries')
      .then(r => r.json())
      .then(j => setRows(j.countries || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (selected) {
    return (
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => setSelected(null)}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-400 hover:text-indigo-300 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Назад към всички държави
        </button>
        <AllStocksView
          initialMarket={selected.market}
          headingOverride={`Най-големи компании: ${selected.labelBg}`}
          onSelectSymbol={onSelectSymbol}
          onOpenScreener={onOpenScreener}
        />
      </div>
    );
  }

  const q = search.trim().toLowerCase();
  const filtered = q ? rows.filter(r => r.country.toLowerCase().includes(q) || r.labelBg.toLowerCase().includes(q)) : rows;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-ink tracking-tight flex items-center gap-2">
            <Globe className="w-5 h-5 text-indigo-400" />
            <span>Акции по държави (By Country)</span>
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Водещите световни фондови пазари в реално време — кликни върху държава за най-големите ѝ компании.
          </p>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-ink-faint absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Търси държава..."
            className="pl-8 pr-3 py-1.5 rounded-lg border border-border bg-card text-xs text-ink outline-none focus:border-indigo-500 w-52"
          />
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-bg/70 border-b border-border text-[11px] uppercase text-ink-muted">
              <tr>
                <th className="px-3 py-2.5 text-left">#</th>
                <th className="px-3 py-2.5 text-left">Държава</th>
                <th className="px-3 py-2.5 text-left">Валута</th>
                <th className="px-3 py-2.5 text-right">Компании</th>
                <th className="px-3 py-2.5 text-right">Общ Market Cap (Top 300)</th>
                <th className="px-3 py-2.5 text-right">Приходи (TTM)</th>
                <th className="px-3 py-2.5 text-right">Печалба (TTM)</th>
                <th className="px-3 py-2.5 text-right">Служители</th>
                <th className="px-3 py-2.5 text-right">1D %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {loading ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i} className="animate-pulse"><td colSpan={9} className="px-3 py-3"><div className="h-4 bg-border/40 rounded" /></td></tr>
                ))
              ) : (
                filtered.map((r, idx) => (
                  <tr
                    key={r.market}
                    onClick={() => setSelected(r)}
                    className="hover:bg-indigo-500/8 cursor-pointer transition-colors"
                  >
                    <td className="px-3 py-2.5 font-mono text-ink-faint">{idx + 1}</td>
                    <td className="px-3 py-2.5 font-bold text-indigo-400">{r.labelBg}</td>
                    <td className="px-3 py-2.5 font-mono text-ink-muted">{r.currency}</td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{r.companies.toLocaleString('en-US')}</td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtCompactMoney(r.marketCap, r.currency)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtCompactMoney(r.revenue, r.currency)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtCompactMoney(r.profits, r.currency)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtCompactNum(r.employees)}</td>
                    <td className={`px-3 py-2.5 text-right font-mono font-bold ${(r.change1D || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {fmtPct(r.change1D)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
