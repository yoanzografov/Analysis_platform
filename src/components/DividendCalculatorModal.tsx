import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Coins, Search, Loader2, RotateCcw, Calculator, Layers, Info } from 'lucide-react';
import { Stock } from '../types';
import { useLanguage } from '../contexts/LanguageContext';

function FieldInfoTip({ text }: { text: string }) {
  const { tx } = useLanguage();
  const [open, setOpen] = useState(false);
  return (
    <span
      className="relative inline-flex items-center ml-1 align-middle"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        onBlur={() => setOpen(false)}
        aria-label={tx('Информация за полето', 'Field information')}
        className="w-3.5 h-3.5 rounded-full inline-flex items-center justify-center text-ink-faint hover:text-indigo-400 hover:bg-indigo-500/15 transition-colors cursor-pointer"
      >
        <Info className="w-3 h-3" />
      </button>
      {open && (
        <span className="absolute left-1/2 -translate-x-1/2 bottom-full mb-1.5 z-50 w-56 rounded-xl border border-border bg-card px-2.5 py-2 text-[11px] font-medium leading-snug text-ink shadow-xl pointer-events-none">
          {text}
        </span>
      )}
    </span>
  );
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  stocks?: Stock[];
  standalone?: boolean;
}

type InvestmentType = 'portfolio' | 'single-stock';
type Frequency = 'annually' | 'semi-annually' | 'quarterly' | 'monthly' | 'every-4-weeks' | 'weekly';

const FREQ_PERIODS: Record<Frequency, number> = {
  annually: 1,
  'semi-annually': 2,
  quarterly: 4,
  monthly: 12,
  'every-4-weeks': 13,
  weekly: 52,
};

const FREQ_LABELS: Record<Frequency, { bg: string; en: string }> = {
  annually: { bg: 'Годишно (Annually)', en: 'Annually' },
  'semi-annually': { bg: 'Полугодишно (Semi-Annually)', en: 'Semi-Annually' },
  quarterly: { bg: 'Тримесечно (Quarterly)', en: 'Quarterly' },
  monthly: { bg: 'Месечно (Monthly)', en: 'Monthly' },
  'every-4-weeks': { bg: 'На 4 седмици (Every 4 Weeks)', en: 'Every Four Weeks' },
  weekly: { bg: 'Седмично (Weekly)', en: 'Weekly' },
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
  cumulativeDivGross: number;
  cumulativeDivNet: number;
  costBasis: number;
  yieldOnCostPct: number;
}

function SvgLineChart({
  title,
  yLabel,
  color,
  values,
  years,
  formatY,
  hoveredYear,
  onHoverYear,
}: {
  title: string;
  yLabel: string;
  color: string;
  values: number[];
  years: number[];
  formatY: (v: number) => string;
  hoveredYear: number | null;
  onHoverYear: (y: number | null) => void;
}) {
  const { tx } = useLanguage();
  const width = 760;
  const height = 145;
  const padL = 78;
  const padR = 115;
  const padT = 12;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = Math.max(...values, 0.0001);
  const minVal = 0;
  const range = maxVal - minVal || 1;

  const pts = values.map((v, i) => {
    const x = values.length === 1 ? padL + plotW / 2 : padL + (i / (values.length - 1)) * plotW;
    const y = padT + plotH - ((v - minVal) / range) * plotH;
    return { x, y, v, yr: years[i] };
  });

  const pathD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const yTicks = [0, 0.5, 1].map(t => minVal + t * range);
  const xStep = years.length <= 25 ? 1 : 5;

  const hoveredPt = hoveredYear != null ? pts.find(p => p.yr === hoveredYear) : null;

  const handleTouchAt = (clientX: number, svgEl: SVGSVGElement) => {
    const rect = svgEl.getBoundingClientRect();
    const relX = ((clientX - rect.left) / rect.width) * width;
    const ratio = Math.max(0, Math.min(1, (relX - padL) / plotW));
    const idx = Math.round(ratio * (years.length - 1));
    if (years[idx] != null) onHoverYear(years[idx]);
  };

  return (
    <div className="w-full overflow-hidden">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto select-none touch-pan-y"
        onMouseLeave={() => onHoverYear(null)}
        onTouchStart={e => {
          if (e.touches[0]) handleTouchAt(e.touches[0].clientX, e.currentTarget);
        }}
        onTouchMove={e => {
          if (e.touches[0]) handleTouchAt(e.touches[0].clientX, e.currentTarget);
        }}
      >
        {/* Horizontal gridlines + Y labels */}
        {yTicks.map((tick, idx) => {
          const yPos = padT + plotH - ((tick - minVal) / range) * plotH;
          return (
            <g key={idx}>
              <line
                x1={padL}
                y1={yPos}
                x2={padL + plotW}
                y2={yPos}
                stroke="currentColor"
                className="text-border/60"
                strokeWidth="1"
              />
              <text
                x={padL - 8}
                y={yPos + 3.5}
                textAnchor="end"
                className="fill-ink-muted text-[9.5px] font-mono"
              >
                {formatY(tick)}
              </text>
            </g>
          );
        })}

        {/* Y-axis vertical title */}
        <text
          x={14}
          y={padT + plotH / 2}
          textAnchor="middle"
          transform={`rotate(-90 14 ${padT + plotH / 2})`}
          className="fill-ink-faint text-[9.5px] font-semibold"
        >
          {yLabel}
        </text>

        {/* X-axis baseline & year ticks */}
        <line
          x1={padL}
          y1={padT + plotH}
          x2={padL + plotW}
          y2={padT + plotH}
          stroke="currentColor"
          className="text-border"
          strokeWidth="1"
        />
        {pts.map(p => {
          const show = p.yr === 1 || p.yr === years[years.length - 1] || p.yr % xStep === 0;
          if (!show) return null;
          return (
            <text
              key={p.yr}
              x={p.x}
              y={padT + plotH + 13}
              textAnchor="middle"
              className="fill-ink-muted text-[9.5px] font-mono"
            >
              {p.yr}
            </text>
          );
        })}
        <text
          x={padL + plotW / 2}
          y={padT + plotH + 27}
          textAnchor="middle"
          className="fill-ink-faint text-[9.5px] italic font-semibold"
        >
          {tx('Година', 'Year')}
        </text>

        {/* Line Path */}
        {pts.length > 0 && (
          <path d={pathD} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        )}

        {/* Hovered indicator (Apple Stocks Style) */}
        {hoveredPt && (() => {
          const label = formatY(hoveredPt.v);
          const pillW = Math.max(66, label.length * 6.5 + 16);
          const pillX = Math.max(padL, Math.min(padL + plotW - pillW, hoveredPt.x - pillW / 2));
          return (
            <g pointerEvents="none">
              <line
                x1={hoveredPt.x}
                y1={padT}
                x2={hoveredPt.x}
                y2={padT + plotH}
                stroke={color}
                strokeOpacity="0.65"
                strokeWidth="1.25"
              />
              <circle cx={hoveredPt.x} cy={hoveredPt.y} r="8" fill={color} fillOpacity="0.22" />
              <circle cx={hoveredPt.x} cy={hoveredPt.y} r="4.5" fill={color} stroke="#ffffff" strokeWidth="1.5" />
              <g transform={`translate(${pillX}, 1)`}>
                <rect width={pillW} height="17" rx="5" fill="#0f172a" fillOpacity="0.92" stroke={color} strokeOpacity="0.6" strokeWidth="1" />
                <text x={pillW / 2} y="11.5" textAnchor="middle" fill="#f8fafc" fontSize="9.5" fontWeight="700" fontFamily="ui-monospace, monospace">
                  {label}
                </text>
              </g>
            </g>
          );
        })()}

        {/* Invisible hover columns for smooth scrubbing */}
        {pts.map((p, idx) => {
          const colW = plotW / Math.max(pts.length, 1);
          return (
            <rect
              key={idx}
              x={p.x - colW / 2}
              y={padT}
              width={colW}
              height={plotH}
              fill="transparent"
              className="cursor-crosshair"
              onMouseEnter={() => onHoverYear(p.yr)}
            />
          );
        })}

        {/* Right-side Legend (1:1 MarketBeat placement) */}
        <g transform={`translate(${padL + plotW + 14}, ${padT + 14})`}>
          <line x1="0" y1="0" x2="14" y2="0" stroke={color} strokeWidth="2.4" />
          <text x="19" y="3.5" className="fill-ink text-[10px] font-bold">
            {title}
          </text>
        </g>
      </svg>
    </div>
  );
}

export default function DividendCalculatorModal({ isOpen, onClose, stocks = [], standalone = false }: Props) {
  const { tx } = useLanguage();
  const resultsRef = useRef<HTMLDivElement | null>(null);

  const [tickerQuery, setTickerQuery] = useState('');
  const [activeTicker, setActiveTicker] = useState('');
  const [activeName, setActiveName] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [apiDivGrowth1Y, setApiDivGrowth1Y] = useState<number | null>(null);
  const [apiFreqLabel, setApiFreqLabel] = useState<string>('');
  const [fetchingTicker, setFetchingTicker] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [hoveredYear, setHoveredYear] = useState<number | null>(null);

  // MarketBeat exact fields & defaults
  const [investmentType, setInvestmentType] = useState<InvestmentType>('portfolio');
  const [startingPrincipal, setStartingPrincipal] = useState<string>('100000');
  const [sharePrice, setSharePrice] = useState<string>('100');
  const [shares, setShares] = useState<string>('1000');
  const [divYieldPct, setDivYieldPct] = useState<string>('5');

  const [frequency, setFrequency] = useState<Frequency>('annually');
  const [annualContrib, setAnnualContrib] = useState<string>('20000');
  const [divGrowthPct, setDivGrowthPct] = useState<string>('3');

  const [drip, setDrip] = useState<boolean>(true);
  const [taxRatePct, setTaxRatePct] = useState<string>('15');
  const [priceGrowthPct, setPriceGrowthPct] = useState<string>('3');

  const [taxExemptAnnual, setTaxExemptAnnual] = useState<string>('0');
  const [years, setYears] = useState<string>('20');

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
    setInvestmentType('portfolio');
    setStartingPrincipal('100000');
    setSharePrice('100');
    setShares('1000');
    setDivYieldPct('5');
    setFrequency('annually');
    setAnnualContrib('20000');
    setDivGrowthPct('3');
    setDrip(true);
    setTaxRatePct('15');
    setPriceGrowthPct('3');
    setTaxExemptAnnual('0');
    setYears('20');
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
        throw new Error(tx('Няма налична пазарна цена за този тикер.', 'No market price available for this ticker.'));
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

      const principal = Math.max(0, parseFloat(startingPrincipal) || 0);
      if (principal > 0) {
        setShares((principal / px).toFixed(2));
      }
    } catch (err: any) {
      setLookupError(err?.message || tx('Неуспешно зареждане на тикера.', 'Failed to load ticker data.'));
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

  const parsedPrice = Math.max(0.01, parseFloat(sharePrice) || 100);
  const parsedShares = Math.max(0, parseFloat(shares) || 0);
  const parsedPrincipal =
    investmentType === 'single-stock'
      ? parsedPrice * parsedShares
      : Math.max(0, parseFloat(startingPrincipal) || 0);
  const effectiveShares = investmentType === 'single-stock' ? parsedShares : parsedPrincipal / parsedPrice;

  const parsedYears = Math.max(1, Math.min(50, Math.round(parseFloat(years) || 1)));
  const parsedYield = Math.max(0, parseFloat(divYieldPct) || 0) / 100;
  const parsedDivGrowth = (parseFloat(divGrowthPct) || 0) / 100;
  const parsedPriceGrowth = (parseFloat(priceGrowthPct) || 0) / 100;
  const parsedContrib = Math.max(0, parseFloat(annualContrib) || 0);
  const parsedTax = Math.max(0, Math.min(100, parseFloat(taxRatePct) || 0)) / 100;
  const parsedTaxExempt = Math.max(0, parseFloat(taxExemptAnnual) || 0);

  const initialAnnualDivPerShare = parsedPrice * parsedYield;

  const simulation = useMemo(() => {
    const rows: YearRow[] = [];
    if (parsedPrincipal <= 0) {
      return { rows, finalRow: null };
    }

    const periods = FREQ_PERIODS[frequency];
    const perPeriodPriceFactor = Math.pow(1 + parsedPriceGrowth, 1 / periods);
    const contribPerPeriod = parsedContrib / periods;

    let currentShares = effectiveShares;
    let currentPrice = parsedPrice;
    let costBasis = parsedPrincipal;
    let cumulativeDivGross = 0;
    let cumulativeDivNet = 0;
    let cashDividends = 0;

    for (let y = 1; y <= parsedYears; y++) {
      const annualDpsForYear = initialAnnualDivPerShare * Math.pow(1 + parsedDivGrowth, y - 1);
      const dpsPerPeriod = annualDpsForYear / periods;
      let yearDivGross = 0;
      let yearDivNet = 0;
      let remainingTaxExempt = parsedTaxExempt;
      const costBasisBeforeEndContrib = costBasis;

      for (let p = 1; p <= periods; p++) {
        currentPrice = currentPrice * perPeriodPriceFactor;
        const grossDiv = currentShares * dpsPerPeriod;

        // Apply annual tax-exempt dividend income allowance first
        const exemptPart = Math.min(grossDiv, remainingTaxExempt);
        remainingTaxExempt = Math.max(0, remainingTaxExempt - exemptPart);
        const taxablePart = Math.max(0, grossDiv - exemptPart);
        const netDiv = exemptPart + taxablePart * (1 - parsedTax);

        yearDivGross += grossDiv;
        yearDivNet += netDiv;
        cumulativeDivGross += grossDiv;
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
      const yieldOnCostPct = costBasisBeforeEndContrib > 0 ? (yearDivGross / costBasisBeforeEndContrib) * 100 : 0;

      rows.push({
        year: y,
        shares: currentShares,
        sharePrice: currentPrice,
        portfolioValue,
        cashDividends,
        totalValue,
        annualDivGross: yearDivGross,
        annualDivNet: yearDivNet,
        cumulativeDivGross,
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
    parsedPrincipal,
    effectiveShares,
    parsedPrice,
    parsedYears,
    parsedDivGrowth,
    parsedPriceGrowth,
    parsedContrib,
    parsedTax,
    parsedTaxExempt,
    frequency,
    drip,
    initialAnnualDivPerShare,
  ]);

  if (!isOpen) return null;

  const fmtMoney = (v: number) =>
    `${sym}${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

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

  const finalRow = simulation.finalRow;
  const totalReturnPct =
    finalRow && finalRow.costBasis > 0
      ? ((finalRow.totalValue - finalRow.costBasis) / finalRow.costBasis) * 100
      : 0;
  const avgAnnualReturnPct =
    finalRow && finalRow.costBasis > 0
      ? (Math.pow(finalRow.totalValue / finalRow.costBasis, 1 / parsedYears) - 1) * 100
      : 0;

  const activeHoverRow =
    hoveredYear != null
      ? simulation.rows.find(r => r.year === hoveredYear) || finalRow
      : finalRow;

  return (
    <div
      className={
        standalone
          ? 'w-full py-2 sm:py-4 font-sans'
          : 'fixed inset-0 z-[1000000] flex items-center justify-center bg-black/75 backdrop-blur-sm p-2 sm:p-4'
      }
      onClick={standalone ? undefined : onClose}
    >
      <div
        className={
          standalone
            ? 'relative w-full max-w-7xl mx-auto rounded-2xl border border-border bg-card shadow-2xl p-4 sm:p-6 space-y-6'
            : 'relative w-full max-w-7xl max-h-[92dvh] overflow-y-auto rounded-2xl border border-border bg-card shadow-2xl p-4 sm:p-6 space-y-6'
        }
        onClick={e => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border/70 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 shrink-0">
              <Coins className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-black tracking-tight text-ink">
                {tx('Дивидентен Калкулатор', 'Dividend Calculator')}
              </h2>
              <p className="text-xs text-ink-muted">
                {tx(
                  'Изчислете доходността от дивиденти, данъци, годишни вноски и DRIP реинвестиране във времето',
                  'Project dividend income, taxes, annual contributions, and DRIP compounding over time'
                )}
              </p>
            </div>
          </div>
          {!standalone && (
            <button
              type="button"
              onClick={onClose}
              title={tx('Затвори', 'Close')}
              className="p-2 rounded-xl border border-border bg-bg hover:bg-card-hover text-ink-muted hover:text-ink cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* SECTION 1: MarketBeat Form (Choose a Stock + 3-Column Input Grid + Reset/Calculate) */}
        <div className="rounded-2xl border border-border bg-bg/40 p-4 sm:p-5 space-y-4">
          {/* Choose a Stock to Populate Dividend Data (optional) */}
          <div className="max-w-md space-y-1.5">
            <label className="block text-[11px] font-bold text-ink-muted">
              {tx('Избери акция за попълване на дивидентни данни:', 'Choose a Stock to Populate Dividend Data:')}{' '}
              <span className="text-ink-faint">({tx('по избор', 'optional')})</span>
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-ink-faint absolute left-3 top-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={tickerQuery}
                  onChange={e => setTickerQuery(e.target.value.toUpperCase())}
                  onKeyDown={e => {
                    if (e.key === 'Enter') loadTickerData(tickerQuery);
                  }}
                  placeholder={tx('Търси тикер (SCHD, AAPL, KO, O, VU.PA)...', 'Search ticker (SCHD, AAPL, KO, O, VU.PA)...')}
                  className="w-full bg-card border border-border rounded-xl pl-8 pr-3 py-2 text-xs font-bold text-ink focus:outline-none focus:border-emerald-500/50"
                />
              </div>
              <button
                type="button"
                onClick={() => loadTickerData(tickerQuery)}
                disabled={fetchingTicker || !tickerQuery.trim()}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {fetchingTicker && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{tx('Зареди', 'Load')}</span>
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
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-emerald-400 font-semibold">
                <span>
                  <strong className="font-mono">{activeTicker}</strong> ({activeName}) · {currency}
                </span>
                {apiFreqLabel && (
                  <span className="text-ink-muted">
                    {tx('Честота:', 'Frequency:')}{' '}
                    {(() => {
                      const mapped = mapApiFrequency(apiFreqLabel);
                      return mapped ? tx(FREQ_LABELS[mapped].bg, FREQ_LABELS[mapped].en) : apiFreqLabel;
                    })()}
                  </span>
                )}
                {apiDivGrowth1Y !== null && (
                  <span className="text-ink-muted">
                    {tx('1Y Ръст див.:', '1Y Div. Growth:')} {apiDivGrowth1Y.toFixed(2)}%
                  </span>
                )}
              </div>
            )}
            {lookupError && <div className="text-[11px] text-rose-400 font-semibold">{lookupError}</div>}
          </div>

          {/* Exact 3-Column MarketBeat Input Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* ROW 1: Investment Type | Starting Principal | Initial Annual Dividend Yield */}
            <div>
              <label className="flex items-center text-[11px] font-bold text-ink-muted mb-1">
                <span>{tx('Тип инвестиция:', 'Investment Type:')}</span>
                <FieldInfoTip
                  text={tx(
                    'Изберете Portfolio (въвеждате обща сума) или Single Stock (въвеждате цена на акция и брой акции).',
                    'Choose Portfolio (enter total principal) or Single Stock (enter share price and share count).'
                  )}
                />
              </label>
              <select
                value={investmentType}
                onChange={e => setInvestmentType(e.target.value as InvestmentType)}
                className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs font-bold text-ink focus:outline-none focus:border-emerald-500/50 cursor-pointer"
              >
                <option value="portfolio">{tx('Портфолио (Общ капитал)', 'Portfolio (Total Principal)')}</option>
                <option value="single-stock">{tx('Единична акция (Брой × Цена)', 'Single Stock (Shares × Price)')}</option>
              </select>
            </div>

            {investmentType === 'portfolio' ? (
              <div>
                <label className="flex items-center text-[11px] font-bold text-ink-muted mb-1">
                  <span>{tx('Начален капитал:', 'Starting Principal:')}</span>
                  <FieldInfoTip
                    text={tx(
                      'Началният капитал, който инвестирате в началото на периода (в избраната валута).',
                      'The initial capital invested at the start of the period (in the selected currency).'
                    )}
                  />
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-xs font-mono font-bold text-ink-faint">{sym.trim()}</span>
                  <input
                    type="number"
                    step="100"
                    min="0"
                    value={startingPrincipal}
                    onChange={e => setStartingPrincipal(e.target.value)}
                    className="w-full bg-card border border-border rounded-xl pl-8 pr-3 py-2 text-xs font-mono font-bold text-ink focus:outline-none focus:border-emerald-500/50"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="flex items-center text-[11px] font-bold text-ink-muted mb-1">
                    <span>{tx('Цена на акция:', 'Share Price:')}</span>
                    <FieldInfoTip
                      text={tx(
                        'Текущата пазарна цена на 1 акция или ETF дял.',
                        'Current market price per share or ETF unit.'
                      )}
                    />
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
                  <label className="flex items-center text-[11px] font-bold text-ink-muted mb-1">
                    <span>{tx('Брой акции:', 'Shares:')}</span>
                    <FieldInfoTip
                      text={tx(
                        'Началният брой акции/дялове, които притежавате или купувате.',
                        'Initial number of shares or units held or purchased.'
                      )}
                    />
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
              </div>
            )}

            <div>
              <label className="flex items-center text-[11px] font-bold text-ink-muted mb-1">
                <span>{tx('Начална дивидентна доходност:', 'Initial Annual Dividend Yield:')}</span>
                <FieldInfoTip
                  text={tx(
                    'Началната годишна дивидентна доходност (%). Зарежда се автоматично при избор на тикер.',
                    'Initial annual dividend yield (%). Auto-populated when a ticker is loaded.'
                  )}
                />
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={divYieldPct}
                  onChange={e => setDivYieldPct(e.target.value)}
                  className="w-full bg-card border border-border rounded-xl pl-3 pr-7 py-2 text-xs font-mono font-bold text-emerald-400 focus:outline-none focus:border-emerald-500/50"
                />
                <span className="absolute right-3 top-2 text-xs font-mono font-bold text-ink-faint">%</span>
              </div>
            </div>

            {/* ROW 2: Distribution Frequency | Annual Contribution | Expected Annual Dividend Amount Increase % */}
            <div>
              <label className="flex items-center text-[11px] font-bold text-ink-muted mb-1">
                <span>{tx('Честота на изплащане:', 'Distribution Frequency:')}</span>
                <FieldInfoTip
                  text={tx(
                    'Колко пъти годишно се изплаща дивидентът (годишно, полугодишно, тримесечно, месечно и т.н.).',
                    'How often dividends are paid each year (annually, semi-annually, quarterly, monthly, etc.).'
                  )}
                />
              </label>
              <select
                value={frequency}
                onChange={e => setFrequency(e.target.value as Frequency)}
                className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs font-bold text-ink focus:outline-none focus:border-emerald-500/50 cursor-pointer"
              >
                {(Object.keys(FREQ_LABELS) as Frequency[]).map(k => (
                  <option key={k} value={k}>
                    {tx(FREQ_LABELS[k].bg, FREQ_LABELS[k].en)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="flex items-center text-[11px] font-bold text-ink-muted mb-1">
                <span>{tx('Годишна вноска:', 'Annual Contribution:')}</span>
                <FieldInfoTip
                  text={tx(
                    'Допълнителната сума, която планирате да довнасяте всяка година в инвестицията.',
                    'Additional amount you plan to contribute to the investment each year.'
                  )}
                />
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2 text-xs font-mono font-bold text-ink-faint">{sym.trim()}</span>
                <input
                  type="number"
                  step="100"
                  min="0"
                  value={annualContrib}
                  onChange={e => setAnnualContrib(e.target.value)}
                  className="w-full bg-card border border-border rounded-xl pl-8 pr-3 py-2 text-xs font-mono font-bold text-ink focus:outline-none focus:border-emerald-500/50"
                />
              </div>
            </div>

            <div>
              <label className="flex items-center text-[11px] font-bold text-ink-muted mb-1">
                <span>{tx('Очакван годишен ръст на дивидента (%):', 'Expected Annual Dividend Increase % (per year):')}</span>
                <FieldInfoTip
                  text={tx(
                    'Очакваният среден годишен ръст на дивидента на акция (в %). Напр. 3%–7% за стабилни дивидентни компании.',
                    'Expected average annual dividend growth per share (%). Typically 3%–7% for established dividend growers.'
                  )}
                />
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.1"
                  value={divGrowthPct}
                  onChange={e => setDivGrowthPct(e.target.value)}
                  className="w-full bg-card border border-border rounded-xl pl-3 pr-7 py-2 text-xs font-mono font-bold text-ink focus:outline-none focus:border-emerald-500/50"
                />
                <span className="absolute right-3 top-2 text-xs font-mono font-bold text-ink-faint">%</span>
              </div>
            </div>

            {/* ROW 3: DRIP | Dividend Tax Rate | Expected Annual Share Price Appreciation % */}
            <div>
              <label className="flex items-center text-[11px] font-bold text-ink-muted mb-1">
                <span>DRIP:</span>
                <FieldInfoTip
                  text={tx(
                    'Dividend Reinvestment Plan — при Да нетният дивидент автоматично купува нови дялове и ускорява сложната лихва.',
                    'Dividend Reinvestment Plan — when enabled, net dividends automatically purchase additional shares to accelerate compounding.'
                  )}
                />
              </label>
              <select
                value={drip ? 'yes' : 'no'}
                onChange={e => setDrip(e.target.value === 'yes')}
                className="w-full bg-card border border-border rounded-xl px-3 py-2 text-xs font-bold text-ink focus:outline-none focus:border-emerald-500/50 cursor-pointer"
              >
                <option value="yes">{tx('Да (Реинвестиране)', 'Yes (Reinvest)')}</option>
                <option value="no">{tx('Не (Кеш)', 'No (Cash)')}</option>
              </select>
            </div>

            <div>
              <label className="flex items-center text-[11px] font-bold text-ink-muted mb-1">
                <span>{tx('Данък върху дивидентите:', 'Dividend Tax Rate:')}</span>
                <FieldInfoTip
                  text={tx(
                    'Данъчната ставка върху дивидентите (%). Напр. 5% в България, 15% за US акции с W-8BEN, 0% при акумулиращ UCITS ETF.',
                    'Dividend withholding / income tax rate (%). E.g. 5% in Bulgaria, 15% for US stocks with W-8BEN, 0% for accumulating UCITS ETFs.'
                  )}
                />
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="1"
                  min="0"
                  max="100"
                  value={taxRatePct}
                  onChange={e => setTaxRatePct(e.target.value)}
                  className="w-full bg-card border border-border rounded-xl pl-3 pr-7 py-2 text-xs font-mono font-bold text-ink focus:outline-none focus:border-emerald-500/50"
                />
                <span className="absolute right-3 top-2 text-xs font-mono font-bold text-ink-faint">%</span>
              </div>
            </div>

            <div>
              <label className="flex items-center text-[11px] font-bold text-ink-muted mb-1">
                <span>{tx('Очакван годишен ръст на цената (%):', 'Expected Annual Share Price Appreciation % (per year):')}</span>
                <FieldInfoTip
                  text={tx(
                    'Очакваният годишен ръст на цената на самата акция/ETF (без дивидентите).',
                    'Expected annual share/ETF price appreciation excluding dividends.'
                  )}
                />
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.1"
                  value={priceGrowthPct}
                  onChange={e => setPriceGrowthPct(e.target.value)}
                  className="w-full bg-card border border-border rounded-xl pl-3 pr-7 py-2 text-xs font-mono font-bold text-ink focus:outline-none focus:border-emerald-500/50"
                />
                <span className="absolute right-3 top-2 text-xs font-mono font-bold text-ink-faint">%</span>
              </div>
            </div>

            {/* ROW 4: empty | Tax-Exempt Dividend Income Allowed Per Year | Years Invested */}
            <div className="hidden md:block" />

            <div>
              <label className="flex items-center text-[11px] font-bold text-ink-muted mb-1">
                <span>{tx('Необлагаем дивидент годишно:', 'Tax-Exempt Dividend Income Allowed Per Year:')}</span>
                <FieldInfoTip
                  text={tx(
                    'Годишна необлагаема сума от дивиденти (ако ползвате данъчно облекчение). Облага се само доходът над този праг.',
                    'Annual tax-free dividend allowance (if applicable). Only dividend income above this threshold is taxed.'
                  )}
                />
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2 text-xs font-mono font-bold text-ink-faint">{sym.trim()}</span>
                <input
                  type="number"
                  step="100"
                  min="0"
                  value={taxExemptAnnual}
                  onChange={e => setTaxExemptAnnual(e.target.value)}
                  className="w-full bg-card border border-border rounded-xl pl-8 pr-3 py-2 text-xs font-mono font-bold text-ink focus:outline-none focus:border-emerald-500/50"
                />
              </div>
            </div>

            <div>
              <label className="flex items-center text-[11px] font-bold text-ink-muted mb-1">
                <span>{tx('Инвестиционен хоризонт (години):', 'Years Invested:')}</span>
                <FieldInfoTip
                  text={tx(
                    'Инвестиционният хоризонт в години (от 1 до 50 години), за който се изчислява прогнозата.',
                    'Investment time horizon in years (1 to 50 years) for the projection.'
                  )}
                />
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
          </div>

          {/* Action Buttons: RESET + CALCULATE DIVIDENDS > */}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={resetDefaults}
              className="px-4 py-2 rounded-xl border border-border bg-card hover:bg-card-hover text-xs font-black uppercase text-ink-muted hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{tx('Нулирай', 'Reset')}</span>
            </button>
            <button
              type="button"
              onClick={() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-black uppercase inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Calculator className="w-3.5 h-3.5" />
              <span>{tx('Изчисли дивиденти', 'Calculate Dividends')} &rsaquo;</span>
            </button>
          </div>
        </div>

        {/* SECTION 2: "Your Dividend Portfolio After X Years" + 6 KPI Cards */}
        {finalRow && (
          <div ref={resultsRef} className="space-y-4">
            <h3 className="text-base sm:text-lg font-black text-ink">
              {tx(
                `Вашето дивидентно портфолио след ${parsedYears} ${parsedYears === 1 ? 'година' : 'години'}`,
                `Your Dividend Portfolio After ${parsedYears} ${parsedYears === 1 ? 'Year' : 'Years'}`
              )}
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="rounded-xl border border-border bg-bg/50 p-3.5 text-center">
                <div className="text-[10px] font-black uppercase text-ink-faint">{tx('Краен баланс', 'Ending Balance')}</div>
                <div className="text-base sm:text-lg font-black font-mono text-ink mt-1">
                  {fmtMoney(finalRow.totalValue)}
                </div>
              </div>

              <div className="rounded-xl border border-border bg-bg/50 p-3.5 text-center">
                <div className="text-[10px] font-black uppercase text-ink-faint">{tx('Обща доходност', 'Total Return')}</div>
                <div className="text-base sm:text-lg font-black font-mono text-emerald-400 mt-1">
                  {totalReturnPct.toFixed(2)}%
                </div>
              </div>

              <div className="rounded-xl border border-border bg-bg/50 p-3.5 text-center">
                <div className="text-[10px] font-black uppercase text-ink-faint">{tx('Средногодишна (CAGR)', 'Average Annual Return')}</div>
                <div className="text-base sm:text-lg font-black font-mono text-ink mt-1">
                  {avgAnnualReturnPct.toFixed(2)}%
                </div>
              </div>

              <div className="rounded-xl border border-border bg-bg/50 p-3.5 text-center">
                <div className="text-[10px] font-black uppercase text-ink-faint">{tx('Годишен дивидент', 'Annual Dividend Income')}</div>
                <div className="text-base sm:text-lg font-black font-mono text-emerald-400 mt-1">
                  {fmtMoney(finalRow.shares * initialAnnualDivPerShare * Math.pow(1 + parsedDivGrowth, parsedYears))}
                </div>
                <div className="text-[10px] font-mono text-ink-faint mt-0.5">
                  {tx(`Г${parsedYears} нето:`, `Y${parsedYears} net:`)} {fmtMoney(finalRow.annualDivNet)}
                </div>
              </div>

              <div className="rounded-xl border border-border bg-bg/50 p-3.5 text-center">
                <div className="text-[10px] font-black uppercase text-ink-faint">
                  {tx(`Общо дивиденти за ${parsedYears} г.`, `Total Dividend Payments Over ${parsedYears} Yrs`)}
                </div>
                <div className="text-base sm:text-lg font-black font-mono text-indigo-400 mt-1">
                  {fmtMoney(finalRow.cumulativeDivGross)}
                </div>
                <div className="text-[10px] font-mono text-ink-faint mt-0.5">
                  {tx('Нето:', 'Net:')} {fmtMoney(finalRow.cumulativeDivNet)}
                </div>
              </div>

              <div className="rounded-xl border border-border bg-bg/50 p-3.5 text-center">
                <div className="text-[10px] font-black uppercase text-ink-faint">Yield On Cost</div>
                <div className="text-base sm:text-lg font-black font-mono text-emerald-400 mt-1">
                  {finalRow.yieldOnCostPct.toFixed(2)}%
                </div>
              </div>
            </div>

            {/* SECTION 3: 3 Stacked Line Charts (Portfolio Balance, Dividend Income, Yield On Cost) */}
            <div className="rounded-2xl border border-border bg-bg/40 p-4 space-y-3">
              {activeHoverRow && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-card/80 border border-border/60 px-3.5 py-2 text-xs font-mono">
                  <span className="font-black text-ink">{tx('Година', 'Year')} {activeHoverRow.year}</span>
                  <span className="text-amber-400">
                    {tx('Баланс на портфолиото:', 'Portfolio Balance:')} <strong>{fmtMoney(activeHoverRow.totalValue)}</strong>
                  </span>
                  <span className="text-rose-400">
                    {tx('Дивидентен доход:', 'Dividend Income:')} <strong>{fmtMoney(activeHoverRow.annualDivGross)}</strong>{' '}
                    <span className="text-ink-faint">({tx('Нето:', 'Net:')} {fmtMoney(activeHoverRow.annualDivNet)})</span>
                  </span>
                  <span className="text-indigo-400">
                    Yield On Cost: <strong>{activeHoverRow.yieldOnCostPct.toFixed(2)}%</strong>
                  </span>
                </div>
              )}

              <SvgLineChart
                title={tx('Баланс на портфолиото', 'Portfolio Balance')}
                yLabel={`${tx('Общо', 'Total')} (${sym.trim()})`}
                color="#d97706"
                values={simulation.rows.map(r => r.totalValue)}
                years={simulation.rows.map(r => r.year)}
                formatY={v => fmtMoney(v)}
                hoveredYear={hoveredYear}
                onHoverYear={setHoveredYear}
              />

              <SvgLineChart
                title={tx('Дивидентен доход', 'Dividend Income')}
                yLabel={`${tx('Общо', 'Total')} (${sym.trim()})`}
                color="#e11d48"
                values={simulation.rows.map(r => r.annualDivGross)}
                years={simulation.rows.map(r => r.year)}
                formatY={v => fmtMoney(v)}
                hoveredYear={hoveredYear}
                onHoverYear={setHoveredYear}
              />

              <SvgLineChart
                title="Yield On Cost"
                yLabel="Yield On Cost (%)"
                color="#4f46e5"
                values={simulation.rows.map(r => r.yieldOnCostPct)}
                years={simulation.rows.map(r => r.year)}
                formatY={v => `${v.toFixed(0)}%`}
                hoveredYear={hoveredYear}
                onHoverYear={setHoveredYear}
              />
            </div>

            {/* SECTION 4: Year-by-Year Schedule Table */}
            <div className="rounded-2xl border border-border bg-bg/40 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-border/60 flex items-center gap-2 text-xs font-black uppercase tracking-wider text-ink">
                <Layers className="w-3.5 h-3.5 text-indigo-400" />
                <span>{tx('Годишна разбивка (Dividend Schedule)', 'Yearly Dividend Schedule')}</span>
              </div>
              <div className="overflow-x-auto max-h-72">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-card border-b border-border text-[10px] font-black uppercase text-ink-muted">
                    <tr>
                      <th className="py-2.5 px-3">{tx('Година', 'Year')}</th>
                      <th className="py-2.5 px-3 text-right">{tx('Вложен капитал', 'Cost Basis')}</th>
                      <th className="py-2.5 px-3 text-right">{tx('Годишен дивидент (нето)', 'Annual Dividend (Net)')}</th>
                      <th className="py-2.5 px-3 text-right">{tx('Натрупани дивиденти', 'Cumulative Dividends')}</th>
                      <th className="py-2.5 px-3 text-right">Yield On Cost</th>
                      <th className="py-2.5 px-3 text-right">{tx('Краен баланс', 'Ending Balance')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40 font-mono">
                    {simulation.rows.map(r => (
                      <tr key={r.year} className="hover:bg-card-hover/60">
                        <td className="py-2 px-3 font-bold text-ink">{tx('Година', 'Year')} {r.year}</td>
                        <td className="py-2 px-3 text-right text-ink-muted">{fmtMoney(r.costBasis)}</td>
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
        )}
      </div>
    </div>
  );
}
