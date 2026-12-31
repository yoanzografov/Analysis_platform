import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  TrendingUp,
  TrendingDown,
  RotateCcw,
  Calculator,
  BarChart3,
  Table as TableIcon,
  Sparkles,
  ArrowRight,
  Layers,
  ShieldCheck,
  Percent,
  Calendar,
  DollarSign,
} from 'lucide-react';
import { Num, isNum, v } from '../engine/num';
import { RoiInput, RoiResult } from '../engine/roi';
import { HistoryInput, HistoryResult } from '../engine/history';
import { WeightedTableResult, ScenarioKey } from '../engine/models';
import { fmtNum, fmtCompact, fmtPct, parseSmartNumber } from '../utils/format';
import { useLanguage } from '../../../contexts/LanguageContext';

// ============================================================================
// INFO BADGE (RayVes Capital style + Bilingual Sheet Comments)
// ============================================================================
export const InfoBadge: React.FC<{
  title: string;
  textBg?: string;
  textEn?: string;
  formula?: string;
  align?: 'left' | 'right' | 'center';
}> = ({ title, textBg, textEn, formula, align = 'left' }) => {
  const { tx } = useLanguage();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; placeBelow: boolean } | null>(null);
  const badgeRef = useRef<HTMLSpanElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const el = badgeRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const popWidth = Math.min(320, window.innerWidth - 24);
      const placeBelow = rect.top < 240;

      let left = rect.left;
      if (align === 'right') {
        left = rect.right - popWidth;
      } else if (align === 'center') {
        left = rect.left + rect.width / 2 - popWidth / 2;
      }
      left = Math.max(12, Math.min(window.innerWidth - popWidth - 12, left));

      setPos({
        top: placeBelow ? rect.bottom + 8 : rect.top - 8,
        left,
        placeBelow,
      });
    };

    updatePosition();

    const handleOutside = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        (badgeRef.current && target && badgeRef.current.contains(target)) ||
        (popoverRef.current && target && popoverRef.current.contains(target))
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);

    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [open, align]);

  const bodyText = tx(textBg ?? textEn ?? '', textEn ?? textBg ?? '');

  if (!bodyText && !formula) return null;

  return (
    <span
      ref={badgeRef}
      className="relative inline-flex items-center ml-1.5 align-middle"
    >
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        aria-expanded={open}
        aria-label={tx(`Информация за ${title}`, `Info for ${title}`)}
        className={`w-4 h-4 rounded-full border inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
          open
            ? 'bg-indigo-600 border-indigo-500 text-white shadow-xs'
            : 'bg-bg hover:bg-indigo-500/20 border-border hover:border-indigo-400/60 text-ink-faint hover:text-indigo-400'
        }`}
      >
        <svg className="h-[9px] w-[9px]" viewBox="0 0 4 16" fill="currentColor" aria-hidden="true">
          <path d="M0 6h4v10h-4v-10zm2-6c1.1 0 2 .9 2 2s-.9 2-2 2-2-.9-2-2 .9-2 2-2z" />
        </svg>
      </button>

      {open &&
        pos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: pos.top,
              left: pos.left,
              width: 'min(320px, calc(100vw - 24px))',
              transform: pos.placeBelow ? 'translateY(0)' : 'translateY(-100%)',
            }}
            className="z-[9999] rounded-2xl bg-card/98 backdrop-blur-md border border-border shadow-2xl p-3.5 text-left font-normal normal-case tracking-normal pointer-events-auto"
          >
            <div className="text-[11px] font-extrabold text-ink border-b border-border pb-1.5 mb-2 flex items-center justify-between gap-2">
              <span className="truncate">{title}</span>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-md bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
                  RayVes Info
                </span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={tx('Затвори', 'Close')}
                  className="w-5 h-5 rounded-md hover:bg-card-hover text-ink-faint hover:text-ink inline-flex items-center justify-center text-xs font-bold cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>
            {bodyText && (
              <div className="text-[11px] leading-relaxed text-ink-muted whitespace-pre-line max-h-64 overflow-y-auto pr-1">
                {bodyText}
              </div>
            )}
            {formula && (
              <div className="mt-2 pt-1.5 border-t border-border text-[10px] font-mono text-emerald-400 font-semibold">
                {tx('Формула:', 'Formula:')} {formula}
              </div>
            )}
          </div>,
          document.body
        )}
    </span>
  );
};

// ============================================================================
// MANUAL INPUTS (RayVes Capital styled yellow/amber editable fields)
// ============================================================================
interface YellowNumberInputProps {
  value: Num;
  onChange: (val: Num) => void;
  step?: string | number;
  placeholder?: string;
  className?: string;
  align?: 'left' | 'right' | 'center';
  suffix?: string;
  prefix?: string;
  title?: string;
}

export const YellowNumberInput: React.FC<YellowNumberInputProps> = ({
  value,
  onChange,
  step = 'any',
  placeholder = '0',
  className = '',
  align = 'right',
  suffix,
  prefix,
  title,
}) => {
  const { tx } = useLanguage();
  const formatUnfocused = (v: Num) =>
    isNum(v) ? String(Number(v.toFixed(2))) : '';

  const [raw, setRaw] = useState<string>(formatUnfocused(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setRaw(formatUnfocused(value));
    }
  }, [value, focused]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const str = e.target.value;
    setRaw(str);
    const trimmed = str.trim();
    if (trimmed === '') {
      onChange(null);
      return;
    }
    const parsed = parseSmartNumber(str);
    if (parsed !== null) {
      onChange(parsed);
    }
  };

  const handleBlur = () => {
    setFocused(false);
    const parsed = parseSmartNumber(raw);
    if (raw.trim() === '') {
      setRaw('');
      return;
    }
    if (parsed !== null) {
      setRaw(String(Number(parsed.toFixed(2))));
    } else {
      setRaw(formatUnfocused(value));
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    const numericStep = typeof step === 'number' ? step : Number(step);
    if (!Number.isFinite(numericStep) || numericStep <= 0) return;
    e.preventDefault();
    const cur = isNum(value) ? value : 0;
    const delta = e.key === 'ArrowUp' ? numericStep : -numericStep;
    const next = Number((cur + delta).toFixed(6));
    setRaw(String(next));
    onChange(next);
  };

  return (
    <div
      title={title || tx('Поле за ръчно въвеждане', 'Manual input field')}
      className={`inline-flex items-center gap-1 bg-indigo-50/75 hover:bg-indigo-50 dark:bg-indigo-500/[0.12] dark:hover:bg-indigo-500/[0.18] border border-indigo-300/80 dark:border-indigo-400/35 hover:border-indigo-400 dark:hover:border-indigo-400/60 focus-within:bg-white dark:focus-within:bg-indigo-500/[0.22] focus-within:border-indigo-600 dark:focus-within:border-indigo-300 focus-within:ring-[3px] focus-within:ring-indigo-500/20 dark:focus-within:ring-indigo-400/25 rounded-xl px-2.5 py-1.5 transition-all shadow-[0_1px_2px_rgba(79,70,229,0.06)] dark:shadow-none ${className}`}
    >
      {prefix && (
        <span className="text-xs font-bold text-indigo-600 dark:text-indigo-300 select-none">
          {prefix}
        </span>
      )}
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        value={raw}
        placeholder={placeholder}
        onFocus={() => setFocused(true)}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        onChange={handleChange}
        className={`w-full bg-transparent text-xs font-mono font-bold tabular-nums text-indigo-950 dark:text-indigo-100 placeholder-indigo-400/60 dark:placeholder-indigo-300/40 focus:outline-none ${
          align === 'right'
            ? 'text-right'
            : align === 'center'
            ? 'text-center'
            : 'text-left'
        }`}
      />
      {suffix && (
        <span className="text-xs font-bold text-indigo-600 dark:text-indigo-300 select-none">
          {suffix}
        </span>
      )}
    </div>
  );
};

interface YellowPercentInputProps {
  value: Num;
  onChange: (val: Num) => void;
  className?: string;
  title?: string;
}

export const YellowPercentInput: React.FC<YellowPercentInputProps> = ({
  value,
  onChange,
  className = '',
  title,
}) => {
  const pctVal = isNum(value) ? Number((value * 100).toFixed(2)) : null;
  return (
    <YellowNumberInput
      value={pctVal}
      onChange={(next) => onChange(next === null ? null : next / 100)}
      suffix="%"
      step="0.5"
      className={className}
      title={title}
    />
  );
};

interface YellowTextInputProps {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  className?: string;
  align?: 'left' | 'right' | 'center';
}

export const YellowTextInput: React.FC<YellowTextInputProps> = ({
  value,
  onChange,
  placeholder = '',
  className = '',
  align = 'left',
}) => {
  const { tx } = useLanguage();
  return (
    <div
      title={tx('Поле за ръчно въвеждане', 'Manual input field')}
      className={`inline-flex items-center bg-indigo-50/75 hover:bg-indigo-50 dark:bg-indigo-500/[0.12] dark:hover:bg-indigo-500/[0.18] border border-indigo-300/80 dark:border-indigo-400/35 hover:border-indigo-400 dark:hover:border-indigo-400/60 focus-within:bg-white dark:focus-within:bg-indigo-500/[0.22] focus-within:border-indigo-600 dark:focus-within:border-indigo-300 focus-within:ring-[3px] focus-within:ring-indigo-500/20 dark:focus-within:ring-indigo-400/25 rounded-xl px-2.5 py-1.5 transition-all shadow-[0_1px_2px_rgba(79,70,229,0.06)] dark:shadow-none ${className}`}
    >
      <input
        type="text"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full bg-transparent text-xs font-bold text-indigo-950 dark:text-indigo-100 placeholder-indigo-400/60 dark:placeholder-indigo-300/40 focus:outline-none ${
          align === 'right'
            ? 'text-right'
            : align === 'center'
            ? 'text-center'
            : 'text-left'
        }`}
      />
    </div>
  );
};

interface YellowDateInputProps {
  value: string;
  onChange: (val: string) => void;
  className?: string;
}

function toIsoDateValue(raw: string): string {
  const s = (raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dotMatch = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (dotMatch) {
    const dd = dotMatch[1].padStart(2, '0');
    const mm = dotMatch[2].padStart(2, '0');
    return `${dotMatch[3]}-${mm}-${dd}`;
  }
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    const d = new Date(parsed);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  return '';
}

export const YellowDateInput: React.FC<YellowDateInputProps> = ({
  value,
  onChange,
  className = '',
}) => {
  const { tx } = useLanguage();
  const inputRef = useRef<HTMLInputElement>(null);
  const isoVal = toIsoDateValue(value);

  const openPicker = () => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    try {
      (el as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
    } catch {
      // Fallback for browsers where showPicker is unsupported
    }
  };

  return (
    <div
      title={tx('Изберете дата от календара', 'Select date from calendar')}
      onClick={openPicker}
      className={`inline-flex items-center gap-1.5 bg-indigo-50/75 hover:bg-indigo-50 dark:bg-indigo-500/[0.12] dark:hover:bg-indigo-500/[0.18] border border-indigo-300/80 dark:border-indigo-400/35 hover:border-indigo-400 dark:hover:border-indigo-400/60 focus-within:bg-white dark:focus-within:bg-indigo-500/[0.22] focus-within:border-indigo-600 dark:focus-within:border-indigo-300 focus-within:ring-[3px] focus-within:ring-indigo-500/20 dark:focus-within:ring-indigo-400/25 rounded-xl px-2.5 py-1.5 transition-all shadow-[0_1px_2px_rgba(79,70,229,0.06)] dark:shadow-none cursor-pointer ${className}`}
    >
      <input
        ref={inputRef}
        type="date"
        value={isoVal}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-transparent text-xs font-mono font-bold text-indigo-950 dark:text-indigo-100 focus:outline-none cursor-pointer dark:[color-scheme:dark]"
      />
    </div>
  );
};

// ============================================================================
// SHEET TOP BANNER (RayVes Capital Calculator Header Card)
// ============================================================================
export const SheetTopBanner: React.FC<{
  modelTitle?: string;
  modelSubtitle?: string;
  companyLabel?: string;
  companyValue: string;
  onCompanyChange: (v: string) => void;
  priceLabel: string;
  priceValue: Num;
  onPriceChange: (v: Num) => void;
  dataDate: string;
  onDateChange: (v: string) => void;
  extraLeftLabel?: string;
  extraLeftValue?: Num;
  onExtraLeftChange?: (v: Num) => void;
  extraLeftComment?: string;
  extraLeftCommentEn?: string;
  onResetSheet?: () => void;
}> = ({
  modelTitle,
  modelSubtitle,
  companyLabel,
  companyValue,
  onCompanyChange,
  priceLabel,
  priceValue,
  onPriceChange,
  dataDate,
  onDateChange,
  extraLeftLabel,
  extraLeftValue,
  onExtraLeftChange,
  extraLeftComment,
  extraLeftCommentEn,
  onResetSheet,
}) => {
  const { tx } = useLanguage();
  const resolvedCompanyLabel = companyLabel ?? tx('Тикър / Компания', 'Ticker / Company');
  const analysisDateLabel = tx('Дата на анализа', 'Analysis Date');
  return (
  <div className="bg-card border border-border rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col gap-4">
    {modelTitle && (
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3.5">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 shrink-0">
            <Calculator className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-ink tracking-tight flex items-center gap-2 flex-wrap">
              {modelTitle}
            </h2>
            {modelSubtitle && (
              <p className="text-xs text-ink-faint mt-0.5">{modelSubtitle}</p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold bg-indigo-50/80 dark:bg-indigo-500/[0.12] border border-indigo-300/80 dark:border-indigo-400/35 text-indigo-950 dark:text-indigo-100 shadow-[0_1px_2px_rgba(79,70,229,0.06)] dark:shadow-none">
            <span className="w-2 h-2 rounded-full bg-indigo-500 dark:bg-indigo-400 inline-block" />
            {tx('Полета за попълване', 'Editable fields')}
          </span>
          {onResetSheet && (
            <button
              type="button"
              onClick={onResetSheet}
              className="text-xs font-bold px-3 py-1.5 rounded-xl bg-bg hover:bg-card-hover border border-border text-ink-muted hover:text-ink transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
              <span>{tx('Нулирай', 'Reset')}</span>
            </button>
          )}
        </div>
      </div>
    )}

    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-stretch">
      <div className="bg-bg/60 border border-border/70 rounded-xl p-2.5 flex flex-col justify-between min-w-0">
        <label
          title={resolvedCompanyLabel}
          className="text-[11px] font-bold uppercase tracking-wide text-ink dark:text-white block mb-1.5 whitespace-nowrap truncate"
        >
          {resolvedCompanyLabel}
        </label>
        <YellowTextInput
          value={companyValue}
          onChange={onCompanyChange}
          className="w-full"
        />
      </div>

      <div className="bg-bg/60 border border-border/70 rounded-xl p-2.5 flex flex-col justify-between min-w-0">
        <label
          title={priceLabel}
          className="text-[11px] font-bold uppercase tracking-wide text-ink dark:text-white flex items-center justify-between gap-1.5 mb-1.5 min-w-0"
        >
          <span className="truncate whitespace-nowrap">{priceLabel}</span>
          <DollarSign className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        </label>
        <YellowNumberInput
          value={priceValue}
          onChange={onPriceChange}
          prefix="$"
          className="w-full"
        />
      </div>

      {extraLeftLabel && onExtraLeftChange ? (
        <div className="bg-bg/60 border border-border/70 rounded-xl p-2.5 flex flex-col justify-between min-w-0">
          <label
            title={extraLeftLabel}
            className="text-[11px] font-bold uppercase tracking-wide text-ink dark:text-white flex items-center gap-1 mb-1.5 min-w-0"
          >
            <span className="truncate whitespace-nowrap">{extraLeftLabel}</span>
            {(extraLeftComment || extraLeftCommentEn) && (
              <InfoBadge
                title={extraLeftLabel}
                textBg={extraLeftComment}
                textEn={extraLeftCommentEn}
              />
            )}
          </label>
          <YellowNumberInput
            value={extraLeftValue ?? null}
            onChange={onExtraLeftChange}
            className="w-full"
          />
        </div>
      ) : (
        <div className="hidden lg:block" />
      )}

      <div className="bg-bg/60 border border-border/70 rounded-xl p-2.5 flex flex-col justify-between min-w-0">
        <label
          title={analysisDateLabel}
          className="text-[11px] font-bold uppercase tracking-wide text-ink dark:text-white flex items-center justify-between gap-1.5 mb-1.5 min-w-0"
        >
          <span className="truncate whitespace-nowrap">{analysisDateLabel}</span>
          <Calendar className="w-3.5 h-3.5 text-ink-faint shrink-0" />
        </label>
        <YellowDateInput
          value={dataDate}
          onChange={onDateChange}
          className="w-full"
        />
      </div>
    </div>
  </div>
  );
};

// ============================================================================
// HERO VALUATION CARD + VISUAL GAUGE + SCENARIO WEIGHTS (RayVes Style)
// ============================================================================
export const HeroValuationCard: React.FC<{
  title: string;
  subtitle?: string;
  table: WeightedTableResult;
  marketBenchmark: Num;
  marketBenchmarkLabel?: string;
  onWeightChange?: (key: ScenarioKey, weight: Num) => void;
  isCurrency?: boolean;
  decimals?: number;
}> = ({
  title,
  subtitle,
  table,
  marketBenchmark,
  marketBenchmarkLabel,
  onWeightChange,
  isCurrency = true,
  decimals = 2,
}) => {
  const { tx } = useLanguage();
  const resolvedBenchmarkLabel = marketBenchmarkLabel ?? tx('Текуща пазарна цена', 'Current Market Price');
  const fv = table.averageIntrinsicValue;
  const mp = v(marketBenchmark);
  const diffPct = (table.underOverValued ?? 0) * 100;
  const isBuy = table.buySell === 'BUY';

  const optIv = v(table.rows.find((r) => r.key === 'optimistic')?.intrinsicValue);
  const avgIv = v(table.rows.find((r) => r.key === 'average')?.intrinsicValue);
  const wstIv = v(table.rows.find((r) => r.key === 'worst')?.intrinsicValue);

  const maxScale = Math.max(fv, mp, optIv, avgIv, wstIv, 1) * 1.2;
  const pctOf = (val: number) => Math.min(98, Math.max(2, (val / maxScale) * 100));

  const prefix = isCurrency ? '$' : '';
  const diffAbs = fv - mp;

  const fmtHero = (val: Num | undefined) => {
    if (!isNum(val)) return '—';
    return Math.abs(val) >= 1_000_000 ? fmtCompact(val) : fmtNum(val, decimals);
  };
  const fvStr = `${prefix}${fmtHero(fv)}`;
  const mpStr = `${prefix}${fmtHero(marketBenchmark)}`;
  const maxValLen = Math.max(fvStr.length, mpStr.length);
  const heroNumSize =
    maxValLen >= 13
      ? 'text-base sm:text-lg'
      : maxValLen >= 10
      ? 'text-lg sm:text-xl'
      : 'text-xl sm:text-2xl';

  return (
    <div className="bg-gradient-to-br from-card via-card to-indigo-950/10 border border-border rounded-2xl p-4 sm:p-5 shadow-xs grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch overflow-hidden">
      {/* Left 7 Cols: Title + 3 Symmetrical Valuation Cards + Visual Gauge */}
      <div className="lg:col-span-7 min-w-0 flex flex-col justify-between gap-3.5">
        {/* Clean Header Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-border/60">
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <span className="text-xs font-extrabold uppercase tracking-wider text-ink">
              {title}
            </span>
            {subtitle && (
              <span className="text-xs font-medium text-ink-faint">
                • {subtitle}
              </span>
            )}
          </div>
          <span
            className={`px-3 py-1 rounded-lg font-extrabold text-xs tracking-widest border shrink-0 ${
              isBuy
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                : 'bg-rose-500/15 border-rose-500/40 text-rose-400'
            }`}
          >
            {table.buySell}
          </span>
        </div>

        {/* 3 Equal, Symmetrical Metric Cards: Fair Value | Current Price | Upside/Downside */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
          {/* Card 1: Fair Value */}
          <div className="min-w-0 overflow-hidden bg-bg/80 border border-emerald-500/30 rounded-xl p-3.5 flex flex-col justify-between gap-1.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-400 truncate">
                {tx('Справедлива цена', 'Fair Value')}
              </span>
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
            </div>
            <div
              title={`${prefix}${fmtNum(fv, decimals)}`}
              className={`${heroNumSize} font-mono font-extrabold tabular-nums text-ink leading-tight tracking-tight truncate`}
            >
              {fvStr}
            </div>
            <div className="text-xs font-medium text-ink-faint truncate">
              {tx('Fair Value (Претеглена)', 'Fair Value (Weighted)')}
            </div>
          </div>

          {/* Card 2: Current / Market Price */}
          <div className="min-w-0 overflow-hidden bg-bg/80 border border-border rounded-xl p-3.5 flex flex-col justify-between gap-1.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-ink dark:text-white truncate">
                {resolvedBenchmarkLabel}
              </span>
              <span className="w-2 h-2 rounded-full bg-indigo-400 shrink-0" />
            </div>
            <div
              title={`${prefix}${fmtNum(marketBenchmark, decimals)}`}
              className={`${heroNumSize} font-mono font-extrabold tabular-nums text-ink leading-tight tracking-tight truncate`}
            >
              {mpStr}
            </div>
            <div className="text-xs font-medium text-ink-faint truncate">
              {tx('Текуща цена на оценка', 'Current Valuation Price')}
            </div>
          </div>

          {/* Card 3: Difference % & Verdict */}
          <div
            className={`min-w-0 overflow-hidden rounded-xl p-3.5 border flex flex-col justify-between gap-1.5 ${
              isBuy
                ? 'bg-emerald-500/10 border-emerald-500/35'
                : 'bg-rose-500/10 border-rose-500/35'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span
                className={`text-[11px] font-extrabold uppercase tracking-wider truncate ${
                  isBuy ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {isBuy
                  ? tx('Подценена (Upside)', 'Undervalued (Upside)')
                  : tx('Надценена (Downside)', 'Overvalued (Downside)')}
              </span>
              {isBuy ? (
                <TrendingUp className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <TrendingDown className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              )}
            </div>
            <div
              className={`${heroNumSize} font-mono font-extrabold tabular-nums leading-tight tracking-tight truncate ${
                isBuy ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {diffPct >= 0 ? `+${diffPct.toFixed(2)}%` : `${diffPct.toFixed(2)}%`}
            </div>
            <div
              title={`${diffAbs >= 0 ? '+' : '-'}${prefix}${fmtNum(Math.abs(diffAbs), decimals)}`}
              className="text-xs font-bold text-ink-muted truncate"
            >
              {tx('Разлика:', 'Difference:')}{' '}
              <span className={isBuy ? 'text-emerald-400' : 'text-rose-400'}>
                {diffAbs >= 0 ? '+' : '-'}
                {prefix}
                {fmtHero(Math.abs(diffAbs))}
              </span>
            </div>
          </div>
        </div>

        {/* Visual Gauge Bar */}
        <div className="bg-bg/80 border border-border/80 rounded-xl p-3.5 space-y-2.5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-ink-faint">
            <span className="font-semibold">
              {tx(
                'Диапазон на справедливата стойност по 3-те сценария',
                'Fair Value range across the 3 scenarios'
              )}
            </span>
            <span className="font-bold font-mono tabular-nums text-ink-muted">
              Worst: {prefix}
              {fmtHero(wstIv)} → Opt: {prefix}
              {fmtHero(optIv)}
            </span>
          </div>

          <div className="relative h-3.5 rounded-full bg-card-hover overflow-hidden">
            <div
              className={`absolute top-0 bottom-0 left-0 rounded-full transition-all duration-300 ${
                isBuy
                  ? 'bg-gradient-to-r from-emerald-600 to-emerald-400'
                  : 'bg-gradient-to-r from-indigo-600 to-indigo-400'
              }`}
              style={{ width: `${pctOf(fv)}%` }}
            />
            <div
              className="absolute top-0 bottom-0 w-1 bg-emerald-400 shadow-[0_0_8px_#34d399] z-10"
              style={{ left: `${pctOf(fv)}%` }}
              title={`Fair Value: ${prefix}${fmtNum(fv, decimals)}`}
            />
            {mp > 0 && (
              <div
                className="absolute top-0 bottom-0 w-1 bg-rose-500 shadow-[0_0_8px_#f43f5e] z-20"
                style={{ left: `${pctOf(mp)}%` }}
                title={`${resolvedBenchmarkLabel}: ${prefix}${fmtNum(mp, decimals)}`}
              />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
            <div className="flex flex-wrap items-center gap-3">
              <span
                title={`Fair Value: ${prefix}${fmtNum(fv, decimals)}`}
                className="inline-flex items-center gap-1.5 text-emerald-400 font-bold"
              >
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 inline-block shrink-0" />
                Fair Value: {fvStr}
              </span>
              {mp > 0 && (
                <span
                  title={`${resolvedBenchmarkLabel}: ${prefix}${fmtNum(mp, decimals)}`}
                  className="inline-flex items-center gap-1.5 text-rose-400 font-bold"
                >
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block shrink-0" />
                  {tx('Пазар:', 'Market:')} {mpStr}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-ink-faint">
              <span title={`${prefix}${fmtNum(wstIv, decimals)}`}>
                Worst: <strong className="text-rose-400">{prefix}{fmtHero(wstIv)}</strong>
              </span>
              <span title={`${prefix}${fmtNum(avgIv, decimals)}`}>
                Avg: <strong className="text-emerald-400">{prefix}{fmtHero(avgIv)}</strong>
              </span>
              <span title={`${prefix}${fmtNum(optIv, decimals)}`}>
                Opt: <strong className="text-blue-400">{prefix}{fmtHero(optIv)}</strong>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Right 5 Cols: Interactive Scenario Weights Table */}
      <div className="lg:col-span-5 min-w-0 overflow-hidden bg-bg/70 border border-border rounded-xl p-3.5">
        <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2 mb-2.5">
          <span className="text-xs font-extrabold uppercase tracking-wider text-ink dark:text-white flex items-center gap-1.5 truncate">
            <Layers className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            {tx('Тегла на сценариите', 'Scenario Weights')}
          </span>
          <span
            className={`text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-md border shrink-0 ${
              Math.abs(table.totalWeight - 1) > 0.001
                ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
            }`}
          >
            {tx('Общо:', 'Total:')} {fmtPct(table.totalWeight, 0)}
          </span>
        </div>

        <div className="space-y-2">
          {table.rows.map((r) => {
            const badgeColor =
              r.key === 'optimistic'
                ? 'text-blue-400 bg-blue-500/10 border-blue-500/30'
                : r.key === 'average'
                ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30'
                : 'text-rose-400 bg-rose-500/10 border-rose-500/30';
            return (
              <div
                key={r.key}
                className="flex items-center gap-2 text-xs bg-card border border-border/70 rounded-xl px-2.5 py-1.5 min-w-0"
              >
                <div className="w-[84px] shrink-0 flex items-center">
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-bold border whitespace-nowrap ${badgeColor}`}
                  >
                    {r.label}
                  </span>
                </div>
                <div className="w-[82px] shrink-0">
                  {onWeightChange ? (
                    <YellowPercentInput
                      value={r.weight}
                      onChange={(w) => onWeightChange(r.key, w)}
                      className="w-full"
                    />
                  ) : (
                    <span className="font-bold tabular-nums text-ink-muted block text-right">
                      {fmtPct(r.weight, 0)}
                    </span>
                  )}
                </div>
                <div className="flex-1 min-w-0 text-right tabular-nums">
                  <div
                    title={`${prefix}${fmtNum(r.intrinsicValue, decimals)}`}
                    className="font-mono font-extrabold text-ink truncate"
                  >
                    {prefix}
                    {fmtHero(r.intrinsicValue)}
                  </div>
                  <div
                    title={`${tx('Принос:', 'Contribution:')} ${prefix}${fmtNum(r.weightedValue, decimals)}`}
                    className="text-[10px] font-mono text-ink-faint truncate"
                  >
                    {tx('Принос:', 'Contrib:')} {prefix}
                    {fmtHero(r.weightedValue)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// ROI CALCULATOR CARD (RayVes Capital Card Style)
// ============================================================================
export const RoiCalculatorCard: React.FC<{
  title?: string;
  input: RoiInput;
  result: RoiResult;
  onChange: (next: RoiInput) => void;
  className?: string;
}> = ({ title, input, result, onChange, className = '' }) => {
  const { tx } = useLanguage();
  const resolvedTitle = title ?? tx('ROI Калкулатор (CAGR)', 'ROI Calculator (CAGR)');
  return (
  <div className={`bg-card border border-border rounded-2xl overflow-hidden shadow-xs flex flex-col ${className}`}>
    <div className="bg-bg/70 border-b border-border px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-ink flex items-center justify-between shrink-0">
      <span className="flex items-center gap-1.5">
        <Percent className="w-3.5 h-3.5 text-indigo-400" />
        {resolvedTitle}
      </span>
      <InfoBadge
        title={resolvedTitle}
        textBg="Изчислява общата възвръщаемост (ROI) и средногодишния темп на растеж (Annualized ROI / CAGR) между начална и крайна стойност за избран брой години."
        textEn="Calculates Total ROI and Annualized Return (CAGR) between an initial and final value over a selected number of years."
        formula="((1 + (Returned - Invested) / Invested) ^ (1 / Years)) - 1"
        align="right"
      />
    </div>
    <div className="p-4 flex-1 flex flex-col justify-between gap-3 text-xs">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-ink dark:text-white font-bold">
            {tx('Начална сума (Invested)', 'Initial Amount (Invested)')}
          </span>
          <YellowNumberInput
            value={input.invested}
            onChange={(invested) => onChange({ ...input, invested })}
            className="w-32"
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-ink dark:text-white font-bold">
            {tx('Крайна сума (Returned)', 'Final Amount (Returned)')}
          </span>
          <YellowNumberInput
            value={input.returned}
            onChange={(returned) => onChange({ ...input, returned })}
            className="w-32"
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-ink dark:text-white font-bold">
            {tx('Период (Years)', 'Period (Years)')}
          </span>
          <YellowNumberInput
            value={input.years}
            onChange={(years) => onChange({ ...input, years })}
            className="w-32"
          />
        </div>
      </div>
      <div className="border-t border-border/70 pt-3 grid grid-cols-3 gap-2 text-center tabular-nums">
        <div className="bg-bg/80 border border-border/70 rounded-xl p-2.5 flex flex-col justify-center">
          <div className="text-[10px] text-ink dark:text-white uppercase font-bold">
            {tx('Общ ROI', 'Total ROI')}
          </div>
          <div
            className={`text-sm font-mono font-extrabold mt-1 ${
              (result.roi ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {fmtPct(result.roi, 2)}
          </div>
        </div>
        <div className="bg-indigo-500/10 border border-indigo-500/30 rounded-xl p-2.5 flex flex-col justify-center">
          <div className="text-[10px] text-indigo-400 uppercase font-extrabold">
            {tx('Годишен (CAGR)', 'Annualized (CAGR)')}
          </div>
          <div
            className={`text-sm font-mono font-extrabold mt-1 ${
              (result.annualized ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {fmtPct(result.annualized, 2)}
          </div>
        </div>
        <div className="bg-bg/80 border border-border/70 rounded-xl p-2.5 flex flex-col justify-center">
          <div className="text-[10px] text-ink dark:text-white uppercase font-bold">
            {tx('Печалба', 'Gain')}
          </div>
          <div className="text-sm font-mono font-extrabold text-ink mt-1">
            {fmtCompact(result.gain)}
          </div>
        </div>
      </div>
    </div>
  </div>
  );
};

// ============================================================================
// 10-YEAR HISTORICAL ANALYZER + INTERACTIVE BAR CHART + 1-CLICK APPLY
// ============================================================================
export const History10YTable: React.FC<{
  title: string;
  input: HistoryInput;
  result: HistoryResult;
  onChange: (next: HistoryInput) => void;
  decimals?: number;
  onApplyAverage?: (avg: number) => void;
  onApplyCagr?: (cagr: number) => void;
}> = ({
  title,
  input,
  result,
  onChange,
  decimals = 0,
  onApplyAverage,
  onApplyCagr,
}) => {
  const { tx } = useLanguage();
  const [showTable, setShowTable] = useState(true);

  const updateValue = (idx: number, val: Num) => {
    const next = [...input.values];
    next[idx] = val;
    onChange({ ...input, values: next });
  };

  const numericVals = result.values.map((x) => (isNum(x) ? x : 0));
  const maxAbs = Math.max(...numericVals.map((x) => Math.abs(x)), 1);

  return (
    <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-xs">
      {/* Header */}
      <div className="bg-bg/70 border-b border-border px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-ink tracking-tight">
              {title}
            </h3>
            <p className="text-[11px] text-ink-faint">
              {tx(
                '10-годишна история, средна стойност и автоматичен CAGR анализатор',
                '10-year history, average value, and automatic CAGR analyzer'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 tabular-nums">
          <div className="flex items-center gap-1.5 bg-card border border-border rounded-xl px-3 py-1 text-xs">
            <span className="text-ink-faint">{tx('Средно (10Y):', 'Average (10Y):')}</span>
            <span className="font-extrabold text-ink">
              {fmtNum(result.average, decimals)}
            </span>
          </div>
          <div className="flex items-center gap-1.5 bg-card border border-border rounded-xl px-3 py-1 text-xs">
            <span className="text-ink-faint">{tx('Среден ръст:', 'Avg Growth:')}</span>
            <span
              className={`font-extrabold ${
                (result.averageGrowth ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {fmtPct(result.averageGrowth, 2)}
            </span>
          </div>
          <div className="flex items-center gap-1.5 bg-indigo-500/10 border border-indigo-500/30 rounded-xl px-3 py-1 text-xs">
            <span className="text-indigo-400 font-bold">CAGR:</span>
            <span
              className={`font-extrabold ${
                (result.cagr ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {fmtPct(result.cagr, 2)}
            </span>
          </div>

          {onApplyAverage && isNum(result.average) && (
            <button
              type="button"
              onClick={() => onApplyAverage(result.average!)}
              className="text-[11px] font-bold px-2.5 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-400 border border-indigo-500/30 cursor-pointer flex items-center gap-1 transition-colors"
              title={tx(
                'Постави 10-годишната средна стойност като базова метрика в модела',
                'Use the 10-year average as the base metric in the model'
              )}
            >
              <Sparkles className="w-3 h-3" />
              <span>{tx('Ползвай 10Y Avg', 'Use 10Y Avg')}</span>
            </button>
          )}

          {onApplyCagr && isNum(result.cagr) && (
            <button
              type="button"
              onClick={() => onApplyCagr(result.cagr!)}
              className="text-[11px] font-bold px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30 cursor-pointer flex items-center gap-1 transition-colors"
              title={tx(
                'Постави историческия CAGR в сценариите за растеж',
                'Apply historical CAGR to growth scenarios'
              )}
            >
              <Sparkles className="w-3 h-3" />
              <span>{tx('Приложи CAGR', 'Apply CAGR')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowTable((prev) => !prev)}
            className="text-[11px] font-bold px-2.5 py-1.5 rounded-xl bg-bg hover:bg-card-hover border border-border text-ink-muted hover:text-ink cursor-pointer flex items-center gap-1"
          >
            <TableIcon className="w-3 h-3" />
            <span>{showTable ? tx('Скрий таблицата', 'Hide Table') : tx('Редактирай', 'Edit')}</span>
          </button>
        </div>
      </div>

      {/* Visual Bar Chart */}
      <div className="p-4 bg-bg/40 border-b border-border/70">
        <div className="grid grid-cols-11 gap-2 items-end h-36 pt-5 px-2 tabular-nums">
          {result.years.map((yr, i) => {
            const val = result.values[i];
            const num = isNum(val) ? val : 0;
            const hPct = Math.max(6, Math.round((Math.abs(num) / maxAbs) * 100));
            const g = result.growth[i];
            return (
              <div
                key={i}
                className="flex flex-col items-center justify-end h-full group relative"
              >
                <div className="text-[10px] font-bold text-ink-muted mb-1 truncate max-w-full">
                  {isNum(val) ? fmtCompact(val) : '—'}
                </div>
                <div className="w-full flex-1 flex items-end justify-center">
                  <div
                    className={`w-full max-w-[38px] rounded-t-lg transition-all duration-300 ${
                      num >= 0
                        ? 'bg-gradient-to-t from-indigo-600/85 to-indigo-400 group-hover:from-indigo-500 group-hover:to-emerald-400'
                        : 'bg-gradient-to-t from-rose-600 to-rose-400'
                    }`}
                    style={{ height: `${hPct}%` }}
                    title={`${yr}: ${fmtNum(val, decimals)} (${
                      i === 0 ? tx('Базова година', 'Base year') : `YoY: ${fmtPct(g, 2)}`
                    })`}
                  />
                </div>
                <div className="text-[10px] font-bold text-ink-muted mt-1.5">
                  {yr}
                </div>
                <div
                  className={`text-[9px] font-bold ${
                    g === null
                      ? 'text-ink-faint'
                      : g >= 0
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                  }`}
                >
                  {i === 0 ? 'Base' : fmtPct(g, 2)}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Editable Yearly Inputs Table */}
      {showTable && (
        <div className="overflow-x-auto p-3 bg-card">
          <div className="flex items-center justify-between mb-2 px-1">
            <span className="text-[11px] font-semibold text-ink-faint">
              {tx(
                'Ръчно въвеждане на исторически данни по години:',
                'Manual entry of historical annual data:'
              )}
            </span>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-ink-faint">
                {tx('Начална година (Year 0):', 'Start Year (Year 0):')}
              </span>
              <YellowNumberInput
                value={input.startYear}
                onChange={(y) => onChange({ ...input, startYear: y ?? 2016 })}
                className="w-24"
              />
            </div>
          </div>
          <table className="w-full text-xs border-collapse tabular-nums">
            <thead>
              <tr className="bg-bg/80 text-ink-faint border-b border-border">
                {result.years.map((yr, i) => (
                  <th key={i} className="px-2 py-1.5 text-center font-bold">
                    {yr}{' '}
                    <span className="text-[10px] font-normal text-ink-faint/70 block">
                      Y{i}
                    </span>
                  </th>
                ))}
                <th className="px-3 py-1.5 text-right font-extrabold text-indigo-400 bg-bg">
                  Average
                </th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-border/70">
                {result.values.map((val, i) => (
                  <td key={i} className="p-1.5 min-w-[96px]">
                    <YellowNumberInput
                      value={val}
                      onChange={(v) => updateValue(i, v)}
                      className="w-full"
                    />
                  </td>
                ))}
                <td className="px-3 py-1.5 text-right font-extrabold text-ink bg-bg/60 whitespace-nowrap">
                  {fmtNum(result.average, decimals)}
                </td>
              </tr>
              <tr className="bg-bg/40">
                {result.growth.map((g, i) => (
                  <td
                    key={i}
                    className={`px-2 py-1.5 text-right font-bold whitespace-nowrap ${
                      g === null
                        ? 'text-ink-faint'
                        : g >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {i === 0 ? '—' : fmtPct(g, 2)}
                  </td>
                ))}
                <td className="px-3 py-1.5 text-right font-extrabold text-emerald-400 bg-bg/80 whitespace-nowrap">
                  {fmtPct(result.averageGrowth, 2)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// WEIGHTED SUMMARY TABLE (Secondary / Market Cap DCF Table with Per-Share Price)
// ============================================================================
export const WeightedSummaryTable: React.FC<{
  title?: string;
  table: WeightedTableResult;
  onWeightChange?: (key: 'optimistic' | 'average' | 'worst', weight: Num) => void;
  decimals?: number;
  extraHeader?: React.ReactNode;
  extraHeaderAlign?: 'right' | 'center';
  sharesOutstanding?: Num;
  currentSharesForMarketPrice?: Num;
  marketCapBenchmark?: Num;
  rowPerShareValues?: Partial<Record<ScenarioKey, Num>>;
}> = ({
  title,
  table,
  onWeightChange,
  decimals = 2,
  extraHeader,
  extraHeaderAlign = 'right',
  sharesOutstanding,
  currentSharesForMarketPrice,
  marketCapBenchmark,
  rowPerShareValues,
}) => {
  const { tx } = useLanguage();
  const resolvedTitle = title ?? tx('Претеглена оценка по сценарии', 'Weighted Valuation by Scenario');
  const shares = isNum(sharesOutstanding) && sharesOutstanding > 0 ? sharesOutstanding : null;
  const curShares =
    isNum(currentSharesForMarketPrice) && currentSharesForMarketPrice > 0
      ? currentSharesForMarketPrice
      : shares;
  const fairPricePerShare = shares ? table.averageIntrinsicValue / shares : null;
  const impliedMarketPrice =
    curShares && isNum(marketCapBenchmark) && marketCapBenchmark > 0
      ? marketCapBenchmark / curShares
      : null;

  return (
    <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-xs">
      <div
        className={`bg-bg/70 border-b border-border px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-ink gap-2 ${
          extraHeaderAlign === 'center' && extraHeader
            ? 'grid grid-cols-1 md:grid-cols-3 items-center'
            : 'flex flex-wrap items-center justify-between'
        }`}
      >
        <span className="flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          {resolvedTitle}
        </span>
        {extraHeader &&
          (extraHeaderAlign === 'center' ? (
            <>
              <div className="flex items-center md:justify-center">{extraHeader}</div>
              <div className="hidden md:block" />
            </>
          ) : (
            extraHeader
          ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse tabular-nums">
          <thead>
            <tr className="bg-bg/50 text-ink-faint border-b border-border">
              <th className="px-3 py-2 text-left font-bold">{tx('Сценарий', 'Scenario')}</th>
              <th className="px-3 py-2 text-right font-bold">{tx('Тегло', 'Weight')}</th>
              <th className="px-3 py-2 text-right font-bold">Intrinsic Value</th>
              {shares && (
                <th className="px-3 py-2 text-right font-bold text-indigo-400">
                  {tx('Цена / акция ($)', 'Price / Share ($)')}
                </th>
              )}
              <th className="px-3 py-2 text-right font-bold">IV × Weight</th>
              <th className="px-3 py-2 text-right font-bold">{tx('Средна Стойност', 'Average Value')}</th>
              <th className="px-3 py-2 text-center font-bold">{tx('Сигнал', 'Signal')}</th>
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r, idx) => {
              const rowPrice =
                rowPerShareValues?.[r.key] !== undefined
                  ? rowPerShareValues[r.key]
                  : shares && isNum(r.intrinsicValue)
                  ? r.intrinsicValue / shares
                  : null;
              return (
                <tr key={r.key} className="border-b border-border/70">
                  <td className="px-3 py-2 font-bold text-ink">{r.label}</td>
                  <td className="px-3 py-1.5 text-right">
                    {onWeightChange ? (
                      <YellowPercentInput
                        value={r.weight}
                        onChange={(w) => onWeightChange(r.key, w)}
                        className="w-24"
                      />
                    ) : (
                      <span className="font-bold text-ink-muted">
                        {fmtPct(r.weight, 0)}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right font-bold text-ink">
                    {fmtNum(r.intrinsicValue, decimals)}
                  </td>
                  {shares && (
                    <td className="px-3 py-2 text-right font-extrabold text-indigo-400">
                      ${fmtNum(rowPrice, 2)}
                    </td>
                  )}
                  <td className="px-3 py-2 text-right text-ink-faint">
                    {fmtNum(r.weightedValue, decimals)}
                  </td>
                  {idx === 0 && (
                    <td
                      rowSpan={3}
                      className="px-3 py-2 text-right bg-indigo-500/5 border-l border-border align-middle"
                    >
                      <div className="font-extrabold text-base text-ink">
                        {fmtNum(table.averageIntrinsicValue, decimals)}
                      </div>
                      {fairPricePerShare !== null && (
                        <div className="mt-1 pt-1 border-t border-border/60">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-ink-faint block">
                            {tx('Справедлива цена', 'Fair Value')}
                          </span>
                          <span className="text-lg font-extrabold text-emerald-400">
                            ${fmtNum(fairPricePerShare, 2)}
                          </span>
                        </div>
                      )}
                    </td>
                  )}
                  {idx === 0 && (
                    <td
                      rowSpan={3}
                      className="px-3 py-2 text-center border-l border-border align-middle"
                    >
                      <span
                        className={`inline-block px-3 py-1 rounded-xl text-xs font-extrabold tracking-wider border ${
                          table.buySell === 'BUY'
                            ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
                            : 'bg-rose-500/15 border-rose-500/35 text-rose-400'
                        }`}
                      >
                        {table.buySell}
                      </span>
                      {impliedMarketPrice !== null && (
                        <div className="mt-2 text-[10px] text-ink-faint">
                          {tx('Пазарна цена:', 'Market Price:')}
                          <strong className="block text-xs text-ink-muted font-bold">
                            ${fmtNum(impliedMarketPrice, 2)}
                          </strong>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
            <tr className="bg-bg/70 font-bold">
              <td className="px-3 py-2 text-ink-faint">{tx('Общо', 'Total')}</td>
              <td
                className={`px-3 py-2 text-right ${
                  Math.abs(table.totalWeight - 1) > 0.001
                    ? 'text-rose-400'
                    : 'text-emerald-400'
                }`}
              >
                {fmtPct(table.totalWeight, 0)}
              </td>
              <td
                colSpan={shares ? 3 : 2}
                className="px-3 py-2 text-right text-ink-faint"
              >
                {tx('Подценена / Надценена:', 'Undervalued / Overvalued:')}
              </td>
              <td
                colSpan={2}
                className={`px-3 py-2 text-right font-extrabold text-sm ${
                  (table.underOverValued ?? 0) >= 0
                    ? 'text-emerald-400'
                    : 'text-rose-400'
                }`}
              >
                {fmtPct(table.underOverValued, 2)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ============================================================================
// UNIT CONVERTER CARD (Billions / Trillions to Thousands K)
// ============================================================================
export const UnitConverterCard: React.FC<{
  billions: Num;
  onBillionsChange: (v: Num) => void;
  billionsOut: number;
  trillions: Num;
  onTrillionsChange: (v: Num) => void;
  trillionsOut: number;
}> = ({
  billions,
  onBillionsChange,
  billionsOut,
  trillions,
  onTrillionsChange,
  trillionsOut,
}) => {
  const { tx } = useLanguage();
  return (
  <div className="bg-card border border-border rounded-2xl p-4 shadow-xs text-xs space-y-3 tabular-nums">
    <div className="font-extrabold uppercase tracking-wider text-ink border-b border-border/70 pb-2 flex items-center justify-between">
      <span className="flex items-center gap-1.5">
        <ArrowRight className="w-3.5 h-3.5 text-indigo-400" />
        {tx('Конвертор Млрд. / Трл. → Хил. (K)', 'Converter B / T → Thousands (K)')}
      </span>
      <span className="text-[10px] font-semibold normal-case text-ink-faint">Yahoo / Macrotrends</span>
    </div>
    <div className="grid grid-cols-2 gap-3 items-center">
      <div>
        <div className="text-[11px] text-ink-faint mb-1 font-semibold">
          {tx('Милиарди (B)', 'Billions (B)')}
        </div>
        <YellowNumberInput
          value={billions}
          onChange={onBillionsChange}
          className="w-full"
        />
      </div>
      <div>
        <div className="text-[11px] text-ink-faint mb-1 font-semibold">
          {tx('В хиляди (K)', 'In Thousands (K)')}
        </div>
        <div className="px-3 py-1.5 rounded-xl bg-bg border border-border font-extrabold text-indigo-400 text-right">
          {fmtNum(billionsOut, 0)}
        </div>
      </div>
    </div>
    <div className="grid grid-cols-2 gap-3 items-center">
      <div>
        <div className="text-[11px] text-ink-faint mb-1 font-semibold">
          {tx('Трилиони (T)', 'Trillions (T)')}
        </div>
        <YellowNumberInput
          value={trillions}
          onChange={onTrillionsChange}
          className="w-full"
        />
      </div>
      <div>
        <div className="text-[11px] text-ink-faint mb-1 font-semibold">
          {tx('В хиляди (K)', 'In Thousands (K)')}
        </div>
        <div className="px-3 py-1.5 rounded-xl bg-bg border border-border font-extrabold text-indigo-400 text-right">
          {fmtNum(trillionsOut, 0)}
        </div>
      </div>
    </div>
  </div>
  );
};

// ============================================================================
// BALANCE SHEET & SHARE COUNT ADJUSTMENTS BAR (Cash, Total Debt, Buybacks %)
// ============================================================================
export const BalanceSheetAdjustmentsBar: React.FC<{
  cash: Num;
  totalDebt: Num;
  shareChangeRate: Num;
  sharesOutstanding: Num;
  effectiveShares: number;
  netCash: number;
  onCashChange: (val: Num) => void;
  onDebtChange: (val: Num) => void;
  onShareChangeRateChange: (val: Num) => void;
}> = ({
  cash,
  totalDebt,
  shareChangeRate,
  sharesOutstanding,
  effectiveShares,
  netCash,
  onCashChange,
  onDebtChange,
  onShareChangeRateChange,
}) => {
  const { tx } = useLanguage();
  return (
  <div className="bg-card border border-border rounded-2xl p-3.5 sm:p-4 shadow-xs space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2">
      <div className="flex items-center gap-2">
        <ShieldCheck className="w-4 h-4 text-indigo-400 shrink-0" />
        <span className="text-xs font-extrabold uppercase tracking-wider text-ink">
          {tx(
            'Баланс & Промяна на Акциите (Институционална корекция — опционално)',
            'Balance Sheet & Share Count (Institutional Adjustment — Optional)'
          )}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-[11px] tabular-nums">
        <span className="text-ink-faint">
          {tx('Нетен кеш / дълг:', 'Net Cash / Debt:')}{' '}
          <strong className={netCash >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
            {netCash >= 0 ? '+' : ''}
            {fmtNum(netCash, 0)} K
          </strong>
        </span>
        <span className="text-ink-faint">
          {tx('Акции след 10 г.:', 'Shares in 10Y:')}{' '}
          <strong className="text-indigo-400">
            {fmtNum(effectiveShares, 0)} K
          </strong>{' '}
          <span className="text-ink-faint/70">
            ({tx('днес:', 'today:')} {fmtNum(sharesOutstanding, 0)} K)
          </span>
        </span>
      </div>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs items-stretch">
      <div className="bg-bg/60 border border-border/70 rounded-xl p-2.5 flex flex-col justify-between min-w-0">
        <label className="text-[11px] font-bold text-ink dark:text-white flex items-center justify-between gap-1.5 mb-1.5 min-w-0">
          <span className="inline-flex items-center min-w-0">
            <span className="truncate whitespace-nowrap">
              {tx('Кеш (в хил. K)', 'Cash (in K)')}
            </span>
            <InfoBadge
              title={tx('Кеш и краткосрочни инвестиции (Cash)', 'Cash & Short-Term Investments')}
              textBg={
                'Добавя се към справедливата стойност на бизнеса (Equity Value = EV + Cash − Total Debt).\n\nОткъде се взима:\n• Yahoo Finance → Financials → Balance Sheet → "Cash, Cash Equivalents & Short Term Investments" (числата вече са в хиляди!).\n• StockAnalysis → Financials → Balance Sheet → "Cash & Short-Term Investments" (умножете милионите по 1,000, за да са в хиляди).\n\nАко го оставите 0, моделът не прави балансова корекция.'
              }
              textEn={
                'Added to the business Fair Value (Equity Value = EV + Cash − Total Debt).\n\nWhere to find it:\n• Yahoo Finance → Financials → Balance Sheet → "Cash, Cash Equivalents & Short Term Investments" (already in thousands!).\n• StockAnalysis → Financials → Balance Sheet → "Cash & Short-Term Investments" (multiply millions by 1,000 to convert to thousands).\n\nIf left at 0, no balance sheet adjustment is applied.'
              }
            />
          </span>
          <span className="text-[10px] text-emerald-400 font-bold whitespace-nowrap shrink-0">
            {tx('+ Добавя', '+ Adds')}
          </span>
        </label>
        <YellowNumberInput
          value={cash}
          onChange={onCashChange}
          placeholder="0"
          className="w-full"
        />
      </div>

      <div className="bg-bg/60 border border-border/70 rounded-xl p-2.5 flex flex-col justify-between min-w-0">
        <label className="text-[11px] font-bold text-ink dark:text-white flex items-center justify-between gap-1.5 mb-1.5 min-w-0">
          <span className="inline-flex items-center min-w-0">
            <span className="truncate whitespace-nowrap">
              {tx('Общ дълг (в хил. K)', 'Total Debt (in K)')}
            </span>
            <InfoBadge
              title={tx('Общ дълг (Total Debt)', 'Total Debt')}
              textBg={
                'Изважда се от справедливата стойност на бизнеса (Equity Value = EV + Cash − Total Debt). Особено важно при EV/EBITDA и задлъжнели компании!\n\nОткъде се взима:\n• Yahoo Finance → Financials → Balance Sheet → "Total Debt" (числата вече са в хиляди!).\n• StockAnalysis → Financials → Balance Sheet → "Total Debt" (умножете милионите по 1,000).\n\nАко го оставите 0, моделът смята без корекция за дълг.'
              }
              textEn={
                'Subtracted from the business Fair Value (Equity Value = EV + Cash − Total Debt). Especially important for EV/EBITDA and leveraged companies!\n\nWhere to find it:\n• Yahoo Finance → Financials → Balance Sheet → "Total Debt" (already in thousands!).\n• StockAnalysis → Financials → Balance Sheet → "Total Debt" (multiply millions by 1,000).\n\nIf left at 0, no debt adjustment is applied.'
              }
            />
          </span>
          <span className="text-[10px] text-rose-400 font-bold whitespace-nowrap shrink-0">
            {tx('− Изважда', '− Subtracts')}
          </span>
        </label>
        <YellowNumberInput
          value={totalDebt}
          onChange={onDebtChange}
          placeholder="0"
          className="w-full"
        />
      </div>

      <div className="bg-bg/60 border border-border/70 rounded-xl p-2.5 flex flex-col justify-between min-w-0">
        <label className="text-[11px] font-bold text-ink dark:text-white flex items-center justify-between gap-1.5 mb-1.5 min-w-0">
          <span className="inline-flex items-center min-w-0">
            <span className="truncate whitespace-nowrap">
              {tx('Промяна акции / год. (%)', 'Share Change / yr (%)')}
            </span>
            <InfoBadge
              title={tx('Годишна промяна на акциите (Buybacks / Dilution)', 'Annual Share Count Change (Buybacks / Dilution)')}
              textBg={
                'Отразява обратното изкупуване на акции (Buybacks) или разреждането (Dilution) за следващите 10 години.\n\nКак се попълва:\n• Отрицателно число (напр. -2%) → компанията изкупува обратно 2% от акциите си годишно (повишава цената на 1 акция).\n• Положително число (напр. +2%) → компанията издава нови акции / SBC (намалява цената на 1 акция).\n• 0% → броят акции остава постоянен.\n\nОткъде се вижда: StockAnalysis → Financials → Income Statement → "Shares Change (YoY)".'
              }
              textEn={
                'Reflects share buybacks or share dilution over the next 10 years.\n\nHow to fill in:\n• Negative number (e.g. -2%) → company buys back 2% of shares per year (increases Fair Value per share).\n• Positive number (e.g. +2%) → company issues new shares / SBC (reduces Fair Value per share).\n• 0% → share count remains constant.\n\nWhere to find it: StockAnalysis → Financials → Income Statement → "Shares Change (YoY)".'
              }
              align="right"
            />
          </span>
          <span className="text-[10px] text-indigo-400 font-bold whitespace-nowrap shrink-0">− Buyback / + Dilution</span>
        </label>
        <YellowPercentInput
          value={shareChangeRate}
          onChange={onShareChangeRateChange}
          className="w-full"
        />
      </div>
    </div>
  </div>
  );
};
