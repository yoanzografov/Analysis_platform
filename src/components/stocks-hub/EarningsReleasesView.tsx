import React, { useState, useEffect, useCallback } from 'react';
import { FileText, Search, ExternalLink, BarChart2 } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';

interface ReleaseItem {
  symbol: string;
  companyName: string;
  form: string;
  filingDate: string;
  reportDate: string;
  description: string;
  secUrl: string;
}

interface Props {
  onSelectSymbol: (symbol: string, meta?: any) => void;
}

export default function EarningsReleasesView({ onSelectSymbol }: Props) {
  const { tx } = useLanguage();
  const [symbolInput, setSymbolInput] = useState('');
  const [activeSymbol, setActiveSymbol] = useState('');
  const [formFilter, setFormFilter] = useState<'all' | '8-K' | '10-Q' | '10-K'>('all');
  const [releases, setReleases] = useState<ReleaseItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadReleases = useCallback(async (sym: string) => {
    setLoading(true);
    try {
      const url = sym ? `/api/stocks-hub/earnings-releases?symbol=${encodeURIComponent(sym)}` : '/api/stocks-hub/earnings-releases';
      const res = await fetch(url);
      const j = await res.json();
      setReleases(j.releases || []);
    } catch {
      setReleases([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReleases(activeSymbol);
  }, [activeSymbol, loadReleases]);

  const filtered = releases.filter(r => formFilter === 'all' || r.form.includes(formFilter));

  const groupedByDate = filtered.reduce<Record<string, ReleaseItem[]>>((acc, item) => {
    const d = item.filingDate || tx('Други', 'Other');
    if (!acc[d]) acc[d] = [];
    acc[d].push(item);
    return acc;
  }, {});
  const dates = Object.keys(groupedByDate).sort().reverse();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-ink tracking-tight flex items-center gap-2">
            <FileText className="w-5 h-5 text-indigo-400" />
            <span>{tx('Официални отчети (SEC Earnings Releases)', 'SEC Earnings Releases')}</span>
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            {tx(
              'Директен поток от официалните тримесечни прессъобщения (8-K Item 2.02), 10-Q и 10-K отчети в SEC EDGAR.',
              'Live stream of official quarterly earnings releases (8-K Item 2.02), 10-Q, and 10-K filings from SEC EDGAR.'
            )}
          </p>
        </div>

        <form
          onSubmit={e => {
            e.preventDefault();
            setActiveSymbol(symbolInput.trim().toUpperCase());
          }}
          className="flex items-center gap-2"
        >
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-ink-faint absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={symbolInput}
              onChange={e => setSymbolInput(e.target.value)}
              placeholder={tx('Тикер (напр. NVDA, AAPL)...', 'Ticker (e.g. NVDA, AAPL)...')}
              className="pl-8 pr-3 py-1.5 rounded-lg border border-border bg-card text-xs text-ink font-mono uppercase outline-none focus:border-indigo-500 w-52"
            />
          </div>
          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
          >
            {tx('Търси', 'Search')}
          </button>
          {activeSymbol && (
            <button
              type="button"
              onClick={() => { setSymbolInput(''); setActiveSymbol(''); }}
              className="px-2.5 py-1.5 rounded-lg border border-border bg-card text-xs font-bold text-ink-muted hover:text-ink cursor-pointer"
            >
              {tx('Топ компании', 'Top Companies')}
            </button>
          )}
        </form>
      </div>

      {/* Form Filter Pills */}
      <div className="flex items-center gap-1.5">
        {([
          ['all', tx('Всички документи', 'All Filings')],
          ['8-K', '8-K Earnings Releases'],
          ['10-Q', tx('10-Q Тримесечни', '10-Q Quarterly')],
          ['10-K', tx('10-K Годишни', '10-K Annual')],
        ] as const).map(([f, label]) => (
          <button
            key={f}
            type="button"
            onClick={() => setFormFilter(f)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              formFilter === f ? 'bg-indigo-600 text-white' : 'border border-border bg-card text-ink-muted hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Feed */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-20 rounded-xl border border-border bg-card/50 animate-pulse" />
          ))}
        </div>
      ) : dates.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-xs text-ink-muted">
          {tx(
            `Няма намерени SEC отчети${activeSymbol ? ` за ${activeSymbol}` : ''}. (SEC EDGAR покрива компании, листнати в САЩ.)`,
            `No SEC filings found${activeSymbol ? ` for ${activeSymbol}` : ''}. (SEC EDGAR covers US-listed companies.)`
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {dates.map(date => (
            <div key={date} className="space-y-2">
              <div className="text-xs font-black uppercase tracking-wider text-ink-muted px-1">{date}</div>
              <div className="space-y-2">
                {groupedByDate[date].map((rel, idx) => (
                  <div
                    key={`${rel.symbol}-${rel.filingDate}-${rel.form}-${idx}`}
                    className="rounded-xl border border-border bg-card p-3.5 hover:border-indigo-500/40 transition-colors flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectSymbol(rel.symbol, { name: rel.companyName })}
                          className="font-mono font-black text-sm text-indigo-400 hover:underline cursor-pointer"
                        >
                          {rel.symbol}
                        </button>
                        <span className="font-bold text-xs text-ink truncate">{rel.companyName}</span>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          rel.form.includes('8-K')
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : rel.form === '10-K'
                              ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                              : 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'
                        }`}>
                          {rel.form}
                        </span>
                      </div>
                      <p className="text-xs text-ink-muted">
                        {rel.description} · {tx('Период към:', 'Period Ending:')} <span className="font-mono text-ink">{rel.reportDate}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSelectSymbol(rel.symbol, { name: rel.companyName })}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-bg hover:bg-card-hover text-xs font-bold text-ink cursor-pointer"
                      >
                        <BarChart2 className="w-3.5 h-3.5 text-indigo-400" />
                        <span>Financials</span>
                      </button>
                      <a
                        href={rel.secUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
                      >
                        <span>{tx('Отвори SEC', 'Open SEC')}</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
