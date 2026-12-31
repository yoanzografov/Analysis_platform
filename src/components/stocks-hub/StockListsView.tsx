import React, { useState, useEffect } from 'react';
import { ListFilter, ArrowLeft, Download, ChevronRight } from 'lucide-react';
import { HubStockRow, fmtCompactMoney, fmtPrice, fmtPct, fmtRatio, exportCsv } from './types';
import { useLanguage } from '../../contexts/LanguageContext';

interface ListMeta {
  id: string;
  title: string;
  titleBg: string;
  category: string;
  description: string;
  market: string;
}

interface Props {
  onSelectSymbol: (symbol: string, meta?: any) => void;
}

export default function StockListsView({ onSelectSymbol }: Props) {
  const { tx } = useLanguage();
  const [catalog, setCatalog] = useState<ListMeta[]>([]);
  const [activeList, setActiveList] = useState<(ListMeta & { rows: HubStockRow[]; totalCount: number }) | null>(null);
  const [loadingList, setLoadingList] = useState(false);

  useEffect(() => {
    fetch('/api/stocks-hub/list')
      .then(r => r.json())
      .then(j => setCatalog(j.lists || []))
      .catch(() => {});
  }, []);

  const openList = async (meta: ListMeta) => {
    setLoadingList(true);
    try {
      const res = await fetch(`/api/stocks-hub/list?id=${encodeURIComponent(meta.id)}`);
      const j = await res.json();
      setActiveList({ ...meta, rows: j.rows || [], totalCount: j.totalCount || 0 });
    } catch {
      setActiveList({ ...meta, rows: [], totalCount: 0 });
    } finally {
      setLoadingList(false);
    }
  };

  if (activeList) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <button
              type="button"
              onClick={() => setActiveList(null)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-400 hover:text-indigo-300 cursor-pointer mb-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> {tx('Всички списъци', 'All Lists')}
            </button>
            <h2 className="text-xl font-black text-ink tracking-tight">{tx(activeList.titleBg, activeList.title)}</h2>
            <p className="text-xs text-ink-muted mt-0.5">{activeList.description}</p>
          </div>
          <button
            type="button"
            onClick={() => exportCsv(
              `rayves-list-${activeList.id}.csv`,
              ['Symbol', 'Company', 'Market Cap', 'Price', '1D %', 'P/E', 'Div Yield %', 'Revenue', 'Net Income', '1Y %'],
              activeList.rows.map(r => [r.symbol, r.name, r.marketCap, r.price, r.changePct, r.pe, r.divYield, r.revenue, r.netIncome, r.perf1Y])
            )}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-card-hover text-xs font-bold text-ink cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
        </div>

        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-bg/70 border-b border-border text-[11px] uppercase text-ink-muted">
                <tr>
                  <th className="px-3 py-2.5 text-left">#</th>
                  <th className="px-3 py-2.5 text-left">Symbol</th>
                  <th className="px-3 py-2.5 text-left">Company</th>
                  <th className="px-3 py-2.5 text-right">Market Cap</th>
                  <th className="px-3 py-2.5 text-right">Price</th>
                  <th className="px-3 py-2.5 text-right">1D %</th>
                  <th className="px-3 py-2.5 text-right">P/E</th>
                  <th className="px-3 py-2.5 text-right">Div Yield</th>
                  <th className="px-3 py-2.5 text-right">Revenue</th>
                  <th className="px-3 py-2.5 text-right">Net Income</th>
                  <th className="px-3 py-2.5 text-right">1Y %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {activeList.rows.map((r, idx) => (
                  <tr
                    key={`${r.tvSymbol}-${r.symbol}`}
                    onClick={() => onSelectSymbol(r.symbol, { name: r.name, price: r.price, changePct: r.changePct, currency: r.currency, sector: r.sector })}
                    className="hover:bg-indigo-500/8 cursor-pointer transition-colors"
                  >
                    <td className="px-3 py-2.5 font-mono text-ink-faint">{idx + 1}</td>
                    <td className="px-3 py-2.5 font-mono font-black text-indigo-400">{r.symbol}</td>
                    <td className="px-3 py-2.5 font-semibold text-ink max-w-[220px] truncate">{r.name}</td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtCompactMoney(r.marketCap, r.currency)}</td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtPrice(r.price, r.currency)}</td>
                    <td className={`px-3 py-2.5 text-right font-mono font-bold ${(r.changePct || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{fmtPct(r.changePct)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtRatio(r.pe)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-emerald-400">{r.divYield != null ? fmtPct(r.divYield, false) : '—'}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtCompactMoney(r.revenue, r.currency)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtCompactMoney(r.netIncome, r.currency)}</td>
                    <td className={`px-3 py-2.5 text-right font-mono font-bold ${(r.perf1Y || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{fmtPct(r.perf1Y)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  const categories = Array.from(new Set(catalog.map(c => c.category)));

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-black text-ink tracking-tight flex items-center gap-2">
          <ListFilter className="w-5 h-5 text-indigo-400" />
          <span>{tx('Списъци с акции (Stock Lists)', 'Stock Lists')}</span>
        </h2>
        <p className="text-xs text-ink-muted mt-0.5">
          {tx(
            'Тематични, индексни, дивидентни и фундаментални класации с живи котировки.',
            'Thematic, index, dividend, and fundamental rankings with live quotes.'
          )}
        </p>
      </div>

      {loadingList && (
        <div className="text-xs text-indigo-400 font-bold animate-pulse">{tx('Зареждане на списъка на живо...', 'Loading live list...')}</div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {categories.map(cat => (
          <div key={cat} className="rounded-xl border border-border bg-card p-4 space-y-2.5">
            <h3 className="text-xs font-black uppercase tracking-wider text-indigo-400 border-b border-border/60 pb-2">
              {cat}
            </h3>
            <div className="space-y-1.5">
              {catalog.filter(c => c.category === cat).map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openList(item)}
                  className="w-full text-left p-2.5 rounded-lg border border-transparent hover:border-indigo-500/35 hover:bg-indigo-500/8 transition-all cursor-pointer flex items-center justify-between gap-2 group"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-ink group-hover:text-indigo-400 transition-colors">{tx(item.titleBg, item.title)}</div>
                    <div className="text-[11px] text-ink-faint truncate">{item.description}</div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-ink-faint group-hover:text-indigo-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
