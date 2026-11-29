import React, { useEffect, useMemo, useState } from 'react';
import { X, Coins, Search, Loader2, RefreshCw, TrendingUp, Layers } from 'lucide-react';
import { Stock } from '../types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  stocks?: Stock[];
}

type Frequency = 'annually' | 'semi-annually' | 'quarterly' | 'monthly';

const FREQ_PERIODS: Record<Frequency, number> = {
  annually: 1,
  'semi-annually': 2,
  quarterly: 4,
  monthly: 12,
};

interface YearRow {
  year: number;
  shares: number;
  sharePrice: number;
  portfolioValue: number;
  cashDividends: number;
  totalValue: number;
  annualDivGross: number;
  annualDivNet: number;
  cumulativeDivNet: number;
  costBasis: number;
  yieldOnCostPct: number;
}

export default function DividendCalculatorModal({ isOpen, onClose, stocks = [] }: Props) {
  const [tickerQuery, setTickerQuery] = useState('');
  const [activeTicker, setActiveTicker] = useState('');
  const [activeName, setActiveName] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [fetchingTicker, setFetchingTicker] = useState(false);
  const [lookupError, setLookupError] = useState('');

  // MarketBeat-style exact inputs (all user-editable, zero fabricated defaults on lookup)
  const [sharePrice, setSharePrice] = useState<string>('100');
  const [shares, setShares] = useState<string>('100');
  const [years, setYears] = useState<string>('10');
  const [divYieldPct, setDivYieldPct] = useState<string>('3.5');
  const [frequency, setFrequency] = useState<Frequency>('quarterly');
  const [divGrowthPct, setDivGrowthPct] = useState<string>('5');
  const [priceGrowthPct, setPriceGrowthPct] = useState<string>('6');
  const [annualContrib, setAnnualContrib] = useState<string>('0');
  const [taxRatePct, setTaxRatePct] = useState<string>('10');
  const [drip, setDrip] = useState<boolean>(true);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const loadTickerData = async (raw: string) => {
    const clean = raw.trim().toUpperCase();
    if (!clean) return;
    setFetchingTicker(true);
    setLookupError('');
    try {
      const res = await fetch(`/api/stock-analysis-details?ticker=${encodeURIComponent(clean)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = await res.json();
      const px = j?.overview?.currentPrice;
      const ccy = j?.currency || 'USD';
      const yld = j?.dividends?.dividendYield;
      const rate = j?.dividends?.dividendRate;
      const sym = j?.ticker || clean;
      const name = j?.companyName || sym;

      if (typeof px !== 'number' || px <= 0) {
        throw new Error('Няма налична пазарна цена за този тикер.');
      }

      setActiveTicker(sym);
      setActiveName(name);
      setCurrency(ccy);
      setSharePrice(px.toFixed(2));

      // Exact yield from server (or rate / price), 0 if stock pays no dividend
      const exactYield =
        typeof yld === 'number' && yld >= 0
          ? yld
          : typeof rate === 'number' && rate > 0
            ? (rate / px) * 100
            : 0;
      setDivYieldPct(exactYield.toFixed(2));

      // Preserve current investment amount when switching ticker if shares was numeric
      const curInv = (parseFloat(sharePrice) || 0) * (parseFloat(shares) || 0);
      if (curInv > 0) {
        setShares((curInv / px).toFixed(2));
      }
    } catch (err: any) {
      setLookupError(err?.message || 'Неуспешно зареждане на тикера.');
    } finally {
      setFetchingTicker(false);
    }
  };

  const sym = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : currency === 'CHF' ? 'CHF ' : currency === 'JPY' ? '¥' : '$';

  const parsedPrice = Math.max(0, parseFloat(sharePrice) || 0);
  const parsedShares = Math.max(0, parseFloat(shares) || 0);
  const parsedYears = Math.max(1, Math.min(50, Math.round(parseFloat(years) || 1)));
  const parsedYield = Math.max(0, parseFloat(divYieldPct) || 0) / 100;
  const parsedDivGrowth = (parseFloat(divGrowthPct) || 0) / 100;
  const parsedPriceGrowth = (parseFloat(priceGrowthPct) || 0) / 100;
  const parsedContrib = Math.max(0, parseFloat(annualContrib) || 0);
  const parsedTax = Math.max(0, Math.min(100, parseFloat(taxRatePct) || 0)) / 100;

  const initialInvestment = parsedPrice * parsedShares;
  const initialAnnualDivPerShare = parsedPrice * parsedYield;

  const simulation = useMemo(() => {
    const rows: YearRow[] = [];
    if (parsedPrice <= 0 || parsedShares <= 0) {
      return { rows, finalRow: null };
    }

    const periods = FREQ_PERIODS[frequency];
    const perPeriodPriceFactor = Math.pow(1 + parsedPriceGrowth, 1 / periods);
    const contribPerPeriod = parsedContrib / periods;

    let currentShares = parsedShares;
    let currentPrice = parsedPrice;
    let costBasis = initialInvestment;
    let cumulativeDivNet = 0;
    let cashDividends = 0;

    for (let y = 1; y <= parsedYears; y++) {
      const annualDpsForYear = initialAnnualDivPerShare * Math.pow(1 + parsedDivGrowth, y - 1);
      const dpsPerPeriod = annualDpsForYear / periods;
      let yearDivGross = 0;
      let yearDivNet = 0;

      for (let p = 1; p <= periods; p++) {
        currentPrice = currentPrice * perPeriodPriceFactor;
        const grossDiv = currentShares * dpsPerPeriod;
        const netDiv = grossDiv * (1 - parsedTax);
        yearDivGross += grossDiv;
        yearDivNet += netDiv;
        cumulativeDivNet += netDiv;

        if (drip && currentPrice > 0) {
          currentShares += netDiv / currentPrice;
        } else {
          cashDividends += netDiv;
        }

        if (contribPerPeriod > 0 && currentPrice > 0) {
          currentShares += contribPerPeriod / currentPrice;
          costBasis += contribPerPeriod;
        }
      }

      const portfolioValue = currentShares * currentPrice;
      const totalValue = portfolioValue + cashDividends;
      const yieldOnCostPct = costBasis > 0 ? (yearDivGross / costBasis) * 100 : 0;

      rows.push({
        year: y,
        shares: currentShares,
        sharePrice: currentPrice,
        portfolioValue,
        cashDividends,
        totalValue,
        annualDivGross: yearDivGross,
        annualDivNet: yearDivNet,
        cumulativeDivNet,
        costBasis,
        yieldOnCostPct,
      });
    }

    return {
      rows,
      finalRow: rows.length > 0 ? rows[rows.length - 1] : null,
    };
  }, [
    parsedPrice,
    parsedShares,
    parsedYears,
    parsedDivGrowth,
    parsedPriceGrowth,
    parsedContrib,
    parsedTax,
    frequency,
    drip,
    initialInvestment,
    initialAnnualDivPerShare,
  ]);

  if (!isOpen) return null;

  const fmtMoney = (v: number) =>
    `${sym}${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const matchingSuggestions = tickerQuery.trim().length >= 1
    ? stocks
        .filter(
          s =>
            s.ticker.toUpperCase().includes(tickerQuery.trim().toUpperCase()) ||
            (s.companyName || '').toUpperCase().includes(tickerQuery.trim().toUpperCase())
        )
        .slice(0, 5)
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-2xl border border-border bg-card shadow-2xl p-4 sm:p-6 space-y-5"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border/70 pb-3.5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 shrink-0">
              <Coins className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black uppercase tracking-tight text-ink">
                Dividend &amp; DRIP Калкулатор
              </h2>
              <p className="text-xs text-ink-muted">
                Точна периодична симулация по модела на MarketBeat (DRIP, честота, данък дивидент и растеж)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl border border-border bg-bg hover:bg-card-hover text-ink-muted hover:text-ink cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Ticker Lookup */}
        <div className="rounded-xl border border-border bg-bg/50 p-3.5 space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-ink-faint absolute left-3 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={tickerQuery}
                onChange={e => setTickerQuery(e.target.value.toUpperCase())}
                onKeyDown={e => {
                  if (e.key === 'Enter') loadTickerData(tickerQuery);
                }}
                placeholder="Зареди реални данни по тикер (напр. SCHD, AAPL, KO, O, VU.PA)..."
                className="w-full bg-card border border-border rounded-xl pl-8 pr-3 py-2 text-xs font-bold text-ink focus:outline-none focus:border-emerald-500/50"
              />
            </div>
            <button
              type="button"
              onClick={() => loadTickerData(tickerQuery)}
              disabled={fetchingTicker || !tickerQuery.trim()}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-black uppercase inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              {fetchingTicker ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              <span>Зареди от Yahoo</span>
            </button>
          </div>

          {matchingSuggestions.length > 0 && !activeTicker && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {matchingSuggestions.map(s => (
                <button
                  key={s.ticker}
                  type="button"
                  onClick={() => {
                    setTickerQuery(s.ticker);
                    loadTickerData(s.ticker);
                  }}
                  className="px-2 py-0.5 rounded-md bg-card border border-border hover:border-emerald-500/40 text-[11px] font-mono font-bold text-ink-muted hover:text-ink cursor-pointer"
                >
                  {s.ticker}
                </button>
              ))}
            </div>
          )}

          {activeTicker && (
            <div className="text-xs text-emerald-400 font-semibold">
              Зареден актив: <strong className="font-mono">{activeTicker}</strong> ({activeName}) · Валута: {currency}
            </div>
          )}
          {lookupError && <div className="text-xs text-rose-400 font-semibold">{lookupError}</div>}
        </div>

        {/* Inputs Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-[10px] font-black uppercase text-ink-faint mb-1">
              Цена на акция ({sym.trim()})
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={sharePrice}
              onChange={e => setSharePrice(e.target.value)}
              className="w-full bg-bg border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-ink focus:outline-none focus:border-indigo-500/50"
            />
          </div>

          <div>
            <label className="block text-[10px] font-black uppercase text-ink-faint mb-1">Брой акции</label>
            <input
              type="number"
              step="1"
              min="0"
              value={shares}
              onChange={e => setShares(e.target.value)}
              className="w-full bg-bg border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-ink focus:outline-none focus:border-indigo-500/50"
            />
          </div>

          <div>
            <label className="block text-[10px] font-black uppercase text-ink-faint mb-1">
              Инвестиция ({sym.trim()})
            </label>
            <input
              type="number"
              step="100"
              min="0"
              value={initialInvestment > 0 ? Number(initialInvestment.toFixed(2)) : ''}
              onChange={e => {
                const amt = parseFloat(e.target.value);
                if (Number.isFinite(amt) && parsedPrice > 0) {
                  setShares((amt / parsedPrice).toFixed(4));
                } else if (!e.target.value) {
                  setShares('0');
                }
              }}
              className="w-full bg-bg border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-ink focus:outline-none focus:border-indigo-500/50"
            />
          </div>

          <div>
            <label className="block text-[10px] font-black uppercase text-ink-faint mb-1">Период (години)</label>
            <input
              type="number"
              min="1"
              max="50"
              value={years}
              onChange={e => setYears(e.target.value)}
              className="w-full bg-bg border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-ink focus:outline-none focus:border-indigo-500/50"
            />
          </div>

          <div>
            <label className="block text-[10px] font-black uppercase text-ink-faint mb-1">
              Дивидент Yield (%)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={divYieldPct}
              onChange={e => setDivYieldPct(e.target.value)}
              className="w-full bg-bg border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-emerald-400 focus:outline-none focus:border-emerald-500/50"
            />
          </div>

          <div>
            <label className="block text-[10px] font-black uppercase text-ink-faint mb-1">Честота на изплащане</label>
            <select
              value={frequency}
              onChange={e => setFrequency(e.target.value as Frequency)}
              className="w-full bg-bg border border-border rounded-xl px-3 py-2 text-xs font-bold text-ink focus:outline-none focus:border-indigo-500/50 cursor-pointer"
            >
              <option value="annually">Годишно (1x)</option>
              <option value="semi-annually">Полугодишно (2x)</option>
              <option value="quarterly">Тримесечно (4x)</option>
              <option value="monthly">Месечно (12x)</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-black uppercase text-ink-faint mb-1">
              Ръст на дивидента (%/год.)
            </label>
            <input
              type="number"
              step="0.1"
              value={divGrowthPct}
              onChange={e => setDivGrowthPct(e.target.value)}
              className="w-full bg-bg border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-ink focus:outline-none focus:border-indigo-500/50"
            />
          </div>

          <div>
            <label className="block text-[10px] font-black uppercase text-ink-faint mb-1">
              Ръст на цената (%/год.)
            </label>
            <input
              type="number"
              step="0.1"
              value={priceGrowthPct}
              onChange={e => setPriceGrowthPct(e.target.value)}
              className="w-full bg-bg border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-ink focus:outline-none focus:border-indigo-500/50"
            />
          </div>

          <div>
            <label className="block text-[10px] font-black uppercase text-ink-faint mb-1">
              Годишна вноска ({sym.trim()})
            </label>
            <input
              type="number"
              step="100"
              min="0"
              value={annualContrib}
              onChange={e => setAnnualContrib(e.target.value)}
              className="w-full bg-bg border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-ink focus:outline-none focus:border-indigo-500/50"
            />
          </div>

          <div>
            <label className="block text-[10px] font-black uppercase text-ink-faint mb-1">Данък дивидент (%)</label>
            <input
              type="number"
              step="1"
              min="0"
              max="100"
              value={taxRatePct}
              onChange={e => setTaxRatePct(e.target.value)}
              className="w-full bg-bg border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-ink focus:outline-none focus:border-indigo-500/50"
            />
          </div>
        </div>

        {/* DRIP Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-bg/50 px-4 py-2.5">
          <div className="text-xs">
            <span className="font-black text-ink">DRIP (Реинвестиране на дивидентите):</span>{' '}
            <span className="text-ink-muted">
              {drip
                ? 'Да — нетният дивидент автоматично купува нови акции на всяко изплащане.'
                : 'Не — дивидентите се натрупват като кеш без реинвестиране.'}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDrip(true)}
              className={`px-3 py-1 rounded-lg text-xs font-black cursor-pointer border ${
                drip
                  ? 'bg-emerald-600 text-white border-emerald-500'
                  : 'bg-card text-ink-muted border-border'
              }`}
            >
              Да (DRIP)
            </button>
            <button
              type="button"
              onClick={() => setDrip(false)}
              className={`px-3 py-1 rounded-lg text-xs font-black cursor-pointer border ${
                !drip
                  ? 'bg-indigo-600 text-white border-indigo-500'
                  : 'bg-card text-ink-muted border-border'
              }`}
            >
              Не (Кеш)
            </button>
          </div>
        </div>

        {/* Summary KPI Cards */}
        {simulation.finalRow && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5">
              <div className="text-[10px] font-black uppercase text-emerald-400">Краен капитал (след {parsedYears} г.)</div>
              <div className="text-lg sm:text-xl font-black font-mono text-ink mt-1">
                {fmtMoney(simulation.finalRow.totalValue)}
              </div>
              <div className="text-[11px] text-ink-muted font-mono mt-0.5">
                Вложени общо: {fmtMoney(simulation.finalRow.costBasis)}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-bg/50 p-3.5">
              <div className="text-[10px] font-black uppercase text-ink-faint">Годишен дивидент (Година {parsedYears})</div>
              <div className="text-lg sm:text-xl font-black font-mono text-emerald-400 mt-1">
                {fmtMoney(simulation.finalRow.annualDivNet)}
              </div>
              <div className="text-[11px] text-ink-muted font-mono mt-0.5">
                Бруто: {fmtMoney(simulation.finalRow.annualDivGross)} · Yield on Cost: {simulation.finalRow.yieldOnCostPct.toFixed(2)}%
              </div>
            </div>

            <div className="rounded-xl border border-border bg-bg/50 p-3.5">
              <div className="text-[10px] font-black uppercase text-ink-faint">Натрупани нетни дивиденти</div>
              <div className="text-lg sm:text-xl font-black font-mono text-indigo-400 mt-1">
                {fmtMoney(simulation.finalRow.cumulativeDivNet)}
              </div>
              <div className="text-[11px] text-ink-muted font-mono mt-0.5">
                След {parsedTax * 100}% данък дивидент
              </div>
            </div>

            <div className="rounded-xl border border-border bg-bg/50 p-3.5">
              <div className="text-[10px] font-black uppercase text-ink-faint">Крайни акции</div>
              <div className="text-lg sm:text-xl font-black font-mono text-ink mt-1">
                {simulation.finalRow.shares.toFixed(2)}
              </div>
              <div className="text-[11px] text-ink-muted font-mono mt-0.5">
                Начални: {parsedShares.toFixed(2)} · Цена: {fmtMoney(simulation.finalRow.sharePrice)}
              </div>
            </div>
          </div>
        )}

        {/* Year-by-Year Schedule Table */}
        <div className="rounded-2xl border border-border bg-bg/40 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-border/60 flex items-center gap-2 text-xs font-black uppercase tracking-wider text-ink">
            <Layers className="w-3.5 h-3.5 text-indigo-400" />
            <span>Годишна разбивка</span>
          </div>
          <div className="overflow-x-auto max-h-72">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-card border-b border-border text-[10px] font-black uppercase text-ink-muted">
                <tr>
                  <th className="py-2.5 px-3">Година</th>
                  <th className="py-2.5 px-3 text-right">Акции</th>
                  <th className="py-2.5 px-3 text-right">Цена</th>
                  <th className="py-2.5 px-3 text-right">Годишен дивидент (нето)</th>
                  <th className="py-2.5 px-3 text-right">Натрупани дивиденти</th>
                  <th className="py-2.5 px-3 text-right">Yield on Cost</th>
                  <th className="py-2.5 px-3 text-right">Стойност портфейл</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40 font-mono">
                {simulation.rows.map(r => (
                  <tr key={r.year} className="hover:bg-card-hover/60">
                    <td className="py-2 px-3 font-bold text-ink">Година {r.year}</td>
                    <td className="py-2 px-3 text-right text-ink-muted">{r.shares.toFixed(2)}</td>
                    <td className="py-2 px-3 text-right text-ink-muted">{fmtMoney(r.sharePrice)}</td>
                    <td className="py-2 px-3 text-right font-bold text-emerald-400">{fmtMoney(r.annualDivNet)}</td>
                    <td className="py-2 px-3 text-right text-indigo-400">{fmtMoney(r.cumulativeDivNet)}</td>
                    <td className="py-2 px-3 text-right text-ink-muted">{r.yieldOnCostPct.toFixed(2)}%</td>
                    <td className="py-2 px-3 text-right font-bold text-ink">{fmtMoney(r.totalValue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
