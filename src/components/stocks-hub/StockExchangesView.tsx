import React, { useState, useEffect } from 'react';
import { Building2, Search, ArrowLeft } from 'lucide-react';
import AllStocksView from './AllStocksView';
import { useLanguage } from '../../contexts/LanguageContext';

interface ExchangeRow {
  code: string;
  name: string;
  country: string;
  currency: string;
  market: string;
  tvExchange: string;
  stocks: number;
}

interface Props {
  onSelectSymbol: (symbol: string, meta?: any) => void;
  onOpenScreener: () => void;
}

export default function StockExchangesView({ onSelectSymbol, onOpenScreener }: Props) {
  const { tx } = useLanguage();
  const [rows, setRows] = useState<ExchangeRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<ExchangeRow | null>(null);

  useEffect(() => {
    fetch('/api/stocks-hub/exchanges')
      .then(r => r.json())
      .then(j => setRows(j.exchanges || []))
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
          <ArrowLeft className="w-3.5 h-3.5" /> {tx('Назад към всички борси', 'Back to all exchanges')}
        </button>
        <AllStocksView
          initialMarket={selected.market}
          initialExchange={selected.tvExchange}
          headingOverride={`${selected.name} (${selected.code})`}
          onSelectSymbol={onSelectSymbol}
          onOpenScreener={onOpenScreener}
        />
      </div>
    );
  }

  const q = search.trim().toLowerCase();
  const filtered = q
    ? rows.filter(r => r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q) || r.country.toLowerCase().includes(q))
    : rows;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-ink tracking-tight flex items-center gap-2">
            <Building2 className="w-5 h-5 text-indigo-400" />
            <span>{tx('Световни борси (Stock Exchanges)', 'Stock Exchanges')}</span>
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            {tx(
              'Кликни върху борса, за да разгледаш листнатите на нея компании в реално време.',
              'Click an exchange to browse its listed companies in real time.'
            )}
          </p>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-ink-faint absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={tx('Търси борса или код...', 'Search exchange or code...')}
            className="pl-8 pr-3 py-1.5 rounded-lg border border-border bg-card text-xs text-ink outline-none focus:border-indigo-500 w-56"
          />
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-bg/70 border-b border-border text-[11px] uppercase text-ink-muted">
              <tr>
                <th className="px-3 py-2.5 text-left">{tx('Борса', 'Exchange')}</th>
                <th className="px-3 py-2.5 text-left">{tx('Държава', 'Country')}</th>
                <th className="px-3 py-2.5 text-left">{tx('Код', 'Code')}</th>
                <th className="px-3 py-2.5 text-left">{tx('Валута', 'Currency')}</th>
                <th className="px-3 py-2.5 text-right">{tx('Активни акции', 'Listed Stocks')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {loading ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i} className="animate-pulse"><td colSpan={5} className="px-3 py-3"><div className="h-4 bg-border/40 rounded" /></td></tr>
                ))
              ) : (
                filtered.map(r => (
                  <tr
                    key={`${r.market}-${r.code}`}
                    onClick={() => setSelected(r)}
                    className="hover:bg-indigo-500/8 cursor-pointer transition-colors"
                  >
                    <td className="px-3 py-2.5 font-bold text-indigo-400">{r.name}</td>
                    <td className="px-3 py-2.5 text-ink">{r.country}</td>
                    <td className="px-3 py-2.5 font-mono font-bold text-ink-muted">{r.code}</td>
                    <td className="px-3 py-2.5 font-mono text-ink-muted">{r.currency}</td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{r.stocks.toLocaleString('en-US')}</td>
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
