import React, { useState, useEffect } from 'react';
import { Activity, Search, ExternalLink, Download } from 'lucide-react';
import { exportCsv } from './types';
import { useLanguage } from '../../contexts/LanguageContext';

interface CorpAction {
  date: string;
  symbol: string;
  companyName: string;
  type: 'Split' | 'Dividend' | 'SEC 8-K';
  description: string;
  url?: string;
}

interface Props {
  onSelectSymbol: (symbol: string, meta?: any) => void;
}

export default function CorporateActionsView({ onSelectSymbol }: Props) {
  const { tx } = useLanguage();
  const [typeFilter, setTypeFilter] = useState<'all' | 'split' | 'dividend' | 'sec'>('all');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [actions, setActions] = useState<CorpAction[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/stocks-hub/corporate-actions?type=${typeFilter}`)
      .then(r => r.json())
      .then(j => setActions(j.actions || []))
      .catch(() => setActions([]))
      .finally(() => setLoading(false));
  }, [typeFilter]);

  const years = Array.from(new Set(actions.map(a => a.date.slice(0, 4)).filter(Boolean))).sort().reverse();
  const q = search.trim().toLowerCase();
  const filtered = actions.filter(a => {
    if (yearFilter !== 'all' && !a.date.startsWith(yearFilter)) return false;
    if (q && !a.symbol.toLowerCase().includes(q) && !a.companyName.toLowerCase().includes(q) && !a.description.toLowerCase().includes(q)) return false;
    return true;
  });

  const typeBadge = (t: CorpAction['type']) => {
    if (t === 'Split') return 'bg-purple-500/15 text-purple-300 border border-purple-500/30';
    if (t === 'Dividend') return 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30';
    return 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30';
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-ink tracking-tight flex items-center gap-2">
            <Activity className="w-5 h-5 text-indigo-400" />
            <span>{tx('Корпоративни събития (Corporate Actions)', 'Corporate Actions')}</span>
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            {tx(
              'Реални сплитове на акции, дивидентни Ex-Dividend Dates и официални SEC 8-K събития.',
              'Live stock Splits, Ex-Dividend Dates, and official SEC 8-K corporate filings.'
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => exportCsv(
            `rayves-corporate-actions.csv`,
            ['Date', 'Symbol', 'Company', 'Type', 'Action'],
            filtered.map(a => [a.date, a.symbol, a.companyName, a.type, a.description])
          )}
          disabled={filtered.length === 0}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-card-hover text-xs font-bold text-ink cursor-pointer disabled:opacity-40"
        >
          <Download className="w-3.5 h-3.5" /> CSV
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-card/60 border border-border rounded-xl p-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {([
            ['all', tx('Всички', 'All')],
            ['split', 'Splits'],
            ['dividend', 'Dividends'],
            ['sec', 'SEC 8-K'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTypeFilter(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                typeFilter === id ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink hover:bg-card-hover'
              }`}
            >
              {label}
            </button>
          ))}

          <div className="h-5 w-px bg-border mx-1" />

          <select
            value={yearFilter}
            onChange={e => setYearFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-border bg-bg text-xs font-bold text-ink cursor-pointer"
          >
            <option value="all">{tx('Всички години', 'All Years')}</option>
            {years.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-ink-faint absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={tx('Търси тикер или събитие...', 'Search ticker or event...')}
            className="pl-8 pr-3 py-1.5 rounded-lg border border-border bg-bg text-xs text-ink outline-none focus:border-indigo-500 w-56"
          />
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-bg/70 border-b border-border text-[11px] uppercase text-ink-muted">
              <tr>
                <th className="px-3 py-2.5 text-left">{tx('Дата', 'Date')}</th>
                <th className="px-3 py-2.5 text-left">Symbol</th>
                <th className="px-3 py-2.5 text-left">{tx('Тип', 'Type')}</th>
                <th className="px-3 py-2.5 text-left">{tx('Описание', 'Description')}</th>
                <th className="px-3 py-2.5 text-right">{tx('Документ', 'Filing')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {loading ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i} className="animate-pulse"><td colSpan={5} className="px-3 py-3"><div className="h-4 bg-border/40 rounded" /></td></tr>
                ))
              ) : filtered.length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-ink-muted">{tx('Няма корпоративни събития по тези критерии.', 'No corporate actions match your criteria.')}</td></tr>
              ) : (
                filtered.map((a, idx) => (
                  <tr key={`${a.date}-${a.symbol}-${idx}`} className="hover:bg-indigo-500/8 transition-colors">
                    <td className="px-3 py-2.5 font-mono text-ink-muted whitespace-nowrap">{a.date}</td>
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => onSelectSymbol(a.symbol, { name: a.companyName })}
                        className="font-mono font-black text-indigo-400 hover:underline cursor-pointer"
                      >
                        {a.symbol}
                      </button>
                      <span className="ml-2 text-ink-muted">{a.companyName}</span>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${typeBadge(a.type)}`}>{a.type}</span>
                    </td>
                    <td className="px-3 py-2.5 text-ink">{a.description}</td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      {a.url ? (
                        <a
                          href={a.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-indigo-400 hover:text-indigo-300 font-bold"
                        >
                          SEC <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className="text-ink-faint">—</span>
                      )}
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
