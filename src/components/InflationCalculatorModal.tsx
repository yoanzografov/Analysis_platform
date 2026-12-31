import React, { useMemo, useState, useRef } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import {
  Flame,
  X,
  ExternalLink,
  Download,
  Info,
  HelpCircle,
  ChevronDown,
  RotateCcw,
  ShieldAlert,
  TrendingUp,
  Target,
  Wallet,
} from 'lucide-react';
import cpiBgRaw from '../../data/cpi-bg.json';
import sxr8Raw from '../../data/sxr8.json';
import {
  CpiDataset,
  Sxr8Dataset,
  SXR8_MIN_MONTH,
  calculateInflationComparison,
  diffMonths,
  formatYm,
  parseYm,
  subtractMonths,
} from '../utils/inflationCalculator';
import { AppLanguage, useLanguage } from '../contexts/LanguageContext';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  baseCurrency?: 'USD' | 'EUR';
  standalone?: boolean;
}

type ValueDisplayMode = 'real' | 'nominal';
type TaxMode = '0' | '10' | 'custom';

const CPI_DATASET = cpiBgRaw as CpiDataset;
const SXR8_DATASET = sxr8Raw as Sxr8Dataset;

const BG_MONTHS = [
  'Януари',
  'Февруари',
  'Март',
  'Април',
  'Май',
  'Юни',
  'Юли',
  'Август',
  'Септември',
  'Октомври',
  'Ноември',
  'Декември',
];

const EN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const BG_MONTHS_SHORT = [
  'Яну',
  'Фев',
  'Мар',
  'Апр',
  'Май',
  'Юни',
  'Юли',
  'Авг',
  'Сеп',
  'Окт',
  'Ное',
  'Дек',
];

const EN_MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function formatEur(val: number | null | undefined, decimals = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);
  const formatted = abs
    .toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })
    .replace(/,/g, ' ');
  return `${sign}${formatted} EUR`;
}

function formatAxisEur(val: number): string {
  if (!Number.isFinite(val)) return '';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1e6) return `${sign}€${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}€${(abs / 1e3).toFixed(abs >= 100e3 ? 0 : 1)}K`;
  return `${sign}€${abs.toFixed(0)}`;
}

function formatMonthLabel(ym: string, lang: AppLanguage): string {
  const { year, month } = parseYm(ym);
  if (!year || !month || month < 1 || month > 12) return ym;
  const list = lang === 'en' ? EN_MONTHS : BG_MONTHS;
  return `${list[month - 1]} ${year}`;
}

function formatMonthShortLabel(ym: string, lang: AppLanguage): string {
  const { year, month } = parseYm(ym);
  if (!year || !month || month < 1 || month > 12) return ym;
  const list = lang === 'en' ? EN_MONTHS_SHORT : BG_MONTHS_SHORT;
  return `${list[month - 1]} '${String(year).slice(-2)}`;
}

function formatSignedPct(val: number | null | undefined, decimals = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(decimals)}%`;
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const esc = (c: string | number) => `"${String(c ?? '').replace(/"/g, '""')}"`;
  const body = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + body], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function InfoTip({
  text,
  align = 'center',
  position = 'top',
}: {
  text: string;
  align?: 'left' | 'center' | 'right';
  position?: 'top' | 'bottom';
}) {
  const { tx } = useLanguage();
  const [open, setOpen] = useState(false);
  const posClass =
    align === 'left'
      ? 'left-0'
      : align === 'right'
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';
  const vertClass = position === 'bottom' ? 'top-full mt-2' : 'bottom-full mb-2';

  return (
    <span
      className="relative inline-flex items-center ml-1 align-middle"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onBlur={() => setOpen(false)}
        aria-label={tx('Информация', 'Information')}
        className="w-4 h-4 rounded-full inline-flex items-center justify-center bg-indigo-500/10 text-indigo-400 hover:bg-indigo-500/25 hover:text-indigo-300 border border-indigo-500/25 transition-colors cursor-pointer"
      >
        <Info className="w-2.5 h-2.5" />
      </button>
      {open && (
        <span
          className={`absolute ${posClass} ${vertClass} z-50 w-64 sm:w-72 rounded-xl border border-border bg-slate-950/95 text-slate-100 px-3 py-2.5 text-[11px] font-medium normal-case tracking-normal leading-relaxed shadow-2xl pointer-events-none text-left whitespace-normal`}
        >
          {text}
        </span>
      )}
    </span>
  );
}

export default function InflationCalculatorModal({
  isOpen,
  onClose,
  standalone = false,
}: Props) {
  const { tx, lang } = useLanguage();
  const monthNames = lang === 'en' ? EN_MONTHS : BG_MONTHS;
  // Strictly sorted available months from data/cpi-bg.json
  const availableMonths = useMemo(
    () => Object.keys(CPI_DATASET.data).sort((a, b) => a.localeCompare(b)),
    []
  );
  const firstAvailableMonth = availableMonths[0] || '1996-12';
  const lastAvailableMonth = availableMonths[availableMonths.length - 1] || '2026-11';

  const monthsByYear = useMemo(() => {
    const map = new Map<number, number[]>();
    for (const ym of availableMonths) {
      const { year, month } = parseYm(ym);
      const list = map.get(year) || [];
      list.push(month);
      map.set(year, list);
    }
    return map;
  }, [availableMonths]);

  const availableYearsDesc = useMemo<number[]>(
    () => Array.from<number>(monthsByYear.keys()).sort((a, b) => b - a),
    [monthsByYear]
  );

  // Latest SXR8 info for footer
  const latestSxr8Info = useMemo(() => {
    const keys = Object.keys(SXR8_DATASET.data).sort((a, b) => a.localeCompare(b));
    const latestMonth = keys[keys.length - 1] || '';
    const latestPrice = latestMonth ? SXR8_DATASET.data[latestMonth] : null;
    return { latestMonth, latestPrice };
  }, []);

  const defaultStart10Y = useMemo(() => {
    const cand = subtractMonths(lastAvailableMonth, 120);
    return CPI_DATASET.data[cand] !== undefined ? cand : firstAvailableMonth;
  }, [lastAvailableMonth, firstAvailableMonth]);

  // ─── Calculator Inputs ───
  const [amountInput, setAmountInput] = useState<string>('10000');
  const [startDate, setStartDate] = useState<string>(defaultStart10Y);
  const [endDate, setEndDate] = useState<string>(lastAvailableMonth);
  const [bondYieldInput, setBondYieldInput] = useState<string>('4.0');
  const [taxMode, setTaxMode] = useState<TaxMode>('0');
  const [customTaxInput, setCustomTaxInput] = useState<string>('15');

  // ─── Chart Controls & Guide ───
  const [displayMode, setDisplayMode] = useState<ValueDisplayMode>('real');
  const [showCash, setShowCash] = useState<boolean>(true);
  const [showBonds, setShowBonds] = useState<boolean>(true);
  const [showSxr8, setShowSxr8] = useState<boolean>(true);
  const [showGuide, setShowGuide] = useState<boolean>(false);
  const amountInputRef = useRef<HTMLInputElement>(null);

  const parsedAmount = useMemo(() => {
    const n = parseFloat(amountInput.replace(/\s+/g, '').replace(/,/g, '.'));
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [amountInput]);

  const parsedBondYield = useMemo(() => {
    const n = parseFloat(bondYieldInput.replace(/,/g, '.'));
    return Number.isFinite(n) ? n : 0;
  }, [bondYieldInput]);

  const effectiveTaxRate = useMemo(() => {
    if (taxMode === '0') return 0;
    if (taxMode === '10') return 10;
    const n = parseFloat(customTaxInput.replace(/,/g, '.'));
    return Number.isFinite(n) ? Math.min(99, Math.max(0, n)) : 0;
  }, [taxMode, customTaxInput]);

  const activePresetYears = useMemo(() => {
    const diff = diffMonths(startDate, endDate);
    if (diff === 60) return 5;
    if (diff === 120) return 10;
    if (diff === 180) return 15;
    if (diff === 240) return 20;
    return null;
  }, [startDate, endDate]);

  const applyQuickPeriod = (yearsBack: number) => {
    const exactMonths = yearsBack * 12;
    const targetStart = subtractMonths(endDate, exactMonths);
    if (CPI_DATASET.data[targetStart] !== undefined) {
      setStartDate(targetStart);
    } else if (targetStart < firstAvailableMonth) {
      setStartDate(firstAvailableMonth);
    } else {
      // Find nearest available month in dataset
      const nearest = availableMonths.find((m) => m >= targetStart) || firstAvailableMonth;
      setStartDate(nearest);
    }
  };

  const handleStartChange = (nextYear: number, nextMonth: number) => {
    const mos = monthsByYear.get(nextYear) || [1];
    const resolvedMonth = mos.includes(nextMonth) ? nextMonth : mos[0];
    const nextYm = formatYm(nextYear, resolvedMonth);
    if (nextYm < endDate) {
      setStartDate(nextYm);
    } else {
      // Push start 1 month before endDate if user picks >= endDate
      const prev = subtractMonths(endDate, 1);
      if (CPI_DATASET.data[prev] !== undefined) setStartDate(prev);
    }
  };

  const handleEndChange = (nextYear: number, nextMonth: number) => {
    const mos = monthsByYear.get(nextYear) || [1];
    const resolvedMonth = mos.includes(nextMonth) ? nextMonth : mos[mos.length - 1];
    const nextYm = formatYm(nextYear, resolvedMonth);
    if (nextYm > startDate) {
      setEndDate(nextYm);
    } else {
      const prevStart = subtractMonths(nextYm, 12);
      setEndDate(nextYm);
      setStartDate(CPI_DATASET.data[prevStart] !== undefined ? prevStart : firstAvailableMonth);
    }
  };

  const handleReset = () => {
    setAmountInput('');
    setEndDate(lastAvailableMonth);
    setStartDate(defaultStart10Y);
    setBondYieldInput('0');
    setTaxMode('0');
    setCustomTaxInput('');
    setDisplayMode('real');
    setShowCash(true);
    setShowBonds(true);
    setShowSxr8(true);
    setTimeout(() => {
      amountInputRef.current?.focus();
    }, 30);
  };

  const handleLoadExample = () => {
    setAmountInput('10000');
    setEndDate(lastAvailableMonth);
    setStartDate(defaultStart10Y);
    setBondYieldInput('4.0');
    setTaxMode('0');
    setCustomTaxInput('15');
    setDisplayMode('real');
    setShowCash(true);
    setShowBonds(true);
    setShowSxr8(true);
  };

  const result = useMemo(
    () =>
      calculateInflationComparison({
        amount: parsedAmount,
        startDate,
        endDate,
        bondYield: parsedBondYield,
        taxRate: effectiveTaxRate,
        cpiMap: CPI_DATASET.data,
        sxr8Map: SXR8_DATASET.data,
      }),
    [parsedAmount, startDate, endDate, parsedBondYield, effectiveTaxRate]
  );

  const chartData = useMemo(() => {
    if (!result) return [];
    return result.monthlySeries.map((pt) => ({
      month: pt.month,
      label: formatMonthShortLabel(pt.month, lang),
      fullLabel: formatMonthLabel(pt.month, lang),
      cash: displayMode === 'real' ? pt.cashReal : pt.cashNominal,
      bonds: displayMode === 'real' ? pt.bondReal : pt.bondNominal,
      sxr8:
        pt.sxr8Nominal !== null && pt.sxr8Real !== null
          ? displayMode === 'real'
            ? pt.sxr8Real
            : pt.sxr8Nominal
          : null,
      cashLossPct: pt.cashLossPct,
      cpi: pt.cpi,
    }));
  }, [result, displayMode, lang]);

  const handleExportCsv = () => {
    if (!result) return;
    downloadCsv(
      `inflation_bg_eur_${result.startDate}_to_${result.endDate}.csv`,
      [
        tx('Месец', 'Month'),
        tx('CPI Индекс (BG)', 'CPI Index (BG)'),
        tx('Кеш Номинално (EUR)', 'Cash Nominal (EUR)'),
        tx('Кеш Реално (EUR)', 'Cash Real (EUR)'),
        tx('Загуба на кеша (%)', 'Cash Loss (%)'),
        tx(`Облигации ${result.bondYield}% Номинално (EUR)`, `Bonds ${result.bondYield}% Nominal (EUR)`),
        tx(`Облигации ${result.bondYield}% Реално (EUR)`, `Bonds ${result.bondYield}% Real (EUR)`),
        tx('SXR8.DE Цена (EUR)', 'SXR8.DE Price (EUR)'),
        tx('SXR8 Номинално (EUR)', 'SXR8 Nominal (EUR)'),
        tx('SXR8 Реално (EUR)', 'SXR8 Real (EUR)'),
      ],
      result.monthlySeries.map((pt) => [
        pt.month,
        pt.cpi.toFixed(2),
        pt.cashNominal.toFixed(2),
        pt.cashReal.toFixed(2),
        (-pt.cashLossPct).toFixed(2),
        pt.bondNominal.toFixed(2),
        pt.bondReal.toFixed(2),
        pt.sxr8Price !== null ? pt.sxr8Price.toFixed(2) : '',
        pt.sxr8Nominal !== null ? pt.sxr8Nominal.toFixed(2) : '',
        pt.sxr8Real !== null ? pt.sxr8Real.toFixed(2) : '',
      ])
    );
  };

  if (!isOpen) return null;

  const { year: startYr, month: startMo } = parseYm(startDate);
  const { year: endYr, month: endMo } = parseYm(endDate);

  const clampedRemainingPct = result ? Math.min(100, Math.max(0, result.remainingPercentage)) : 0;
  const clampedLostPct = result ? Math.min(100, Math.max(0, result.lostPercentage)) : 0;

  return (
    <div
      className={
        standalone
          ? 'w-full py-2 sm:py-4 font-sans'
          : 'fixed inset-0 z-[1000000] flex items-center justify-center p-2 sm:p-4 bg-bg/85 backdrop-blur-md font-sans'
      }
      onClick={standalone ? undefined : onClose}
    >
      <div
        className={
          standalone
            ? 'w-full max-w-[1320px] mx-auto bg-card border border-border rounded-3xl shadow-2xl overflow-hidden flex flex-col'
            : 'w-full max-w-[1320px] max-h-[92dvh] bg-card border border-border rounded-3xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-150'
        }
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-border bg-card/95">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 shrink-0">
              <Flame className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black text-ink tracking-tight">
                {tx(
                  'Калкулатор за инфлация и покупателна способност (България / EUR)',
                  'Inflation & Purchasing Power Calculator (Bulgaria / EUR)'
                )}
              </h2>
              <p className="text-[11px] text-ink-faint">
                {tx(
                  `Истински месечни данни: Eurostat ХИПЦ (${CPI_DATASET.baseUnit}) за България и реални цени на SXR8.DE (iShares Core S&P 500 UCITS ETF)`,
                  `Real monthly data: Eurostat HICP (${CPI_DATASET.baseUnit}) for Bulgaria and historical prices of SXR8.DE (iShares Core S&P 500 UCITS ETF)`
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                showGuide
                  ? 'bg-indigo-600 text-white border-indigo-500'
                  : 'bg-indigo-500/10 hover:bg-indigo-500/20 border-indigo-500/30 text-indigo-400'
              }`}
              title={tx('Отвори / затвори упътването за калкулатора', 'Toggle calculator guide')}
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>{tx('Упътване', 'Guide')}</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="px-2.5 py-1.5 rounded-xl bg-bg hover:bg-card-hover border border-border text-xs font-bold text-ink-muted hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
              title={tx('Изчисти и нулирай полетата', 'Clear and reset fields')}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{tx('Нулирай', 'Reset')}</span>
            </button>

            {!standalone && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    window.open(`${window.location.origin}${window.location.pathname}#inflation-calculator`, '_blank')
                  }
                  className="px-2.5 py-1.5 text-[11px] font-bold text-rose-400 hover:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 rounded-xl transition-colors cursor-pointer inline-flex items-center gap-1"
                  title={tx('Отвори в нов прозорец', 'Open in new window')}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{tx('Нов прозорец', 'New Window')}</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="p-1.5 rounded-xl border border-border bg-bg text-ink-faint hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
                  title={tx('Затвори', 'Close')}
                >
                  <X className="w-5 h-5" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Main Content */}
        <div className={standalone ? 'p-4 sm:p-6 space-y-6' : 'flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-6'}>
          {/* ─── COLLAPSIBLE GUIDE / INFO PANEL ─── */}
          {showGuide && (
            <div className="rounded-2xl border border-indigo-500/35 bg-indigo-500/10 p-4 sm:p-5 space-y-4 text-xs animate-in fade-in duration-150">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-black text-ink flex items-center gap-2">
                    <HelpCircle className="w-4 h-4 text-indigo-400" />
                    <span>
                      {tx(
                        'Как работи Калкулаторът за инфлация (България / EUR)',
                        'How the Inflation Calculator (Bulgaria / EUR) Works'
                      )}
                    </span>
                  </h3>
                  <p className="text-[11px] text-ink-muted">
                    {tx(
                      'Измерва реалната загуба на покупателна способност в България по официалния месечен ХИПЦ индекс на ',
                      'Measures real purchasing power erosion in Bulgaria using the official monthly HICP CPI index from '
                    )}
                    <strong>Eurostat ({CPI_DATASET.baseUnit})</strong>
                    {tx(' и я сравнява с ', ' and compares it against ')}
                    <strong>{tx('Държавни облигации', 'Government Bonds')}</strong>
                    {tx(' и ', ' and ')}
                    <strong>SXR8.DE (S&P 500 UCITS ETF {tx('в EUR', 'in EUR')})</strong>.{' '}
                    {tx('Всички данни са 100% реални исторически стойности.', 'All figures are 100% real historical values.')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="p-1 rounded-lg text-ink-faint hover:text-ink hover:bg-card cursor-pointer shrink-0"
                  title={tx('Скрий упътването', 'Hide guide')}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* What exactly is measured */}
              <div className="rounded-xl bg-card/90 border border-indigo-500/25 p-3.5 sm:p-4 space-y-2">
                <div className="font-black text-indigo-400 uppercase text-[11px] tracking-wider">
                  {tx('Какво точно измерва този калкулатор?', 'What exactly does this calculator measure?')}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1.5 text-ink-muted leading-relaxed">
                  <div>
                    • <strong className="text-ink">{tx('Ерозията на покупателната способност на кеша:', 'Cash purchasing power erosion:')}</strong>{' '}
                    {tx(
                      'колко реално губят парите, държани в брой или на разплащателна сметка в България (по официалния ХИПЦ индекс на Eurostat).',
                      'how much real value money loses when held in cash or a checking account in Bulgaria (per official Eurostat HICP).'
                    )}
                  </div>
                  <div>
                    • <strong className="text-ink">{tx('Натрупаната и средногодишната инфлация:', 'Cumulative and annualized inflation:')}</strong>{' '}
                    {tx(
                      'с колко % общо и на годишна база са поскъпнали потребителските стоки и услуги, и каква сума днес е нужна за същите покупки.',
                      'by what % consumer goods and services rose in total and annualized terms, and how much money is needed today for the same basket.'
                    )}
                  </div>
                  <div>
                    • <strong className="text-ink">{tx('Break-even доходността (прага на запазване):', 'Break-even return (preservation threshold):')}</strong>{' '}
                    {tx(
                      'каква минимална брутна годишна доходност преди данък (0%, 10% или ръчен) ти трябва, само за да не губиш реална стойност.',
                      'the minimum pre-tax gross annual return (at 0%, 10%, or custom tax) required just to avoid losing real value.'
                    )}
                  </div>
                  <div>
                    • <strong className="text-ink">{tx('Реалния резултат на инвестициите спрямо инфлацията:', 'Real investment performance vs. inflation:')}</strong>{' '}
                    {tx(
                      'месец по месец сравнява Кеш, Държавни облигации и SXR8.DE (S&P 500 EUR) по реална покупателна способност, реален CAGR и спред спрямо инфлацията.',
                      'compares Cash, Government Bonds, and SXR8.DE (S&P 500 EUR) month by month by real purchasing power, real CAGR, and spread vs. inflation.'
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="rounded-xl bg-card/80 border border-border/70 p-3.5 space-y-1.5">
                  <div className="font-black text-indigo-400 uppercase text-[11px]">{tx('1. Какво се попълва', '1. Inputs')}</div>
                  <ul className="space-y-1 text-ink-muted leading-relaxed list-disc pl-4">
                    <li>
                      <strong>{tx('Начална сума (EUR):', 'Initial Amount (EUR):')}</strong>{' '}
                      {tx('сумата, която сравняваш (напр. 10 000 EUR).', 'the amount you are comparing (e.g., 10,000 EUR).')}
                    </li>
                    <li>
                      <strong>{tx('Период:', 'Time Period:')}</strong>{' '}
                      {tx(
                        'бърз бутон (5 / 10 / 15 / 20 г.) или ръчни начален и краен месец. За SXR8.DE избери Юни 2010 г. или по-късно.',
                        'quick preset (5 / 10 / 15 / 20Y) or custom start/end month. For SXR8.DE, select June 2010 or later.'
                      )}
                    </li>
                    <li>
                      <strong>{tx('Облигации (%):', 'Bonds (%):')}</strong>{' '}
                      {tx('годишна лихва по ДЦК (по подразбиране 4.0%).', 'annual government bond yield (default 4.0%).')}
                    </li>
                    <li>
                      <strong>{tx('Данък (Break-even):', 'Tax (Break-even):')}</strong>{' '}
                      {tx(
                        '0% за ETF на регулиран пазар в ЕС (SXR8), 10% стандартна ставка или ръчно.',
                        '0% for EU regulated-market ETFs (SXR8), 10% standard rate, or custom.'
                      )}
                    </li>
                  </ul>
                </div>

                <div className="rounded-xl bg-card/80 border border-border/70 p-3.5 space-y-1.5">
                  <div className="font-black text-emerald-400 uppercase text-[11px]">
                    {tx('2. Как да четеш картите и графиката', '2. Reading Cards & Chart')}
                  </div>
                  <ul className="space-y-1 text-ink-muted leading-relaxed list-disc pl-4">
                    <li>
                      <strong>{tx('Реални пари:', 'Real Terms:')}</strong>{' '}
                      {tx('стойността на активите, коригирана с инфлацията (истинска покупателна способност).', 'inflation-adjusted asset values (true purchasing power).')}
                    </li>
                    <li>
                      <strong>{tx('Номинални пари:', 'Nominal Terms:')}</strong>{' '}
                      {tx('сумите „на хартия“ без корекция за инфлация.', 'face-value amounts without inflation adjustment.')}
                    </li>
                    <li>
                      <strong>{tx('Пунктирана линия:', 'Dashed Line:')}</strong>{' '}
                      {tx('началната ти сума — над нея си на реална печалба, под нея губиш покупателна сила.', 'your starting amount — above it is real gain, below it is purchasing power loss.')}
                    </li>
                    <li>
                      <strong>Break-even:</strong>{' '}
                      {tx('минималната годишна доходност преди данък, нужна само за да не губиш стойност.', 'minimum pre-tax annual return needed just to preserve value.')}
                    </li>
                  </ul>
                </div>

                <div className="rounded-xl bg-card/80 border border-border/70 p-3.5 space-y-1.5">
                  <div className="font-black text-amber-400 uppercase text-[11px]">{tx('3. Таблица и формули', '3. Table & Formulas')}</div>
                  <ul className="space-y-1 text-ink-muted leading-relaxed list-disc pl-4">
                    <li>
                      <strong>{tx('Покупателна способност:', 'Purchasing Power:')}</strong>{' '}
                      {tx('Сума', 'Amount')} × (CPI<sub>{tx('начало', 'start')}</sub> / CPI<sub>{tx('край', 'end')}</sub>).
                    </li>
                    <li>
                      <strong>{tx('Реален CAGR (%):', 'Real CAGR (%):')}</strong>{' '}
                      {tx('средногодишната реална доходност след инфлация (формула на Фишер).', 'annualized real return after inflation (Fisher equation).')}
                    </li>
                    <li>
                      <strong>{tx('Спред спрямо инфлацията:', 'Spread vs. Inflation:')}</strong>{' '}
                      {tx('Номинален CAGR − Средногодишна инфлация.', 'Nominal CAGR − Annualized Inflation.')}
                    </li>
                    <li>
                      <strong>{tx('CSV експорт:', 'CSV Export:')}</strong>{' '}
                      {tx('изтегля пълната месечна история за Excel.', 'downloads the full monthly history for Excel.')}
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* ─── SECTION 2: INPUT CONTROLS PANEL ─── */}
          <div className="rounded-2xl bg-bg/60 border border-border p-4 sm:p-5 space-y-4">
            {/* Row 1: Amount + Quick Period Buttons */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
              {/* Initial Amount in EUR */}
              <div className="lg:col-span-3 space-y-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  {tx('Начална сума (EUR)', 'Initial Amount (EUR)')}
                  <InfoTip
                    align="left"
                    text={tx(
                      'Въведи началната сума в евро (напр. спестявания в кеш или стартова инвестиция), чиято реална покупателна способност искаш да изчислиш.',
                      'Enter the starting amount in euros (e.g., cash savings or an initial investment) whose real purchasing power you want to calculate.'
                    )}
                  />
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono font-black text-ink-muted text-sm">
                    €
                  </span>
                  <input
                    ref={amountInputRef}
                    type="number"
                    min="1"
                    step="any"
                    placeholder="0"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    className="w-full pl-8 pr-12 py-2.5 rounded-xl bg-card border border-border text-sm font-mono font-bold text-ink focus:outline-none focus:border-indigo-500"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-ink-faint">
                    EUR
                  </span>
                </div>
              </div>

              {/* Quick Period Buttons */}
              <div className="lg:col-span-5 space-y-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  {tx('Бърз избор на период', 'Quick Period Selection')}
                  <InfoTip
                    text={tx(
                      'Изчислява началната дата точно 60, 120, 180 или 240 месеца назад от избраната крайна дата.',
                      'Sets the start date exactly 60, 120, 180, or 240 months prior to the selected end date.'
                    )}
                  />
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {[5, 10, 15, 20].map((yrs) => {
                    const isActive = activePresetYears === yrs;
                    return (
                      <button
                        key={yrs}
                        type="button"
                        onClick={() => applyQuickPeriod(yrs)}
                        className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition-all cursor-pointer whitespace-nowrap ${
                          isActive
                            ? 'bg-indigo-600 text-white border-indigo-500 shadow-xs'
                            : 'bg-card border-border text-ink-muted hover:text-ink hover:border-indigo-500/50'
                        }`}
                      >
                        {tx(`Преди ${yrs} г.`, `${yrs}Y Ago`)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Government Bonds Annual Yield */}
              <div className="lg:col-span-4 space-y-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  {tx('Годишна доходност Облигации (%)', 'Government Bonds Annual Yield (%)')}
                  <InfoTip
                    align="right"
                    text={tx(
                      'Задай годишната лихва/доходност по Държавни ценни книжа (ДЦК), начислявана със сложна лихва по месеци за сравнение с кеша и SXR8.',
                      'Set the annual yield on government bonds, compounded monthly, to compare against cash and SXR8.'
                    )}
                  />
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      type="number"
                      step="0.1"
                      min="-10"
                      max="50"
                      value={bondYieldInput}
                      onChange={(e) => setBondYieldInput(e.target.value)}
                      className="w-full pl-3.5 pr-8 py-2.5 rounded-xl bg-card border border-border text-sm font-mono font-bold text-ink focus:outline-none focus:border-blue-500"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 font-mono font-bold text-ink-faint text-xs">
                      %
                    </span>
                  </div>
                  {[3.0, 4.0, 5.0].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setBondYieldInput(preset.toFixed(1))}
                      className={`px-2.5 py-2.5 rounded-xl border text-xs font-mono font-bold cursor-pointer transition-colors ${
                        Math.abs(parsedBondYield - preset) < 0.01
                          ? 'bg-blue-600 text-white border-blue-500'
                          : 'bg-card border-border text-ink-muted hover:text-ink'
                      }`}
                    >
                      {preset}%
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Row 2: Manual Start/End Month & Year + Tax Rate for Break-even */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end pt-3 border-t border-border/50">
              {/* Start Month / Year */}
              <div className="lg:col-span-3 space-y-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  {tx('Начален месец и година', 'Start Month & Year')}
                  <InfoTip
                    align="left"
                    text={tx(
                      'Началният месец на периода (ограничен само до реалните месеци в Eurostat ХИПЦ). За сравнение с SXR8.DE избери Юни 2010 г. или по-късно.',
                      'Starting month of the period (constrained to real Eurostat HICP months). For SXR8.DE comparison, choose June 2010 or later.'
                    )}
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={startMo}
                    onChange={(e) => handleStartChange(startYr, Number(e.target.value))}
                    className="px-2.5 py-2 rounded-xl bg-card border border-border text-xs font-bold text-ink focus:outline-none focus:border-indigo-500"
                  >
                    {(monthsByYear.get(startYr) || []).map((m) => (
                      <option key={m} value={m}>
                        {monthNames[m - 1]}
                      </option>
                    ))}
                  </select>
                  <select
                    value={startYr}
                    onChange={(e) => handleStartChange(Number(e.target.value), startMo)}
                    className="px-2.5 py-2 rounded-xl bg-card border border-border text-xs font-mono font-bold text-ink focus:outline-none focus:border-indigo-500"
                  >
                    {availableYearsDesc.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* End Month / Year */}
              <div className="lg:col-span-3 space-y-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  {tx('Краен месец и година', 'End Month & Year')}
                  <InfoTip
                    text={tx(
                      'Крайният месец на сравнението. По подразбиране е последният официално публикуван ХИПЦ индекс от Eurostat.',
                      'Ending month of the comparison. Defaults to the latest officially published Eurostat HICP index.'
                    )}
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={endMo}
                    onChange={(e) => handleEndChange(endYr, Number(e.target.value))}
                    className="px-2.5 py-2 rounded-xl bg-card border border-border text-xs font-bold text-ink focus:outline-none focus:border-indigo-500"
                  >
                    {(monthsByYear.get(endYr) || []).map((m) => (
                      <option key={m} value={m}>
                        {monthNames[m - 1]}
                      </option>
                    ))}
                  </select>
                  <select
                    value={endYr}
                    onChange={(e) => handleEndChange(Number(e.target.value), endMo)}
                    className="px-2.5 py-2 rounded-xl bg-card border border-border text-xs font-mono font-bold text-ink focus:outline-none focus:border-indigo-500"
                  >
                    {availableYearsDesc.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Tax Rate Selector for Break-even */}
              <div className="lg:col-span-6 space-y-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  {tx('Данъчна ставка за Break-even анализа', 'Tax Rate for Break-even Analysis')}
                  <InfoTip
                    align="right"
                    text={tx(
                      'Данък върху печалбата, нужен за изчисляване на минималната брутна доходност. В България печалби от ETF-и на регулиран пазар в ЕС (напр. SXR8.DE на XETRA) са с 0% данък; стандартната ставка за други активи е 10%.',
                      'Capital gains tax used to calculate minimum gross return. In Bulgaria, gains from ETFs on EU regulated markets (e.g., SXR8.DE on XETRA) are taxed at 0%; standard rate for other assets is 10%.'
                    )}
                  />
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTaxMode('0')}
                    className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                      taxMode === '0'
                        ? 'bg-emerald-600 text-white border-emerald-500'
                        : 'bg-card border-border text-ink-muted hover:text-ink'
                    }`}
                  >
                    {tx('0% (регулиран пазар в ЕС)', '0% (EU regulated market)')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTaxMode('10')}
                    className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                      taxMode === '10'
                        ? 'bg-amber-600 text-white border-amber-500'
                        : 'bg-card border-border text-ink-muted hover:text-ink'
                    }`}
                  >
                    {tx('10% (стандартна ставка)', '10% (standard rate)')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTaxMode('custom')}
                    className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                      taxMode === 'custom'
                        ? 'bg-indigo-600 text-white border-indigo-500'
                        : 'bg-card border-border text-ink-muted hover:text-ink'
                    }`}
                  >
                    {tx('Ръчно', 'Custom')}
                  </button>
                  {taxMode === 'custom' && (
                    <div className="relative w-24">
                      <input
                        type="number"
                        min="0"
                        max="99"
                        step="0.5"
                        value={customTaxInput}
                        onChange={(e) => setCustomTaxInput(e.target.value)}
                        className="w-full pl-2.5 pr-6 py-2 rounded-xl bg-card border border-indigo-500 text-xs font-mono font-bold text-ink focus:outline-none"
                      />
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-ink-faint">
                        %
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {!result ? (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-200">
              <span>
                {tx(
                  'Въведи положителна сума в EUR и избери начална дата преди крайната дата, за да се изчисли сравнението.',
                  'Enter a positive amount in EUR and select a start date prior to the end date to compute the comparison.'
                )}
              </span>
              <button
                type="button"
                onClick={handleLoadExample}
                className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer transition-colors shrink-0"
              >
                {tx('Зареди пример (€10,000 / 10 г.)', 'Load Example (€10,000 / 10Y)')}
              </button>
            </div>
          ) : (
            <>
              {/* ─── SECTION 4.1: 4 KPI CARDS ─── */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* 1. Primary Purchasing Power Card */}
                <div className="rounded-2xl bg-bg/70 border border-indigo-500/30 p-4 sm:p-5 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-indigo-400 inline-flex items-center gap-1.5">
                      <Wallet className="w-3.5 h-3.5" />
                      {tx('Реална покупателна способност', 'Real Purchasing Power')}
                      <InfoTip
                        align="left"
                        text={tx(
                          'Показва на колко „тогавашни“ евро от началната дата се равняват парите ти в брой днес: Начална сума × (CPI_начало / CPI_край).',
                          'Shows how much your cash today is worth in start-date euros: Initial Amount × (CPI_start / CPI_end).'
                        )}
                      />
                    </span>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-300">
                      {result.monthsDiff} {tx('мес.', 'mo')} ({(result.monthsDiff / 12).toFixed(1)} {tx('г.', 'yrs')})
                    </span>
                  </div>
                  <p className="text-sm sm:text-base font-bold text-ink leading-relaxed">
                    {tx('Твоите', 'Your')} <span className="font-mono text-indigo-400">{formatEur(result.amount)}</span>{' '}
                    {tx('от', 'from')}{' '}
                    <span className="underline decoration-border underline-offset-4">
                      {formatMonthLabel(result.startDate, lang)}
                    </span>{' '}
                    {tx('днес имат покупателна способност колкото', 'today have the purchasing power of')}{' '}
                    <span className="font-mono text-lg sm:text-xl font-black text-emerald-400">
                      {formatEur(result.realPurchasingPower)}
                    </span>{' '}
                    {tx('тогава.', 'back then.')}
                  </p>
                  <div className="text-[11px] font-mono text-ink-faint">
                    {tx('ХИПЦ индекс', 'HICP CPI Index')} ({CPI_DATASET.baseUnit}): {result.cpiStart.toFixed(2)} ({formatMonthShortLabel(result.startDate, lang)}) → {result.cpiEnd.toFixed(2)} ({formatMonthShortLabel(result.endDate, lang)})
                  </div>
                </div>

                {/* 2. Red Accent Card + 100% Split Progress Bar */}
                <div className="rounded-2xl bg-rose-500/10 border border-rose-500/40 p-4 sm:p-5 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-rose-400 inline-flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      {tx('Загуба от инфлация (Кеш)', 'Inflation Loss (Cash)')}
                      <InfoTip
                        align="left"
                        text={tx(
                          'Точният процент и сумата в евро, които инфлацията е изяла от покупателната способност на парите, държани в кеш/разплащателна сметка.',
                          'The exact percentage and euro amount eroded by inflation from money held in cash or a checking account.'
                        )}
                      />
                    </span>
                  </div>
                  <div className="text-sm sm:text-base font-black text-ink">
                    {tx('Изгубена покупателна способност:', 'Lost purchasing power:')}{' '}
                    <span className="font-mono text-rose-400 text-lg sm:text-xl">
                      -{result.lostPercentage.toFixed(1)}% (-{formatEur(result.lostAmount)})
                    </span>
                  </div>

                  {/* 100% width horizontal progress bar: Remaining vs Eaten by Inflation */}
                  <div className="space-y-1.5">
                    <div className="w-full h-3.5 rounded-full overflow-hidden flex bg-bg border border-border/70">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-300"
                        style={{ width: `${clampedRemainingPct}%` }}
                        title={`${tx('Оставаща реална стойност', 'Remaining real value')}: ${result.remainingPercentage.toFixed(1)}%`}
                      />
                      <div
                        className="h-full bg-rose-500 transition-all duration-300"
                        style={{ width: `${clampedLostPct}%` }}
                        title={`${tx('Изядено от инфлацията', 'Eroded by inflation')}: ${result.lostPercentage.toFixed(1)}%`}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono font-bold">
                      <span className="text-emerald-400">
                        {tx('Оставаща реална стойност:', 'Remaining real value:')} {result.remainingPercentage.toFixed(1)}%
                      </span>
                      <span className="text-rose-400">
                        {tx('Изядено от инфлацията:', 'Eroded by inflation:')} {result.lostPercentage.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                </div>

                {/* 3. Equivalent Needed Today Card */}
                <div className="rounded-2xl bg-bg/70 border border-border p-4 sm:p-5 flex flex-col justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-amber-400 inline-flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5" />
                    {tx('Нужни днес', 'Equivalent Needed Today')}
                    <InfoTip
                      align="left"
                      text={tx(
                        'Номиналната сума, необходима днес за закупуване на същата кошница от стоки и услуги: Начална сума × (CPI_край / CPI_начало).',
                        'The nominal amount required today to buy the same basket of goods and services: Initial Amount × (CPI_end / CPI_start).'
                      )}
                    />
                  </span>
                  <p className="text-sm sm:text-base font-bold text-ink leading-relaxed">
                    {tx('За същите покупки днес ти трябват', 'For the same purchases today you need')}{' '}
                    <span className="font-mono text-lg sm:text-xl font-black text-amber-400">
                      {formatEur(result.equivalentNeededToday)}
                    </span>{' '}
                    (
                    <span className="font-mono text-rose-400">
                      {result.cumulativeInflation >= 0 ? '+' : ''}
                      {result.cumulativeInflation.toFixed(1)}%
                    </span>{' '}
                    {tx('натрупана /', 'cumulative /')}{' '}
                    <span className="font-mono text-amber-400">
                      {result.annualizedInflation.toFixed(2)}%
                    </span>{' '}
                    {tx('средногодишна инфлация).', 'annualized inflation).')}
                  </p>
                </div>

                {/* 4. Break-even Return Card */}
                <div className="rounded-2xl bg-bg/70 border border-border p-4 sm:p-5 flex flex-col justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-emerald-400 inline-flex items-center gap-1.5">
                    <Target className="w-3.5 h-3.5" />
                    {tx('Break-even доходност', 'Break-even Return')}
                    <InfoTip
                      align="left"
                      text={tx(
                        'Минималната брутна годишна доходност (преди данък), която трябва да постигнеш, за да запазиш 100% от реалната покупателна способност на парите си.',
                        'The minimum gross annual return (before tax) you must achieve to preserve 100% of your real purchasing power.'
                      )}
                    />
                  </span>
                  <p className="text-sm sm:text-base font-bold text-ink leading-relaxed">
                    {tx('Нужна брутна доходност за запазване на стойността:', 'Required gross return to preserve value:')}{' '}
                    <span className="font-mono text-lg sm:text-xl font-black text-emerald-400">
                      {result.requiredGrossReturn !== null
                        ? `${result.requiredGrossReturn.toFixed(2)}%`
                        : '—'}
                    </span>{' '}
                    {tx('годишно (при', 'per year (at')} <span className="font-mono">{result.taxRate}%</span>{' '}
                    {tx('данък).', 'tax).')}
                  </p>
                  <div className="text-[11px] text-ink-faint">
                    {tx('Формула: средногодишна инфлация ÷ (1 − данъчна ставка)', 'Formula: annualized inflation ÷ (1 − tax rate)')}
                  </div>
                </div>
              </div>

              {/* Boundary notice when startDate < 2010-06 */}
              {!result.sxr8Available && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-200">
                  <div className="flex items-start gap-2.5">
                    <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                    <span>
                      {tx(
                        'SXR8.DE стартира през май 2010 г. — избери период от юни 2010 г. насам за сравнение.',
                        'SXR8.DE launched in May 2010 — choose a start date from June 2010 onwards to compare.'
                      )}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStartDate(SXR8_MIN_MONTH)}
                    className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-100 font-bold cursor-pointer shrink-0"
                  >
                    {tx('Задай Юни 2010', 'Set June 2010')}
                  </button>
                </div>
              )}

              {/* ─── SECTION 4.2: INTERACTIVE MONTHLY CHART ─── */}
              <div className="rounded-2xl bg-bg/50 border border-border p-4 sm:p-5 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-black text-ink">
                      {tx('Сравнение на покупателната способност по месеци', 'Monthly Purchasing Power Comparison')} ({formatMonthLabel(result.startDate, lang)} – {formatMonthLabel(result.endDate, lang)})
                    </h3>
                    <p className="text-[11px] text-ink-faint">
                      {tx(
                        `Хоризонталната пунктирана линия отбелязва началната номинална сума (${formatEur(result.amount, 0)})`,
                        `The horizontal dashed line marks the initial nominal amount (${formatEur(result.amount, 0)})`
                      )}
                    </p>
                  </div>

                  {/* Real vs Nominal toggle */}
                  <div className="flex items-center gap-1.5 self-start lg:self-auto">
                    <InfoTip
                      align="right"
                      text={tx(
                        '„Реални пари“ коригира всички активи спрямо инфлацията (истинска покупателна способност). „Номинални пари“ показва сумите по сметката „на хартия“ без корекция за инфлация.',
                        '"Real Terms" adjusts all assets for inflation (true purchasing power). "Nominal Terms" shows raw face-value balances without inflation adjustment.'
                      )}
                    />
                    <div className="inline-flex items-center p-0.5 rounded-xl bg-card border border-border text-xs font-bold">
                      <button
                        type="button"
                        onClick={() => setDisplayMode('real')}
                        className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                          displayMode === 'real'
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {tx('Реални пари (коригирано с инфлация)', 'Real Terms (inflation-adjusted)')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDisplayMode('nominal')}
                        className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                          displayMode === 'nominal'
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {tx('Номинални пари', 'Nominal Terms')}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Line Toggles */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCash((v) => !v)}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      showCash
                        ? 'bg-rose-500/15 border-rose-500/40 text-ink'
                        : 'bg-card border-border/60 text-ink-faint opacity-50 line-through'
                    }`}
                  >
                    <span className="w-3 h-3 rounded-full bg-rose-500 shrink-0" />
                    <span>{tx('Кеш', 'Cash')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowBonds((v) => !v)}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      showBonds
                        ? 'bg-blue-500/15 border-blue-500/40 text-ink'
                        : 'bg-card border-border/60 text-ink-faint opacity-50 line-through'
                    }`}
                  >
                    <span className="w-3 h-3 rounded-full bg-blue-500 shrink-0" />
                    <span>{tx('Държавни облигации', 'Government Bonds')} ({result.bondYield.toFixed(1)}%)</span>
                  </button>

                  {result.sxr8Available && (
                    <button
                      type="button"
                      onClick={() => setShowSxr8((v) => !v)}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        showSxr8
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-ink'
                          : 'bg-card border-border/60 text-ink-faint opacity-50 line-through'
                      }`}
                    >
                      <span className="w-3 h-3 rounded-full bg-emerald-500 shrink-0" />
                      <span>SXR8 (S&P 500 EUR)</span>
                    </button>
                  )}
                </div>

                {/* Monthly Recharts LineChart */}
                <div className="h-[340px] sm:h-[380px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData} margin={{ top: 12, right: 16, left: 4, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" vertical={false} />
                      <XAxis
                        dataKey="label"
                        minTickGap={32}
                        tick={{ fontSize: 11, fill: '#94a3b8' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        orientation="right"
                        tickFormatter={(v) => formatAxisEur(Number(v))}
                        tick={{ fontSize: 11, fill: '#94a3b8' }}
                        axisLine={false}
                        tickLine={false}
                        width={70}
                      />
                      <ReferenceLine
                        y={result.amount}
                        stroke="#94a3b8"
                        strokeDasharray="6 4"
                        strokeWidth={1.5}
                      />
                      <Tooltip
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const row = payload[0]?.payload;
                          if (!row) return null;
                          return (
                            <div className="rounded-xl bg-slate-950/95 border border-slate-700/80 shadow-2xl p-3 text-xs space-y-2 min-w-[235px]">
                              <div className="font-black text-white border-b border-slate-800 pb-1.5 flex items-center justify-between gap-3">
                                <span>{row.fullLabel}</span>
                                <span className="text-[10px] font-mono text-slate-400">
                                  CPI: {Number(row.cpi).toFixed(2)}
                                </span>
                              </div>
                              <div className="space-y-1">
                                {showCash && (
                                  <div className="flex items-center justify-between gap-3">
                                    <span className="inline-flex items-center gap-1.5 text-slate-300">
                                      <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                                      {tx('Кеш:', 'Cash:')}
                                    </span>
                                    <span className="font-mono font-bold text-rose-400">
                                      {formatEur(row.cash)}
                                    </span>
                                  </div>
                                )}
                                {showBonds && (
                                  <div className="flex items-center justify-between gap-3">
                                    <span className="inline-flex items-center gap-1.5 text-slate-300">
                                      <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
                                      {tx('Облигации:', 'Bonds:')}
                                    </span>
                                    <span className="font-mono font-bold text-blue-400">
                                      {formatEur(row.bonds)}
                                    </span>
                                  </div>
                                )}
                                {result.sxr8Available && showSxr8 && row.sxr8 !== null && (
                                  <div className="flex items-center justify-between gap-3">
                                    <span className="inline-flex items-center gap-1.5 text-slate-300">
                                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                                      SXR8 (S&P 500):
                                    </span>
                                    <span className="font-mono font-bold text-emerald-400">
                                      {formatEur(row.sxr8)}
                                    </span>
                                  </div>
                                )}
                              </div>
                              <div className="pt-1.5 border-t border-slate-800 flex items-center justify-between gap-3 text-[11px]">
                                <span className="text-slate-400">
                                  {tx('Кумулативна загуба на кеша:', 'Cumulative cash loss:')}
                                </span>
                                <span className="font-mono font-black text-rose-400">
                                  -{Number(row.cashLossPct).toFixed(1)}%
                                </span>
                              </div>
                            </div>
                          );
                        }}
                      />
                      {showCash && (
                        <Line
                          type="monotone"
                          dataKey="cash"
                          name={tx('Кеш', 'Cash')}
                          stroke="#ef4444"
                          strokeWidth={2.5}
                          dot={false}
                          activeDot={{ r: 5 }}
                        />
                      )}
                      {showBonds && (
                        <Line
                          type="monotone"
                          dataKey="bonds"
                          name={tx('Държавни облигации', 'Government Bonds')}
                          stroke="#3b82f6"
                          strokeWidth={2.5}
                          dot={false}
                          activeDot={{ r: 5 }}
                        />
                      )}
                      {result.sxr8Available && showSxr8 && (
                        <Line
                          type="monotone"
                          dataKey="sxr8"
                          name="SXR8 (S&P 500 EUR)"
                          stroke="#10b981"
                          strokeWidth={2.75}
                          dot={false}
                          activeDot={{ r: 5 }}
                          connectNulls
                        />
                      )}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* ─── SECTION 4.3: COMPARATIVE TABLE ─── */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-black uppercase tracking-wider text-ink">
                    {tx('Сравнителна таблица', 'Comparison Table')} ({formatMonthLabel(result.startDate, lang)} → {formatMonthLabel(result.endDate, lang)})
                  </h3>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-bg hover:bg-card-hover border border-border text-xs font-bold text-ink transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{tx('Експорт месечни данни (CSV)', 'Export Monthly Data (CSV)')}</span>
                  </button>
                </div>

                <div className="rounded-2xl border border-border overflow-hidden bg-bg/40">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-bg border-b border-border text-ink-muted font-bold">
                          <th className="py-3 px-4 text-left whitespace-nowrap">{tx('Актив', 'Asset')}</th>
                          <th className="py-3 px-4 text-right whitespace-nowrap">
                            {tx('Номинална сума (EUR)', 'Nominal Amount (EUR)')}
                            <InfoTip
                              position="bottom"
                              text={tx(
                                'Крайната сума в евро „на хартия“ в края на избрания период без корекция за инфлация.',
                                'Ending face-value amount in EUR at the end of the period without inflation adjustment.'
                              )}
                            />
                          </th>
                          <th className="py-3 px-4 text-right whitespace-nowrap">
                            {tx('Реална покупателна способност', 'Real Purchasing Power')}
                            <InfoTip
                              position="bottom"
                              text={tx(
                                'Истинската покупателна стойност в края на периода, коригирана спрямо инфлацията (ХИПЦ).',
                                'True ending purchasing power adjusted for CPI/HICP inflation.'
                              )}
                            />
                          </th>
                          <th className="py-3 px-4 text-right whitespace-nowrap">
                            {tx('Реална промяна (%)', 'Real Change (%)')}
                            <InfoTip
                              position="bottom"
                              text={tx(
                                'Общата кумулативна печалба или загуба на покупателна способност за целия период.',
                                'Total cumulative purchasing power gain or loss over the entire period.'
                              )}
                            />
                          </th>
                          <th className="py-3 px-4 text-right whitespace-nowrap">
                            {tx('Реален CAGR (%)', 'Real CAGR (%)')}
                            <InfoTip
                              align="right"
                              position="bottom"
                              text={tx(
                                'Средногодишна реална доходност след инфлация по формулата на Фишер: ((1 + Ном. CAGR) / (1 + Инфлация)) − 1.',
                                'Annualized real return after inflation using the Fisher equation: ((1 + Nom. CAGR) / (1 + Inflation)) − 1.'
                              )}
                            />
                          </th>
                          <th className="py-3 px-4 text-right whitespace-nowrap">
                            {tx('Спред спрямо инфлацията', 'Spread vs. Inflation')}
                            <InfoTip
                              align="right"
                              position="bottom"
                              text={tx(
                                'Разликата в процентни пунктове между годишната номинална доходност на актива и средногодишната инфлация.',
                                'Difference in percentage points between the asset nominal CAGR and annualized inflation.'
                              )}
                            />
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.comparisonRows.map((row) => {
                          const dotColor =
                            row.id === 'cash'
                              ? 'bg-rose-500'
                              : row.id === 'bonds'
                                ? 'bg-blue-500'
                                : 'bg-emerald-500';
                          const rowLabel =
                            row.id === 'cash'
                              ? tx('Кеш (в брой / разплащателна)', 'Cash (physical / checking)')
                              : row.id === 'bonds'
                                ? tx(
                                    `Държавни облигации (${result.bondYield.toFixed(1)}%)`,
                                    `Government Bonds (${result.bondYield.toFixed(1)}%)`
                                  )
                                : 'SXR8 (S&P 500 EUR)';
                          const pctColor = (v: number | null) =>
                            v === null
                              ? 'text-ink-faint'
                              : v > 0
                                ? 'text-emerald-400'
                                : v < 0
                                  ? 'text-rose-400'
                                  : 'text-ink-muted';
                          return (
                            <tr
                              key={row.id}
                              className="border-b last:border-b-0 border-border/50 hover:bg-card-hover/60 transition-colors"
                            >
                              <td className="py-3 px-4 font-bold text-ink whitespace-nowrap">
                                <div className="flex items-center gap-2">
                                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotColor}`} />
                                  <span>{rowLabel}</span>
                                </div>
                                {!row.available && row.id === 'sxr8' && (
                                  <div className="text-[10px] font-medium text-amber-400 mt-0.5 pl-4">
                                    {tx('Налично от Юни 2010 г. насам', 'Available from June 2010 onwards')}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-bold text-ink whitespace-nowrap">
                                {formatEur(row.nominalAmount)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-black text-ink whitespace-nowrap">
                                {formatEur(row.realPurchasingPower)}
                              </td>
                              <td className={`py-3 px-4 text-right font-mono font-bold whitespace-nowrap ${pctColor(row.realChangePct)}`}>
                                {formatSignedPct(row.realChangePct, 1)}
                              </td>
                              <td className={`py-3 px-4 text-right font-mono font-bold whitespace-nowrap ${pctColor(row.realCagrPct)}`}>
                                {formatSignedPct(row.realCagrPct, 2)}
                              </td>
                              <td className={`py-3 px-4 text-right font-mono font-bold whitespace-nowrap ${pctColor(row.spreadVsInflationPct)}`}>
                                {formatSignedPct(row.spreadVsInflationPct, 2)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* ─── QUICK COLLAPSIBLE INFO ACCORDION AT BOTTOM ─── */}
          <div className="rounded-2xl border border-border/80 bg-bg/40 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between gap-2 text-xs font-bold text-ink hover:bg-card-hover/50 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Info className="w-4 h-4 text-indigo-400 shrink-0" />
                <span>
                  {tx(
                    'За калкулатора, методологията и източниците на реални данни',
                    'About the Calculator, Methodology & Real Data Sources'
                  )}
                </span>
              </span>
              <ChevronDown
                className={`w-4 h-4 text-ink-muted transition-transform duration-200 ${showGuide ? 'rotate-180 text-indigo-400' : ''}`}
              />
            </button>
            {showGuide && (
              <div className="px-4 pb-4 pt-1 border-t border-border/50 text-xs text-ink-muted space-y-2 leading-relaxed">
                <p>
                  <strong className="text-ink">{tx('Източници без измислени числа:', 'Verified Data Sources:')}</strong>{' '}
                  {tx(
                    'Месечният Хармонизиран индекс на потребителските цени (ХИПЦ) за България се извлича директно от официалния ',
                    'The monthly Harmonised Index of Consumer Prices (HICP / CPI) for Bulgaria is sourced directly from the official '
                  )}
                  <strong>Eurostat Dissemination API</strong> (<code className="font-mono text-[11px]">{CPI_DATASET.dataset || 'ei_cphi_m'}</code>,{' '}
                  {tx('единна базова година', 'unified base year')} <code className="font-mono text-[11px]">{CPI_DATASET.baseUnit}</code>).{' '}
                  {tx('Месечните цени на затваряне в EUR за ', 'Monthly EUR closing prices for ')}
                  <strong>SXR8.DE</strong>{' '}
                  {tx(
                    '(iShares Core S&P 500 UCITS ETF, акумулиращ — реинвестира автоматично дивидентите) са реални исторически данни от Yahoo Finance.',
                    '(iShares Core S&P 500 UCITS ETF, accumulating — automatically reinvesting dividends) are real historical prices from Yahoo Finance.'
                  )}
                </p>
                <p>
                  <strong className="text-ink">{tx('Важно пояснение:', 'Important Note:')}</strong>{' '}
                  {tx(
                    'Историческите резултати на SXR8.DE не гарантират бъдеща доходност. Моделът на Държавните облигации приема постоянна зададена годишна лихва със сложна капитализация без реинвестиционен риск. Инструментът е с информационна и аналитична цел.',
                    'Historical performance of SXR8.DE does not guarantee future returns. The Government Bonds model assumes a constant annual yield compounded monthly without reinvestment risk. This tool is for informational and analytical purposes only.'
                  )}
                </p>
              </div>
            )}
          </div>

          {/* ─── FOOTER: LATEST CPI DATE & SXR8.DE PRICE ─── */}
          <div className="pt-3 border-t border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-ink-faint">
            <div>
              {tx('Последен наличен CPI индекс', 'Latest available CPI index')} (Eurostat {CPI_DATASET.baseUnit}):{' '}
              <strong className="text-ink-muted font-mono">
                {formatMonthLabel(lastAvailableMonth, lang)} ({CPI_DATASET.data[lastAvailableMonth]?.toFixed(2)})
              </strong>{' '}
              • {tx('Обновено:', 'Updated:')} <span className="font-mono">{CPI_DATASET.lastUpdated}</span>
            </div>
            <div>
              {tx('Последна цена на', 'Latest price of')} <strong className="text-ink-muted">SXR8.DE</strong>:{' '}
              <strong className="text-emerald-400 font-mono">
                {latestSxr8Info.latestPrice !== null ? formatEur(latestSxr8Info.latestPrice) : '—'}
              </strong>{' '}
              {latestSxr8Info.latestMonth ? `(${formatMonthLabel(latestSxr8Info.latestMonth, lang)})` : ''}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
