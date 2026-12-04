import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calculator,
  X,
  ExternalLink,
  Copy,
  Check,
  ChevronRight,
  ChevronDown,
  Table2,
  BarChart3,
  FileText,
  Share2,
  Download,
  RotateCcw,
  HelpCircle,
  TrendingUp,
} from 'lucide-react';
import {
  BreakdownRow,
  CompoundFrequency,
  CompoundInput,
  CurrencyCode,
  DepositFrequency,
  DepositIncreaseType,
  DepositTiming,
  RatePeriod,
  RegularContributionMode,
  WithdrawalFrequency,
  calculateCompoundInterest,
} from '../utils/compoundInterest';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  baseCurrency?: 'USD' | 'EUR';
  standalone?: boolean;
}

const CURRENCY_OPTIONS: Array<{ code: CurrencyCode; label: string; title: string }> = [
  { code: '$', label: '$', title: 'USD ($)' },
  { code: '€', label: '€', title: 'EUR (€)' },
  { code: '£', label: '£', title: 'GBP (£)' },
  { code: '₹', label: '₹', title: 'INR (₹)' },
  { code: '¥', label: '¥', title: 'JPY / CNY (¥)' },
  { code: '', label: 'Без', title: 'Без валутен символ' },
];

const RATE_PERIOD_OPTIONS: Array<{ value: RatePeriod; label: string }> = [
  { value: 'daily', label: 'дневно' },
  { value: 'weekly', label: 'седмично' },
  { value: 'monthly', label: 'месечно' },
  { value: 'quarterly', label: 'тримесечно' },
  { value: 'yearly', label: 'годишно' },
];

const COMPOUND_OPTIONS: Array<{ value: CompoundFrequency; label: string }> = [
  { value: 'daily', label: 'Дневно (365/год.)' },
  { value: 'daily360', label: 'Дневно (360/год.)' },
  { value: 'semiweekly', label: 'Два пъти седмично (104/год.)' },
  { value: 'weekly', label: 'Седмично (52/год.)' },
  { value: 'biweekly', label: 'На 2 седмици (26/год.)' },
  { value: 'halfmonthly', label: 'Два пъти месечно (24/год.)' },
  { value: 'monthly', label: 'Месечно (12/год.)' },
  { value: 'bimonthly', label: 'На 2 месеца (6/год.)' },
  { value: 'quarterly', label: 'Тримесечно (4/год.)' },
  { value: 'halfyearly', label: 'Шестмесечно (2/год.)' },
  { value: 'yearly', label: 'Годишно (1/год.)' },
  { value: 'custom', label: '-- Персонализирано --' },
];

const DEPOSIT_FREQ_OPTIONS: Array<{ value: DepositFrequency; label: string }> = [
  { value: 'weekly', label: 'седмично' },
  { value: 'biweekly', label: 'на 2 седмици' },
  { value: 'monthly', label: 'месечно' },
  { value: 'quarterly', label: 'тримесечно' },
  { value: 'halfyearly', label: 'шестмесечно' },
  { value: 'yearly', label: 'годишно' },
];

const WITHDRAWAL_LABEL_MAP: Record<WithdrawalFrequency, string> = {
  '1m': 'месечно',
  '1q': 'тримесечно',
  '1h': 'шестмесечно',
  '1y': 'годишно',
  '2m': '% от баланса месечно',
  '2q': '% от баланса тримесечно',
  '2y': '% от баланса годишно',
  '3m': '% от доходността месечно',
  '3y': '% от доходността годишно',
};

const CURRENCY_PARAM_MAP: Record<string, CurrencyCode> = {
  '1': '$',
  '2': '€',
  '3': '£',
  '4': '₹',
  '5': '¥',
  '6': '',
};

const CURRENCY_TO_PARAM: Record<CurrencyCode, string> = {
  '$': '1',
  '€': '2',
  '£': '3',
  '₹': '4',
  '¥': '5',
  '': '6',
};

function fmtMoney(val: number, ccy: CurrencyCode): string {
  const abs = Math.abs(val);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${val < 0 ? '-' : ''}${ccy}${formatted}`;
}

function fmtCompactAxis(val: number, ccy: CurrencyCode): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1e9) return `${sign}${ccy}${(abs / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${sign}${ccy}${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}${ccy}${Math.round(abs / 1e3).toLocaleString('en-US')}k`;
  return `${sign}${ccy}${Math.round(abs)}`;
}

function fmtRate(pct: number): string {
  const rounded = Math.round(pct * 100) / 100;
  return `${Number.isInteger(rounded) ? rounded.toString() : parseFloat(rounded.toFixed(2)).toString()}%`;
}

function InfoTooltip({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span
      className="relative inline-flex items-center align-middle"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={e => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(v => !v);
        }}
        className="inline-flex items-center justify-center w-4 h-4 rounded-full text-ink-faint hover:text-indigo-400 transition-colors cursor-pointer"
        aria-label="Повече информация"
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>
      {open && (
        <span className="absolute z-50 bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 p-2.5 rounded-xl bg-slate-950/95 border border-indigo-500/40 text-[11px] font-medium text-slate-100 leading-relaxed shadow-xl pointer-events-none normal-case tracking-normal text-left">
          {text}
        </span>
      )}
    </span>
  );
}

interface ChartProps {
  rows: BreakdownRow[];
  initialBalance: number;
  currency: CurrencyCode;
  hasDeposits: boolean;
  hasWithdrawals: boolean;
  granularity: 'yearly' | 'monthly';
}

function CompoundBreakdownChart({
  rows,
  initialBalance,
  currency,
  hasDeposits,
  hasWithdrawals,
  granularity,
}: ChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const data = useMemo(() => rows.filter(r => r.period > 0), [rows]);

  if (data.length === 0) {
    return (
      <div className="py-10 text-center text-xs text-ink-muted">
        Въведете период (години или месеци &gt; 0), за да се визуализира графиката.
      </div>
    );
  }

  const width = 820;
  const height = 300;
  const padL = 68;
  const padR = 18;
  const padT = 28;
  const padB = 38;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  // Compute stacked positive bar values & max Y
  const points = data.map(row => {
    const bal = Math.max(0, row.balance);
    if (hasWithdrawals) {
      // When withdrawals exist, scale stacked components proportionally so bar top matches actual net balance
      const rawInit = Math.max(0, initialBalance);
      const rawDep = hasDeposits ? Math.max(0, row.additionalDeposits) : 0;
      const rawInt = Math.max(0, row.accruedInterest);
      const rawSum = rawInit + rawDep + rawInt;
      if (rawSum > 0 && bal > 0) {
        const scale = Math.min(1, bal / rawSum);
        const initSeg = rawInit * scale;
        const depSeg = rawDep * scale;
        const intSeg = Math.max(0, bal - initSeg - depSeg);
        return { row, initSeg, depSeg, intSeg, topVal: bal };
      }
      return { row, initSeg: 0, depSeg: 0, intSeg: 0, topVal: bal };
    }
    const initSeg = Math.max(0, initialBalance);
    const depSeg = hasDeposits ? Math.max(0, row.additionalDeposits) : 0;
    const intSeg = Math.max(0, row.accruedInterest);
    return { row, initSeg, depSeg, intSeg, topVal: Math.max(bal, initSeg + depSeg + intSeg) };
  });

  const rawMax = Math.max(...points.map(p => p.topVal), 1);
  // Nice rounded Y ceiling
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const niceSteps = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
  let maxY = rawMax;
  for (const s of niceSteps) {
    if (s * magnitude >= rawMax * 1.04) {
      maxY = s * magnitude;
      break;
    }
  }

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(f => maxY * f);
  const yOf = (v: number) => padT + plotH - (Math.max(0, v) / maxY) * plotH;

  const slotW = plotW / points.length;
  const barGap = points.length > 60 ? 0.5 : points.length > 24 ? 1.5 : 4;
  const barW = Math.max(1.5, Math.min(36, slotW - barGap));

  const xCenter = (i: number) => padL + slotW * i + slotW / 2;

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xCenter(i).toFixed(1)} ${yOf(p.row.balance).toFixed(1)}`)
    .join(' ');

  const xLabelStep =
    points.length <= 15
      ? 1
      : points.length <= 36
        ? 2
        : points.length <= 72
          ? 6
          : Math.ceil(points.length / 15);

  const updateHoverFromClientX = (clientX: number, rect: DOMRect) => {
    const svgX = ((clientX - rect.left) / rect.width) * width;
    const rel = svgX - padL;
    const idx = Math.floor(rel / slotW);
    setHoverIdx(Math.max(0, Math.min(points.length - 1, idx)));
  };

  const activePoint = hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : null;

  return (
    <div className="space-y-3">
      <div className="relative w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-64 sm:h-72 select-none touch-pan-y"
          onMouseLeave={() => setHoverIdx(null)}
          onMouseMove={e => updateHoverFromClientX(e.clientX, e.currentTarget.getBoundingClientRect())}
          onTouchStart={e => {
            if (e.touches[0]) updateHoverFromClientX(e.touches[0].clientX, e.currentTarget.getBoundingClientRect());
          }}
          onTouchMove={e => {
            if (e.touches[0]) updateHoverFromClientX(e.touches[0].clientX, e.currentTarget.getBoundingClientRect());
          }}
        >
          {/* Horizontal grid lines & Y axis labels */}
          {yTicks.map((val, idx) => {
            const y = yOf(val);
            return (
              <g key={`y-${idx}`}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity={idx === 0 ? 0.25 : 0.1}
                  strokeWidth="1"
                />
                <text
                  x={padL - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="currentColor"
                  fillOpacity="0.6"
                  fontSize="10"
                  fontFamily="ui-monospace, monospace"
                >
                  {fmtCompactAxis(val, currency)}
                </text>
              </g>
            );
          })}

          {/* Stacked columns */}
          {points.map((p, i) => {
            const cx = xCenter(i);
            const x = cx - barW / 2;
            const isHovered = hoverIdx === i;
            const y0 = yOf(0);
            const yInitTop = yOf(p.initSeg);
            const yDepTop = yOf(p.initSeg + p.depSeg);
            const yIntTop = yOf(p.initSeg + p.depSeg + p.intSeg);

            const hInit = Math.max(0, y0 - yInitTop);
            const hDep = Math.max(0, yInitTop - yDepTop);
            const hInt = Math.max(0, yDepTop - yIntTop);

            return (
              <g key={`bar-${p.row.period}`} opacity={hoverIdx === null || isHovered ? 1 : 0.65}>
                {hInit > 0 && (
                  <rect x={x} y={yInitTop} width={barW} height={hInit} fill="#2563eb" rx={points.length <= 20 ? 1.5 : 0} />
                )}
                {hDep > 0 && (
                  <rect x={x} y={yDepTop} width={barW} height={hDep} fill="#38bdf8" rx={points.length <= 20 ? 1.5 : 0} />
                )}
                {hInt > 0 && (
                  <rect x={x} y={yIntTop} width={barW} height={hInt} fill="#f59e0b" rx={points.length <= 20 ? 1.5 : 0} />
                )}
              </g>
            );
          })}

          {/* Balance Line Overlay */}
          <path d={linePath} fill="none" stroke="#10b981" strokeWidth="2.2" strokeLinejoin="round" />

          {/* Markers on line when point count is readable */}
          {points.length <= 30 &&
            points.map((p, i) => (
              <circle
                key={`dot-${p.row.period}`}
                cx={xCenter(i)}
                cy={yOf(p.row.balance)}
                r={hoverIdx === i ? 4.5 : 2.8}
                fill="#ffffff"
                stroke="#10b981"
                strokeWidth="1.8"
              />
            ))}

          {/* X axis labels */}
          {points.map((p, i) => {
            const show = i === 0 || i === points.length - 1 || (i + 1) % xLabelStep === 0;
            if (!show) return null;
            return (
              <text
                key={`x-${p.row.period}`}
                x={xCenter(i)}
                y={height - 18}
                textAnchor="middle"
                fill="currentColor"
                fillOpacity="0.6"
                fontSize="9.5"
                fontFamily="ui-monospace, monospace"
              >
                {p.row.label}
              </text>
            );
          })}

          <text
            x={padL + plotW / 2}
            y={height - 3}
            textAnchor="middle"
            fill="currentColor"
            fillOpacity="0.55"
            fontSize="10"
            fontWeight="700"
          >
            {granularity === 'yearly' ? 'Години' : 'Месеци'}
          </text>

          {/* Apple Stocks style crosshair + top pill on hover/touch */}
          {activePoint && hoverIdx !== null && (() => {
            const cx = xCenter(hoverIdx);
            const cy = yOf(activePoint.row.balance);
            const periodLabel = granularity === 'yearly' ? `Год. ${activePoint.row.label}` : `Мес. ${activePoint.row.label}`;
            const label = `${periodLabel} · ${fmtMoney(activePoint.row.balance, currency)}`;
            const pillW = Math.max(120, label.length * 6.2 + 16);
            const pillX = Math.max(padL, Math.min(width - padR - pillW, cx - pillW / 2));
            return (
              <g pointerEvents="none">
                <line
                  x1={cx}
                  y1={padT - 4}
                  x2={cx}
                  y2={padT + plotH}
                  stroke="#10b981"
                  strokeOpacity="0.65"
                  strokeWidth="1.25"
                  strokeDasharray="3 3"
                />
                <circle cx={cx} cy={cy} r="8" fill="#10b981" fillOpacity="0.22" />
                <circle cx={cx} cy={cy} r="4.5" fill="#10b981" stroke="#ffffff" strokeWidth="1.75" />
                <g transform={`translate(${pillX}, 2)`}>
                  <rect
                    width={pillW}
                    height="20"
                    rx="6"
                    fill="#0f172a"
                    fillOpacity="0.94"
                    stroke="#10b981"
                    strokeOpacity="0.6"
                    strokeWidth="1"
                  />
                  <text
                    x={pillW / 2}
                    y="13.5"
                    textAnchor="middle"
                    fill="#f8fafc"
                    fontSize="10"
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                  >
                    {label}
                  </text>
                </g>
              </g>
            );
          })()}
        </svg>
      </div>

      {/* Hover detail strip */}
      {activePoint && (
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-3 py-2 rounded-xl bg-bg/80 border border-border/60 text-[11px] font-mono">
          <span className="font-bold text-ink">
            {granularity === 'yearly' ? `Година ${activePoint.row.label}` : `Месец ${activePoint.row.label}`}:
          </span>
          <span className="text-emerald-400 font-bold">
            Баланс: {fmtMoney(activePoint.row.balance, currency)}
          </span>
          <span className="text-amber-400">
            Натрупана лихва: {fmtMoney(activePoint.row.accruedInterest, currency)}
          </span>
          {hasDeposits && (
            <span className="text-sky-400">
              Доп. депозити: {fmtMoney(activePoint.row.additionalDeposits, currency)}
            </span>
          )}
          {hasWithdrawals && (
            <span className="text-rose-400">
              Общо тегления: {fmtMoney(activePoint.row.totalWithdrawals, currency)}
            </span>
          )}
        </div>
      )}

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-[11px] font-bold text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-blue-600" />
          Начален баланс
        </span>
        {hasDeposits && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-sky-400" />
            Депозити
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-amber-500" />
          Натрупана лихва
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-0.5 bg-emerald-500 relative">
            <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-white border-2 border-emerald-500" />
          </span>
          Баланс
        </span>
      </div>
    </div>
  );
}

export default function InvestmentCalculatorModal({ isOpen, onClose, baseCurrency = 'USD', standalone = false }: Props) {
  const defaultCcy: CurrencyCode = baseCurrency === 'EUR' ? '€' : '$';

  const [currency, setCurrency] = useState<CurrencyCode>(defaultCcy);
  const [initialAmount, setInitialAmount] = useState('5000');
  const [interestRate, setInterestRate] = useState('5');
  const [ratePeriod, setRatePeriod] = useState<RatePeriod>('yearly');
  const [compoundFrequency, setCompoundFrequency] = useState<CompoundFrequency>('monthly');
  const [customCompounds, setCustomCompounds] = useState('1');
  const [years, setYears] = useState('5');
  const [months, setMonths] = useState('');
  const [regType, setRegType] = useState<RegularContributionMode>('deposit');
  const [depositAmount, setDepositAmount] = useState('');
  const [depositFrequency, setDepositFrequency] = useState<DepositFrequency>('monthly');
  const [depositTiming, setDepositTiming] = useState<DepositTiming>('end');
  const [showDepositTiming, setShowDepositTiming] = useState(false);
  const [depositIncrease, setDepositIncrease] = useState('');
  const [depositIncreaseType, setDepositIncreaseType] = useState<DepositIncreaseType>('percent');
  const [withdrawalAmount, setWithdrawalAmount] = useState('');
  const [withdrawalFrequency, setWithdrawalFrequency] = useState<WithdrawalFrequency>('1m');
  const [withdrawalIncreasePct, setWithdrawalIncreasePct] = useState('');

  // Result display controls (exact 1:1 with thecalculatorsite.com)
  const [breakdownMode, setBreakdownMode] = useState<'yearly' | 'monthly'>('yearly');
  const [showTable, setShowTable] = useState(true);
  const [showChart, setShowChart] = useState(true);
  const [showSummary, setShowSummary] = useState(true);
  const [showShareBox, setShowShareBox] = useState(false);
  const [copiedField, setCopiedField] = useState<'fv' | 'int' | 'share' | null>(null);

  const resultsRef = useRef<HTMLDivElement | null>(null);

  // Restore shared parameters from URL hash (#investment-calculator?a=...&p=...)
  useEffect(() => {
    if (!isOpen) return;
    const hash = window.location.hash || '';
    const qIdx = hash.indexOf('?');
    if (qIdx === -1) return;
    const params = new URLSearchParams(hash.slice(qIdx + 1));
    if (params.has('a')) setInitialAmount(params.get('a') || '5000');
    if (params.has('p')) setInterestRate(params.get('p') || '5');
    const pp = params.get('pp') as RatePeriod | null;
    if (pp && ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'].includes(pp)) setRatePeriod(pp);
    const ci = params.get('ci') as CompoundFrequency | null;
    if (ci && COMPOUND_OPTIONS.some(o => o.value === ci)) setCompoundFrequency(ci);
    if (params.has('cc')) setCustomCompounds(params.get('cc') || '1');
    if (params.has('y')) setYears(params.get('y') || '0');
    if (params.has('m')) setMonths(params.get('m') || '');
    const rt = params.get('rt') as RegularContributionMode | null;
    if (rt && ['none', 'deposit', 'withdrawal', 'both'].includes(rt)) setRegType(rt);
    if (params.has('rd')) setDepositAmount(params.get('rd') || '');
    const rp = params.get('rp') as DepositFrequency | null;
    if (rp && DEPOSIT_FREQ_OPTIONS.some(o => o.value === rp)) setDepositFrequency(rp);
    const rm = params.get('rm') as DepositTiming | null;
    if (rm === 'beginning' || rm === 'end') setDepositTiming(rm);
    if (params.has('di')) setDepositIncrease(params.get('di') || '');
    if (params.get('dit') === '2') setDepositIncreaseType('amount');
    else if (params.get('dit') === '1') setDepositIncreaseType('percent');
    if (params.has('rw')) setWithdrawalAmount(params.get('rw') || '');
    const rwp = params.get('rwp') as WithdrawalFrequency | null;
    if (rwp && rwp in WITHDRAWAL_LABEL_MAP) setWithdrawalFrequency(rwp);
    if (params.has('wi')) setWithdrawalIncreasePct(params.get('wi') || '');
    const cParam = params.get('c');
    if (cParam && cParam in CURRENCY_PARAM_MAP) setCurrency(CURRENCY_PARAM_MAP[cParam]);
  }, [isOpen]);

  const parsedInput: CompoundInput = useMemo(
    () => ({
      currency,
      initialInvestment: parseFloat(initialAmount.replace(/,/g, '')) || 0,
      interestRate: parseFloat(interestRate.replace(/,/g, '')) || 0,
      ratePeriod,
      compoundFrequency,
      customCompoundsPerYear: parseInt(customCompounds, 10) || 1,
      years: parseFloat(years.replace(/,/g, '')) || 0,
      months: parseInt(months.replace(/,/g, ''), 10) || 0,
      regType,
      depositAmount: parseFloat(depositAmount.replace(/,/g, '')) || 0,
      depositFrequency,
      depositTiming,
      depositIncrease: parseFloat(depositIncrease.replace(/,/g, '')) || 0,
      depositIncreaseType,
      withdrawalAmount: parseFloat(withdrawalAmount.replace(/,/g, '')) || 0,
      withdrawalFrequency,
      withdrawalIncreasePct: parseFloat(withdrawalIncreasePct.replace(/,/g, '')) || 0,
    }),
    [
      currency,
      initialAmount,
      interestRate,
      ratePeriod,
      compoundFrequency,
      customCompounds,
      years,
      months,
      regType,
      depositAmount,
      depositFrequency,
      depositTiming,
      depositIncrease,
      depositIncreaseType,
      withdrawalAmount,
      withdrawalFrequency,
      withdrawalIncreasePct,
    ]
  );

  const result = useMemo(() => calculateCompoundInterest(parsedInput), [parsedInput]);

  if (!isOpen) return null;

  const isStandaloneWindow =
    standalone || (typeof window !== 'undefined' && window.location.hash.includes('investment-calculator'));

  const activeRows = breakdownMode === 'yearly' ? result.yearlyRows : result.monthlyRows;
  const showDepositInputs = regType === 'deposit' || regType === 'both';
  const showWithdrawalInputs = regType === 'withdrawal' || regType === 'both';

  const durationHeading = (() => {
    const parts: string[] = [];
    if (result.effectiveYears > 0) {
      parts.push(`${result.effectiveYears} ${result.effectiveYears === 1 ? 'година' : 'години'}`);
    }
    if (result.effectiveMonthsRemainder > 0) {
      parts.push(`${result.effectiveMonthsRemainder} ${result.effectiveMonthsRemainder === 1 ? 'месец' : 'месеца'}`);
    }
    return parts.length > 0 ? parts.join(' и ') : '0 месеца';
  })();

  const compoundLabel =
    compoundFrequency === 'custom'
      ? `Персонализирано (${result.compoundsPerYear}/год.)`
      : COMPOUND_OPTIONS.find(o => o.value === compoundFrequency)?.label || compoundFrequency;

  const ratePeriodLabel = RATE_PERIOD_OPTIONS.find(o => o.value === ratePeriod)?.label || ratePeriod;
  const depositFreqLabel = DEPOSIT_FREQ_OPTIONS.find(o => o.value === depositFrequency)?.label || depositFrequency;

  const shareUrl = (() => {
    const qs = new URLSearchParams({
      a: String(parsedInput.initialInvestment),
      p: String(parsedInput.interestRate),
      pp: ratePeriod,
      y: String(parsedInput.years),
      m: String(parsedInput.months),
      rd: String(parsedInput.depositAmount),
      rp: depositFrequency,
      rt: regType,
      rw: String(parsedInput.withdrawalAmount),
      rwp: withdrawalFrequency,
      rm: depositTiming,
      ci: compoundFrequency,
      cc: String(parsedInput.customCompoundsPerYear),
      c: CURRENCY_TO_PARAM[currency],
      di: String(parsedInput.depositIncrease),
      dit: depositIncreaseType === 'percent' ? '1' : '2',
      wi: String(parsedInput.withdrawalIncreasePct),
    });
    return `${window.location.origin}${window.location.pathname}#investment-calculator?${qs.toString()}`;
  })();

  const handleCopy = async (text: string, field: 'fv' | 'int' | 'share') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(prev => (prev === field ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleReset = () => {
    setCurrency(defaultCcy);
    setInitialAmount('5000');
    setInterestRate('5');
    setRatePeriod('yearly');
    setCompoundFrequency('monthly');
    setCustomCompounds('1');
    setYears('5');
    setMonths('');
    setRegType('deposit');
    setDepositAmount('');
    setDepositFrequency('monthly');
    setDepositTiming('end');
    setShowDepositTiming(false);
    setDepositIncrease('');
    setDepositIncreaseType('percent');
    setWithdrawalAmount('');
    setWithdrawalFrequency('1m');
    setWithdrawalIncreasePct('');
    setBreakdownMode('yearly');
    setShowTable(true);
    setShowChart(true);
    setShowSummary(true);
    setShowShareBox(false);
  };

  const handleDownloadCsv = () => {
    const headers: string[] = [breakdownMode === 'yearly' ? 'Year' : 'Month'];
    if (result.hasDeposits) headers.push('Deposits');
    if (result.hasWithdrawals) headers.push('Withdrawals');
    headers.push('Interest');
    if (result.hasDeposits) headers.push('Total Deposits');
    if (result.hasWithdrawals) headers.push('Total Withdrawals');
    headers.push('Accrued Interest', 'Balance');

    const lines = [headers.join(',')];
    for (const row of activeRows) {
      const cells: string[] = [row.label];
      if (result.hasDeposits) cells.push(row.deposits.toFixed(2));
      if (result.hasWithdrawals) cells.push(row.withdrawals.toFixed(2));
      cells.push(row.period === 0 ? '0.00' : row.interest.toFixed(2));
      if (result.hasDeposits) cells.push(row.totalDeposits.toFixed(2));
      if (result.hasWithdrawals) cells.push(row.totalWithdrawals.toFixed(2));
      cells.push(row.period === 0 ? '0.00' : row.accruedInterest.toFixed(2));
      cells.push(row.balance.toFixed(2));
      lines.push(cells.join(','));
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `compound-interest-${breakdownMode}-${result.effectiveYears}y.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCalculateClick = (e: React.FormEvent) => {
    e.preventDefault();
    if (resultsRef.current && window.innerWidth < 1024) {
      resultsRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div
      className={
        isStandaloneWindow
          ? 'w-full py-2 sm:py-4 font-sans'
          : 'fixed inset-0 z-[1000000] flex items-center justify-center p-2 sm:p-4 bg-bg/85 backdrop-blur-md font-sans'
      }
      onClick={isStandaloneWindow ? undefined : onClose}
    >
      <div
        className={
          isStandaloneWindow
            ? 'w-full max-w-[1360px] mx-auto bg-card border border-border rounded-3xl shadow-2xl overflow-hidden flex flex-col'
            : 'w-full max-w-[1320px] max-h-[94dvh] bg-card border border-border rounded-3xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-150'
        }
        onClick={e => e.stopPropagation()}
      >
        {/* Sticky Header */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3.5 border-b border-border bg-card/95 backdrop-blur-sm">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 shrink-0">
              <Calculator className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black uppercase tracking-wide text-ink truncate">
                Инвестиционен Калкулатор — Сложна лихва
              </h2>
              <p className="text-[11px] text-ink-faint truncate">
                Прецизно изчисляване на сложна лихва, вноски, тегления, инфлация на вноските и годишна/месечна разбивка
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={handleReset}
              className="px-2.5 py-1.5 text-[11px] font-bold text-ink-muted hover:text-ink bg-bg hover:bg-card-hover border border-border rounded-xl transition-colors cursor-pointer inline-flex items-center gap-1"
              title="Нулирай полетата"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Нулирай</span>
            </button>

            {!isStandaloneWindow && (
              <>
                <button
                  type="button"
                  onClick={() => window.open(shareUrl, '_blank')}
                  className="px-2.5 py-1.5 text-[11px] font-bold text-indigo-400 hover:text-indigo-300 bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/30 rounded-xl transition-colors cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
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
                  aria-label="Затвори"
                >
                  <X className="w-5 h-5" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT COLUMN: Exact 1:1 Calculator Form */}
            <form
              onSubmit={handleCalculateClick}
              className="lg:col-span-5 xl:col-span-4 rounded-2xl border border-border bg-bg/50 p-4 sm:p-5 space-y-4"
            >
              {/* 1. Currency Selector */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-ink-muted">
                  Валута
                </label>
                <div className="grid grid-cols-6 gap-1 p-1 rounded-xl bg-card border border-border">
                  {CURRENCY_OPTIONS.map(opt => {
                    const active = currency === opt.code;
                    return (
                      <button
                        key={opt.title}
                        type="button"
                        onClick={() => setCurrency(opt.code)}
                        title={opt.title}
                        className={`py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                          active
                            ? 'bg-indigo-600 text-white shadow-sm'
                            : 'text-ink-muted hover:text-ink hover:bg-card-hover'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Initial investment */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-ink-muted">
                  Начална инвестиция
                </label>
                <div className="relative">
                  {currency && (
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-black font-mono text-ink-faint pointer-events-none">
                      {currency}
                    </span>
                  )}
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={initialAmount}
                    onChange={e => setInitialAmount(e.target.value)}
                    placeholder="5000"
                    className={`w-full bg-card text-ink font-bold font-mono text-base sm:text-sm border border-border rounded-xl py-2.5 pr-3 focus:outline-none focus:border-indigo-500 ${
                      currency ? 'pl-8' : 'pl-3'
                    }`}
                  />
                </div>
              </div>

              {/* 3. Interest rate + period */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-ink-muted">
                  Лихвен процент
                </label>
                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-6 relative">
                    <input
                      type="number"
                      step="any"
                      required
                      value={interestRate}
                      onChange={e => setInterestRate(e.target.value)}
                      placeholder="5"
                      className="w-full bg-card text-emerald-400 font-bold font-mono text-base sm:text-sm border border-border rounded-xl py-2.5 pl-3 pr-8 focus:outline-none focus:border-emerald-500"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-black font-mono text-ink-faint pointer-events-none">
                      %
                    </span>
                  </div>
                  <select
                    value={ratePeriod}
                    onChange={e => setRatePeriod(e.target.value as RatePeriod)}
                    className="col-span-6 bg-card text-ink font-bold text-base sm:text-xs border border-border rounded-xl px-2.5 py-2.5 focus:outline-none focus:border-indigo-500 cursor-pointer"
                  >
                    {RATE_PERIOD_OPTIONS.map(o => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 4. Compound frequency + conditional custom compounds */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                    <span>Честота на капитализиране</span>
                    {compoundFrequency !== 'custom' && (
                      <InfoTooltip text="Колко пъти годишно натрупаната лихва се добавя към главницата. По-честото капитализиране (напр. месечно или дневно) увеличава ефективната годишна доходност (APY)." />
                    )}
                  </label>
                </div>
                <select
                  value={compoundFrequency}
                  onChange={e => setCompoundFrequency(e.target.value as CompoundFrequency)}
                  className="w-full bg-card text-ink font-bold text-base sm:text-xs border border-border rounded-xl px-3 py-2.5 focus:outline-none focus:border-indigo-500 cursor-pointer"
                >
                  {COMPOUND_OPTIONS.map(o => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>

                {compoundFrequency === 'custom' && (
                  <div className="pt-1.5 space-y-1">
                    <label className="block text-[10px] font-extrabold uppercase tracking-wider text-indigo-400">
                      Капитализации на година (1 – 365)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="365"
                      step="1"
                      required
                      value={customCompounds}
                      onChange={e => setCustomCompounds(e.target.value)}
                      placeholder="1-365"
                      className="w-full bg-card text-ink font-bold font-mono text-base sm:text-sm border border-indigo-500/50 rounded-xl py-2 px-3 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                )}
              </div>

              {/* 5. Years & Months */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-ink-muted">
                    Години
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    max="999"
                    value={years}
                    onChange={e => setYears(e.target.value)}
                    placeholder="0"
                    className="w-full bg-card text-ink font-bold font-mono text-base sm:text-sm border border-border rounded-xl py-2.5 px-3 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-ink-muted">
                    Месеци
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    value={months}
                    onKeyDown={e => {
                      if (e.key === '.' || e.key === ',') e.preventDefault();
                    }}
                    onChange={e => setMonths(e.target.value.replace(/[.,]/g, ''))}
                    placeholder="0"
                    className="w-full bg-card text-ink font-bold font-mono text-base sm:text-sm border border-border rounded-xl py-2.5 px-3 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* 6. Regular contributions mode */}
              <div className="space-y-1.5 pt-1 border-t border-border/50">
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-ink-muted">
                  Редовни вноски / тегления <span className="text-ink-faint font-semibold normal-case">(по избор)</span>
                </label>
                <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-card border border-border">
                  {(
                    [
                      { id: 'none', label: 'Без' },
                      { id: 'deposit', label: 'Депозити' },
                      { id: 'withdrawal', label: 'Тегления' },
                      { id: 'both', label: 'И двете' },
                    ] as Array<{ id: RegularContributionMode; label: string }>
                  ).map(opt => {
                    const active = regType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setRegType(opt.id)}
                        className={`py-1.5 px-1 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer truncate ${
                          active
                            ? 'bg-indigo-600 text-white shadow-sm'
                            : 'text-ink-muted hover:text-ink hover:bg-card-hover'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 7. Deposit amount + frequency + expandable timing */}
              {showDepositInputs && (
                <div className="space-y-3 pt-1">
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-ink-muted">
                      Сума на депозит <span className="text-ink-faint font-semibold normal-case">(по избор)</span>
                    </label>
                    <div className="flex items-stretch gap-1.5">
                      <div className="relative flex-1 min-w-0">
                        {currency && (
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-black font-mono text-ink-faint pointer-events-none">
                            {currency}
                          </span>
                        )}
                        <input
                          type="text"
                          inputMode="decimal"
                          value={depositAmount}
                          onChange={e => setDepositAmount(e.target.value.replace(/[^0-9.]/g, ''))}
                          placeholder="0"
                          className={`w-full bg-card text-ink font-bold font-mono text-base sm:text-sm border border-border rounded-xl py-2.5 pr-2.5 focus:outline-none focus:border-indigo-500 ${
                            currency ? 'pl-7' : 'pl-3'
                          }`}
                        />
                      </div>
                      <select
                        value={depositFrequency}
                        onChange={e => setDepositFrequency(e.target.value as DepositFrequency)}
                        className="w-32 sm:w-36 bg-card text-ink font-bold text-base sm:text-xs border border-border rounded-xl px-2 py-2.5 focus:outline-none focus:border-indigo-500 cursor-pointer shrink-0"
                      >
                        {DEPOSIT_FREQ_OPTIONS.map(o => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => setShowDepositTiming(v => !v)}
                        title="Настройка: Начало или Край на периода"
                        className={`px-2 rounded-xl border transition-colors cursor-pointer shrink-0 flex items-center justify-center ${
                          showDepositTiming
                            ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-400'
                            : 'bg-card border-border text-ink-muted hover:text-ink hover:bg-card-hover'
                        }`}
                      >
                        {showDepositTiming ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                      </button>
                    </div>

                    {/* Expandable Deposit Timing Panel */}
                    {showDepositTiming && (
                      <div className="mt-2 p-3 rounded-xl bg-card border border-indigo-500/30 space-y-2">
                        <div className="text-[11px] font-bold text-ink-muted">
                          В кой момент от периода се правят депозитите?
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {(
                            [
                              { id: 'beginning', label: 'Начало на периода' },
                              { id: 'end', label: 'Край на периода' },
                            ] as Array<{ id: DepositTiming; label: string }>
                          ).map(opt => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setDepositTiming(opt.id)}
                              className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                                depositTiming === opt.id
                                  ? 'bg-indigo-600 text-white border-indigo-500'
                                  : 'bg-bg text-ink-muted border-border hover:text-ink'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 9. Annual deposit increase (% or fixed currency) */}
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-ink-muted">
                      Годишно увеличение на депозита?{' '}
                      <span className="text-ink-faint font-semibold normal-case">(по избор)</span>
                    </label>
                    <div className="flex items-stretch gap-2">
                      <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-xl bg-card border border-border shrink-0 w-20">
                        <button
                          type="button"
                          onClick={() => setDepositIncreaseType('percent')}
                          className={`rounded-lg text-xs font-black cursor-pointer transition-colors ${
                            depositIncreaseType === 'percent'
                              ? 'bg-indigo-600 text-white'
                              : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          %
                        </button>
                        <button
                          type="button"
                          onClick={() => setDepositIncreaseType('amount')}
                          className={`rounded-lg text-xs font-black cursor-pointer transition-colors ${
                            depositIncreaseType === 'amount'
                              ? 'bg-indigo-600 text-white'
                              : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          {currency || '#'}
                        </button>
                      </div>
                      <div className="relative flex-1">
                        {depositIncreaseType === 'amount' && currency && (
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-black font-mono text-ink-faint pointer-events-none">
                            {currency}
                          </span>
                        )}
                        <input
                          type="text"
                          inputMode="decimal"
                          value={depositIncrease}
                          onChange={e => setDepositIncrease(e.target.value.replace(/[^0-9.]/g, ''))}
                          placeholder="0"
                          className={`w-full bg-card text-ink font-bold font-mono text-base sm:text-sm border border-border rounded-xl py-2.5 focus:outline-none focus:border-indigo-500 ${
                            depositIncreaseType === 'amount' && currency ? 'pl-7 pr-3' : 'pl-3 pr-8'
                          }`}
                        />
                        {depositIncreaseType === 'percent' && (
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-black font-mono text-ink-faint pointer-events-none">
                            %
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 8 & 10. Withdrawal amount + optgroups + annual % increase */}
              {showWithdrawalInputs && (
                <div className="space-y-3 pt-1">
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-ink-muted">
                      Сума на теглене
                    </label>
                    <div className="flex items-stretch gap-1.5">
                      <div className="relative flex-1 min-w-0">
                        {withdrawalFrequency.startsWith('1') && currency && (
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-black font-mono text-ink-faint pointer-events-none">
                            {currency}
                          </span>
                        )}
                        <input
                          type="text"
                          inputMode="decimal"
                          value={withdrawalAmount}
                          onChange={e => setWithdrawalAmount(e.target.value.replace(/[^0-9.]/g, ''))}
                          placeholder="0"
                          className={`w-full bg-card text-ink font-bold font-mono text-base sm:text-sm border border-border rounded-xl py-2.5 focus:outline-none focus:border-rose-500 ${
                            withdrawalFrequency.startsWith('1') && currency ? 'pl-7 pr-2.5' : 'pl-3 pr-7'
                          }`}
                        />
                        {!withdrawalFrequency.startsWith('1') && (
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-black font-mono text-ink-faint pointer-events-none">
                            %
                          </span>
                        )}
                      </div>
                      <select
                        value={withdrawalFrequency}
                        onChange={e => setWithdrawalFrequency(e.target.value as WithdrawalFrequency)}
                        className="w-40 sm:w-44 bg-card text-ink font-bold text-base sm:text-xs border border-border rounded-xl px-2 py-2.5 focus:outline-none focus:border-rose-500 cursor-pointer shrink-0"
                      >
                        <optgroup label="Фиксирани тегления">
                          <option value="1m">месечно</option>
                          <option value="1q">тримесечно</option>
                          <option value="1h">шестмесечно</option>
                          <option value="1y">годишно</option>
                        </optgroup>
                        <optgroup label="Процент от баланса">
                          <option value="2m">% всеки месец</option>
                          <option value="2q">% всяко тримесечие</option>
                          <option value="2y">% всяка година</option>
                        </optgroup>
                        <optgroup label="Тегления от доходността">
                          <option value="3m">% от печалбата месечно</option>
                          <option value="3y">% от печалбата годишно</option>
                        </optgroup>
                      </select>
                    </div>
                  </div>

                  {withdrawalFrequency.startsWith('1') && (
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-extrabold uppercase tracking-wider text-ink-muted">
                        Годишно % увеличение на тегленето?
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={withdrawalIncreasePct}
                          onChange={e => setWithdrawalIncreasePct(e.target.value.replace(/[^0-9.]/g, ''))}
                          placeholder="0"
                          className="w-full bg-card text-ink font-bold font-mono text-base sm:text-sm border border-border rounded-xl py-2.5 pl-3 pr-8 focus:outline-none focus:border-rose-500"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-black font-mono text-ink-faint pointer-events-none">
                          %
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Calculate Button */}
              <button
                type="submit"
                className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-emerald-600/20 transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <Calculator className="w-4 h-4" />
                <span>Изчисли</span>
              </button>
            </form>

            {/* RIGHT COLUMN: Exact 1:1 Results, KPIs, Controls, Summary, Chart, Breakdown Table */}
            <div ref={resultsRef} className="lg:col-span-7 xl:col-span-8 space-y-4 min-w-0">
              {/* Heading + KPI Grid */}
              <div className="rounded-2xl border border-border bg-bg/50 p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
                  <h3 className="text-sm sm:text-base font-black text-ink">
                    Изчисление за <span className="text-indigo-400">{durationHeading}</span>
                  </h3>
                  <span className="text-[11px] font-mono font-bold text-ink-muted px-2.5 py-1 rounded-lg bg-card border border-border">
                    {fmtRate(result.annualNominalRatePct)} → APY {fmtRate(result.effectiveAnnualRatePct)}
                  </span>
                </div>

                {/* 2-Column KPI Cards matching thecalculatorsite.com */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Left column group: Future value, Total interest, Initial balance */}
                  <div className="space-y-3">
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-ink-muted">Прогнозна крайна сума</div>
                        <div className="text-2xl sm:text-3xl font-black font-mono text-emerald-400 tracking-tight mt-0.5 break-all">
                          {fmtMoney(result.futureValue, currency)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(fmtMoney(result.futureValue, currency), 'fv')}
                        className="p-1.5 rounded-lg bg-card/80 border border-border text-ink-muted hover:text-emerald-400 transition-colors cursor-pointer shrink-0"
                        title="Копирай сумата"
                      >
                        {copiedField === 'fv' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>

                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-ink-muted">Общо натрупана лихва</div>
                        <div className="text-xl sm:text-2xl font-black font-mono text-amber-400 tracking-tight mt-0.5 break-all">
                          {fmtMoney(result.totalInterest, currency)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(fmtMoney(result.totalInterest, currency), 'int')}
                        className="p-1.5 rounded-lg bg-card/80 border border-border text-ink-muted hover:text-amber-400 transition-colors cursor-pointer shrink-0"
                        title="Копирай лихвата"
                      >
                        {copiedField === 'int' ? <Check className="w-3.5 h-3.5 text-amber-400" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>

                    <div className="rounded-xl border border-blue-500/25 bg-blue-500/10 p-3">
                      <div className="text-[11px] font-bold text-ink-muted">Начален баланс</div>
                      <div className="text-lg font-black font-mono text-blue-400 mt-0.5">
                        {fmtMoney(result.initialBalance, currency)}
                      </div>
                    </div>
                  </div>

                  {/* Right column group: Additional deposits / Withdrawals / Rate -> APY / RoR / Time to double */}
                  <div className="space-y-3">
                    {result.hasDeposits && (
                      <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3">
                        <div className="text-[11px] font-bold text-ink-muted">Допълнителни депозити</div>
                        <div className="text-lg sm:text-xl font-black font-mono text-sky-400 mt-0.5">
                          {fmtMoney(result.additionalDeposits, currency)}
                        </div>
                      </div>
                    )}

                    {result.hasWithdrawals && (
                      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3">
                        <div className="text-[11px] font-bold text-ink-muted">Общо тегления</div>
                        <div className="text-lg sm:text-xl font-black font-mono text-rose-400 mt-0.5">
                          {fmtMoney(result.totalWithdrawals, currency)}
                        </div>
                      </div>
                    )}

                    <div className="rounded-xl border border-border bg-card/80 p-3">
                      <div className="text-[11px] font-bold text-ink-muted flex items-center gap-1.5">
                        <span>Годишна лихва → Ефективна (APY)</span>
                        <InfoTooltip text="Ефективният годишен процент (APY) отчита ефекта от сложната лихва в рамките на една година спрямо избраната честота на капитализиране." />
                      </div>
                      <div className="text-base sm:text-lg font-black font-mono text-ink mt-1 flex items-center gap-2">
                        <span>{fmtRate(result.annualNominalRatePct)}</span>
                        <span className="text-ink-faint">→</span>
                        <span className="text-amber-400">{fmtRate(result.effectiveAnnualRatePct)}</span>
                      </div>
                    </div>

                    {result.allTimeRoRPct !== null && (
                      <div className="rounded-xl border border-border bg-card/80 p-3">
                        <div className="text-[11px] font-bold text-ink-muted flex items-center gap-1.5">
                          <span>Обща възвръщаемост (RoR)</span>
                          <InfoTooltip text="Процентното увеличение на началната инвестиция за целия избран период (Натрупана лихва / Начален баланс × 100)." />
                        </div>
                        <div className="text-lg font-black font-mono text-emerald-400 mt-0.5 inline-flex items-center gap-1.5">
                          <TrendingUp className="w-4 h-4" />
                          <span>{result.allTimeRoRPct.toFixed(2)}%</span>
                        </div>
                      </div>
                    )}

                    {result.doubleTimeYears !== null && result.doubleTimeMonths !== null && (
                      <div className="rounded-xl border border-border bg-card/80 p-3">
                        <div className="text-[11px] font-bold text-ink-muted">
                          Време за удвояване на инвестицията
                        </div>
                        <div className="text-base sm:text-lg font-black font-mono text-ink mt-0.5">
                          {result.doubleTimeYears > 0 && (
                            <span>
                              {result.doubleTimeYears} {result.doubleTimeYears === 1 ? 'година' : 'години'}
                            </span>
                          )}
                          {result.doubleTimeYears > 0 && result.doubleTimeMonths > 0 && <span>, </span>}
                          {result.doubleTimeMonths > 0 && (
                            <span>
                              {result.doubleTimeMonths} {result.doubleTimeMonths === 1 ? 'месец' : 'месеца'}
                            </span>
                          )}
                          {result.doubleTimeYears === 0 && result.doubleTimeMonths === 0 && <span>&lt; 1 месец</span>}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Controls Bar: Breakdown granularity (Monthly / Yearly) + View Toggles (Table / Chart / Summary) */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-border bg-bg/50 px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-ink-faint">
                    Разбивка:
                  </span>
                  <div className="inline-flex p-0.5 rounded-xl bg-card border border-border">
                    <button
                      type="button"
                      onClick={() => setBreakdownMode('monthly')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        breakdownMode === 'monthly'
                          ? 'bg-indigo-600 text-white'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      Месечна
                    </button>
                    <button
                      type="button"
                      onClick={() => setBreakdownMode('yearly')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        breakdownMode === 'yearly'
                          ? 'bg-indigo-600 text-white'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      Годишна
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowTable(v => !v)}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                      showTable
                        ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-400'
                        : 'bg-card border-border text-ink-muted hover:text-ink'
                    }`}
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    <span>Таблица</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowChart(v => !v)}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                      showChart
                        ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-400'
                        : 'bg-card border-border text-ink-muted hover:text-ink'
                    }`}
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    <span>Графика</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSummary(v => !v)}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                      showSummary
                        ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-400'
                        : 'bg-card border-border text-ink-muted hover:text-ink'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Обобщение</span>
                  </button>
                </div>
              </div>

              {/* Summary Panel */}
              {showSummary && (
                <div className="rounded-2xl border border-border bg-bg/50 p-4 space-y-2.5">
                  <div className="text-[11px] font-black uppercase tracking-wider text-ink-muted">
                    Обобщение на параметрите
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 text-xs">
                    <div>
                      <span className="text-ink-faint block text-[10px] font-bold uppercase">Начален депозит</span>
                      <span className="font-mono font-bold text-ink">{fmtMoney(result.initialBalance, currency)}</span>
                    </div>
                    <div>
                      <span className="text-ink-faint block text-[10px] font-bold uppercase">Лихвен процент</span>
                      <span className="font-mono font-bold text-ink">
                        {fmtRate(parsedInput.interestRate)} {ratePeriodLabel}
                      </span>
                    </div>
                    <div>
                      <span className="text-ink-faint block text-[10px] font-bold uppercase">Ефективна лихва (APY)</span>
                      <span className="font-mono font-bold text-amber-400">
                        {fmtRate(result.effectiveAnnualRatePct)}
                      </span>
                    </div>
                    <div>
                      <span className="text-ink-faint block text-[10px] font-bold uppercase">Период</span>
                      <span className="font-bold text-ink">{durationHeading}</span>
                    </div>
                    <div>
                      <span className="text-ink-faint block text-[10px] font-bold uppercase">Капитализиране</span>
                      <span className="font-bold text-ink">{compoundLabel}</span>
                    </div>
                    {result.hasDeposits && (
                      <div>
                        <span className="text-ink-faint block text-[10px] font-bold uppercase">Депозити</span>
                        <span className="font-mono font-bold text-sky-400">
                          {fmtMoney(parsedInput.depositAmount, currency)} {depositFreqLabel} (
                          {depositTiming === 'beginning' ? 'в началото' : 'в края'})
                        </span>
                      </div>
                    )}
                    {result.hasDeposits && parsedInput.depositIncrease > 0 && (
                      <div>
                        <span className="text-ink-faint block text-[10px] font-bold uppercase">Увеличение на депозита</span>
                        <span className="font-mono font-bold text-ink">
                          {depositIncreaseType === 'percent'
                            ? `${parsedInput.depositIncrease}% годишно`
                            : `${fmtMoney(parsedInput.depositIncrease, currency)} годишно`}
                        </span>
                      </div>
                    )}
                    {result.hasWithdrawals && (
                      <div>
                        <span className="text-ink-faint block text-[10px] font-bold uppercase">Тегления</span>
                        <span className="font-mono font-bold text-rose-400">
                          {withdrawalFrequency.startsWith('1')
                            ? fmtMoney(parsedInput.withdrawalAmount, currency)
                            : `${parsedInput.withdrawalAmount}%`}{' '}
                          {WITHDRAWAL_LABEL_MAP[withdrawalFrequency]}
                        </span>
                      </div>
                    )}
                    {result.hasWithdrawals && withdrawalFrequency.startsWith('1') && parsedInput.withdrawalIncreasePct > 0 && (
                      <div>
                        <span className="text-ink-faint block text-[10px] font-bold uppercase">Увеличение на тегленето</span>
                        <span className="font-mono font-bold text-ink">
                          {parsedInput.withdrawalIncreasePct}% годишно
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Chart Section */}
              {showChart && (
                <div className="rounded-2xl border border-border bg-bg/50 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase tracking-wider text-ink">
                      {breakdownMode === 'yearly' ? 'Годишна графика' : 'Месечна графика'}
                    </h4>
                    <span className="text-[10px] text-ink-faint">
                      Задръжте / плъзнете върху графиката за точни стойности
                    </span>
                  </div>
                  <CompoundBreakdownChart
                    rows={activeRows}
                    initialBalance={result.initialBalance}
                    currency={currency}
                    hasDeposits={result.hasDeposits}
                    hasWithdrawals={result.hasWithdrawals}
                    granularity={breakdownMode}
                  />
                </div>
              )}

              {/* Breakdown Table */}
              {showTable && (
                <div className="rounded-2xl border border-border bg-bg/50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-border/60 flex items-center justify-between gap-2">
                    <h4 className="text-xs font-black uppercase tracking-wider text-ink">
                      {breakdownMode === 'yearly' ? 'Годишна разбивка' : 'Месечна разбивка'}
                    </h4>
                    <span className="text-[11px] font-mono text-ink-faint">
                      {activeRows.length - 1} {breakdownMode === 'yearly' ? 'периода' : 'месеца'}
                    </span>
                  </div>
                  <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 z-10 bg-card border-b border-border text-[10px] font-black uppercase tracking-wider text-ink-muted">
                        <tr>
                          <th className="py-2.5 px-3">{breakdownMode === 'yearly' ? 'Година' : 'Месец'}</th>
                          {result.hasDeposits && <th className="py-2.5 px-3 text-right">Депозити</th>}
                          {result.hasWithdrawals && <th className="py-2.5 px-3 text-right">Тегления</th>}
                          <th className="py-2.5 px-3 text-right">Лихва</th>
                          {result.hasDeposits && <th className="py-2.5 px-3 text-right">Общо депозити</th>}
                          {result.hasWithdrawals && <th className="py-2.5 px-3 text-right">Общо тегления</th>}
                          <th className="py-2.5 px-3 text-right">Натрупана лихва</th>
                          <th className="py-2.5 px-3 text-right">Баланс</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/40 font-mono">
                        {activeRows.map((row, idx) => {
                          const isLast = idx === activeRows.length - 1;
                          const showYearlyDelta =
                            breakdownMode === 'yearly' &&
                            row.period > 0 &&
                            !isLast &&
                            (result.hasDeposits || result.hasWithdrawals);
                          return (
                            <tr
                              key={`${breakdownMode}-${row.period}`}
                              className={
                                isLast
                                  ? 'bg-emerald-500/10 font-bold'
                                  : row.period === 0
                                    ? 'bg-card/40 text-ink-muted'
                                    : 'hover:bg-card-hover/60 transition-colors'
                              }
                            >
                              <td className="py-2.5 px-3 font-bold text-ink whitespace-nowrap">{row.label}</td>
                              {result.hasDeposits && (
                                <td className="py-2.5 px-3 text-right text-sky-400 whitespace-nowrap">
                                  {fmtMoney(row.deposits, currency)}
                                </td>
                              )}
                              {result.hasWithdrawals && (
                                <td className="py-2.5 px-3 text-right text-rose-400 whitespace-nowrap">
                                  {row.period === 0 ? '–' : fmtMoney(row.withdrawals, currency)}
                                </td>
                              )}
                              <td className="py-2.5 px-3 text-right text-amber-400 whitespace-nowrap">
                                {row.period === 0 ? '–' : fmtMoney(row.interest, currency)}
                              </td>
                              {result.hasDeposits && (
                                <td className="py-2.5 px-3 text-right text-ink-muted whitespace-nowrap">
                                  {fmtMoney(row.totalDeposits, currency)}
                                </td>
                              )}
                              {result.hasWithdrawals && (
                                <td className="py-2.5 px-3 text-right text-rose-300 whitespace-nowrap">
                                  {row.period === 0 ? '–' : fmtMoney(row.totalWithdrawals, currency)}
                                </td>
                              )}
                              <td className="py-2.5 px-3 text-right text-amber-300 font-semibold whitespace-nowrap">
                                {row.period === 0 ? '–' : fmtMoney(row.accruedInterest, currency)}
                              </td>
                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                <div className={`font-black ${isLast ? 'text-emerald-400' : 'text-ink'}`}>
                                  {fmtMoney(row.balance, currency)}
                                </div>
                                {showYearlyDelta && (
                                  <div
                                    className={`text-[10px] font-bold ${
                                      row.periodDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                    }`}
                                  >
                                    {row.periodDelta >= 0 ? '+' : ''}
                                    {fmtMoney(row.periodDelta, currency)}
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Explanatory Footnote + Share + CSV Actions */}
              <div className="rounded-2xl border border-border bg-bg/50 p-4 space-y-3">
                {(result.hasDeposits || result.hasWithdrawals) && (
                  <p className="text-[11px] text-ink-muted leading-relaxed">
                    {result.hasDeposits && (
                      <>
                        Допълнителните вноски се прилагат в{' '}
                        <strong>{depositTiming === 'beginning' ? 'началото' : 'края'}</strong> на всеки период (
                        {depositTiming === 'beginning'
                          ? 'преди начисляване на лихвата'
                          : 'след начисляване на лихвата'}
                        ).{' '}
                        {parsedInput.depositIncrease > 0 && (
                          <>
                            Включено е годишно увеличение на депозита от{' '}
                            <strong>
                              {depositIncreaseType === 'percent'
                                ? `${parsedInput.depositIncrease}%`
                                : fmtMoney(parsedInput.depositIncrease, currency)}
                            </strong>
                            .{' '}
                          </>
                        )}
                      </>
                    )}
                    {result.hasWithdrawals && (
                      <>
                        Тегленията се прилагат след начисляване на лихвата ({WITHDRAWAL_LABEL_MAP[withdrawalFrequency]}).
                        {withdrawalFrequency.startsWith('1') && parsedInput.withdrawalIncreasePct > 0 && (
                          <>
                            {' '}
                            Включено е годишно увеличение на тегленията от{' '}
                            <strong>{parsedInput.withdrawalIncreasePct}%</strong>.
                          </>
                        )}
                      </>
                    )}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowShareBox(v => !v)}
                    className="px-3 py-2 rounded-xl border border-border bg-card hover:bg-card-hover text-xs font-bold text-ink transition-colors cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Share2 className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Сподели изчисление</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadCsv}
                    className="px-3 py-2 rounded-xl border border-emerald-500/30 bg-emerald-500/15 hover:bg-emerald-500/25 text-xs font-bold text-emerald-400 transition-colors cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV Експорт</span>
                  </button>
                </div>

                {showShareBox && (
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[11px] font-bold text-ink-muted">
                      Копирайте линка, за да споделите или запазите точните параметри:
                    </div>
                    <div className="flex items-stretch gap-2">
                      <input
                        type="text"
                        readOnly
                        value={shareUrl}
                        onFocus={e => e.currentTarget.select()}
                        className="flex-1 min-w-0 bg-card border border-border rounded-xl px-3 py-2 text-xs font-mono text-ink-muted focus:outline-none focus:border-indigo-500"
                      />
                      <button
                        type="button"
                        onClick={() => handleCopy(shareUrl, 'share')}
                        className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 shrink-0"
                      >
                        {copiedField === 'share' ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Копирано</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Копирай</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
