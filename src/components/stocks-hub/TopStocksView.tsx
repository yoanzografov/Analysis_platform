import React, { useState, useEffect } from 'react';
import { Award, Download } from 'lucide-react';
import {
  HubStockRow,
  HUB_MARKETS,
  fmtCompactMoney,
  fmtPrice,
  fmtPct,
  fmtRatio,
  analystBadge,
  exportCsv,
} from './types';
import { useLanguage } from '../../contexts/LanguageContext';

interface Props {
  onSelectSymbol: (symbol: string, meta?: any) => void;
}

export default function TopStocksView({ onSelectSymbol }: Props) {
  const { tx } = useLanguage();
  const [market, setMarket] = useState('america');
  const [rows, setRows] = useState<HubStockRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/stocks-hub/top-stocks?market=${market}`)
      .then(r => r.json())
      .then(j => setRows(j.rows || []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, [market]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-ink tracking-tight flex items-center gap-2">
            <Award className="w-5 h-5 text-emerald-400" />
            <span>{tx('Топ 50 Strong Buy акции (Top Stocks)', 'Top 50 Strong Buy Stocks')}</span>
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            {tx(
              'Ликвидна класация (Market Cap > $5B) със силен консенсус от анализаторите, подредени по потенциал за ръст (Price Target Upside %).',
              'Liquid ranking (Market Cap > $5B) with strong analyst consensus, sorted by Price Target Upside %.'
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={market}
            onChange={e => setMarket(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-border bg-card text-xs font-bold text-ink cursor-pointer"
          >
            {HUB_MARKETS.map(m => <option key={m.value} value={m.value} className="bg-bg">{m.label}</option>)}
          </select>

          <button
            type="button"
            onClick={() => exportCsv(
              `rayves-top-50-${market}.csv`,
              ['Rank', 'Symbol', 'Company', 'Rating', 'Price', 'Price Target', 'Upside %', 'Market Cap', 'P/E'],
              rows.map((r, i) => [i + 1, r.symbol, r.name, analystBadge(r.recommend).label, r.price, r.priceTarget, r.ptUpsidePct, r.marketCap, r.pe])
            )}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-card-hover text-xs font-bold text-ink cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-bg/70 border-b border-border text-[11px] uppercase text-ink-muted">
              <tr>
                <th className="px-3 py-2.5 text-left">№</th>
                <th className="px-3 py-2.5 text-left">Symbol</th>
                <th className="px-3 py-2.5 text-left">Company</th>
                <th className="px-3 py-2.5 text-left">Rating</th>
                <th className="px-3 py-2.5 text-right">Price</th>
                <th className="px-3 py-2.5 text-right">Target Price</th>
                <th className="px-3 py-2.5 text-right">PT Upside</th>
                <th className="px-3 py-2.5 text-right">Market Cap</th>
                <th className="px-3 py-2.5 text-right">P/E</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {loading ? (
                Array.from({ length: 10 }).map((_, i) => (
                  <tr key={i} className="animate-pulse"><td colSpan={9} className="px-3 py-3"><div className="h-4 bg-border/40 rounded" /></td></tr>
                ))
              ) : rows.length === 0 ? (
                <tr><td colSpan={9} className="px-4 py-8 text-center text-ink-muted">{tx('Няма намерени акции с активен консенсус за този пазар.', 'No stocks with active analyst consensus found for this market.')}</td></tr>
              ) : (
                rows.map((r, idx) => {
                  const badge = analystBadge(r.recommend);
                  return (
                    <tr
                      key={`${r.tvSymbol}-${r.symbol}`}
                      onClick={() => onSelectSymbol(r.symbol, { name: r.name, price: r.price, changePct: r.changePct, currency: r.currency, sector: r.sector })}
                      className="hover:bg-indigo-500/8 cursor-pointer transition-colors"
                    >
                      <td className="px-3 py-2.5 font-mono font-black text-ink-faint">{idx + 1}</td>
                      <td className="px-3 py-2.5 font-mono font-black text-indigo-400">{r.symbol}</td>
                      <td className="px-3 py-2.5 font-semibold text-ink max-w-[220px] truncate">{r.name}</td>
                      <td className="px-3 py-2.5">
                        <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${badge.cls}`}>{badge.label}</span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtPrice(r.price, r.currency)}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtPrice(r.priceTarget, r.currency)}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-black text-emerald-400">{fmtPct(r.ptUpsidePct)}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtCompactMoney(r.marketCap, r.currency)}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtRatio(r.pe)}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
