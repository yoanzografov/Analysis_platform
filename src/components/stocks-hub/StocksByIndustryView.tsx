import React, { useState, useEffect } from 'react';
import { Layers, Search, ArrowLeft } from 'lucide-react';
import { HUB_MARKETS, fmtCompactMoney, fmtPct, fmtRatio } from './types';
import AllStocksView from './AllStocksView';
import { useLanguage } from '../../contexts/LanguageContext';

interface SectorIndustryRow {
  name: string;
  sector: string;
  stocks: number;
  marketCap: number;
  change1D: number | null;
  change1Y: number | null;
  pe: number | null;
  divYield: number | null;
  profitMargin: number | null;
}

interface Props {
  onSelectSymbol: (symbol: string, meta?: any) => void;
  onOpenScreener: () => void;
}

export default function StocksByIndustryView({ onSelectSymbol, onOpenScreener }: Props) {
  const { tx } = useLanguage();
  const [market, setMarket] = useState('america');
  const [tab, setTab] = useState<'overview' | 'sectors' | 'industries'>('sectors');
  const [search, setSearch] = useState('');
  const [sectors, setSectors] = useState<SectorIndustryRow[]>([]);
  const [industries, setIndustries] = useState<SectorIndustryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [drill, setDrill] = useState<{ sector?: string; industry?: string } | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/stocks-hub/industries?market=${market}`)
      .then(r => r.json())
      .then(j => {
        setSectors(j.sectors || []);
        setIndustries(j.industries || []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [market]);

  if (drill) {
    return (
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => setDrill(null)}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-400 hover:text-indigo-300 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> {tx('Назад към сектори и индустрии', 'Back to sectors & industries')}
        </button>
        <AllStocksView
          initialMarket={market}
          initialSector={drill.sector || ''}
          initialIndustry={drill.industry || ''}
          headingOverride={drill.industry ? `${tx('Индустрия:', 'Industry:')} ${drill.industry}` : `${tx('Сектор:', 'Sector:')} ${drill.sector}`}
          onSelectSymbol={onSelectSymbol}
          onOpenScreener={onOpenScreener}
        />
      </div>
    );
  }

  const q = search.trim().toLowerCase();
  const filteredIndustries = q
    ? industries.filter(i => i.name.toLowerCase().includes(q) || i.sector.toLowerCase().includes(q))
    : industries;

  const renderTable = (items: SectorIndustryRow[], isSector: boolean) => (
    <div className="rounded-xl border border-border bg-card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead className="bg-bg/70 border-b border-border text-[11px] uppercase text-ink-muted">
            <tr>
              <th className="px-3 py-2.5 text-left">{isSector ? tx('Сектор', 'Sector') : tx('Индустрия', 'Industry')}</th>
              {!isSector && <th className="px-3 py-2.5 text-left">{tx('Сектор', 'Sector')}</th>}
              <th className="px-3 py-2.5 text-right">{tx('Акции', 'Stocks')}</th>
              <th className="px-3 py-2.5 text-right">Market Cap</th>
              <th className="px-3 py-2.5 text-right">Med. P/E</th>
              <th className="px-3 py-2.5 text-right">Dividend Yield</th>
              <th className="px-3 py-2.5 text-right">Net Margin</th>
              <th className="px-3 py-2.5 text-right">1D %</th>
              <th className="px-3 py-2.5 text-right">1Y %</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {items.map(row => (
              <tr
                key={`${row.sector}-${row.name}`}
                onClick={() => setDrill(isSector ? { sector: row.name } : { industry: row.name })}
                className="hover:bg-indigo-500/8 cursor-pointer transition-colors"
              >
                <td className="px-3 py-2.5 font-bold text-indigo-400">{row.name}</td>
                {!isSector && <td className="px-3 py-2.5 text-ink-muted">{row.sector}</td>}
                <td className="px-3 py-2.5 text-right font-mono text-ink">{row.stocks}</td>
                <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtCompactMoney(row.marketCap)}</td>
                <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtRatio(row.pe)}</td>
                <td className="px-3 py-2.5 text-right font-mono text-emerald-400">{fmtPct(row.divYield, false)}</td>
                <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtPct(row.profitMargin, false)}</td>
                <td className={`px-3 py-2.5 text-right font-mono font-bold ${(row.change1D || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {fmtPct(row.change1D)}
                </td>
                <td className={`px-3 py-2.5 text-right font-mono font-bold ${(row.change1Y || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {fmtPct(row.change1Y)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-ink tracking-tight flex items-center gap-2">
            <Layers className="w-5 h-5 text-indigo-400" />
            <span>{tx('Сектори и индустрии (By Industry)', 'Sectors & Industries')}</span>
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            {tx(
              `${sectors.length} сектора и ${industries.length} индустрии в реално време — кликни за компаниите вътре.`,
              `${sectors.length} sectors and ${industries.length} industries in real time — click to view constituent stocks.`
            )}
          </p>
        </div>

        <select
          value={market}
          onChange={e => setMarket(e.target.value)}
          className="px-3 py-1.5 rounded-lg border border-border bg-card text-xs font-bold text-ink cursor-pointer"
        >
          {HUB_MARKETS.map(m => <option key={m.value} value={m.value} className="bg-bg">{m.label}</option>)}
        </select>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 bg-card/60 border border-border rounded-xl p-2.5">
        <div className="flex items-center gap-1">
          {([
            ['sectors', `${tx('Сектори', 'Sectors')} (${sectors.length})`],
            ['industries', `${tx('Всички индустрии', 'All Industries')} (${industries.length})`],
            ['overview', tx('Преглед по сектор', 'Overview by Sector')],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                tab === id ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink hover:bg-card-hover'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab !== 'sectors' && (
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-ink-faint absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={tx('Търси индустрия...', 'Search industry...')}
              className="pl-8 pr-3 py-1.5 rounded-lg border border-border bg-bg text-xs text-ink outline-none focus:border-indigo-500 w-52"
            />
          </div>
        )}
      </div>

      {loading ? (
        <div className="h-64 rounded-xl border border-border bg-card/50 animate-pulse" />
      ) : tab === 'sectors' ? (
        renderTable(sectors, true)
      ) : tab === 'industries' ? (
        renderTable(filteredIndustries, false)
      ) : (
        <div className="space-y-5">
          {sectors.map(sec => {
            const sub = filteredIndustries.filter(i => i.sector === sec.name);
            if (sub.length === 0) return null;
            return (
              <div key={sec.name} className="space-y-2">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setDrill({ sector: sec.name })}
                    className="text-sm font-black text-ink hover:text-indigo-400 cursor-pointer transition-colors"
                  >
                    {tx('Сектор:', 'Sector:')} {sec.name} ({sec.stocks} {tx('акции', 'stocks')} · {fmtCompactMoney(sec.marketCap)})
                  </button>
                  <span className={`text-xs font-mono font-bold ${(sec.change1Y || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    1Y: {fmtPct(sec.change1Y)}
                  </span>
                </div>
                {renderTable(sub, false)}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
