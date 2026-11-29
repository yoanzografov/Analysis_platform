import React, { useEffect, useMemo, useState } from 'react';
import { X, Coins, Search, Loader2, RefreshCw, Layers, RotateCcw, BarChart3 } from 'lucide-react';
import { Stock } from '../types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  stocks?: Stock[];
}

type Frequency = 'annually' | 'semi-annually' | 'quarterly' | 'monthly' | 'every-4-weeks' | 'weekly';

const FREQ_PERIODS: Record<Frequency, number> = {
  annually: 1,
  'semi-annually': 2,
  quarterly: 4,
  monthly: 12,
  'every-4-weeks': 13,
  weekly: 52,
};

const FREQ_LABELS: Record<Frequency, string> = {
  annually: 'Годишно (1x / год.)',
  'semi-annually': 'Полугодишно (2x / год.)',
  quarterly: 'Тримесечно (4x / год.)',
  monthly: 'Месечно (12x / год.)',
  'every-4-weeks': 'На всеки 4 седмици (13x / год.)',
  weekly: 'Седмично (52x / год.)',
};

function mapApiFrequency(freqRaw?: string | null): Frequency | null {
  if (!freqRaw) return null;
  const f = freqRaw.toLowerCase();
  if (f.includes('седмич') || f.includes('week')) return 'weekly';
  if (f.includes('месеч') || f.includes('month')) return 'monthly';
  if (f.includes('тримес') || f.includes('quarter')) return 'quarterly';
  if (f.includes('полугод') || f.includes('semi')) return 'semi-annually';
  if (f.includes('годиш') || f.includes('annual')) return 'annually';
  return null;
}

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
  principalPart: number;
  contributionsPart: number;
  dividendsPart: number;
  growthPart: number;
  yieldOnCostPct: number;
}

export default function DividendCalculatorModal({ isOpen, onClose, stocks = [] }: Props) {
  const [tickerQuery, setTickerQuery] = useState('');
  const [activeTicker, setActiveTicker] = useState('');
  const [activeName, setActiveName] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [apiDivGrowth1Y, setApiDivGrowth1Y] = useState<number | null>(null);
  const [apiFreqLabel, setApiFreqLabel] = useState<string>('');
  const [fetchingTicker, setFetchingTicker] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [hoveredYear, setHoveredYear] = useState<number | null>(null);

  // MarketBeat-order inputs (all user-editable; zero fabricated values on lookup)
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

  const resetDefaults = () => {
    setTickerQuery('');
    setActiveTicker('');
    setActiveName('');
    setCurrency('USD');
    setApiDivGrowth1Y(null);
    setApiFreqLabel('');
    setLookupError('');
    setSharePrice('100');
    setShares('100');
    setYears('10');
    setDivYieldPct('3.5');
    setFrequency('quarterly');
    setDivGrowthPct('5');
    setPriceGrowthPct('6');
    setAnnualContrib('0');
    setTaxRatePct('10');
    setDrip(true);
  };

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
      const freqRaw = j?.dividends?.payoutFrequency || j?.dividends?.frequency || '';
      const growth1Y = j?.dividends?.dividendGrowth1Y;
      const sym = j?.ticker || clean;
      const name = j?.companyName || sym;

      if (typeof px !== 'number' || px <= 0) {
        throw new Error('Няма налична пазарна цена за този тикер.');
      }

      setActiveTicker(sym);
      setActiveName(name);
      setCurrency(ccy);
      setSharePrice(px.toFixed(2));
      setApiFreqLabel(freqRaw);
      setApiDivGrowth1Y(typeof growth1Y === 'number' && Number.isFinite(growth1Y) ? growth1Y : null);

      const exactYield =
        typeof yld === 'number' && yld > 0
          ? yld
          : typeof rate === 'number' && rate > 0
            ? (rate / px) * 100
            : 0;
      setDivYieldPct(exactYield.toFixed(2));

      const mappedFreq = mapApiFrequency(freqRaw);
      if (mappedFreq) {
        setFrequency(mappedFreq);
      }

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

  const sym =
    currency === 'EUR'
      ? '€'
      : currency === 'GBP' || currency === 'GBX'
        ? '£'
        : currency === 'CHF'
          ? 'CHF '
          : currency === 'JPY'
            ? '¥'
            : '$';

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
    let totalContribs = 0;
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
          totalContribs += contribPerPeriod;
        }
      }

      const portfolioValue = currentShares * currentPrice;
      const totalValue = portfolioValue + cashDividends;
      const yieldOnCostPct = costBasis > 0 ? (yearDivGross / costBasis) * 100 : 0;

      const principalPart = initialInvestment;
      const contributionsPart = totalContribs;
      const dividendsPart = cumulativeDivNet;
      const growthPart = Math.max(0, totalValue - principalPart - contributionsPart - dividendsPart);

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
        principalPart,
        contributionsPart,
        dividendsPart,
        growthPart,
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

  const fmtCompact = (v: number) => {
    if (v >= 1_000_000) return `${sym}${(v / 1_000_000).toFixed(2)}M`;
    if (v >= 1_000) return `${sym}${(v / 1_000).toFixed(1)}k`;
    return `${sym}${v.toFixed(0)}`;
  };

  const matchingSuggestions =
    tickerQuery.trim().length >= 1
      ? stocks
          .filter(
            s =>
              s.ticker.toUpperCase().includes(tickerQuery.trim().toUpperCase()) ||
              (s.companyName || '').toUpperCase().includes(tickerQuery.trim().toUpperCase())
          )
          .slice(0, 6)
      : [];

  const totalAdditions = parsedContrib * parsedYears;
  const totalGain = simulation.finalRow ? simulation.finalRow.totalValue - simulation.finalRow.costBasis : 0;
  const totalGainPct =
    simulation.finalRow && simulation.finalRow.costBasis > 0
      ? (totalGain / simulation.finalRow.costBasis) * 100
      : 0;

  const maxChartVal =
    simulation.rows.length > 0
      ? Math.max(...simulation.rows.map(r => r.totalValue), 1)
      : 1;

  const activeHoverRow =
    hoveredYear != null
      ? simulation.rows.find(r => r.year === hoveredYear) || simulation.finalRow
      : simulation.finalRow;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-7xl max-h-[94vh] overflow-y-auto rounded-2xl border border-border bg-card shadow-2xl p-4 sm:p-6 space-y-5"
        onClick={e => e.stopPropagation()}
      >
        {/* Top Page Header (MarketBeat structure, platform styling) */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/70 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 shrink-0">
              <Coins className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-black tracking-tight text-ink">
                Dividend &amp; DRIP Калкулатор
              </h2>
              <p className="text-xs text-ink-muted">
                Изчислете дивидентния доход, ефекта на реинвестирането (DRIP) и растежа на портфейла във времето
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetDefaults}
              className="px-3 py-1.5 rounded-xl border border-border bg-bg hover:bg-card-hover text-xs font-bold text-ink-muted hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Нулирай</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl border border-border bg-bg hover:bg-card-hover text-ink-muted hover:text-ink cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Ticker Lookup Bar */}
        <div className="rounded-xl border border-border bg-bg/60 p-3.5 space-y-2">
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
                placeholder="Въведете тикер за автоматично зареждане на цена и дивидент (напр. SCHD, AAPL, KO, O, VU.PA)..."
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
              <span>Зареди тикер</span>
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
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-emerald-400 font-semibold pt-0.5">
              <span>
                Актив: <strong className="font-mono">{activeTicker}</strong> ({activeName})
              </span>
              <span className="text-ink-muted">Валута: {currency}</span>
              {apiFreqLabel && <span className="text-ink-muted">Честота: {apiFreqLabel}</span>}
              {apiDivGrowth1Y !== null && (
                <span className="text-ink-muted">
                  1Y Ръст дивидент: <strong className="font-mono text-ink">{apiDivGrowth1Y.toFixed(2)}%</strong>
                </span>
              )}
            </div>
          )}
          {lookupError && <div className="text-xs text-rose-400 font-semibold">{lookupError}</div>}
        </div>

        {/* Main 2-Column MarketBeat Calculator Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT: Calculator Inputs */}
          <div className="lg:col-span-5 rounded-2xl border border-border bg-bg/40 p-4 space-y-3.5">
            <div className="text-[11px] font-black uppercase tracking-wider text-ink-muted border-b border-border/60 pb-2">
              Входни параметри
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                  className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-ink focus:outline-none focus:border-emerald-500/50"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-ink-faint mb-1">
                  Брой акции
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={shares}
                  onChange={e => setShares(e.target.value)}
                  className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-ink focus:outline-none focus:border-emerald-500/50"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-ink-faint mb-1">
                  Начална инвестиция ({sym.trim()})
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
                  className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-ink focus:outline-none focus:border-emerald-500/50"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-ink-faint mb-1">
                  Период (години)
                </label>
                <input
                  type="number"
                  min="1"
                  max="50"
                  value={years}
                  onChange={e => setYears(e.target.value)}
                  className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-ink focus:outline-none focus:border-emerald-500/50"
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
                  className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-emerald-400 focus:outline-none focus:border-emerald-500/50"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-ink-faint mb-1">
                  Годишен дивидент / акция ({sym.trim()})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={initialAnnualDivPerShare > 0 ? Number(initialAnnualDivPerShare.toFixed(2)) : '0'}
                  onChange={e => {
                    const dps = parseFloat(e.target.value);
                    if (Number.isFinite(dps) && dps >= 0 && parsedPrice > 0) {
                      setDivYieldPct(((dps / parsedPrice) * 100).toFixed(2));
                    } else if (!e.target.value) {
                      setDivYieldPct('0');
                    }
                  }}
                  className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-emerald-400 focus:outline-none focus:border-emerald-500/50"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[10px] font-black uppercase text-ink-faint mb-1">
                  Честота на изплащане (Distribution Frequency)
                </label>
                <select
                  value={frequency}
                  onChange={e => setFrequency(e.target.value as Frequency)}
                  className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs font-bold text-ink focus:outline-none focus:border-emerald-500/50 cursor-pointer"
                >
                  {(Object.keys(FREQ_LABELS) as Frequency[]).map(k => (
                    <option key={k} value={k}>
                      {FREQ_LABELS[k]}
                    </option>
                  ))}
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
                  className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-ink focus:outline-none focus:border-emerald-500/50"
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
                  className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-ink focus:outline-none focus:border-emerald-500/50"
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
                  className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-ink focus:outline-none focus:border-emerald-500/50"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-ink-faint mb-1">
                  Данък дивидент (%)
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  max="100"
                  value={taxRatePct}
                  onChange={e => setTaxRatePct(e.target.value)}
                  className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-ink focus:outline-none focus:border-emerald-500/50"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[10px] font-black uppercase text-ink-faint mb-1">
                  DRIP (Реинвестиране на дивидентите)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDrip(true)}
                    className={`py-2 rounded-xl text-xs font-black cursor-pointer border ${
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
                    className={`py-2 rounded-xl text-xs font-black cursor-pointer border ${
                      !drip
                        ? 'bg-indigo-600 text-white border-indigo-500'
                        : 'bg-card text-ink-muted border-border'
                    }`}
                  >
                    Не (Кеш)
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT: MarketBeat Results Summary + Stacked Bar Chart */}
          <div className="lg:col-span-7 space-y-4">
            {simulation.finalRow ? (
              <>
                {/* Hero Result + Key Metrics */}
                <div className="rounded-2xl border border-border bg-bg/40 p-4 space-y-4">
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-[10px] font-black uppercase text-emerald-400">
                        Крайна стойност на портфейла (след {parsedYears} г.)
                      </div>
                      <div className="text-2xl sm:text-3xl font-black font-mono text-ink mt-1">
                        {fmtMoney(simulation.finalRow.totalValue)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] font-black uppercase text-ink-faint">Обща доходност</div>
                      <div className="text-lg font-black font-mono text-emerald-400 mt-0.5">
                        +{totalGainPct.toFixed(1)}%
                      </div>
                      <div className="text-[11px] font-mono text-ink-muted">+{fmtMoney(totalGain)}</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                    <div className="rounded-xl border border-border/60 bg-card/70 p-3">
                      <div className="text-[10px] font-black uppercase text-ink-faint">Начална инвестиция</div>
                      <div className="font-mono font-black text-ink mt-0.5">{fmtMoney(initialInvestment)}</div>
                    </div>
                    <div className="rounded-xl border border-border/60 bg-card/70 p-3">
                      <div className="text-[10px] font-black uppercase text-ink-faint">Допълнителни вноски</div>
                      <div className="font-mono font-black text-ink mt-0.5">{fmtMoney(totalAdditions)}</div>
                    </div>
                    <div className="rounded-xl border border-border/60 bg-card/70 p-3">
                      <div className="text-[10px] font-black uppercase text-ink-faint">Натрупани дивиденти</div>
                      <div className="font-mono font-black text-indigo-400 mt-0.5">
                        {fmtMoney(simulation.finalRow.cumulativeDivNet)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-border/60 bg-card/70 p-3">
                      <div className="text-[10px] font-black uppercase text-ink-faint">Годишен дивидент (Г{parsedYears})</div>
                      <div className="font-mono font-black text-emerald-400 mt-0.5">
                        {fmtMoney(simulation.finalRow.annualDivNet)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-border/60 bg-card/70 p-3">
                      <div className="text-[10px] font-black uppercase text-ink-faint">Краен брой акции</div>
                      <div className="font-mono font-black text-ink mt-0.5">
                        {simulation.finalRow.shares.toFixed(2)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-border/60 bg-card/70 p-3">
                      <div className="text-[10px] font-black uppercase text-ink-faint">Yield on Cost</div>
                      <div className="font-mono font-black text-emerald-400 mt-0.5">
                        {simulation.finalRow.yieldOnCostPct.toFixed(2)}%
                      </div>
                    </div>
                  </div>
                </div>

                {/* MarketBeat-style Stacked Growth Chart */}
                <div className="rounded-2xl border border-border bg-bg/40 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-ink">
                      <BarChart3 className="w-4 h-4 text-emerald-400" />
                      <span>Графика на растежа (Stacked Projection)</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[10px] font-bold text-ink-muted">
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-sm bg-slate-500 inline-block" /> Начален капитал
                      </span>
                      {parsedContrib > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded-sm bg-sky-500 inline-block" /> Вноски
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500 inline-block" /> Дивиденти
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" /> Ценови ръст
                      </span>
                    </div>
                  </div>

                  {activeHoverRow && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-card/80 border border-border/60 px-3 py-2 text-[11px] font-mono">
                      <span className="font-black text-ink">Година {activeHoverRow.year}</span>
                      <span className="text-ink-muted">Общо: <strong className="text-ink">{fmtMoney(activeHoverRow.totalValue)}</strong></span>
                      <span className="text-indigo-400">Див. (нето): {fmtMoney(activeHoverRow.cumulativeDivNet)}</span>
                      <span className="text-emerald-400">Год. див.: {fmtMoney(activeHoverRow.annualDivNet)}</span>
                    </div>
                  )}

                  <div className="h-48 flex items-end gap-1 pt-4 pb-1 px-1 border-b border-border/60">
                    {simulation.rows.map(r => {
                      const totalH = (r.totalValue / maxChartVal) * 100;
                      const pPct = r.totalValue > 0 ? (r.principalPart / r.totalValue) * 100 : 0;
                      const cPct = r.totalValue > 0 ? (r.contributionsPart / r.totalValue) * 100 : 0;
                      const dPct = r.totalValue > 0 ? (r.dividendsPart / r.totalValue) * 100 : 0;
                      const gPct = Math.max(0, 100 - pPct - cPct - dPct);

                      return (
                        <div
                          key={r.year}
                          onMouseEnter={() => setHoveredYear(r.year)}
                          onMouseLeave={() => setHoveredYear(null)}
                          className="flex-1 h-full flex flex-col justify-end items-center group cursor-pointer"
                          title={`Година ${r.year}: ${fmtMoney(r.totalValue)}`}
                        >
                          <div
                            style={{ height: `${Math.max(4, totalH)}%` }}
                            className="w-full max-w-[26px] rounded-t-md overflow-hidden flex flex-col-reverse transition-opacity group-hover:opacity-90 border border-white/5"
                          >
                            <div style={{ height: `${pPct}%` }} className="w-full bg-slate-500/85" />
                            {cPct > 0 && <div style={{ height: `${cPct}%` }} className="w-full bg-sky-500/85" />}
                            <div style={{ height: `${dPct}%` }} className="w-full bg-indigo-500/90" />
                            <div style={{ height: `${gPct}%` }} className="w-full bg-emerald-500/90" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex justify-between text-[10px] font-mono text-ink-faint px-1">
                    <span>Година 1</span>
                    <span>{fmtCompact(maxChartVal)} макс.</span>
                    <span>Година {parsedYears}</span>
                  </div>
                </div>
              </>
            ) : (
              <div className="rounded-2xl border border-border bg-bg/40 p-8 text-center text-xs text-ink-muted">
                Въведете валидна цена на акция и брой акции, за да видите графиката и прогнозата.
              </div>
            )}
          </div>
        </div>

        {/* Bottom Full-Width Year-by-Year Breakdown Table */}
        <div className="rounded-2xl border border-border bg-bg/40 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-border/60 flex items-center gap-2 text-xs font-black uppercase tracking-wider text-ink">
            <Layers className="w-3.5 h-3.5 text-indigo-400" />
            <span>Годишна разбивка (Dividend Schedule)</span>
          </div>
          <div className="overflow-x-auto max-h-72">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-card border-b border-border text-[10px] font-black uppercase text-ink-muted">
                <tr>
                  <th className="py-2.5 px-3">Година</th>
                  <th className="py-2.5 px-3 text-right">Цена</th>
                  <th className="py-2.5 px-3 text-right">Акции</th>
                  <th className="py-2.5 px-3 text-right">Годишен дивидент (нето)</th>
                  <th className="py-2.5 px-3 text-right">Натрупани дивиденти</th>
                  <th className="py-2.5 px-3 text-right">Yield on Cost</th>
                  <th className="py-2.5 px-3 text-right">Краен баланс</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40 font-mono">
                {simulation.rows.map(r => (
                  <tr key={r.year} className="hover:bg-card-hover/60">
                    <td className="py-2 px-3 font-bold text-ink">Година {r.year}</td>
                    <td className="py-2 px-3 text-right text-ink-muted">{fmtMoney(r.sharePrice)}</td>
                    <td className="py-2 px-3 text-right text-ink-muted">{r.shares.toFixed(2)}</td>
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
