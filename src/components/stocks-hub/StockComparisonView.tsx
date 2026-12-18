import React, { useState, useEffect, useCallback } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  Legend,
} from 'recharts';
import { Plus, X, ArrowLeftRight, TrendingUp, Download } from 'lucide-react';
import { fmtCompactMoney, fmtPrice, fmtPct, fmtRatio, exportCsv } from './types';

const LINE_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#a855f7'];

const POPULAR_COMPARISONS = [
  ['AAPL', 'NVDA'],
  ['MSFT', 'GOOGL'],
  ['NVDA', 'AMD', 'AVGO'],
  ['KO', 'PEP'],
  ['V', 'MA'],
  ['ASML', 'TSM'],
  ['ETR:SAP', 'MSFT'],
  ['AMZN', 'WMT'],
];

type ChartMode = 'return' | '10k' | 'price';
type CompareTab = 'overview' | 'valuation' | 'financials' | 'dividends' | 'performance';

interface StockComparisonViewProps {
  onSelectSymbol: (symbol: string, meta?: { name?: string; price?: number | null; changePct?: number | null; currency?: string; sector?: string }) => void;
}

export default function StockComparisonView({ onSelectSymbol }: StockComparisonViewProps) {
  const [symbols, setSymbols] = useState<string[]>(['AAPL', 'NVDA']);
  const [tickerInput, setTickerInput] = useState('');
  const [range, setRange] = useState<'1m' | '3m' | '6m' | 'ytd' | '1y' | '3y' | '5y' | '10y'>('1y');
  const [chartMode, setChartMode] = useState<ChartMode>('return');
  const [tableTab, setTableTab] = useState<CompareTab>('overview');
  const [data, setData] = useState<{ stocks: any[]; chartSeries: any[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadComparison = useCallback(async () => {
    if (symbols.length === 0) {
      setData({ stocks: [], chartSeries: [] });
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/stocks-hub/compare?symbols=${encodeURIComponent(symbols.join(','))}&range=${range}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setData({ stocks: json.stocks || [], chartSeries: json.chartSeries || [] });
    } catch (e: any) {
      setError(e?.message || 'Грешка при сравнението');
    } finally {
      setLoading(false);
    }
  }, [symbols, range]);

  useEffect(() => {
    loadComparison();
  }, [loadComparison]);

  const addSymbol = (raw: string) => {
    const clean = raw.trim().toUpperCase();
    if (!clean || symbols.includes(clean) || symbols.length >= 6) return;
    setSymbols(prev => [...prev, clean]);
    setTickerInput('');
  };

  const removeSymbol = (sym: string) => {
    setSymbols(prev => prev.filter(s => s !== sym));
  };

  const stocks = data?.stocks || [];
  const chartSeries = data?.chartSeries || [];

  const perfBarData = stocks.map((s, idx) => ({
    symbol: s.symbol,
    YTD: s.perfYtd ?? 0,
    '1Y': s.perf1Y ?? 0,
    '5Y': s.perf5Y ?? 0,
    color: LINE_COLORS[idx % LINE_COLORS.length],
  }));

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-ink tracking-tight flex items-center gap-2">
            <ArrowLeftRight className="w-5 h-5 text-indigo-400" />
            <span>
              Comparison Tool{symbols.length > 0 ? `: ${symbols.join(' vs. ')}` : ''}
            </span>
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Сравни до 6 акции едновременно — реална доходност, оценка, маржове и дивиденти.
          </p>
        </div>

        {stocks.length > 0 && (
          <button
            type="button"
            onClick={() => exportCsv(
              `rayves-compare-${symbols.join('-')}.csv`,
              ['Symbol', 'Name', 'Price', 'Market Cap', 'P/E', 'P/S', 'P/B', 'Revenue', 'Net Income', 'FCF', 'Net Margin %', 'ROE %', 'Div Yield %', '1Y %', '5Y %'],
              stocks.map(s => [s.symbol, s.name, s.price, s.marketCap, s.pe, s.ps, s.pb, s.revenue, s.netIncome, s.fcf, s.netMargin, s.roe, s.divYield, s.perf1Y, s.perf5Y])
            )}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-card-hover text-xs font-bold text-ink-muted hover:text-ink cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
        )}
      </div>

      {/* Ticker Pill Bar + Add Input */}
      <div className="rounded-xl border border-border bg-card p-3 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {symbols.map((sym, idx) => (
            <span
              key={sym}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono font-black"
              style={{
                borderColor: `${LINE_COLORS[idx % LINE_COLORS.length]}66`,
                backgroundColor: `${LINE_COLORS[idx % LINE_COLORS.length]}1a`,
                color: LINE_COLORS[idx % LINE_COLORS.length],
              }}
            >
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: LINE_COLORS[idx % LINE_COLORS.length] }} />
              <span>{sym}</span>
              <button
                type="button"
                onClick={() => removeSymbol(sym)}
                className="hover:opacity-75 cursor-pointer"
                aria-label={`Премахни ${sym}`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </span>
          ))}

          {symbols.length < 6 && (
            <form
              onSubmit={e => {
                e.preventDefault();
                addSymbol(tickerInput);
              }}
              className="inline-flex items-center gap-1.5"
            >
              <input
                type="text"
                value={tickerInput}
                onChange={e => setTickerInput(e.target.value)}
                placeholder="Добави тикер (напр. MSFT, ETR:SAP)..."
                className="px-3 py-1 rounded-lg border border-border bg-bg text-xs text-ink font-mono uppercase outline-none focus:border-indigo-500 w-56"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Добави
              </button>
            </form>
          )}
        </div>

        {/* Popular Comparisons */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border/50">
          <span className="text-[10px] font-bold uppercase tracking-wider text-ink-faint mr-1">Популярни:</span>
          {POPULAR_COMPARISONS.map(pair => (
            <button
              key={pair.join('-')}
              type="button"
              onClick={() => setSymbols(pair)}
              className="px-2 py-0.5 rounded-md border border-border bg-bg hover:border-indigo-500/50 hover:text-indigo-400 text-[11px] font-mono font-bold text-ink-muted transition-colors cursor-pointer"
            >
              {pair.join(' vs ')}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive Chart Card */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 bg-bg p-1 rounded-lg border border-border">
            {([
              ['return', 'Total Return (%)'],
              ['10k', 'Growth of $10K'],
              ['price', 'Stock Price'],
            ] as Array<[ChartMode, string]>).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => setChartMode(m)}
                className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer transition-colors ${
                  chartMode === m ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            {(['1m', '3m', '6m', 'ytd', '1y', '3y', '5y', '10y'] as const).map(r => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-bold uppercase cursor-pointer transition-colors ${
                  range === r
                    ? 'bg-indigo-600 text-white'
                    : 'bg-bg border border-border text-ink-muted hover:text-ink'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <div className="h-[340px] w-full">
          {loading ? (
            <div className="h-full flex items-center justify-center text-xs text-ink-muted animate-pulse">
              Зареждане на реални исторически данни...
            </div>
          ) : error ? (
            <div className="h-full flex items-center justify-center text-xs text-amber-400">{error}</div>
          ) : chartSeries.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-ink-muted">
              Добави поне една акция за графика.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartSeries} margin={{ top: 10, right: 16, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" />
                <XAxis
                  dataKey="date"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  minTickGap={40}
                />
                <YAxis
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  tickFormatter={(v: number) =>
                    chartMode === 'return' ? `${v > 0 ? '+' : ''}${v}%` : chartMode === '10k' ? `$${(v / 1000).toFixed(1)}k` : `$${v}`
                  }
                  width={62}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                  formatter={(value: any, name: string) => {
                    const sym = name.split('_')[0];
                    const v = Number(value);
                    if (chartMode === 'return') return [`${v > 0 ? '+' : ''}${v.toFixed(2)}%`, sym];
                    if (chartMode === '10k') return [`$${v.toLocaleString('en-US', { maximumFractionDigits: 0 })}`, sym];
                    return [`$${v.toFixed(2)}`, sym];
                  }}
                />
                <Legend formatter={(val: string) => val.split('_')[0]} />
                {symbols.map((sym, idx) => (
                  <Line
                    key={sym}
                    type="monotone"
                    dataKey={`${sym}_${chartMode}`}
                    name={`${sym}_${chartMode}`}
                    stroke={LINE_COLORS[idx % LINE_COLORS.length]}
                    strokeWidth={2.2}
                    dot={false}
                    connectNulls
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Comparison Table */}
      {stocks.length > 0 && (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-border bg-bg/50">
            <h3 className="text-sm font-black text-ink uppercase tracking-tight">Сравнителна таблица</h3>
            <div className="flex items-center gap-1 overflow-x-auto">
              {([
                ['overview', 'Overview'],
                ['valuation', 'Valuation'],
                ['financials', 'Financials'],
                ['dividends', 'Dividends'],
                ['performance', 'Performance'],
              ] as Array<[CompareTab, string]>).map(([t, label]) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTableTab(t)}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
                    tableTab === t ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink hover:bg-card-hover'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-bg/40 border-b border-border text-ink-muted uppercase text-[11px]">
                <tr>
                  <th className="px-3 py-2.5 text-left">Symbol</th>
                  <th className="px-3 py-2.5 text-left">Company</th>
                  {tableTab === 'overview' && (
                    <>
                      <th className="px-3 py-2.5 text-right">Market Cap</th>
                      <th className="px-3 py-2.5 text-right">Price</th>
                      <th className="px-3 py-2.5 text-right">1D %</th>
                      <th className="px-3 py-2.5 text-right">{range.toUpperCase()} Return</th>
                      <th className="px-3 py-2.5 text-right">P/E</th>
                      <th className="px-3 py-2.5 text-right">Revenue</th>
                    </>
                  )}
                  {tableTab === 'valuation' && (
                    <>
                      <th className="px-3 py-2.5 text-right">Ent. Value</th>
                      <th className="px-3 py-2.5 text-right">P/E</th>
                      <th className="px-3 py-2.5 text-right">Fwd P/E</th>
                      <th className="px-3 py-2.5 text-right">P/S</th>
                      <th className="px-3 py-2.5 text-right">P/B</th>
                      <th className="px-3 py-2.5 text-right">P/FCF</th>
                    </>
                  )}
                  {tableTab === 'financials' && (
                    <>
                      <th className="px-3 py-2.5 text-right">Revenue</th>
                      <th className="px-3 py-2.5 text-right">Net Income</th>
                      <th className="px-3 py-2.5 text-right">FCF</th>
                      <th className="px-3 py-2.5 text-right">Oper Margin</th>
                      <th className="px-3 py-2.5 text-right">Net Margin</th>
                      <th className="px-3 py-2.5 text-right">ROE</th>
                    </>
                  )}
                  {tableTab === 'dividends' && (
                    <>
                      <th className="px-3 py-2.5 text-right">Price</th>
                      <th className="px-3 py-2.5 text-right">Annual Div</th>
                      <th className="px-3 py-2.5 text-right">Div Yield</th>
                      <th className="px-3 py-2.5 text-right">Payout Ratio</th>
                    </>
                  )}
                  {tableTab === 'performance' && (
                    <>
                      <th className="px-3 py-2.5 text-right">1W</th>
                      <th className="px-3 py-2.5 text-right">1M</th>
                      <th className="px-3 py-2.5 text-right">6M</th>
                      <th className="px-3 py-2.5 text-right">YTD</th>
                      <th className="px-3 py-2.5 text-right">1Y</th>
                      <th className="px-3 py-2.5 text-right">5Y</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {stocks.map((s, idx) => (
                  <tr
                    key={s.symbol}
                    onClick={() => onSelectSymbol(s.symbol, { name: s.name, price: s.price, changePct: s.changePct, currency: s.currency, sector: s.sector })}
                    className="hover:bg-indigo-500/8 cursor-pointer transition-colors"
                  >
                    <td className="px-3 py-2.5 font-mono font-black whitespace-nowrap" style={{ color: LINE_COLORS[idx % LINE_COLORS.length] }}>
                      {s.symbol}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-ink max-w-[200px] truncate">{s.name}</td>
                    {tableTab === 'overview' && (
                      <>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtCompactMoney(s.marketCap, s.currency)}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtPrice(s.price, s.currency)}</td>
                        <td className={`px-3 py-2.5 text-right font-mono font-bold ${(s.changePct || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{fmtPct(s.changePct)}</td>
                        <td className={`px-3 py-2.5 text-right font-mono font-bold ${(s.rangeReturnPct || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{fmtPct(s.rangeReturnPct)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtRatio(s.pe)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtCompactMoney(s.revenue, s.currency)}</td>
                      </>
                    )}
                    {tableTab === 'valuation' && (
                      <>
                        <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtCompactMoney(s.ev, s.currency)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-ink">{fmtRatio(s.pe)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtRatio(s.forwardPe)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtRatio(s.ps)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtRatio(s.pb)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtRatio(s.pfcf)}</td>
                      </>
                    )}
                    {tableTab === 'financials' && (
                      <>
                        <td className="px-3 py-2.5 text-right font-mono text-ink">{fmtCompactMoney(s.revenue, s.currency)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-ink">{fmtCompactMoney(s.netIncome, s.currency)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtCompactMoney(s.fcf, s.currency)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtPct(s.operMargin, false)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtPct(s.netMargin, false)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{fmtPct(s.roe, false)}</td>
                      </>
                    )}
                    {tableTab === 'dividends' && (
                      <>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-ink">{fmtPrice(s.price, s.currency)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-ink">{s.dividend != null ? fmtPrice(s.dividend, s.currency) : '—'}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-400">{s.divYield != null ? fmtPct(s.divYield, false) : '—'}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-ink-muted">{s.payoutRatio != null ? fmtPct(s.payoutRatio, false) : '—'}</td>
                      </>
                    )}
                    {tableTab === 'performance' && (
                      <>
                        {[s.perf1W, s.perf1M, s.perf6M, s.perfYtd, s.perf1Y, s.perf5Y].map((v, i) => (
                          <td key={i} className={`px-3 py-2.5 text-right font-mono font-bold ${v == null ? 'text-ink-faint' : v >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {fmtPct(v)}
                          </td>
                        ))}
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Return Comparison Bar Chart */}
      {perfBarData.length > 0 && (
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-black text-ink uppercase tracking-tight">Сравнение на доходността (YTD / 1Y / 5Y)</h3>
          </div>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={perfBarData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" />
                <XAxis dataKey="symbol" tick={{ fill: '#94a3b8', fontSize: 11, fontWeight: 700 }} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={(v: number) => `${v}%`} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: 10, fontSize: 12 }}
                  formatter={(v: any) => [`${Number(v) > 0 ? '+' : ''}${Number(v).toFixed(2)}%`]}
                />
                <Legend />
                <Bar dataKey="YTD" fill="#6366f1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="1Y" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="5Y" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
