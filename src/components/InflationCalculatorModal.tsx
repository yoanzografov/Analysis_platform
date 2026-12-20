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

function formatMonthBg(ym: string): string {
  const { year, month } = parseYm(ym);
  if (!year || !month || month < 1 || month > 12) return ym;
  return `${BG_MONTHS[month - 1]} ${year}`;
}

function formatMonthShortBg(ym: string): string {
  const { year, month } = parseYm(ym);
  if (!year || !month || month < 1 || month > 12) return ym;
  return `${BG_MONTHS_SHORT[month - 1]} '${String(year).slice(-2)}`;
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
        aria-label="Информация"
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
      label: formatMonthShortBg(pt.month),
      fullLabel: formatMonthBg(pt.month),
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
  }, [result, displayMode]);

  const handleExportCsv = () => {
    if (!result) return;
    downloadCsv(
      `inflation_bg_eur_${result.startDate}_to_${result.endDate}.csv`,
      [
        'Месец',
        'CPI Индекс (BG)',
        'Кеш Номинално (EUR)',
        'Кеш Реално (EUR)',
        'Загуба на кеша (%)',
        `Облигации ${result.bondYield}% Номинално (EUR)`,
        `Облигации ${result.bondYield}% Реално (EUR)`,
        'SXR8.DE Цена (EUR)',
        'SXR8 Номинално (EUR)',
        'SXR8 Реално (EUR)',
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
                Калкулатор за инфлация и покупателна способност (България / EUR)
              </h2>
              <p className="text-[11px] text-ink-faint">
                Истински месечни данни: Eurostat ХИПЦ ({CPI_DATASET.baseUnit}) за България и реални цени на SXR8.DE (iShares Core S&P 500 UCITS ETF)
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
              title="Отвори / затвори упътването за калкулатора"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Упътване</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="px-2.5 py-1.5 rounded-xl bg-bg hover:bg-card-hover border border-border text-xs font-bold text-ink-muted hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
              title="Изчисти и нулирай полетата"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Нулирай</span>
            </button>

            {!standalone && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    window.open(`${window.location.origin}${window.location.pathname}#inflation-calculator`, '_blank')
                  }
                  className="px-2.5 py-1.5 text-[11px] font-bold text-rose-400 hover:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 rounded-xl transition-colors cursor-pointer inline-flex items-center gap-1"
                  title="Отвори в нов прозорец"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Нов прозорец</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="p-1.5 rounded-xl border border-border bg-bg text-ink-faint hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
                  title="Затвори"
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
                    <span>Как работи Калкулаторът за инфлация (България / EUR)</span>
                  </h3>
                  <p className="text-[11px] text-ink-muted">
                    Измерва реалната загуба на покупателна способност в България по официалния месечен ХИПЦ индекс на <strong>Eurostat ({CPI_DATASET.baseUnit})</strong> и я сравнява с <strong>Държавни облигации</strong> и <strong>SXR8.DE (S&P 500 UCITS ETF в EUR)</strong>. Всички данни са 100% реални исторически стойности.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="p-1 rounded-lg text-ink-faint hover:text-ink hover:bg-card cursor-pointer shrink-0"
                  title="Скрий упътването"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* What exactly is measured */}
              <div className="rounded-xl bg-card/90 border border-indigo-500/25 p-3.5 sm:p-4 space-y-2">
                <div className="font-black text-indigo-400 uppercase text-[11px] tracking-wider">
                  Какво точно измерва този калкулатор?
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1.5 text-ink-muted leading-relaxed">
                  <div>
                    • <strong className="text-ink">Ерозията на покупателната способност на кеша:</strong> колко реално губят парите, държани в брой или на разплащателна сметка в България (по официалния ХИПЦ индекс на Eurostat).
                  </div>
                  <div>
                    • <strong className="text-ink">Натрупаната и средногодишната инфлация:</strong> с колко % общо и на годишна база са поскъпнали потребителските стоки и услуги, и каква сума днес е нужна за същите покупки.
                  </div>
                  <div>
                    • <strong className="text-ink">Break-even доходността (прага на запазване):</strong> каква минимална брутна годишна доходност преди данък (0%, 10% или ръчен) ти трябва, само за да не губиш реална стойност.
                  </div>
                  <div>
                    • <strong className="text-ink">Реалния резултат на инвестициите спрямо инфлацията:</strong> месец по месец сравнява <em>Кеш</em>, <em>Държавни облигации</em> и <em>SXR8.DE (S&amp;P 500 EUR)</em> по реална покупателна способност, реален CAGR и спред спрямо инфлацията.
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="rounded-xl bg-card/80 border border-border/70 p-3.5 space-y-1.5">
                  <div className="font-black text-indigo-400 uppercase text-[11px]">1. Какво се попълва</div>
                  <ul className="space-y-1 text-ink-muted leading-relaxed list-disc pl-4">
                    <li><strong>Начална сума (EUR):</strong> сумата, която сравняваш (напр. 10 000 EUR).</li>
                    <li><strong>Период:</strong> бърз бутон (5 / 10 / 15 / 20 г.) или ръчни начален и краен месец. За SXR8.DE избери Юни 2010 г. или по-късно.</li>
                    <li><strong>Облигации (%):</strong> годишна лихва по ДЦК (по подразбиране 4.0%).</li>
                    <li><strong>Данък (Break-even):</strong> 0% за ETF на регулиран пазар в ЕС (SXR8), 10% стандартна ставка или ръчно.</li>
                  </ul>
                </div>

                <div className="rounded-xl bg-card/80 border border-border/70 p-3.5 space-y-1.5">
                  <div className="font-black text-emerald-400 uppercase text-[11px]">2. Как да четеш картите и графиката</div>
                  <ul className="space-y-1 text-ink-muted leading-relaxed list-disc pl-4">
                    <li><strong>Реални пари:</strong> стойността на активите, коригирана с инфлацията (истинска покупателна способност).</li>
                    <li><strong>Номинални пари:</strong> сумите „на хартия“ без корекция за инфлация.</li>
                    <li><strong>Пунктирана линия:</strong> началната ти сума — над нея си на реална печалба, под нея губиш покупателна сила.</li>
                    <li><strong>Break-even:</strong> минималната годишна доходност преди данък, нужна само за да не губиш стойност.</li>
                  </ul>
                </div>

                <div className="rounded-xl bg-card/80 border border-border/70 p-3.5 space-y-1.5">
                  <div className="font-black text-amber-400 uppercase text-[11px]">3. Таблица и формули</div>
                  <ul className="space-y-1 text-ink-muted leading-relaxed list-disc pl-4">
                    <li><strong>Покупателна способност:</strong> Сума × (CPI<sub>начало</sub> / CPI<sub>край</sub>).</li>
                    <li><strong>Реален CAGR (%):</strong> средногодишната реална доходност след инфлация (формула на Фишер).</li>
                    <li><strong>Спред спрямо инфлацията:</strong> Номинален CAGR − Средногодишна инфлация.</li>
                    <li><strong>CSV експорт:</strong> изтегля пълната месечна история за Excel.</li>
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
                  Начална сума (EUR)
                  <InfoTip
                    align="left"
                    text="Въведи началната сума в евро (напр. спестявания в кеш или стартова инвестиция), чиято реална покупателна способност искаш да изчислиш."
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
                  Бърз избор на период
                  <InfoTip
                    text="Изчислява началната дата точно 60, 120, 180 или 240 месеца назад от избраната крайна дата."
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
                        Преди {yrs} г.
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Government Bonds Annual Yield */}
              <div className="lg:col-span-4 space-y-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  Годишна доходност Облигации (%)
                  <InfoTip
                    align="right"
                    text="Задай годишната лихва/доходност по Държавни ценни книжа (ДЦК), начислявана със сложна лихва по месеци за сравнение с кеша и SXR8."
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
                  Начален месец и година
                  <InfoTip
                    align="left"
                    text="Началният месец на периода (ограничен само до реалните месеци в Eurostat ХИПЦ). За сравнение с SXR8.DE избери Юни 2010 г. или по-късно."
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
                        {BG_MONTHS[m - 1]}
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
                  Краен месец и година
                  <InfoTip
                    text="Крайният месец на сравнението. По подразбиране е последният официално публикуван ХИПЦ индекс от Eurostat."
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
                        {BG_MONTHS[m - 1]}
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
                  Данъчна ставка за Break-even анализа
                  <InfoTip
                    align="right"
                    text="Данък върху печалбата, нужен за изчисляване на минималната брутна доходност. В България печалби от ETF-и на регулиран пазар в ЕС (напр. SXR8.DE на XETRA) са с 0% данък; стандартната ставка за други активи е 10%."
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
                    0% (регулиран пазар в ЕС)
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
                    10% (стандартна ставка)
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
                    Ръчно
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
              <span>Въведи положителна сума в EUR и избери начална дата преди крайната дата, за да се изчисли сравнението.</span>
              <button
                type="button"
                onClick={handleLoadExample}
                className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer transition-colors shrink-0"
              >
                Зареди пример (€10,000 / 10 г.)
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
                      Реална покупателна способност
                      <InfoTip
                        align="left"
                        text="Показва на колко „тогавашни“ евро от началната дата се равняват парите ти в брой днес: Начална сума × (CPI_начало / CPI_край)."
                      />
                    </span>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-300">
                      {result.monthsDiff} мес. ({(result.monthsDiff / 12).toFixed(1)} г.)
                    </span>
                  </div>
                  <p className="text-sm sm:text-base font-bold text-ink leading-relaxed">
                    Твоите <span className="font-mono text-indigo-400">{formatEur(result.amount)}</span> от{' '}
                    <span className="underline decoration-border underline-offset-4">
                      {formatMonthBg(result.startDate)}
                    </span>{' '}
                    днес имат покупателна способност колкото{' '}
                    <span className="font-mono text-lg sm:text-xl font-black text-emerald-400">
                      {formatEur(result.realPurchasingPower)}
                    </span>{' '}
                    тогава.
                  </p>
                  <div className="text-[11px] font-mono text-ink-faint">
                    ХИПЦ индекс ({CPI_DATASET.baseUnit}): {result.cpiStart.toFixed(2)} ({formatMonthShortBg(result.startDate)}) → {result.cpiEnd.toFixed(2)} ({formatMonthShortBg(result.endDate)})
                  </div>
                </div>

                {/* 2. Red Accent Card + 100% Split Progress Bar */}
                <div className="rounded-2xl bg-rose-500/10 border border-rose-500/40 p-4 sm:p-5 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-rose-400 inline-flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Загуба от инфлация (Кеш)
                      <InfoTip
                        align="left"
                        text="Точният процент и сумата в евро, които инфлацията е изяла от покупателната способност на парите, държани в кеш/разплащателна сметка."
                      />
                    </span>
                  </div>
                  <div className="text-sm sm:text-base font-black text-ink">
                    Изгубена покупателна способност:{' '}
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
                        title={`Оставаща реална стойност: ${result.remainingPercentage.toFixed(1)}%`}
                      />
                      <div
                        className="h-full bg-rose-500 transition-all duration-300"
                        style={{ width: `${clampedLostPct}%` }}
                        title={`Изядено от инфлацията: ${result.lostPercentage.toFixed(1)}%`}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono font-bold">
                      <span className="text-emerald-400">
                        Оставаща реална стойност: {result.remainingPercentage.toFixed(1)}%
                      </span>
                      <span className="text-rose-400">
                        Изядено от инфлацията: {result.lostPercentage.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                </div>

                {/* 3. Equivalent Needed Today Card */}
                <div className="rounded-2xl bg-bg/70 border border-border p-4 sm:p-5 flex flex-col justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-amber-400 inline-flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5" />
                    Нужни днес
                    <InfoTip
                      align="left"
                      text="Номиналната сума, необходима днес за закупуване на същата кошница от стоки и услуги: Начална сума × (CPI_край / CPI_начало)."
                    />
                  </span>
                  <p className="text-sm sm:text-base font-bold text-ink leading-relaxed">
                    За същите покупки днес ти трябват{' '}
                    <span className="font-mono text-lg sm:text-xl font-black text-amber-400">
                      {formatEur(result.equivalentNeededToday)}
                    </span>{' '}
                    (
                    <span className="font-mono text-rose-400">
                      {result.cumulativeInflation >= 0 ? '+' : ''}
                      {result.cumulativeInflation.toFixed(1)}%
                    </span>{' '}
                    натрупана /{' '}
                    <span className="font-mono text-amber-400">
                      {result.annualizedInflation.toFixed(2)}%
                    </span>{' '}
                    средногодишна инфлация).
                  </p>
                </div>

                {/* 4. Break-even Return Card */}
                <div className="rounded-2xl bg-bg/70 border border-border p-4 sm:p-5 flex flex-col justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-emerald-400 inline-flex items-center gap-1.5">
                    <Target className="w-3.5 h-3.5" />
                    Break-even доходност
                    <InfoTip
                      align="left"
                      text="Минималната брутна годишна доходност (преди данък), която трябва да постигнеш, за да запазиш 100% от реалната покупателна способност на парите си."
                    />
                  </span>
                  <p className="text-sm sm:text-base font-bold text-ink leading-relaxed">
                    Нужна брутна доходност за запазване на стойността:{' '}
                    <span className="font-mono text-lg sm:text-xl font-black text-emerald-400">
                      {result.requiredGrossReturn !== null
                        ? `${result.requiredGrossReturn.toFixed(2)}%`
                        : '—'}
                    </span>{' '}
                    годишно (при <span className="font-mono">{result.taxRate}%</span> данък).
                  </p>
                  <div className="text-[11px] text-ink-faint">
                    Формула: средногодишна инфлация ÷ (1 − данъчна ставка)
                  </div>
                </div>
              </div>

              {/* Boundary notice when startDate < 2010-06 */}
              {!result.sxr8Available && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-200">
                  <div className="flex items-start gap-2.5">
                    <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                    <span>
                      SXR8.DE стартира през май 2010 г. — избери период от юни 2010 г. насам за сравнение.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStartDate(SXR8_MIN_MONTH)}
                    className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-100 font-bold cursor-pointer shrink-0"
                  >
                    Задай Юни 2010
                  </button>
                </div>
              )}

              {/* ─── SECTION 4.2: INTERACTIVE MONTHLY CHART ─── */}
              <div className="rounded-2xl bg-bg/50 border border-border p-4 sm:p-5 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-black text-ink">
                      Сравнение на покупателната способност по месеци ({formatMonthBg(result.startDate)} – {formatMonthBg(result.endDate)})
                    </h3>
                    <p className="text-[11px] text-ink-faint">
                      Хоризонталната пунктирана линия отбелязва началната номинална сума ({formatEur(result.amount, 0)})
                    </p>
                  </div>

                  {/* Real vs Nominal toggle */}
                  <div className="flex items-center gap-1.5 self-start lg:self-auto">
                    <InfoTip
                      align="right"
                      text="„Реални пари“ коригира всички активи спрямо инфлацията (истинска покупателна способност). „Номинални пари“ показва сумите по сметката „на хартия“ без корекция за инфлация."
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
                        Реални пари (коригирано с инфлация)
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
                        Номинални пари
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
                    <span>Кеш</span>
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
                    <span>Държавни облигации ({result.bondYield.toFixed(1)}%)</span>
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
                                      Кеш:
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
                                      Облигации:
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
                                <span className="text-slate-400">Кумулативна загуба на кеша:</span>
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
                          name="Кеш"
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
                          name="Държавни облигации"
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
                    Сравнителна таблица ({formatMonthBg(result.startDate)} → {formatMonthBg(result.endDate)})
                  </h3>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-bg hover:bg-card-hover border border-border text-xs font-bold text-ink transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Експорт месечни данни (CSV)</span>
                  </button>
                </div>

                <div className="rounded-2xl border border-border overflow-hidden bg-bg/40">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-bg border-b border-border text-ink-muted font-bold">
                          <th className="py-3 px-4 text-left whitespace-nowrap">Актив</th>
                          <th className="py-3 px-4 text-right whitespace-nowrap">
                            Номинална сума (EUR)
                            <InfoTip position="bottom" text="Крайната сума в евро „на хартия“ в края на избрания период без корекция за инфлация." />
                          </th>
                          <th className="py-3 px-4 text-right whitespace-nowrap">
                            Реална покупателна способност
                            <InfoTip position="bottom" text="Истинската покупателна стойност в края на периода, коригирана спрямо инфлацията (ХИПЦ)." />
                          </th>
                          <th className="py-3 px-4 text-right whitespace-nowrap">
                            Реална промяна (%)
                            <InfoTip position="bottom" text="Общата кумулативна печалба или загуба на покупателна способност за целия период." />
                          </th>
                          <th className="py-3 px-4 text-right whitespace-nowrap">
                            Реален CAGR (%)
                            <InfoTip
                              align="right"
                              position="bottom"
                              text="Средногодишна реална доходност след инфлация по формулата на Фишер: ((1 + Ном. CAGR) / (1 + Инфлация)) − 1."
                            />
                          </th>
                          <th className="py-3 px-4 text-right whitespace-nowrap">
                            Спред спрямо инфлацията
                            <InfoTip
                              align="right"
                              position="bottom"
                              text="Разликата в процентни пунктове между годишната номинална доходност на актива и средногодишната инфлация."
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
                                  <span>{row.label}</span>
                                </div>
                                {!row.available && row.id === 'sxr8' && (
                                  <div className="text-[10px] font-medium text-amber-400 mt-0.5 pl-4">
                                    Налично от Юни 2010 г. насам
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
                <span>За калкулатора, методологията и източниците на реални данни</span>
              </span>
              <ChevronDown
                className={`w-4 h-4 text-ink-muted transition-transform duration-200 ${showGuide ? 'rotate-180 text-indigo-400' : ''}`}
              />
            </button>
            {showGuide && (
              <div className="px-4 pb-4 pt-1 border-t border-border/50 text-xs text-ink-muted space-y-2 leading-relaxed">
                <p>
                  <strong className="text-ink">Източници без измислени числа:</strong> Месечният Хармонизиран индекс на потребителските цени (ХИПЦ) за България се извлича директно от официалния <strong>Eurostat Dissemination API</strong> (<code className="font-mono text-[11px]">{CPI_DATASET.dataset || 'ei_cphi_m'}</code>, единна базова година <code className="font-mono text-[11px]">{CPI_DATASET.baseUnit}</code>). Месечните цени на затваряне в EUR за <strong>SXR8.DE</strong> (iShares Core S&P 500 UCITS ETF, акумулиращ — реинвестира автоматично дивидентите) са реални исторически данни от Yahoo Finance.
                </p>
                <p>
                  <strong className="text-ink">Важно пояснение:</strong> Историческите резултати на SXR8.DE не гарантират бъдеща доходност. Моделът на Държавните облигации приема постоянна зададена годишна лихва със сложна капитализация без реинвестиционен риск. Инструментът е с информационна и аналитична цел.
                </p>
              </div>
            )}
          </div>

          {/* ─── FOOTER: LATEST CPI DATE & SXR8.DE PRICE ─── */}
          <div className="pt-3 border-t border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-ink-faint">
            <div>
              Последен наличен CPI индекс (Eurostat {CPI_DATASET.baseUnit}):{' '}
              <strong className="text-ink-muted font-mono">
                {formatMonthBg(lastAvailableMonth)} ({CPI_DATASET.data[lastAvailableMonth]?.toFixed(2)})
              </strong>{' '}
              • Обновено: <span className="font-mono">{CPI_DATASET.lastUpdated}</span>
            </div>
            <div>
              Последна цена на <strong className="text-ink-muted">SXR8.DE</strong>:{' '}
              <strong className="text-emerald-400 font-mono">
                {latestSxr8Info.latestPrice !== null ? formatEur(latestSxr8Info.latestPrice) : '—'}
              </strong>{' '}
              {latestSxr8Info.latestMonth ? `(${formatMonthBg(latestSxr8Info.latestMonth)})` : ''}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
