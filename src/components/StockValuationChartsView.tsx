import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  Cell,
  LabelList,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import {
  BarChart3,
  TrendingUp,
  Maximize2,
  Layers,
  Loader2,
  GripVertical,
  SlidersHorizontal,
  RotateCcw,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  Columns2,
  StretchHorizontal,
  Check,
  Cloud,
  Save,
  Bookmark,
  Trash2,
  Plus,
  X,
} from 'lucide-react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { FinancialStatementTable, FinancialStatementRow } from '../types/stockAnalysis';
import MetricTooltipLabel from './MetricTooltipLabel';
import { lookupStatisticTooltip } from '../data/statisticsTooltips';
import { useLanguage } from '../contexts/LanguageContext';

interface Props {
  ticker: string;
  companyName: string;
  ratiosTable: FinancialStatementTable | null | undefined;
  annualRatiosTable?: FinancialStatementTable | null;
  quarterlyRatiosTable?: FinancialStatementTable | null;
  currencySymbol: string;
  activeCurrency: string;
  fxMultiplier: number;
  frequency: 'annual' | 'quarterly' | 'ttm';
  currentUser?: { uid?: string; email?: string | null; displayName?: string | null } | null;
  initialSelectedKey?: string;
  focusModalMode?: boolean;
}

type ValuationRange = '1D' | '5D' | '1M' | 'YTD' | '3M' | '6M' | '1Y' | '3Y' | '5Y' | '10Y' | 'Max';

const VALUATION_RANGES: ValuationRange[] = ['1D', '5D', '1M', 'YTD', '3M', '6M', '1Y', '3Y', '5Y', '10Y', 'Max'];

const INTRADAY_RANGES = new Set<ValuationRange>(['1D', '5D']);
const DAILY_RANGES = new Set<ValuationRange>(['1M', 'YTD', '3M', '6M', '1Y']);
const WEEKLY_RANGES = new Set<ValuationRange>(['3Y', '5Y', '10Y', 'Max']);
const CONTINUOUS_RANGES = new Set<ValuationRange>(['1M', 'YTD', '3M', '6M', '1Y', '3Y', '5Y', '10Y', 'Max']);

interface MetricSpec {
  key: string;
  label: string;
  tooltipKey: string;
  kind: 'multiple' | 'currency' | 'percent';
  color: string;
  group: 'multiples' | 'enterprise' | 'size' | 'yields';
  lowerIsCheaper?: boolean;
  isEvBased?: boolean;
}

const VALUATION_METRICS: MetricSpec[] = [
  { key: 'pe', label: 'P/E Ratio', tooltipKey: 'PE Ratio', kind: 'multiple', color: '#6366f1', group: 'multiples', lowerIsCheaper: true },
  { key: 'pe_forward', label: 'Forward P/E', tooltipKey: 'Forward PE', kind: 'multiple', color: '#8b5cf6', group: 'multiples', lowerIsCheaper: true },
  { key: 'ev_ebitda', label: 'EV / EBITDA', tooltipKey: 'EV / EBITDA', kind: 'multiple', color: '#0ea5e9', group: 'enterprise', lowerIsCheaper: true, isEvBased: true },
  { key: 'pfcf', label: 'P/FCF Ratio', tooltipKey: 'P/FCF Ratio', kind: 'multiple', color: '#10b981', group: 'multiples', lowerIsCheaper: true },
  { key: 'ev_fcf', label: 'EV / FCF', tooltipKey: 'EV / FCF', kind: 'multiple', color: '#14b8a6', group: 'enterprise', lowerIsCheaper: true, isEvBased: true },
  { key: 'ps', label: 'P/S Ratio', tooltipKey: 'PS Ratio', kind: 'multiple', color: '#f59e0b', group: 'multiples', lowerIsCheaper: true },
  { key: 'ev_sales', label: 'EV / Sales', tooltipKey: 'EV / Sales', kind: 'multiple', color: '#f97316', group: 'enterprise', lowerIsCheaper: true, isEvBased: true },
  { key: 'pb', label: 'P/B Ratio', tooltipKey: 'PB Ratio', kind: 'multiple', color: '#ec4899', group: 'multiples', lowerIsCheaper: true },
  { key: 'ev_ebit', label: 'EV / EBIT', tooltipKey: 'EV / EBIT', kind: 'multiple', color: '#3b82f6', group: 'enterprise', lowerIsCheaper: true, isEvBased: true },
  { key: 'pocf', label: 'P/OCF Ratio', tooltipKey: 'P/OCF Ratio', kind: 'multiple', color: '#06b6d4', group: 'multiples', lowerIsCheaper: true },
  { key: 'peg', label: 'PEG Ratio', tooltipKey: 'PEG Ratio', kind: 'multiple', color: '#a855f7', group: 'multiples', lowerIsCheaper: true },
  { key: 'market_cap', label: 'Market Cap', tooltipKey: 'Market Cap', kind: 'currency', color: '#6366f1', group: 'size' },
  { key: 'ev', label: 'Enterprise Value', tooltipKey: 'Enterprise Value', kind: 'currency', color: '#0ea5e9', group: 'size', isEvBased: true },
  { key: 'fcf_yield', label: 'FCF Yield', tooltipKey: 'FCF Yield', kind: 'percent', color: '#10b981', group: 'yields', lowerIsCheaper: false },
  { key: 'earnings_yield', label: 'Earnings Yield', tooltipKey: 'Earnings Yield', kind: 'percent', color: '#22c55e', group: 'yields', lowerIsCheaper: false },
  { key: 'dividend_yield', label: 'Dividend Yield', tooltipKey: 'Dividend Yield', kind: 'percent', color: '#eab308', group: 'yields', lowerIsCheaper: false },
  { key: 'buyback_yield', label: 'Buyback Yield', tooltipKey: 'Buyback Yield', kind: 'percent', color: '#14b8a6', group: 'yields', lowerIsCheaper: false },
];

interface SeriesPoint {
  ts?: number;
  period: string;
  fullLabel: string;
  value: number;
}

interface ComputedSeries {
  spec: MetricSpec;
  points: SeriesPoint[];
  latest: number;
  latestPeriod: string;
  avg: number;
  median: number;
  min: number;
  max: number;
  diffVsAvgPct: number | null;
  rangeChangePct: number | null;
  dateSpanLabel: string | null;
}

interface PeriodAvgBar {
  horizon: string;
  label: string;
  value: number;
  isCurrent: boolean;
  diffVsCurrentPct: number | null;
}

type ValuationSectionId = 'snapshot' | 'hero' | 'averages' | 'grid';
type CardHeightPreset = 'sm' | 'md' | 'lg';

interface ValuationLayoutState {
  sectionOrder: ValuationSectionId[];
  hiddenSections: ValuationSectionId[];
  snapshotOrder: string[];
  cardOrder: string[];
  hiddenCards: string[];
  wideCards: string[];
  cardHeights: Record<string, CardHeightPreset>;
  gridCols: 1 | 2 | 3;
  heroHeight: number;
  defaultRange: ValuationRange;
  defaultChartMode: 'area' | 'bar';
}

interface SavedValuationPreset {
  id: string;
  name: string;
  layout: ValuationLayoutState;
  updatedAt: string;
}

const LAYOUT_STORAGE_KEY = 'rayves_valuation_charts_layout_v1';
const PRESETS_STORAGE_KEY = 'rayves_valuation_charts_presets_v1';
const DEFAULT_SECTION_ORDER: ValuationSectionId[] = ['snapshot', 'hero', 'averages', 'grid'];
const DEFAULT_SNAPSHOT_ORDER: string[] = ['pe', 'ev_ebitda', 'pfcf', 'ps', 'ev_sales', 'pb'];
const DEFAULT_CARD_ORDER: string[] = VALUATION_METRICS.map(m => m.key);
const VALID_RANGES_SET = new Set<string>(VALUATION_RANGES);
const SECTION_LABELS_BG: Record<ValuationSectionId, string> = {
  snapshot: 'Бърз преглед (горни карти)',
  hero: 'Главна графика',
  averages: 'Средни стойности по периоди',
  grid: 'Мрежа с всички графики',
};

const SECTION_LABELS_EN: Record<ValuationSectionId, string> = {
  snapshot: 'Quick Snapshot (Top Cards)',
  hero: 'Main Chart',
  averages: 'Period Averages',
  grid: 'All Valuation Charts Grid',
};
const CARD_HEIGHT_PX: Record<CardHeightPreset, number> = {
  sm: 165,
  md: 245,
  lg: 340,
};
const CARD_HEIGHT_NEXT: Record<CardHeightPreset, CardHeightPreset> = {
  sm: 'md',
  md: 'lg',
  lg: 'sm',
};
const CARD_HEIGHT_LABEL: Record<CardHeightPreset, string> = {
  sm: 'S',
  md: 'M',
  lg: 'L',
};

function createDefaultLayout(): ValuationLayoutState {
  return {
    sectionOrder: [...DEFAULT_SECTION_ORDER],
    hiddenSections: [],
    snapshotOrder: [...DEFAULT_SNAPSHOT_ORDER],
    cardOrder: [...DEFAULT_CARD_ORDER],
    hiddenCards: [],
    wideCards: [],
    cardHeights: {},
    gridCols: 2,
    heroHeight: 340,
    defaultRange: '5Y',
    defaultChartMode: 'area',
  };
}

function sanitizeLayout(raw: unknown): ValuationLayoutState {
  const def = createDefaultLayout();
  if (!raw || typeof raw !== 'object') return def;
  const parsed = raw as Record<string, unknown>;

  const validSections = new Set<ValuationSectionId>(DEFAULT_SECTION_ORDER);
  const savedSecOrder: ValuationSectionId[] = Array.isArray(parsed.sectionOrder)
    ? parsed.sectionOrder.filter((s: unknown): s is ValuationSectionId => validSections.has(s as ValuationSectionId))
    : [];
  for (const s of DEFAULT_SECTION_ORDER) {
    if (!savedSecOrder.includes(s)) savedSecOrder.push(s);
  }

  const savedHiddenSections: ValuationSectionId[] = Array.isArray(parsed.hiddenSections)
    ? parsed.hiddenSections.filter((s: unknown): s is ValuationSectionId => validSections.has(s as ValuationSectionId))
    : [];

  const validCards = new Set(DEFAULT_CARD_ORDER);
  const rawSnapshotOrder: string[] = Array.isArray(parsed.snapshotOrder)
    ? Array.from(new Set(parsed.snapshotOrder.filter((k: unknown): k is string => typeof k === 'string' && validCards.has(k))))
    : [];
  const savedSnapshotOrder = rawSnapshotOrder.length > 0 ? rawSnapshotOrder.slice(0, 8) : [...DEFAULT_SNAPSHOT_ORDER];

  const savedCardOrder: string[] = Array.isArray(parsed.cardOrder)
    ? parsed.cardOrder.filter((k: unknown): k is string => typeof k === 'string' && validCards.has(k))
    : [];
  for (const k of DEFAULT_CARD_ORDER) {
    if (!savedCardOrder.includes(k)) savedCardOrder.push(k);
  }

  const savedHiddenCards: string[] = Array.isArray(parsed.hiddenCards)
    ? parsed.hiddenCards.filter((k: unknown): k is string => typeof k === 'string' && validCards.has(k))
    : [];
  const savedWideCards: string[] = Array.isArray(parsed.wideCards)
    ? parsed.wideCards.filter((k: unknown): k is string => typeof k === 'string' && validCards.has(k))
    : [];

  const savedHeights: Record<string, CardHeightPreset> = {};
  if (parsed.cardHeights && typeof parsed.cardHeights === 'object') {
    for (const [k, v] of Object.entries(parsed.cardHeights as Record<string, unknown>)) {
      if (validCards.has(k) && (v === 'sm' || v === 'md' || v === 'lg')) {
        savedHeights[k] = v;
      }
    }
  }

  const gridCols: 1 | 2 | 3 = parsed.gridCols === 1 || parsed.gridCols === 2 || parsed.gridCols === 3 ? parsed.gridCols : 2;
  const heroHeight = parsed.heroHeight === 260 || parsed.heroHeight === 340 || parsed.heroHeight === 440 ? parsed.heroHeight : 340;
  const defaultRange: ValuationRange =
    typeof parsed.defaultRange === 'string' && VALID_RANGES_SET.has(parsed.defaultRange)
      ? (parsed.defaultRange as ValuationRange)
      : '5Y';
  const defaultChartMode: 'area' | 'bar' = parsed.defaultChartMode === 'bar' ? 'bar' : 'area';

  return {
    sectionOrder: savedSecOrder,
    hiddenSections: savedHiddenSections,
    snapshotOrder: savedSnapshotOrder,
    cardOrder: savedCardOrder,
    hiddenCards: savedHiddenCards,
    wideCards: savedWideCards,
    cardHeights: savedHeights,
    gridCols,
    heroHeight,
    defaultRange,
    defaultChartMode,
  };
}

function sanitizePresets(raw: unknown): SavedValuationPreset[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedValuationPreset[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `preset_${out.length + 1}`;
    if (!name) continue;
    out.push({
      id,
      name: name.slice(0, 40),
      layout: sanitizeLayout(obj.layout),
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
    });
    if (out.length >= 6) break;
  }
  return out;
}

function getUserLayoutStorageKey(uid?: string | null): string {
  return uid ? `${LAYOUT_STORAGE_KEY}_${uid}` : `${LAYOUT_STORAGE_KEY}_guest`;
}

function getUserPresetsStorageKey(uid?: string | null): string {
  return uid ? `${PRESETS_STORAGE_KEY}_${uid}` : `${PRESETS_STORAGE_KEY}_guest`;
}

function loadSavedLayout(uid?: string | null): ValuationLayoutState {
  const def = createDefaultLayout();
  if (typeof window === 'undefined') return def;
  try {
    const key = getUserLayoutStorageKey(uid);
    const raw = window.localStorage.getItem(key) ?? (!uid ? window.localStorage.getItem(LAYOUT_STORAGE_KEY) : null);
    if (!raw) return def;
    return sanitizeLayout(JSON.parse(raw));
  } catch {
    return def;
  }
}

function loadSavedPresets(uid?: string | null): SavedValuationPreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getUserPresetsStorageKey(uid));
    if (!raw) return [];
    return sanitizePresets(JSON.parse(raw));
  } catch {
    return [];
  }
}

function reorderList<T>(list: T[], fromItem: T, toItem: T): T[] {
  const fromIdx = list.indexOf(fromItem);
  const toIdx = list.indexOf(toItem);
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return list;
  const next = [...list];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

interface PricePoint {
  ts: number;
  price: number;
}

interface DatedSnapshot {
  period: string;
  ts: number; // Unix seconds
  anchorPrice: number;
  values: Record<string, number | null>;
}

// Client-side cache for chart-history per ticker+fetchKey
const priceSeriesCache = new Map<string, PricePoint[]>();

function formatCompactMoney(val: number, sym: string): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1e12) return `${sign}${sym}${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}${sym}${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}${sym}${(abs / 1e6).toFixed(1)}M`;
  return `${sign}${sym}${abs.toFixed(0)}`;
}

function formatMetricValue(val: number, kind: MetricSpec['kind'], sym: string): string {
  if (!Number.isFinite(val)) return '—';
  if (kind === 'currency') return formatCompactMoney(val, sym);
  if (kind === 'percent') return `${val.toFixed(2)}%`;
  return `${val.toFixed(2)}x`;
}

function formatAxisTick(val: number, kind: MetricSpec['kind'], sym: string): string {
  if (!Number.isFinite(val)) return '';
  if (kind === 'currency') {
    const abs = Math.abs(val);
    const sign = val < 0 ? '-' : '';
    if (abs >= 1e12) return `${sign}${sym}${(abs / 1e12).toFixed(1)}T`;
    if (abs >= 1e9) return `${sign}${sym}${(abs / 1e9).toFixed(0)}B`;
    if (abs >= 1e6) return `${sign}${sym}${(abs / 1e6).toFixed(0)}M`;
    return `${sign}${sym}${abs.toFixed(0)}`;
  }
  if (kind === 'percent') return `${val.toFixed(1)}%`;
  return `${val.toFixed(val >= 100 ? 0 : 1)}x`;
}

function computeMedian(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function formatPriceTimestamp(ts: number, range: ValuationRange, locale: 'en-US' | 'bg-BG'): { short: string; full: string } {
  const d = new Date(ts * 1000);
  if (range === '1D') {
    return {
      short: d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }),
      full: d.toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
    };
  }
  if (range === '5D') {
    return {
      short: d.toLocaleDateString(locale, { month: 'short', day: 'numeric' }),
      full: d.toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
    };
  }
  if (range === '3Y' || range === '5Y' || range === '10Y' || range === 'Max') {
    return {
      short: d.toLocaleDateString(locale, { month: 'short', year: 'numeric' }),
      full: d.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }),
    };
  }
  if (range === '1Y') {
    return {
      short: d.toLocaleDateString(locale, { month: 'short', year: '2-digit' }),
      full: d.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }),
    };
  }
  return {
    short: d.toLocaleDateString(locale, { month: 'short', day: 'numeric' }),
    full: d.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }),
  };
}

function parsePeriodEndTimestamp(dateStr: string | undefined): number | null {
  if (!dateStr) return null;
  const parsed = Date.parse(dateStr);
  if (!Number.isFinite(parsed)) return null;
  return Math.round(parsed / 1000);
}

function findNearestPrice(points: PricePoint[], targetTs: number, maxDriftDays = 21): number | null {
  if (points.length === 0) return null;
  let bestIdx = 0;
  let bestDiff = Math.abs(points[0].ts - targetTs);
  for (let i = 1; i < points.length; i++) {
    const diff = Math.abs(points[i].ts - targetTs);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  if (bestDiff > maxDriftDays * 86400) return null;
  return points[bestIdx].price;
}

function getDisplayWindowStartTs(latestTs: number, range: ValuationRange): number {
  const latestDate = new Date(latestTs * 1000);
  switch (range) {
    case '1M':
      return latestTs - 31 * 86400;
    case '3M':
      return latestTs - 92 * 86400;
    case '6M':
      return latestTs - 183 * 86400;
    case 'YTD':
      return Math.floor(Date.UTC(latestDate.getUTCFullYear(), 0, 1) / 1000);
    case '1Y':
      return latestTs - 366 * 86400;
    case '3Y':
      return latestTs - Math.round(3 * 365.25 * 86400);
    case '5Y':
      return latestTs - Math.round(5 * 365.25 * 86400);
    case '10Y':
      return latestTs - Math.round(10 * 365.25 * 86400);
    case 'Max':
      return 0;
    default:
      return 0;
  }
}

/**
 * Computes a single valuation point at timestamp `ts` and stock price `price` using either:
 * - Exact quarter-anchored snapshot (when snapshots are <=135 days apart or at/after latest quarter-end), OR
 * - Smooth linear fundamental-denominator progression between two annual snapshots (>135 days apart),
 *   so 5Y/10Y/Max curves match exact fiscal year-end ratios to 0.00x while eliminating artificial 12-month cliff jumps.
 */
function evaluateContinuousMetricAtPoint(
  spec: MetricSpec,
  ts: number,
  price: number,
  datedSnapshots: DatedSnapshot[],
  liveSnapshot: DatedSnapshot,
  latestQuarterEndTs: number,
  fxMultiplier: number
): number | null {
  if (!Number.isFinite(price) || price <= 0) return null;

  const evalFromSingleSnap = (snap: DatedSnapshot): number | null => {
    const anchorVal = snap.values[spec.key];
    if (typeof anchorVal !== 'number' || !Number.isFinite(anchorVal)) return null;
    if ((spec.kind === 'multiple' || spec.kind === 'currency') && anchorVal <= 0) return null;
    const priceRatio = price / snap.anchorPrice;
    if (!Number.isFinite(priceRatio) || priceRatio <= 0) return null;

    const snapMc = snap.values['market_cap'];
    const snapEv = snap.values['ev'];
    const snapNetDebt = typeof snapMc === 'number' && typeof snapEv === 'number' ? snapEv - snapMc : 0;

    let val: number;
    if (spec.key === 'market_cap') {
      val = anchorVal * priceRatio * fxMultiplier;
    } else if (spec.key === 'ev') {
      const mcAtT = (typeof snapMc === 'number' ? snapMc : anchorVal) * priceRatio;
      val = (mcAtT + snapNetDebt) * fxMultiplier;
    } else if (spec.isEvBased && typeof snapMc === 'number' && typeof snapEv === 'number' && snapEv > 0) {
      const evAtT = snapMc * priceRatio + snapNetDebt;
      val = anchorVal * (evAtT / snapEv);
    } else if (spec.kind === 'percent') {
      val = anchorVal / priceRatio;
    } else {
      val = anchorVal * priceRatio;
    }
    return Number.isFinite(val) ? val : null;
  };

  if (datedSnapshots.length === 0 || ts >= latestQuarterEndTs) {
    if (liveSnapshot.values[spec.key] != null) return evalFromSingleSnap(liveSnapshot);
  }

  // Find bracketing snapshots with valid values for this metric
  let prevSnap: DatedSnapshot | null = null;
  let nextSnap: DatedSnapshot | null = null;
  for (const snap of datedSnapshots) {
    const v = snap.values[spec.key];
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    if ((spec.kind === 'multiple' || spec.kind === 'currency') && v <= 0) continue;
    if (snap.ts <= ts) {
      prevSnap = snap;
    } else {
      nextSnap = snap;
      break;
    }
  }

  if (!prevSnap && nextSnap) {
    // Only allow small lead-in (up to 45 days before earliest snapshot); never back-extrapolate years earlier
    if (nextSnap.ts - ts <= 45 * 86400) return evalFromSingleSnap(nextSnap);
    return null;
  }
  if (prevSnap && !nextSnap) {
    if (ts >= latestQuarterEndTs && liveSnapshot.values[spec.key] != null) {
      return evalFromSingleSnap(liveSnapshot);
    }
    return evalFromSingleSnap(prevSnap);
  }
  if (!prevSnap || !nextSnap) return null;

  const gapSec = nextSnap.ts - prevSnap.ts;
  // Quarterly or closely spaced snapshots (<= 135 days): step accurately at each quarter-end
  if (gapSec <= 135 * 86400) {
    return evalFromSingleSnap(prevSnap);
  }

  // Annual snapshots (>135 days apart): smoothly interpolate the underlying fundamental denominator between FY_n and FY_{n+1}
  const w = Math.max(0, Math.min(1, (ts - prevSnap.ts) / gapSec));
  const vA = prevSnap.values[spec.key] as number;
  const vB = nextSnap.values[spec.key] as number;

  if (spec.key === 'market_cap') {
    const shA = vA / prevSnap.anchorPrice;
    const shB = vB / nextSnap.anchorPrice;
    const shAtT = shA + w * (shB - shA);
    const val = shAtT * price * fxMultiplier;
    return Number.isFinite(val) && val > 0 ? val : null;
  }

  if (spec.key === 'ev') {
    const mcA = prevSnap.values['market_cap'];
    const mcB = nextSnap.values['market_cap'];
    if (typeof mcA === 'number' && typeof mcB === 'number' && mcA > 0 && mcB > 0) {
      const shA = mcA / prevSnap.anchorPrice;
      const shB = mcB / nextSnap.anchorPrice;
      const ndA = vA - mcA;
      const ndB = vB - mcB;
      const mcAtT = (shA + w * (shB - shA)) * price;
      const ndAtT = ndA + w * (ndB - ndA);
      const val = (mcAtT + ndAtT) * fxMultiplier;
      return Number.isFinite(val) && val > 0 ? val : null;
    }
    return evalFromSingleSnap(prevSnap);
  }

  if (spec.isEvBased) {
    const mcA = prevSnap.values['market_cap'];
    const evA = prevSnap.values['ev'];
    const mcB = nextSnap.values['market_cap'];
    const evB = nextSnap.values['ev'];
    if (
      typeof mcA === 'number' && typeof evA === 'number' && mcA > 0 && evA > 0 &&
      typeof mcB === 'number' && typeof evB === 'number' && mcB > 0 && evB > 0
    ) {
      const shA = mcA / prevSnap.anchorPrice;
      const shB = mcB / nextSnap.anchorPrice;
      const ndA = evA - mcA;
      const ndB = evB - mcB;
      const denomA = evA / vA;
      const denomB = evB / vB;
      const mcAtT = (shA + w * (shB - shA)) * price;
      const evAtT = mcAtT + (ndA + w * (ndB - ndA));
      const denomAtT = denomA + w * (denomB - denomA);
      if (denomAtT > 0 && evAtT > 0) {
        const val = evAtT / denomAtT;
        return Number.isFinite(val) && val > 0 ? val : null;
      }
    }
    return evalFromSingleSnap(prevSnap);
  }

  if (spec.kind === 'percent') {
    // yield = metricPerShare / price => metricPerShare = (yield/100) * price
    const mpsA = vA * prevSnap.anchorPrice;
    const mpsB = vB * nextSnap.anchorPrice;
    const mpsAtT = mpsA + w * (mpsB - mpsA);
    const val = mpsAtT / price;
    return Number.isFinite(val) ? val : null;
  }

  // Price-based multiple (P/E, P/S, P/FCF, P/B, P/OCF, PEG): ratio = price / fundamentalPerShare
  const fpsA = prevSnap.anchorPrice / vA;
  const fpsB = nextSnap.anchorPrice / vB;
  const fpsAtT = fpsA + w * (fpsB - fpsA);
  if (fpsAtT <= 0) return evalFromSingleSnap(prevSnap);
  const val = price / fpsAtT;
  return Number.isFinite(val) && val > 0 ? val : null;
}

export default function StockValuationChartsView({
  ticker,
  companyName,
  ratiosTable,
  annualRatiosTable,
  quarterlyRatiosTable,
  currencySymbol,
  activeCurrency,
  fxMultiplier,
  frequency,
  currentUser = null,
  initialSelectedKey,
  focusModalMode = false,
}: Props) {
  const { lang, tx, locale } = useLanguage();
  const sectionLabels = lang === 'en' ? SECTION_LABELS_EN : SECTION_LABELS_BG;
  const userUid = currentUser?.uid || null;
  const userEmail = (currentUser?.email || '').toLowerCase();
  const isSharedTestAccount = userEmail.startsWith('rayvestest@') || userEmail === 'rayvestest';
  const isCloudSyncedUser = Boolean(userUid && !isSharedTestAccount);

  // User-customizable workspace layout (drag & drop order, width, height, visibility, grid columns, default range/mode)
  const [layout, setLayout] = useState<ValuationLayoutState>(() => loadSavedLayout(userUid));
  const [presets, setPresets] = useState<SavedValuationPreset[]>(() => loadSavedPresets(userUid));
  const [selectedKey, setSelectedKey] = useState<string>(initialSelectedKey || 'pe');

  useEffect(() => {
    if (initialSelectedKey) {
      setSelectedKey(initialSelectedKey);
    }
  }, [initialSelectedKey]);
  const [chartMode, setChartMode] = useState<'area' | 'bar'>(() => loadSavedLayout(userUid).defaultChartMode);
  const [groupFilter, setGroupFilter] = useState<'all' | 'multiples' | 'enterprise' | 'size' | 'yields'>('all');
  const [selectedRange, setSelectedRange] = useState<ValuationRange>(() => loadSavedLayout(userUid).defaultRange);
  const [pricePoints, setPricePoints] = useState<PricePoint[] | null>(null);
  const [weeklyMaxPrices, setWeeklyMaxPrices] = useState<PricePoint[] | null>(null);
  const [loadingPrices, setLoadingPrices] = useState(false);

  const [isCustomizeMode, setIsCustomizeMode] = useState(false);
  const [isWindowsMenuOpen, setIsWindowsMenuOpen] = useState(false);
  const [isPresetsMenuOpen, setIsPresetsMenuOpen] = useState(false);
  const [isAddSnapshotOpen, setIsAddSnapshotOpen] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveToastMsg, setSaveToastMsg] = useState<string | null>(null);

  // Unified 60fps Pointer-Event Live Drag & Drop engine (Mouse + Touch, zero HTML5 ghost glitches)
  type DragGroup = 'snapshot' | 'pill' | 'card' | 'section' | 'menu-section' | 'menu-card';
  interface ActivePointerDrag {
    group: DragGroup;
    key: string;
    label: string;
    color?: string;
    startX: number;
    startY: number;
    curX: number;
    curY: number;
    started: boolean;
  }
  const [activeDrag, setActiveDrag] = useState<ActivePointerDrag | null>(null);
  const activeDragRef = useRef<ActivePointerDrag | null>(null);
  const suppressClickRef = useRef(false);
  const lastSwapRef = useRef<{ pair: string; ts: number }>({ pair: '', ts: 0 });
  const dragOverlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };
  }, []);

  const beginPointerDrag = (
    e: React.PointerEvent,
    group: DragGroup,
    key: string,
    label: string,
    color?: string,
    allowNestedButtons = false
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('[data-no-drag="true"], input, select, textarea, a')) return;
    if (!allowNestedButtons && targetEl?.closest('button') && !targetEl.closest('[data-drag-handle="true"]')) return;

    e.stopPropagation();
    const initial: ActivePointerDrag = {
      group,
      key,
      label,
      color,
      startX: e.clientX,
      startY: e.clientY,
      curX: e.clientX,
      curY: e.clientY,
      started: false,
    };
    activeDragRef.current = initial;
    lastSwapRef.current = { pair: '', ts: 0 };

    const handleMove = (ev: PointerEvent) => {
      const cur = activeDragRef.current;
      if (!cur) return;

      if (!cur.started) {
        const dist = Math.hypot(ev.clientX - cur.startX, ev.clientY - cur.startY);
        if (dist < 6) return;
        cur.started = true;
        suppressClickRef.current = true;
        document.body.style.userSelect = 'none';
        document.body.style.cursor = 'grabbing';
        setActiveDrag({ ...cur, curX: ev.clientX, curY: ev.clientY });
      }

      cur.curX = ev.clientX;
      cur.curY = ev.clientY;
      if (dragOverlayRef.current) {
        dragOverlayRef.current.style.transform = `translate3d(${ev.clientX + 14}px, ${ev.clientY - 18}px, 0)`;
      }

      // Gentle viewport auto-scroll near top/bottom edges
      if (ev.clientY < 72) {
        window.scrollBy({ top: -10 });
      } else if (ev.clientY > window.innerHeight - 72) {
        window.scrollBy({ top: 10 });
      }

      const hit = document.elementFromPoint(ev.clientX, ev.clientY);
      const dropEl = hit?.closest(`[data-dnd-group="${cur.group}"]`) as HTMLElement | null;
      const targetKey = dropEl?.getAttribute('data-dnd-key');
      if (!targetKey || targetKey === cur.key) return;

      const pairId = `${cur.key}->${targetKey}`;
      const nowMs = Date.now();
      if (lastSwapRef.current.pair === pairId && nowMs - lastSwapRef.current.ts < 140) return;
      lastSwapRef.current = { pair: pairId, ts: nowMs };

      if (cur.group === 'snapshot') {
        setLayout(prev => ({
          ...prev,
          snapshotOrder: reorderList(prev.snapshotOrder, cur.key, targetKey),
        }));
      } else if (cur.group === 'pill' || cur.group === 'card' || cur.group === 'menu-card') {
        setLayout(prev => ({
          ...prev,
          cardOrder: reorderList(prev.cardOrder, cur.key, targetKey),
        }));
      } else if (cur.group === 'section' || cur.group === 'menu-section') {
        setLayout(prev => ({
          ...prev,
          sectionOrder: reorderList(prev.sectionOrder, cur.key as ValuationSectionId, targetKey as ValuationSectionId),
        }));
      }
    };

    const handleEnd = () => {
      const wasStarted = activeDragRef.current?.started;
      activeDragRef.current = null;
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      setActiveDrag(null);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleEnd);
      window.removeEventListener('pointercancel', handleEnd);
      if (wasStarted) {
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 90);
      }
    };

    window.addEventListener('pointermove', handleMove, { passive: true });
    window.addEventListener('pointerup', handleEnd);
    window.addEventListener('pointercancel', handleEnd);
  };

  const windowsMenuRef = useRef<HTMLDivElement>(null);
  const presetsMenuRef = useRef<HTMLDivElement>(null);
  const addSnapshotRef = useRef<HTMLDivElement>(null);
  const preCustomizeLayoutRef = useRef<ValuationLayoutState | null>(null);
  const preWindowsMenuLayoutRef = useRef<ValuationLayoutState | null>(null);
  const isCloudHydratedRef = useRef(false);
  const lastSyncedCloudPayloadRef = useRef<string | null>(null);

  // Sync preferred range & chart mode into layout so they persist across devices too
  const handleSelectRange = (r: ValuationRange) => {
    setSelectedRange(r);
    setLayout(prev => (prev.defaultRange === r ? prev : { ...prev, defaultRange: r }));
  };

  const handleSelectChartMode = (mode: 'area' | 'bar') => {
    setChartMode(mode);
    setLayout(prev => (prev.defaultChartMode === mode ? prev : { ...prev, defaultChartMode: mode }));
  };

  // Switch isolated localStorage cache when signed-in user changes
  useEffect(() => {
    isCloudHydratedRef.current = false;
    lastSyncedCloudPayloadRef.current = null;
    const localLayout = loadSavedLayout(userUid);
    const localPresets = loadSavedPresets(userUid);
    setLayout(localLayout);
    setPresets(localPresets);
    setSelectedRange(localLayout.defaultRange);
    setChartMode(localLayout.defaultChartMode);
  }, [userUid]);

  // Real-time Firestore cloud sync for every registered personal user (portfolio/user_{uid})
  useEffect(() => {
    if (!isCloudSyncedUser || !userUid) {
      isCloudHydratedRef.current = false;
      return;
    }
    const userDocRef = doc(db, 'portfolio', `user_${userUid}`);
    let cancelled = false;

    const unsub = onSnapshot(
      userDocRef,
      snap => {
        if (cancelled) return;
        if (snap.metadata.hasPendingWrites && isCloudHydratedRef.current) return;
        if (snap.exists()) {
          const data = snap.data();
          const hasCloudLayout = Boolean(data?.valuationChartsLayout && typeof data.valuationChartsLayout === 'object');
          const hasCloudPresets = Array.isArray(data?.valuationChartsPresets);
          if (hasCloudLayout || hasCloudPresets) {
            const remoteLayout = hasCloudLayout ? sanitizeLayout(data.valuationChartsLayout) : loadSavedLayout(userUid);
            const remotePresets = hasCloudPresets ? sanitizePresets(data.valuationChartsPresets) : loadSavedPresets(userUid);
            const serialized = JSON.stringify({ layout: remoteLayout, presets: remotePresets });
            lastSyncedCloudPayloadRef.current = serialized;
            setLayout(remoteLayout);
            setPresets(remotePresets);
            setSelectedRange(remoteLayout.defaultRange);
            setChartMode(remoteLayout.defaultChartMode);
            try {
              window.localStorage.setItem(getUserLayoutStorageKey(userUid), JSON.stringify(remoteLayout));
              window.localStorage.setItem(getUserPresetsStorageKey(userUid), JSON.stringify(remotePresets));
            } catch {}
            setCloudSyncStatus('saved');
          }
        }
        isCloudHydratedRef.current = true;
      },
      err => {
        console.warn('Valuation layout cloud sync read error:', err);
        isCloudHydratedRef.current = true;
      }
    );

    return () => {
      cancelled = true;
      unsub();
    };
  }, [isCloudSyncedUser, userUid]);

  // Persist to per-user localStorage immediately
  useEffect(() => {
    try {
      window.localStorage.setItem(getUserLayoutStorageKey(userUid), JSON.stringify(layout));
      window.localStorage.setItem(getUserPresetsStorageKey(userUid), JSON.stringify(presets));
    } catch {}
  }, [layout, presets, userUid]);

  // Debounced auto-save to Firebase Firestore for registered users (paused during Customize Mode until Enter/Confirm)
  useEffect(() => {
    if (!isCloudSyncedUser || !userUid || !isCloudHydratedRef.current || isCustomizeMode) return;
    const serialized = JSON.stringify({ layout, presets });
    if (lastSyncedCloudPayloadRef.current === serialized) return;

    const timer = setTimeout(() => {
      setCloudSyncStatus('saving');
      const userDocRef = doc(db, 'portfolio', `user_${userUid}`);
      setDoc(
        userDocRef,
        {
          valuationChartsLayout: layout,
          valuationChartsPresets: presets,
          valuationChartsUpdatedAt: new Date().toISOString(),
        },
        { merge: true }
      )
        .then(() => {
          lastSyncedCloudPayloadRef.current = serialized;
          setCloudSyncStatus('saved');
        })
        .catch(err => {
          console.error('Valuation layout cloud auto-save error:', err);
          setCloudSyncStatus('error');
        });
    }, 450);

    return () => clearTimeout(timer);
  }, [layout, presets, isCloudSyncedUser, userUid, isCustomizeMode]);

  const handleManualSaveLayout = async () => {
    try {
      window.localStorage.setItem(getUserLayoutStorageKey(userUid), JSON.stringify(layout));
      window.localStorage.setItem(getUserPresetsStorageKey(userUid), JSON.stringify(presets));
    } catch {}

    if (isCloudSyncedUser && userUid) {
      setCloudSyncStatus('saving');
      try {
        const serialized = JSON.stringify({ layout, presets });
        await setDoc(
          doc(db, 'portfolio', `user_${userUid}`),
          {
            valuationChartsLayout: layout,
            valuationChartsPresets: presets,
            valuationChartsUpdatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
        lastSyncedCloudPayloadRef.current = serialized;
        setCloudSyncStatus('saved');
        setSaveToastMsg(tx('Запазено в профила', 'Saved to profile'));
      } catch {
        setCloudSyncStatus('error');
        setSaveToastMsg(tx('Грешка при облачен запис', 'Cloud save error'));
      }
    } else {
      setSaveToastMsg(tx('Запазено локално', 'Saved locally'));
    }
    setTimeout(() => setSaveToastMsg(null), 2400);
  };

  const handleSaveNewPreset = () => {
    const trimmed = newPresetName.trim();
    if (!trimmed) return;
    const nextPreset: SavedValuationPreset = {
      id: `view_${Date.now()}`,
      name: trimmed.slice(0, 40),
      layout: sanitizeLayout(layout),
      updatedAt: new Date().toISOString(),
    };
    setPresets(prev => [nextPreset, ...prev.filter(p => p.name.toLowerCase() !== trimmed.toLowerCase())].slice(0, 6));
    setNewPresetName('');
    setSaveToastMsg(tx(`Изглед „${nextPreset.name}“ запазен`, `View "${nextPreset.name}" saved`));
    setTimeout(() => setSaveToastMsg(null), 2400);
  };

  const handleApplyPreset = (preset: SavedValuationPreset) => {
    const clean = sanitizeLayout(preset.layout);
    setLayout(clean);
    setSelectedRange(clean.defaultRange);
    setChartMode(clean.defaultChartMode);
    setIsPresetsMenuOpen(false);
    setSaveToastMsg(tx(`Зареден изглед „${preset.name}“`, `Loaded view "${preset.name}"`));
    setTimeout(() => setSaveToastMsg(null), 2000);
  };

  const handleDeletePreset = (id: string) => {
    setPresets(prev => prev.filter(p => p.id !== id));
  };

  const openCustomizeMode = () => {
    preCustomizeLayoutRef.current = sanitizeLayout(layout);
    setIsCustomizeMode(true);
  };

  const confirmCustomizeMode = () => {
    preCustomizeLayoutRef.current = null;
    setIsCustomizeMode(false);
    void handleManualSaveLayout();
  };

  const cancelCustomizeMode = () => {
    const prev = preCustomizeLayoutRef.current;
    if (prev) {
      setLayout(prev);
      setSelectedRange(prev.defaultRange);
      setChartMode(prev.defaultChartMode);
    }
    preCustomizeLayoutRef.current = null;
    setIsCustomizeMode(false);
    setSaveToastMsg(tx('Промените са отказани', 'Changes canceled'));
    setTimeout(() => setSaveToastMsg(null), 2000);
  };

  const toggleWindowsMenu = () => {
    if (!isWindowsMenuOpen) {
      preWindowsMenuLayoutRef.current = sanitizeLayout(layout);
      setIsWindowsMenuOpen(true);
    } else {
      preWindowsMenuLayoutRef.current = null;
      setIsWindowsMenuOpen(false);
    }
  };

  const confirmWindowsMenu = () => {
    preWindowsMenuLayoutRef.current = null;
    setIsWindowsMenuOpen(false);
  };

  const cancelWindowsMenu = () => {
    const prev = preWindowsMenuLayoutRef.current;
    if (prev) {
      setLayout(prev);
    }
    preWindowsMenuLayoutRef.current = null;
    setIsWindowsMenuOpen(false);
    setSaveToastMsg(tx('Промените са отказани', 'Changes canceled'));
    setTimeout(() => setSaveToastMsg(null), 1800);
  };

  useEffect(() => {
    if (focusModalMode) return;
    if (!isCustomizeMode && !isWindowsMenuOpen && !isPresetsMenuOpen && !isAddSnapshotOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTextField = Boolean(
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
      );

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (isPresetsMenuOpen) {
          setNewPresetName('');
          setIsPresetsMenuOpen(false);
          return;
        }
        if (isAddSnapshotOpen) {
          setIsAddSnapshotOpen(false);
          return;
        }
        if (isWindowsMenuOpen) {
          cancelWindowsMenu();
          return;
        }
        if (isCustomizeMode) {
          cancelCustomizeMode();
        }
        return;
      }

      if (e.key === 'Enter' && !isTextField) {
        if (isWindowsMenuOpen) {
          e.preventDefault();
          confirmWindowsMenu();
          return;
        }
        if (isCustomizeMode && !isPresetsMenuOpen && !isAddSnapshotOpen) {
          e.preventDefault();
          confirmCustomizeMode();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusModalMode, isCustomizeMode, isWindowsMenuOpen, isPresetsMenuOpen, isAddSnapshotOpen, layout, presets, isCloudSyncedUser, userUid]);

  useEffect(() => {
    if (!isWindowsMenuOpen && !isPresetsMenuOpen && !isAddSnapshotOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (isWindowsMenuOpen && windowsMenuRef.current && !windowsMenuRef.current.contains(e.target as Node)) {
        preWindowsMenuLayoutRef.current = null;
        setIsWindowsMenuOpen(false);
      }
      if (isPresetsMenuOpen && presetsMenuRef.current && !presetsMenuRef.current.contains(e.target as Node)) {
        setIsPresetsMenuOpen(false);
      }
      if (isAddSnapshotOpen && addSnapshotRef.current && !addSnapshotRef.current.contains(e.target as Node)) {
        setIsAddSnapshotOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [isWindowsMenuOpen, isPresetsMenuOpen, isAddSnapshotOpen]);

  const isLayoutCustomized = useMemo(() => {
    return (
      layout.gridCols !== 2 ||
      layout.heroHeight !== 340 ||
      layout.defaultRange !== '5Y' ||
      layout.defaultChartMode !== 'area' ||
      layout.hiddenSections.length > 0 ||
      layout.hiddenCards.length > 0 ||
      layout.wideCards.length > 0 ||
      Object.keys(layout.cardHeights).length > 0 ||
      layout.sectionOrder.some((s, i) => s !== DEFAULT_SECTION_ORDER[i]) ||
      layout.snapshotOrder.length !== DEFAULT_SNAPSHOT_ORDER.length ||
      layout.snapshotOrder.some((k, i) => k !== DEFAULT_SNAPSHOT_ORDER[i]) ||
      layout.cardOrder.some((k, i) => k !== DEFAULT_CARD_ORDER[i])
    );
  }, [layout]);

  const toggleSnapshotMetric = (metricKey: string) => {
    setLayout(prev => {
      const exists = prev.snapshotOrder.includes(metricKey);
      if (exists) {
        if (prev.snapshotOrder.length <= 1) return prev; // Keep at least 1 card
        return { ...prev, snapshotOrder: prev.snapshotOrder.filter(k => k !== metricKey) };
      }
      if (prev.snapshotOrder.length >= 8) return prev; // Max 8 snapshot cards
      return { ...prev, snapshotOrder: [...prev.snapshotOrder, metricKey] };
    });
  };

  const moveSnapshotBy = (metricKey: string, delta: -1 | 1) => {
    setLayout(prev => {
      const idx = prev.snapshotOrder.indexOf(metricKey);
      const target = idx + delta;
      if (idx === -1 || target < 0 || target >= prev.snapshotOrder.length) return prev;
      const next = [...prev.snapshotOrder];
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...prev, snapshotOrder: next };
    });
  };

  const resetLayout = () => {
    const def = createDefaultLayout();
    setLayout(def);
    setSelectedRange(def.defaultRange);
    setChartMode(def.defaultChartMode);
    setIsWindowsMenuOpen(false);
  };

  const toggleSectionVisibility = (secId: ValuationSectionId) => {
    setLayout(prev => {
      const hidden = prev.hiddenSections.includes(secId);
      const nextHidden = hidden
        ? prev.hiddenSections.filter(s => s !== secId)
        : [...prev.hiddenSections, secId];
      // Prevent hiding every single section at once
      if (nextHidden.length >= DEFAULT_SECTION_ORDER.length) return prev;
      return { ...prev, hiddenSections: nextHidden };
    });
  };

  const moveSectionBy = (secId: ValuationSectionId, delta: -1 | 1) => {
    setLayout(prev => {
      const idx = prev.sectionOrder.indexOf(secId);
      const target = idx + delta;
      if (idx === -1 || target < 0 || target >= prev.sectionOrder.length) return prev;
      const next = [...prev.sectionOrder];
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...prev, sectionOrder: next };
    });
  };

  const toggleCardVisibility = (cardKey: string) => {
    setLayout(prev => {
      const hidden = prev.hiddenCards.includes(cardKey);
      return {
        ...prev,
        hiddenCards: hidden
          ? prev.hiddenCards.filter(k => k !== cardKey)
          : [...prev.hiddenCards, cardKey],
      };
    });
  };

  const toggleCardWide = (cardKey: string) => {
    setLayout(prev => {
      const isWide = prev.wideCards.includes(cardKey);
      return {
        ...prev,
        wideCards: isWide
          ? prev.wideCards.filter(k => k !== cardKey)
          : [...prev.wideCards, cardKey],
      };
    });
  };

  const cycleCardHeight = (cardKey: string) => {
    setLayout(prev => {
      const current: CardHeightPreset = prev.cardHeights[cardKey] || 'sm';
      const next = CARD_HEIGHT_NEXT[current];
      const nextHeights = { ...prev.cardHeights };
      if (next === 'sm') delete nextHeights[cardKey];
      else nextHeights[cardKey] = next;
      return { ...prev, cardHeights: nextHeights };
    });
  };

  const moveCardBy = (cardKey: string, delta: -1 | 1) => {
    setLayout(prev => {
      const idx = prev.cardOrder.indexOf(cardKey);
      const target = idx + delta;
      if (idx === -1 || target < 0 || target >= prev.cardOrder.length) return prev;
      const next = [...prev.cardOrder];
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...prev, cardOrder: next };
    });
  };

  const cycleHeroHeight = () => {
    setLayout(prev => ({
      ...prev,
      heroHeight: prev.heroHeight === 340 ? 440 : prev.heroHeight === 440 ? 260 : 340,
    }));
  };

  const isDailyRange = DAILY_RANGES.has(selectedRange);
  const isWeeklyRange = WEEKLY_RANGES.has(selectedRange);
  const isContinuousRange = CONTINUOUS_RANGES.has(selectedRange);
  const isQuarterly = frequency === 'quarterly';

  const fetchPriceSeries = (fetchRange: string, rawClose: boolean): Promise<PricePoint[] | null> => {
    const rawCloseParam = rawClose ? '&rawClose=1' : '';
    const cacheKey = `${ticker.toUpperCase()}:${fetchRange}${rawCloseParam}`;
    const cached = priceSeriesCache.get(cacheKey);
    if (cached && cached.length >= 2) {
      return Promise.resolve(cached);
    }
    return fetch(`/api/chart-history?ticker=${encodeURIComponent(ticker)}&range=${encodeURIComponent(fetchRange)}${rawCloseParam}`)
      .then(r => (r.ok ? r.json() : null))
      .then(json => {
        // Strictly reject synthetic fallback curves — accept only verified live/backup market history
        const isVerifiedChartSource =
          json?.source === 'yahoo-finance-live' ||
          json?.source === 'eodhd-live' ||
          json?.source === 'cnbc-backup' ||
          json?.source === 'nasdaq-backup' ||
          json?.source === 'twelvedata-backup';
        if (
          json &&
          isVerifiedChartSource &&
          Array.isArray(json.prices) &&
          Array.isArray(json.timestamps) &&
          json.prices.length >= 2
        ) {
          const pts: PricePoint[] = [];
          for (let i = 0; i < json.prices.length; i++) {
            const p = Number(json.prices[i]);
            const ts = Number(json.timestamps[i]);
            if (Number.isFinite(p) && p > 0 && Number.isFinite(ts) && ts > 0) {
              pts.push({ ts, price: p });
            }
          }
          if (pts.length >= 2) {
            priceSeriesCache.set(cacheKey, pts);
            return pts;
          }
        }
        return null;
      })
      .catch(() => null);
  };

  // Always load 15Y weekly unadjusted closes once per ticker (powers 5Y/10Y/Max curves + Period Averages bar chart)
  useEffect(() => {
    if (!ticker) {
      setWeeklyMaxPrices(null);
      return;
    }
    let active = true;
    fetchPriceSeries('max', true).then(pts => {
      if (active) setWeeklyMaxPrices(pts);
    });
    return () => {
      active = false;
    };
  }, [ticker]);

  // Fetch active timeframe prices (1D/5D intraday, 2Y daily rawClose for 1M–1Y, or reuse cached 15Y weekly rawClose for 5Y–Max)
  useEffect(() => {
    if (!ticker) {
      setPricePoints(null);
      setLoadingPrices(false);
      return;
    }

    if (isWeeklyRange) {
      if (weeklyMaxPrices && weeklyMaxPrices.length >= 2) {
        setPricePoints(weeklyMaxPrices);
        setLoadingPrices(false);
        return;
      }
      let active = true;
      setLoadingPrices(true);
      fetchPriceSeries('max', true)
        .then(pts => {
          if (active) {
            setWeeklyMaxPrices(pts);
            setPricePoints(pts);
          }
        })
        .finally(() => {
          if (active) setLoadingPrices(false);
        });
      return () => {
        active = false;
      };
    }

    const fetchRange = isDailyRange ? '2y' : selectedRange.toLowerCase();
    let active = true;
    setLoadingPrices(true);
    fetchPriceSeries(fetchRange, isDailyRange)
      .then(pts => {
        if (active) setPricePoints(pts);
      })
      .finally(() => {
        if (active) setLoadingPrices(false);
      });

    return () => {
      active = false;
    };
  }, [ticker, selectedRange, isDailyRange, isWeeklyRange, weeklyMaxPrices]);

  // Shared helper: extract dated fundamental snapshots + live TTM anchor for any price array
  const buildFundamentalAnchors = useMemo(() => {
    const primaryTable = ratiosTable || annualRatiosTable;
    const annTable = annualRatiosTable || primaryTable;
    const qtrTable = quarterlyRatiosTable || null;

    const extractSnapshotValues = (tbl: FinancialStatementTable, period: string): Record<string, number | null> => {
      const vals: Record<string, number | null> = {};
      for (const r of tbl.rows || []) {
        if (!r.key) continue;
        const v = r.values?.[period];
        const numVal = typeof v === 'number' && Number.isFinite(v) ? v : null;
        vals[r.key] = numVal;
        if (r.key === 'forward_pe' && vals['pe_forward'] == null && numVal != null) {
          vals['pe_forward'] = numVal;
        }
        if (r.key === 'mcap' && vals['market_cap'] == null && numVal != null) {
          vals['market_cap'] = numVal;
        }
      }
      return vals;
    };

    const getLiveTtmValues = (): { period: string; values: Record<string, number | null> } => {
      const periods = annTable?.periods || [];
      const preferred = periods.includes('TTM') ? 'TTM' : periods[0];
      // Strictly read ONLY the live TTM (or latest) column — NEVER silently backfill a missing
      // TTM metric (e.g. null PEG or negative-earnings P/E) from 1-10 year old fiscal years!
      const base = preferred && annTable ? extractSnapshotValues(annTable, preferred) : {};
      return { period: preferred || 'TTM', values: base };
    };

    const buildDatedSnapshots = (pts: PricePoint[], fallbackPts?: PricePoint[] | null): DatedSnapshot[] => {
      const snaps: DatedSnapshot[] = [];
      const seenTs: number[] = [];
      const addTableSnapshots = (tbl: FinancialStatementTable | null | undefined) => {
        if (!tbl?.periodEndDates) return;
        for (const p of tbl.periods || []) {
          if (p === 'TTM') continue;
          const ts = parsePeriodEndTimestamp(tbl.periodEndDates[p]);
          if (!ts) continue;
          if (seenTs.some(prevTs => Math.abs(prevTs - ts) < 25 * 86400)) continue;
          const anchorPrice =
            findNearestPrice(pts, ts, 21) ??
            (fallbackPts && fallbackPts.length >= 2 ? findNearestPrice(fallbackPts, ts, 21) : null);
          if (!anchorPrice || anchorPrice <= 0) continue;
          seenTs.push(ts);
          snaps.push({
            period: p,
            ts,
            anchorPrice,
            values: extractSnapshotValues(tbl, p),
          });
        }
      };
      addTableSnapshots(qtrTable);
      addTableSnapshots(annTable);
      snaps.sort((a, b) => a.ts - b.ts);
      return snaps;
    };

    return { primaryTable, annTable, qtrTable, getLiveTtmValues, buildDatedSnapshots };
  }, [ratiosTable, annualRatiosTable, quarterlyRatiosTable]);

  const computedSeriesList = useMemo<ComputedSeries[]>(() => {
    const { primaryTable, annTable, getLiveTtmValues, buildDatedSnapshots } = buildFundamentalAnchors;
    if (!primaryTable || !annTable || !Array.isArray(primaryTable.rows) || !Array.isArray(primaryTable.periods)) {
      return [];
    }

    const buildRowMap = (tbl: FinancialStatementTable | null | undefined) => {
      const m = new Map<string, FinancialStatementRow>();
      for (const r of tbl?.rows || []) {
        if (r.key) {
          m.set(r.key, r);
          if (r.key === 'forward_pe' && !m.has('pe_forward')) m.set('pe_forward', r);
          if (r.key === 'mcap' && !m.has('market_cap')) m.set('market_cap', r);
        }
      }
      return m;
    };

    const primaryRowMap = buildRowMap(primaryTable);
    const annRowMap = buildRowMap(annTable);

    // ─── Mode A: Continuous real-price curves for ALL timeframes (1D, 5D, 1M, YTD, 3M, 6M, 1Y, 5Y, 10Y, Max) ───
    if (pricePoints && pricePoints.length >= 2) {
      const lastPoint = pricePoints[pricePoints.length - 1];
      if (!Number.isFinite(lastPoint.price) || lastPoint.price <= 0) return [];

      const liveTtm = getLiveTtmValues();
      const datedSnapshots = isContinuousRange ? buildDatedSnapshots(pricePoints, weeklyMaxPrices) : [];

      const liveSnapshot: DatedSnapshot = {
        period: liveTtm.period,
        ts: lastPoint.ts,
        anchorPrice: lastPoint.price,
        values: liveTtm.values,
      };

      const latestQuarterEndTs =
        datedSnapshots.length > 0 ? datedSnapshots[datedSnapshots.length - 1].ts : 0;
      const earliestSnapshotTs =
        datedSnapshots.length > 0 ? datedSnapshots[0].ts : 0;

      // Slice pricePoints to the requested display window, never extrapolating before earliest real fundamental report
      const rawWindowStartTs = INTRADAY_RANGES.has(selectedRange)
        ? 0
        : getDisplayWindowStartTs(lastPoint.ts, selectedRange);
      const effectiveStartTs = isWeeklyRange && earliestSnapshotTs > 0
        ? Math.max(rawWindowStartTs, earliestSnapshotTs - 30 * 86400)
        : rawWindowStartTs;

      const windowPts = effectiveStartTs > 0
        ? pricePoints.filter(p => p.ts >= effectiveStartTs)
        : pricePoints;
      const sourcePts = windowPts.length >= 2 ? windowPts : pricePoints;

      // Downsample cleanly to ~200 points while strictly preserving start & end points
      const maxPts = isWeeklyRange ? 220 : 160;
      const step = sourcePts.length > maxPts ? Math.ceil(sourcePts.length / maxPts) : 1;
      const sampled: PricePoint[] = [];
      for (let i = 0; i < sourcePts.length; i += step) {
        sampled.push(sourcePts[i]);
      }
      if (sampled[sampled.length - 1] !== sourcePts[sourcePts.length - 1]) {
        sampled.push(sourcePts[sourcePts.length - 1]);
      }

      const out: ComputedSeries[] = [];

      for (const spec of VALUATION_METRICS) {
        if (liveSnapshot.values[spec.key] == null && !datedSnapshots.some(s => s.values[spec.key] != null)) {
          continue;
        }

        const points: SeriesPoint[] = [];
        for (const pt of sampled) {
          const val = evaluateContinuousMetricAtPoint(
            spec,
            pt.ts,
            pt.price,
            datedSnapshots,
            liveSnapshot,
            latestQuarterEndTs,
            fxMultiplier
          );
          if (val === null || !Number.isFinite(val)) continue;
          const lbl = formatPriceTimestamp(pt.ts, selectedRange, locale);
          points.push({ ts: pt.ts, period: lbl.short, fullLabel: lbl.full, value: val });
        }

        if (points.length < 2) continue;
        const nums = points.map(p => p.value);
        const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
        const median = computeMedian(nums);
        const min = Math.min(...nums);
        const max = Math.max(...nums);
        const firstPt = points[0];
        const latestPt = points[points.length - 1];
        const diffVsAvgPct = Math.abs(avg) > 1e-9 ? ((latestPt.value - avg) / Math.abs(avg)) * 100 : null;
        const rangeChangePct =
          Math.abs(firstPt.value) > 1e-9 ? ((latestPt.value - firstPt.value) / Math.abs(firstPt.value)) * 100 : null;
        const dateSpanLabel =
          firstPt.ts && latestPt.ts && !INTRADAY_RANGES.has(selectedRange)
            ? `${new Date(firstPt.ts * 1000).toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' })} → ${new Date(latestPt.ts * 1000).toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' })}`
            : null;

        out.push({
          spec,
          points,
          latest: latestPt.value,
          latestPeriod: liveTtm.period,
          avg,
          median,
          min,
          max,
          diffVsAvgPct,
          rangeChangePct,
          dateSpanLabel,
        });
      }

      return out;
    }

    // ─── Mode B: Discrete fundamental periods fallback (when live price history is unavailable) ───
    const rawPeriods = [...primaryTable.periods];
    const hasTtm = rawPeriods.includes('TTM');
    const nonTtm = rawPeriods.filter(p => p !== 'TTM');
    // Deduplicate latest FY if TTM has the exact same period-end date (avoid double-counting in Avg/Median)
    const dedupNonTtm =
      hasTtm &&
      nonTtm.length > 0 &&
      primaryTable.periodEndDates?.['TTM'] &&
      primaryTable.periodEndDates?.[nonTtm[0]] === primaryTable.periodEndDates?.['TTM']
        ? nonTtm.slice(1)
        : nonTtm;
    const allChronoNonTtm = [...dedupNonTtm].reverse();

    const sliceCount =
      selectedRange === '3Y'
        ? (isQuarterly ? 12 : 3)
        : selectedRange === '5Y'
          ? (isQuarterly ? 20 : 5)
          : selectedRange === '10Y'
            ? (isQuarterly ? 40 : 10)
            : Infinity;
    const slicedNonTtm = Number.isFinite(sliceCount)
      ? allChronoNonTtm.slice(-sliceCount)
      : allChronoNonTtm;
    const chronoPeriods = hasTtm ? [...slicedNonTtm, 'TTM'] : slicedNonTtm;

    const out: ComputedSeries[] = [];

    for (const spec of VALUATION_METRICS) {
      const row = primaryRowMap.get(spec.key) || annRowMap.get(spec.key);
      if (!row) continue;

      const points: SeriesPoint[] = [];
      for (const p of chronoPeriods) {
        const raw = row.values?.[p];
        if (typeof raw !== 'number' || !Number.isFinite(raw)) continue;
        if (spec.kind === 'multiple' && raw <= 0) continue;
        const val = spec.kind === 'currency' ? raw * fxMultiplier : raw;
        points.push({ period: p, fullLabel: p, value: val });
      }

      if (points.length < 2) continue;

      const nums = points.map(pt => pt.value);
      const sum = nums.reduce((acc, v) => acc + v, 0);
      const avg = sum / nums.length;
      const median = computeMedian(nums);
      const min = Math.min(...nums);
      const max = Math.max(...nums);
      const firstPt = points[0];
      const latestPt = points[points.length - 1];
      const diffVsAvgPct = Math.abs(avg) > 1e-9 ? ((latestPt.value - avg) / Math.abs(avg)) * 100 : null;
      const rangeChangePct =
        Math.abs(firstPt.value) > 1e-9 ? ((latestPt.value - firstPt.value) / Math.abs(firstPt.value)) * 100 : null;

      out.push({
        spec,
        points,
        latest: latestPt.value,
        latestPeriod: latestPt.period,
        avg,
        median,
        min,
        max,
        diffVsAvgPct,
        rangeChangePct,
        dateSpanLabel: null,
      });
    }

    return out;
  }, [
    buildFundamentalAnchors,
    fxMultiplier,
    selectedRange,
    isContinuousRange,
    isWeeklyRange,
    pricePoints,
    weeklyMaxPrices,
    isQuarterly,
    locale,
  ]);

  const activeSeries = useMemo(() => {
    return (
      computedSeriesList.find(s => s.spec.key === selectedKey) ||
      computedSeriesList[0] ||
      null
    );
  }, [computedSeriesList, selectedKey]);

  // Continuous multi-horizon Period Averages Bar Chart (Today / 1Y / 3Y / 5Y / 10Y) — strictly mathematically verified!
  const periodAverages = useMemo<PeriodAvgBar[]>(() => {
    if (!activeSeries || !weeklyMaxPrices || weeklyMaxPrices.length < 10) return [];
    const { getLiveTtmValues, buildDatedSnapshots } = buildFundamentalAnchors;
    const lastPt = weeklyMaxPrices[weeklyMaxPrices.length - 1];
    if (!Number.isFinite(lastPt.price) || lastPt.price <= 0) return [];

    const liveTtm = getLiveTtmValues();
    const datedSnapshots = buildDatedSnapshots(weeklyMaxPrices);
    const liveSnapshot: DatedSnapshot = {
      period: liveTtm.period,
      ts: lastPt.ts,
      anchorPrice: lastPt.price,
      values: liveTtm.values,
    };
    const latestQuarterEndTs =
      datedSnapshots.length > 0 ? datedSnapshots[datedSnapshots.length - 1].ts : 0;

    // Evaluate full continuous weekly history for activeSeries.spec
    const evaluated: Array<{ ts: number; val: number }> = [];
    for (const pt of weeklyMaxPrices) {
      const val = evaluateContinuousMetricAtPoint(
        activeSeries.spec,
        pt.ts,
        pt.price,
        datedSnapshots,
        liveSnapshot,
        latestQuarterEndTs,
        fxMultiplier
      );
      if (val !== null && Number.isFinite(val)) {
        evaluated.push({ ts: pt.ts, val });
      }
    }
    if (evaluated.length < 4) return [];

    const currentVal = activeSeries.latest;
    const latestTs = evaluated[evaluated.length - 1].ts;
    const earliestTs = evaluated[0].ts;
    const availableYears = (latestTs - earliestTs) / (365.25 * 86400);

    const bars: PeriodAvgBar[] = [
      {
        horizon: 'Today',
        label: tx('Днес', 'Today'),
        value: currentVal,
        isCurrent: true,
        diffVsCurrentPct: 0,
      },
    ];

    const horizons: Array<{ key: string; label: string; years: number }> = [
      { key: '1Y', label: tx('1Y ср.', '1Y Avg'), years: 1 },
      { key: '3Y', label: tx('3Y ср.', '3Y Avg'), years: 3 },
      { key: '5Y', label: tx('5Y ср.', '5Y Avg'), years: 5 },
      { key: '10Y', label: tx('10Y ср.', '10Y Avg'), years: 10 },
    ];

    for (const h of horizons) {
      // Only show a horizon if we have at least 75% of that real history (never fabricate a 10Y avg from 3Y of data!)
      if (availableYears < h.years * 0.75) continue;
      const cutoffTs = latestTs - Math.round(h.years * 365.25 * 86400);
      const slice = evaluated.filter(e => e.ts >= cutoffTs);
      if (slice.length < 4) continue;
      const mean = slice.reduce((acc, e) => acc + e.val, 0) / slice.length;
      const diffPct = Math.abs(mean) > 1e-9 ? ((currentVal - mean) / Math.abs(mean)) * 100 : null;
      bars.push({
        horizon: h.key,
        label: h.label,
        value: mean,
        isCurrent: false,
        diffVsCurrentPct: diffPct,
      });
    }

    return bars.length >= 2 ? bars : [];
  }, [activeSeries, weeklyMaxPrices, buildFundamentalAnchors, fxMultiplier, tx]);

  const orderedComputedSeries = useMemo(() => {
    const orderIdx = new Map<string, number>();
    layout.cardOrder.forEach((k, i) => orderIdx.set(k, i));
    return [...computedSeriesList].sort((a, b) => {
      const ia = orderIdx.get(a.spec.key) ?? 999;
      const ib = orderIdx.get(b.spec.key) ?? 999;
      return ia - ib;
    });
  }, [computedSeriesList, layout.cardOrder]);

  const hiddenCardSet = useMemo(() => new Set(layout.hiddenCards), [layout.hiddenCards]);
  const wideCardSet = useMemo(() => new Set(layout.wideCards), [layout.wideCards]);
  const hiddenSectionSet = useMemo(() => new Set(layout.hiddenSections), [layout.hiddenSections]);

  const visibleGridSeries = useMemo(() => {
    const filtered = groupFilter === 'all'
      ? orderedComputedSeries
      : orderedComputedSeries.filter(s => s.spec.group === groupFilter);
    return filtered.filter(s => !hiddenCardSet.has(s.spec.key));
  }, [orderedComputedSeries, groupFilter, hiddenCardSet]);

  const summaryHighlights = useMemo(() => {
    return layout.snapshotOrder
      .map(k => computedSeriesList.find(s => s.spec.key === k))
      .filter((s): s is ComputedSeries => Boolean(s));
  }, [computedSeriesList, layout.snapshotOrder]);

  const showDots = (activeSeries?.points.length ?? 0) <= 24;

  const gridColsClass =
    layout.gridCols === 1
      ? 'grid-cols-1'
      : layout.gridCols === 3
        ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
        : 'grid-cols-1 md:grid-cols-2';

  if (!activeSeries) {
    return (
      <div className="rounded-xl border border-border/80 bg-card p-10 text-center space-y-2">
        {loadingPrices ? (
          <div className="inline-flex items-center gap-2 text-xs font-bold text-ink-muted">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
            <span>{tx(`Зареждане на данни за ${selectedRange}...`, `Loading ${selectedRange} data...`)}</span>
          </div>
        ) : (
          <>
            <div className="text-sm font-bold text-ink">{tx('Няма достатъчно исторически данни за Valuation Charts', 'Insufficient historical data for Valuation Charts')}</div>
            <p className="text-xs text-ink-muted">
              {tx(`За ${companyName} (${ticker}) в момента няма достатъчно исторически периоди за построяване на оценъчни графики.`, `Not enough historical periods are currently available for ${companyName} (${ticker}).`)}
            </p>
          </>
        )}
      </div>
    );
  }

  const visibleCardCount = orderedComputedSeries.filter(s => !hiddenCardSet.has(s.spec.key)).length;
  const visibleOrderedSections = layout.sectionOrder.filter(secId => !hiddenSectionSet.has(secId));

  const renderSectionChrome = (secId: ValuationSectionId, title: string, idx: number, total: number) => {
    if (!isCustomizeMode) return null;
    return (
      <div
        onPointerDown={e => beginPointerDrag(e, 'section', secId, title, '#6366f1')}
        className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-t-xl bg-indigo-500/10 border-b border-indigo-500/25 text-[11px] font-bold text-indigo-300 cursor-grab active:cursor-grabbing select-none"
      >
        <div data-drag-handle="true" className="flex items-center gap-1.5 touch-none">
          <GripVertical className="w-3.5 h-3.5 text-indigo-400" />
          <span>{title}</span>
          <span className="text-[10px] font-normal text-indigo-300/70 hidden sm:inline">{tx('• влачи за разместване', '• drag to reorder')}</span>
        </div>
        <div className="flex items-center gap-1" data-no-drag="true">
          {secId === 'hero' && (
            <button
              type="button"
              data-no-drag="true"
              onClick={cycleHeroHeight}
              className="px-2 py-0.5 rounded-md border border-indigo-500/35 bg-bg/70 hover:bg-indigo-500/20 text-[10px] font-mono text-indigo-300 cursor-pointer"
              title={tx('Промени височината на главната графика', 'Change main chart height')}
            >
              {tx('Височина:', 'Height:')} {layout.heroHeight === 260 ? 'S' : layout.heroHeight === 440 ? 'L' : 'M'}
            </button>
          )}
          <button
            type="button"
            data-no-drag="true"
            disabled={idx === 0}
            onClick={() => moveSectionBy(secId, -1)}
            className="p-1 rounded-md border border-indigo-500/30 bg-bg/70 hover:bg-indigo-500/20 disabled:opacity-35 cursor-pointer"
            title={tx('Премести нагоре', 'Move up')}
          >
            <ArrowUp className="w-3 h-3" />
          </button>
          <button
            type="button"
            data-no-drag="true"
            disabled={idx === total - 1}
            onClick={() => moveSectionBy(secId, 1)}
            className="p-1 rounded-md border border-indigo-500/30 bg-bg/70 hover:bg-indigo-500/20 disabled:opacity-35 cursor-pointer"
            title={tx('Премести надолу', 'Move down')}
          >
            <ArrowDown className="w-3 h-3" />
          </button>
          <button
            type="button"
            data-no-drag="true"
            onClick={() => toggleSectionVisibility(secId)}
            className="p-1 rounded-md border border-indigo-500/30 bg-bg/70 hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
            title={tx('Скрий секцията', 'Hide section')}
          >
            <EyeOff className="w-3 h-3" />
          </button>
        </div>
      </div>
    );
  };

  const renderSectionContent = (secId: ValuationSectionId) => {
    if (secId === 'snapshot') {
      if (summaryHighlights.length === 0) return null;
      const snapshotSet = new Set(layout.snapshotOrder);
      const addableSnapshotSeries = orderedComputedSeries.filter(s => !snapshotSet.has(s.spec.key));
      const showAddSlot = addableSnapshotSeries.length > 0 && layout.snapshotOrder.length < 8;
      const totalSlots = summaryHighlights.length + (showAddSlot && (isCustomizeMode || layout.snapshotOrder.length < 6) ? 1 : 0);
      const snapColsClass =
        totalSlots <= 2
          ? 'grid-cols-2'
          : totalSlots === 3
            ? 'grid-cols-2 sm:grid-cols-3'
            : totalSlots === 4
              ? 'grid-cols-2 sm:grid-cols-4'
              : totalSlots === 5
                ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
                : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6';

      return (
        <div className={`grid ${snapColsClass} gap-2.5 ${isCustomizeMode ? 'p-2.5 rounded-b-xl border border-t-0 border-border/70 bg-bg/30' : ''}`}>
          {summaryHighlights.map((item, snapIdx) => {
            const isSelected = activeSeries.spec.key === item.spec.key;
            const isSnapDragging = activeDrag?.group === 'snapshot' && activeDrag.key === item.spec.key;
            return (
              <div
                key={item.spec.key}
                role="button"
                tabIndex={0}
                data-dnd-group="snapshot"
                data-dnd-key={item.spec.key}
                onPointerDown={e => beginPointerDrag(e, 'snapshot', item.spec.key, item.spec.label, item.spec.color)}
                onClick={() => {
                  if (suppressClickRef.current) return;
                  setSelectedKey(item.spec.key);
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedKey(item.spec.key);
                  }
                }}
                className={`group relative text-left p-3 rounded-xl border transition-all cursor-grab active:cursor-grabbing select-none ${
                  isSnapDragging
                    ? 'opacity-40 scale-[0.97] border-dashed border-indigo-400 bg-indigo-500/15 ring-2 ring-indigo-500/50'
                    : isSelected
                      ? 'bg-indigo-500/10 border-indigo-500/60 ring-1 ring-indigo-500/30'
                      : 'bg-card border-border/80 hover:border-border hover:bg-card-hover/50'
                }`}
                title={tx('Кликни за графика · Влачи за разместване', 'Click for chart · Drag to reorder')}
              >
                <div className="flex items-center justify-between gap-1">
                  <span data-drag-handle="true" className="flex items-center gap-1 min-w-0 touch-none">
                    <GripVertical className="w-3 h-3 text-ink-faint/70 group-hover:text-indigo-400 shrink-0 cursor-grab transition-colors" />
                    <span className="text-[11px] font-bold text-ink-muted truncate">{item.spec.label}</span>
                  </span>
                  <div className="flex items-center gap-1 shrink-0" data-no-drag="true">
                    {isCustomizeMode && (
                      <>
                        <button
                          type="button"
                          disabled={snapIdx === 0}
                          onClick={e => {
                            e.stopPropagation();
                            moveSnapshotBy(item.spec.key, -1);
                          }}
                          className="p-0.5 rounded bg-bg/80 border border-border/70 text-ink-muted hover:text-indigo-400 disabled:opacity-30 cursor-pointer"
                          title={tx('Премести наляво', 'Move left')}
                        >
                          <ChevronLeft className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          disabled={snapIdx === summaryHighlights.length - 1}
                          onClick={e => {
                            e.stopPropagation();
                            moveSnapshotBy(item.spec.key, 1);
                          }}
                          className="p-0.5 rounded bg-bg/80 border border-border/70 text-ink-muted hover:text-indigo-400 disabled:opacity-30 cursor-pointer"
                          title={tx('Премести надясно', 'Move right')}
                        >
                          <ChevronRight className="w-2.5 h-2.5" />
                        </button>
                      </>
                    )}
                    {summaryHighlights.length > 1 && (
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          toggleSnapshotMetric(item.spec.key);
                        }}
                        className={`p-0.5 rounded text-ink-faint hover:text-rose-400 hover:bg-rose-500/15 transition-opacity cursor-pointer ${
                          isCustomizeMode ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                        }`}
                        title={tx('Премахни от горната лента', 'Remove from top bar')}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: item.spec.color }}
                    />
                  </div>
                </div>
                <div className="mt-1 text-base font-black font-mono text-ink">
                  {formatMetricValue(item.latest, item.spec.kind, currencySymbol)}
                </div>
                <div className="mt-1 flex items-center justify-between gap-1 text-[10px] font-mono text-ink-faint">
                  <span>{tx('Ср:', 'Avg:')} {formatMetricValue(item.avg, item.spec.kind, currencySymbol)}</span>
                  {item.diffVsAvgPct !== null && (
                    <span
                      className={
                        Math.abs(item.diffVsAvgPct) < 3
                          ? 'text-ink-faint'
                          : (item.spec.lowerIsCheaper ? item.diffVsAvgPct < 0 : item.diffVsAvgPct > 0)
                            ? 'text-emerald-400 font-bold'
                            : 'text-rose-400 font-bold'
                      }
                    >
                      {item.diffVsAvgPct >= 0 ? '+' : ''}{item.diffVsAvgPct.toFixed(0)}%
                    </span>
                  )}
                </div>
              </div>
            );
          })}

          {showAddSlot && (isCustomizeMode || layout.snapshotOrder.length < 6) && (
            <div ref={addSnapshotRef} className="relative">
              <button
                type="button"
                onClick={() => setIsAddSnapshotOpen(prev => !prev)}
                className="w-full h-full min-h-[82px] p-3 rounded-xl border border-dashed border-indigo-500/45 bg-indigo-500/5 hover:bg-indigo-500/10 hover:border-indigo-400 text-indigo-400 flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer"
                title={tx('Добави нов показател в горната лента', 'Add a metric card to the top bar')}
              >
                <Plus className="w-4 h-4" />
                <span className="text-[11px] font-bold">{tx('Добави карта', 'Add Card')}</span>
              </button>

              {isAddSnapshotOpen && (
                <div className="absolute right-0 top-full mt-1.5 z-50 w-64 rounded-xl border border-border bg-card shadow-2xl p-2.5 space-y-1.5">
                  <div className="text-[10.5px] font-black uppercase tracking-wider text-ink-muted px-1">
                    {tx('Избери показател', 'Choose metric')} ({layout.snapshotOrder.length}/8)
                  </div>
                  <div className="max-h-56 overflow-y-auto space-y-1">
                    {addableSnapshotSeries.map(s => (
                      <button
                        key={s.spec.key}
                        type="button"
                        onClick={() => {
                          toggleSnapshotMetric(s.spec.key);
                          if (layout.snapshotOrder.length + 1 >= 8) setIsAddSnapshotOpen(false);
                        }}
                        className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-border/60 bg-bg hover:border-indigo-500/50 hover:bg-card-hover text-xs font-bold text-ink transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-1.5 truncate">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: s.spec.color }} />
                          <span className="truncate">{s.spec.label}</span>
                        </span>
                        <span className="font-mono text-[11px] text-ink-muted shrink-0">
                          {formatMetricValue(s.latest, s.spec.kind, currencySymbol)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      );
    }

    if (secId === 'hero') {
      return (
        <div className={`rounded-xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs space-y-4 ${isCustomizeMode ? 'rounded-t-none border-t-0' : ''}`}>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-border/60">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center flex-wrap gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: activeSeries.spec.color }}
                />
                <h4 className="text-sm sm:text-base font-black text-ink tracking-tight">
                  <MetricTooltipLabel
                    label={`${ticker} — ${activeSeries.spec.label}`}
                    tooltip={lookupStatisticTooltip(activeSeries.spec.tooltipKey)}
                  />
                </h4>
                {loadingPrices && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400 shrink-0" />
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono">
                <span className="text-ink-muted inline-flex items-center gap-1.5">
                  {tx('Текущо', 'Current')} ({activeSeries.latestPeriod}):{' '}
                  <strong className="text-ink font-black">
                    {formatMetricValue(activeSeries.latest, activeSeries.spec.kind, currencySymbol)}
                  </strong>
                  {activeSeries.rangeChangePct !== null && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10.5px] font-black border ${
                        activeSeries.spec.lowerIsCheaper
                          ? activeSeries.rangeChangePct <= 0
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                            : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                          : activeSeries.rangeChangePct >= 0
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                            : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                      }`}
                    >
                      {activeSeries.rangeChangePct >= 0 ? '+' : ''}
                      {activeSeries.rangeChangePct.toFixed(1)}% · {selectedRange}
                    </span>
                  )}
                </span>
                <span className="text-ink-muted">
                  {tx('Средно:', 'Avg:')}{' '}
                  <strong className="text-amber-400">
                    {formatMetricValue(activeSeries.avg, activeSeries.spec.kind, currencySymbol)}
                  </strong>
                </span>
                <span className="text-ink-muted">
                  {tx('Медиана:', 'Median:')}{' '}
                  <strong className="text-ink">
                    {formatMetricValue(activeSeries.median, activeSeries.spec.kind, currencySymbol)}
                  </strong>
                </span>
                <span className="text-ink-muted">
                  Min:{' '}
                  <strong style={{ color: activeSeries.spec.lowerIsCheaper === false ? '#f43f5e' : '#10b981' }}>
                    {formatMetricValue(activeSeries.min, activeSeries.spec.kind, currencySymbol)}
                  </strong>
                  {' · '}Max:{' '}
                  <strong style={{ color: activeSeries.spec.lowerIsCheaper === false ? '#10b981' : '#f43f5e' }}>
                    {formatMetricValue(activeSeries.max, activeSeries.spec.kind, currencySymbol)}
                  </strong>
                </span>
                {activeSeries.dateSpanLabel && (
                  <span className="text-[10.5px] text-ink-faint hidden xl:inline">
                    ({activeSeries.dateSpanLabel})
                  </span>
                )}
              </div>
            </div>

            {/* Timeframe Selector (1D, 5D, 1M, YTD, 3M, 6M, 1Y, 5Y, 10Y, Max) + Area/Bar Toggle */}
            <div className="flex flex-wrap items-center gap-2 shrink-0 self-start lg:self-center">
              <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-bg border border-border/80 text-[11px] font-mono font-bold overflow-x-auto max-w-full no-scrollbar">
                {VALUATION_RANGES.map(r => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => handleSelectRange(r)}
                    className={`px-2 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      selectedRange === r
                        ? 'bg-indigo-600 text-white shadow-2xs'
                        : 'text-ink-muted hover:text-ink hover:bg-card-hover'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-bg border border-border/80 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => handleSelectChartMode('area')}
                  className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    chartMode === 'area'
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>{tx('Линия', 'Line')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectChartMode('bar')}
                  className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    chartMode === 'bar'
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>{tx('Стълбове', 'Bars')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Metric Switcher Pills (Directly Draggable & Persisted Order) */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {orderedComputedSeries.map((s, pillIdx) => {
              const active = s.spec.key === activeSeries.spec.key;
              const isPillDragging = activeDrag?.group === 'pill' && activeDrag.key === s.spec.key;
              return (
                <div
                  key={s.spec.key}
                  data-dnd-group="pill"
                  data-dnd-key={s.spec.key}
                  onPointerDown={e => beginPointerDrag(e, 'pill', s.spec.key, s.spec.label, s.spec.color, true)}
                  className={`inline-flex items-center rounded-lg border transition-all shrink-0 select-none ${
                    isPillDragging
                      ? 'opacity-40 scale-95 border-dashed border-indigo-400 bg-indigo-500/15 ring-2 ring-indigo-500/50'
                      : active
                        ? 'bg-indigo-600 text-white border-indigo-500 shadow-2xs'
                        : 'bg-bg text-ink-muted hover:text-ink border-border/70 hover:bg-card-hover'
                  }`}
                  title={tx('Кликни за избор · Влачи за преместване', 'Click to select · Drag to reorder')}
                >
                  {isCustomizeMode && pillIdx > 0 && (
                    <button
                      type="button"
                      data-no-drag="true"
                      onClick={e => {
                        e.stopPropagation();
                        moveCardBy(s.spec.key, -1);
                      }}
                      className={`pl-1 pr-0.5 py-1 cursor-pointer ${active ? 'text-white/80 hover:text-white' : 'text-ink-faint hover:text-indigo-400'}`}
                      title={tx('Премести наляво', 'Move left')}
                    >
                      <ChevronLeft className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    data-drag-handle="true"
                    onClick={() => {
                      if (suppressClickRef.current) return;
                      setSelectedKey(s.spec.key);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold whitespace-nowrap cursor-grab active:cursor-grabbing touch-none"
                  >
                    <GripVertical className={`w-3 h-3 shrink-0 ${active ? 'text-white/70' : 'text-ink-faint/70'}`} />
                    <span>{s.spec.label}</span>
                  </button>
                  {isCustomizeMode && pillIdx < orderedComputedSeries.length - 1 && (
                    <button
                      data-no-drag="true"
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        moveCardBy(s.spec.key, 1);
                      }}
                      className={`pr-1 pl-0.5 py-1 cursor-pointer ${active ? 'text-white/80 hover:text-white' : 'text-ink-faint hover:text-indigo-400'}`}
                      title={tx('Премести надясно', 'Move right')}
                    >
                      <ChevronRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Large Interactive Chart */}
          <div className="w-full" style={{ height: `${layout.heroHeight}px` }}>
            <ResponsiveContainer width="100%" height="100%">
              {chartMode === 'area' ? (
                <AreaChart data={activeSeries.points} margin={{ top: 16, right: 20, left: 4, bottom: 8 }}>
                  <defs>
                    <linearGradient id={`valHeroGrad-${activeSeries.spec.key}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={activeSeries.spec.color} stopOpacity={0.34} />
                      <stop offset="95%" stopColor={activeSeries.spec.color} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-border/40" vertical={false} />
                  <XAxis
                    dataKey="period"
                    tick={{ fontSize: 11, fill: 'currentColor' }}
                    className="text-ink-muted"
                    axisLine={false}
                    tickLine={false}
                    minTickGap={28}
                  />
                  <YAxis
                    tickFormatter={v => formatAxisTick(Number(v), activeSeries.spec.kind, currencySymbol)}
                    tick={{ fontSize: 11, fill: 'currentColor' }}
                    className="text-ink-muted"
                    axisLine={false}
                    tickLine={false}
                    width={62}
                    domain={[
                      () => {
                        const pad = Math.max((activeSeries.max - activeSeries.min) * 0.1, Math.abs(activeSeries.min) * 0.03);
                        const lo = activeSeries.min - pad;
                        return activeSeries.min >= 0 ? Math.max(0, lo) : lo;
                      },
                      () => {
                        const pad = Math.max((activeSeries.max - activeSeries.min) * 0.12, Math.abs(activeSeries.max) * 0.03);
                        return activeSeries.max + pad;
                      },
                    ]}
                  />
                  <Tooltip
                    cursor={{ stroke: activeSeries.spec.color, strokeDasharray: '4 4', strokeOpacity: 0.6 }}
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const pt = payload[0].payload as SeriesPoint;
                      const v = Number(payload[0].value);
                      const diff = Math.abs(activeSeries.avg) > 1e-9 ? ((v - activeSeries.avg) / Math.abs(activeSeries.avg)) * 100 : null;
                      return (
                        <div className="rounded-xl border border-indigo-500/40 bg-stone-950/95 px-3 py-2 shadow-2xl text-xs">
                          <div className="font-mono text-[10.5px] text-stone-400 font-bold">{pt.fullLabel}</div>
                          <div className="mt-0.5 font-mono text-sm font-black text-white">
                            {formatMetricValue(v, activeSeries.spec.kind, currencySymbol)}
                          </div>
                          {diff !== null && (
                            <div className="mt-1 text-[10.5px] font-mono text-stone-300">
                              {tx('Спрямо средното', 'vs. Average')} ({formatMetricValue(activeSeries.avg, activeSeries.spec.kind, currencySymbol)}):{' '}
                              <span className={diff >= 0 ? 'text-amber-400 font-bold' : 'text-emerald-400 font-bold'}>
                                {diff >= 0 ? '+' : ''}{diff.toFixed(1)}%
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    }}
                  />
                  <ReferenceLine
                    y={activeSeries.max}
                    stroke={activeSeries.spec.lowerIsCheaper === false ? '#10b981' : '#f43f5e'}
                    strokeDasharray="5 5"
                    strokeWidth={1.3}
                    strokeOpacity={0.85}
                    ifOverflow="extendDomain"
                    label={{
                      value: `Max: ${formatMetricValue(activeSeries.max, activeSeries.spec.kind, currencySymbol)}`,
                      position: 'insideTopLeft',
                      fill: activeSeries.spec.lowerIsCheaper === false ? '#10b981' : '#f43f5e',
                      fontSize: 10.5,
                      fontWeight: 700,
                    }}
                  />
                  <ReferenceLine
                    y={activeSeries.avg}
                    stroke="#f59e0b"
                    strokeDasharray="5 5"
                    strokeWidth={1.5}
                    ifOverflow="extendDomain"
                    label={{
                      value: `${tx('Средно:', 'Avg:')} ${formatMetricValue(activeSeries.avg, activeSeries.spec.kind, currencySymbol)}`,
                      position: 'insideTopRight',
                      fill: '#f59e0b',
                      fontSize: 11,
                      fontWeight: 700,
                    }}
                  />
                  <ReferenceLine
                    y={activeSeries.min}
                    stroke={activeSeries.spec.lowerIsCheaper === false ? '#f43f5e' : '#10b981'}
                    strokeDasharray="5 5"
                    strokeWidth={1.3}
                    strokeOpacity={0.85}
                    ifOverflow="extendDomain"
                    label={{
                      value: `Min: ${formatMetricValue(activeSeries.min, activeSeries.spec.kind, currencySymbol)}`,
                      position: 'insideBottomLeft',
                      fill: activeSeries.spec.lowerIsCheaper === false ? '#f43f5e' : '#10b981',
                      fontSize: 10.5,
                      fontWeight: 700,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="value"
                    stroke={activeSeries.spec.color}
                    strokeWidth={2.5}
                    fill={`url(#valHeroGrad-${activeSeries.spec.key})`}
                    dot={showDots ? { r: 3.5, fill: activeSeries.spec.color, strokeWidth: 0 } : false}
                    activeDot={{ r: 5.5, stroke: '#fff', strokeWidth: 2 }}
                  />
                </AreaChart>
              ) : (
                <BarChart data={activeSeries.points} margin={{ top: 16, right: 20, left: 4, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-border/40" vertical={false} />
                  <XAxis
                    dataKey="period"
                    tick={{ fontSize: 11, fill: 'currentColor' }}
                    className="text-ink-muted"
                    axisLine={false}
                    tickLine={false}
                    minTickGap={28}
                  />
                  <YAxis
                    tickFormatter={v => formatAxisTick(Number(v), activeSeries.spec.kind, currencySymbol)}
                    tick={{ fontSize: 11, fill: 'currentColor' }}
                    className="text-ink-muted"
                    axisLine={false}
                    tickLine={false}
                    width={62}
                    domain={[
                      () => {
                        const pad = Math.max((activeSeries.max - activeSeries.min) * 0.1, Math.abs(activeSeries.min) * 0.03);
                        const lo = activeSeries.min - pad;
                        return activeSeries.min >= 0 ? Math.max(0, lo) : lo;
                      },
                      () => {
                        const pad = Math.max((activeSeries.max - activeSeries.min) * 0.12, Math.abs(activeSeries.max) * 0.03);
                        return activeSeries.max + pad;
                      },
                    ]}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(99, 102, 241, 0.08)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const pt = payload[0].payload as SeriesPoint;
                      const v = Number(payload[0].value);
                      return (
                        <div className="rounded-xl border border-indigo-500/40 bg-stone-950/95 px-3 py-2 shadow-2xl text-xs">
                          <div className="font-mono text-[10.5px] text-stone-400 font-bold">{pt.fullLabel}</div>
                          <div className="mt-0.5 font-mono text-sm font-black text-white">
                            {formatMetricValue(v, activeSeries.spec.kind, currencySymbol)}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <ReferenceLine
                    y={activeSeries.max}
                    stroke={activeSeries.spec.lowerIsCheaper === false ? '#10b981' : '#f43f5e'}
                    strokeDasharray="5 5"
                    strokeWidth={1.3}
                    strokeOpacity={0.85}
                    ifOverflow="extendDomain"
                    label={{
                      value: `Max: ${formatMetricValue(activeSeries.max, activeSeries.spec.kind, currencySymbol)}`,
                      position: 'insideTopLeft',
                      fill: activeSeries.spec.lowerIsCheaper === false ? '#10b981' : '#f43f5e',
                      fontSize: 10.5,
                      fontWeight: 700,
                    }}
                  />
                  <ReferenceLine
                    y={activeSeries.avg}
                    stroke="#f59e0b"
                    strokeDasharray="5 5"
                    strokeWidth={1.5}
                    ifOverflow="extendDomain"
                    label={{
                      value: `${tx('Средно:', 'Avg:')} ${formatMetricValue(activeSeries.avg, activeSeries.spec.kind, currencySymbol)}`,
                      position: 'insideTopRight',
                      fill: '#f59e0b',
                      fontSize: 11,
                      fontWeight: 700,
                    }}
                  />
                  <ReferenceLine
                    y={activeSeries.min}
                    stroke={activeSeries.spec.lowerIsCheaper === false ? '#f43f5e' : '#10b981'}
                    strokeDasharray="5 5"
                    strokeWidth={1.3}
                    strokeOpacity={0.85}
                    ifOverflow="extendDomain"
                    label={{
                      value: `Min: ${formatMetricValue(activeSeries.min, activeSeries.spec.kind, currencySymbol)}`,
                      position: 'insideBottomLeft',
                      fill: activeSeries.spec.lowerIsCheaper === false ? '#f43f5e' : '#10b981',
                      fontSize: 10.5,
                      fontWeight: 700,
                    }}
                  />
                  <Bar dataKey="value" fill={activeSeries.spec.color} radius={[4, 4, 0, 0]} maxBarSize={44} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>
      );
    }

    if (secId === 'averages') {
      if (periodAverages.length < 2) return null;
      return (
        <div className={`rounded-xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs space-y-3 ${isCustomizeMode ? 'rounded-t-none border-t-0' : ''}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/60">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-indigo-400" />
              <h4 className="text-xs sm:text-sm font-black text-ink tracking-tight">
                {ticker} — {tx(`Средни стойности на ${activeSeries.spec.label} по периоди`, `${activeSeries.spec.label} Period Averages`)}
              </h4>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px]">
              {periodAverages
                .filter(b => !b.isCurrent && b.diffVsCurrentPct !== null)
                .map(b => {
                  const pct = b.diffVsCurrentPct as number;
                  const isCheaper = activeSeries.spec.lowerIsCheaper ? pct < 0 : pct > 0;
                  return (
                    <span
                      key={b.horizon}
                      className={`px-2 py-0.5 rounded-md border font-bold ${
                        Math.abs(pct) < 3
                          ? 'bg-bg text-ink-muted border-border/70'
                          : isCheaper
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                            : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                      }`}
                    >
                      vs {b.horizon}: {pct >= 0 ? '+' : ''}{pct.toFixed(1)}%
                    </span>
                  );
                })}
            </div>
          </div>

          <div className="h-[210px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={periodAverages} margin={{ top: 24, right: 16, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-border/35" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: 'currentColor', fontWeight: 700 }}
                  className="text-ink-muted"
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={v => formatAxisTick(Number(v), activeSeries.spec.kind, currencySymbol)}
                  tick={{ fontSize: 10.5, fill: 'currentColor' }}
                  className="text-ink-faint"
                  axisLine={false}
                  tickLine={false}
                  width={58}
                  domain={[0, 'auto']}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(99, 102, 241, 0.08)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const bar = payload[0].payload as PeriodAvgBar;
                    return (
                      <div className="rounded-xl border border-indigo-500/40 bg-stone-950/95 px-3 py-2 shadow-2xl text-xs font-mono">
                        <div className="text-stone-400 font-bold">{bar.label}</div>
                        <div className="mt-0.5 text-sm font-black text-white">
                          {formatMetricValue(bar.value, activeSeries.spec.kind, currencySymbol)}
                        </div>
                        {!bar.isCurrent && bar.diffVsCurrentPct !== null && (
                          <div className="mt-1 text-[10.5px] text-stone-300">
                            {tx(`Днес спрямо ${bar.horizon}:`, `Today vs ${bar.horizon}:`)}{' '}
                            <span className={bar.diffVsCurrentPct >= 0 ? 'text-amber-400 font-bold' : 'text-emerald-400 font-bold'}>
                              {bar.diffVsCurrentPct >= 0 ? '+' : ''}{bar.diffVsCurrentPct.toFixed(1)}%
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  }}
                />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={64}>
                  {periodAverages.map(entry => (
                    <Cell
                      key={entry.horizon}
                      fill={entry.isCurrent ? activeSeries.spec.color : `${activeSeries.spec.color}99`}
                    />
                  ))}
                  <LabelList
                    dataKey="value"
                    position="top"
                    formatter={(v: unknown) => formatMetricValue(Number(v), activeSeries.spec.kind, currencySymbol)}
                    style={{ fontSize: 11, fontWeight: 800, fill: 'currentColor' }}
                    className="text-ink"
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      );
    }

    // Section 4: Customizable Valuation Multiples Grid
    return (
      <div className={`space-y-3 ${isCustomizeMode ? 'p-3 rounded-b-xl border border-t-0 border-border/70 bg-bg/30' : ''}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-indigo-400" />
            <h4 className="text-xs font-black uppercase tracking-wider text-ink">
              {tx('Всички оценъчни графики', 'All Valuation Charts')} ({visibleGridSeries.length})
            </h4>
            <span className="text-[11px] text-ink-faint hidden sm:inline">
              {tx(
                `• Валута: ${activeCurrency} • Влачи картите за разместване • Пунктир: Max · Средно · Min`,
                `• Currency: ${activeCurrency} • Drag cards to reorder • Dashed: Max · Avg · Min`
              )}
            </span>
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {([
              { id: 'all', label: tx('Всички', 'All') },
              { id: 'multiples', label: 'P/E · P/S · P/B · P/FCF' },
              { id: 'enterprise', label: tx('EV Мултипликатори', 'EV Multiples') },
              { id: 'size', label: 'Market Cap & EV' },
              { id: 'yields', label: tx('Доходности (%)', 'Yields (%)') },
            ] as const).map(g => (
              <button
                key={g.id}
                type="button"
                onClick={() => setGroupFilter(g.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                  groupFilter === g.id
                    ? 'bg-indigo-500/15 text-indigo-400 border-indigo-500/40'
                    : 'bg-card text-ink-muted hover:text-ink border-border/70'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
        </div>

        {visibleGridSeries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center space-y-2">
            <div className="text-xs font-bold text-ink-muted">{tx('Всички графики в тази категория са скрити.', 'All charts in this category are hidden.')}</div>
            <button
              type="button"
              onClick={() => setLayout(prev => ({ ...prev, hiddenCards: [] }))}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
            >
              {tx('Покажи всички графики', 'Show All Charts')}
            </button>
          </div>
        ) : (
          <div className={`grid ${gridColsClass} gap-4`}>
            {visibleGridSeries.map((series, cardIdx) => {
              const isHero = activeSeries.spec.key === series.spec.key;
              const isWide = wideCardSet.has(series.spec.key);
              const heightPreset: CardHeightPreset = layout.cardHeights[series.spec.key] || 'sm';
              const chartPx = CARD_HEIGHT_PX[heightPreset];
              const isDraggingThis = activeDrag?.group === 'card' && activeDrag.key === series.spec.key;

              return (
                <div
                  key={series.spec.key}
                  data-dnd-group="card"
                  data-dnd-key={series.spec.key}
                  onPointerDown={isCustomizeMode ? e => beginPointerDrag(e, 'card', series.spec.key, series.spec.label, series.spec.color) : undefined}
                  className={`rounded-xl border bg-card p-4 shadow-xs transition-all flex flex-col gap-2.5 ${
                    isWide ? 'col-span-full' : ''
                  } ${
                    isDraggingThis
                      ? 'opacity-40 scale-[0.985] border-dashed border-indigo-400 bg-indigo-500/10 ring-2 ring-indigo-500/50'
                      : isCustomizeMode
                        ? 'border-dashed border-indigo-500/45 hover:border-indigo-400 cursor-grab active:cursor-grabbing'
                        : isHero
                          ? 'border-indigo-500/60 ring-1 ring-indigo-500/20'
                          : 'border-border/80 hover:border-border'
                  }`}
                >
                  <div
                    onPointerDown={!isCustomizeMode ? e => beginPointerDrag(e, 'card', series.spec.key, series.spec.label, series.spec.color) : undefined}
                    className="flex items-start justify-between gap-2 cursor-grab active:cursor-grabbing select-none"
                  >
                    <div className="flex items-start gap-1.5 min-w-0">
                      <span
                        data-drag-handle="true"
                        className="mt-0.5 p-0.5 -ml-1 rounded text-ink-faint hover:text-indigo-400 hover:bg-indigo-500/10 cursor-grab active:cursor-grabbing shrink-0 touch-none transition-colors"
                        title={tx('Хвани и влачи за преподреждане', 'Grab and drag to reorder')}
                      >
                        <GripVertical className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: series.spec.color }}
                          />
                          <span className="text-xs font-black text-ink">
                            <MetricTooltipLabel
                              label={series.spec.label}
                              tooltip={lookupStatisticTooltip(series.spec.tooltipKey)}
                            />
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 font-mono">
                          <span className="text-base font-black text-ink">
                            {formatMetricValue(series.latest, series.spec.kind, currencySymbol)}
                          </span>
                          <span className="text-[10.5px] text-amber-400 font-bold">
                            {tx('Ср:', 'Avg:')} {formatMetricValue(series.avg, series.spec.kind, currencySymbol)}
                          </span>
                          <span
                            className="text-[10px] font-semibold"
                            style={{ color: series.spec.lowerIsCheaper === false ? '#f43f5e' : '#10b981' }}
                          >
                            Min: {formatMetricValue(series.min, series.spec.kind, currencySymbol)}
                          </span>
                          <span
                            className="text-[10px] font-semibold"
                            style={{ color: series.spec.lowerIsCheaper === false ? '#10b981' : '#f43f5e' }}
                          >
                            Max: {formatMetricValue(series.max, series.spec.kind, currencySymbol)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0" data-no-drag="true">
                      {isCustomizeMode && (
                        <>
                          <button
                            type="button"
                            disabled={cardIdx === 0}
                            onClick={() => moveCardBy(series.spec.key, -1)}
                            className="p-1 rounded-lg border border-border/70 bg-bg hover:bg-card-hover text-ink-muted hover:text-indigo-400 disabled:opacity-30 cursor-pointer"
                            title={tx('Премести наляво / нагоре', 'Move left / up')}
                          >
                            <ChevronLeft className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={cardIdx === visibleGridSeries.length - 1}
                            onClick={() => moveCardBy(series.spec.key, 1)}
                            className="p-1 rounded-lg border border-border/70 bg-bg hover:bg-card-hover text-ink-muted hover:text-indigo-400 disabled:opacity-30 cursor-pointer"
                            title={tx('Премести надясно / надолу', 'Move right / down')}
                          >
                            <ChevronRight className="w-3 h-3" />
                          </button>
                        </>
                      )}
                      {layout.gridCols > 1 && (
                        <button
                          type="button"
                          onClick={() => toggleCardWide(series.spec.key)}
                          className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                            isWide
                              ? 'border-indigo-500/50 bg-indigo-500/15 text-indigo-400'
                              : 'border-border/70 bg-bg hover:bg-card-hover text-ink-faint hover:text-indigo-400'
                          }`}
                          title={isWide ? tx('Върни нормална ширина', 'Restore normal width') : tx('Разшири на цяла ширина', 'Expand full width')}
                        >
                          {isWide ? <Columns2 className="w-3 h-3" /> : <StretchHorizontal className="w-3 h-3" />}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => cycleCardHeight(series.spec.key)}
                        className={`px-1.5 h-[26px] rounded-lg border text-[10px] font-mono font-black transition-colors cursor-pointer ${
                          heightPreset !== 'sm'
                            ? 'border-indigo-500/50 bg-indigo-500/15 text-indigo-400'
                            : 'border-border/70 bg-bg hover:bg-card-hover text-ink-faint hover:text-indigo-400'
                        }`}
                        title={tx('Височина на прозореца (S / M / L)', 'Widget height (S / M / L)')}
                      >
                        {CARD_HEIGHT_LABEL[heightPreset]}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleCardVisibility(series.spec.key)}
                        className="p-1.5 rounded-lg border border-border/70 bg-bg hover:bg-rose-500/15 text-ink-faint hover:text-rose-400 transition-colors cursor-pointer"
                        title={tx('Скрий този прозорец', 'Hide this widget')}
                      >
                        <EyeOff className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedKey(series.spec.key);
                          window.scrollTo({ top: 180, behavior: 'smooth' });
                        }}
                        className="p-1.5 rounded-lg border border-border/70 bg-bg hover:bg-card-hover text-ink-faint hover:text-indigo-400 transition-colors cursor-pointer"
                        title={tx('Отвори в голямата графика', 'Open in main chart')}
                      >
                        <Maximize2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  <div className="w-full" style={{ height: `${chartPx}px` }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={series.points} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                        <defs>
                          <linearGradient id={`valMiniGrad-${series.spec.key}`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={series.spec.color} stopOpacity={0.28} />
                            <stop offset="95%" stopColor={series.spec.color} stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-border/30" vertical={false} />
                        <XAxis
                          dataKey="period"
                          tick={{ fontSize: 10, fill: 'currentColor' }}
                          className="text-ink-faint"
                          axisLine={false}
                          tickLine={false}
                          minTickGap={24}
                          interval="preserveStartEnd"
                        />
                        <YAxis
                          tickFormatter={v => formatAxisTick(Number(v), series.spec.kind, currencySymbol)}
                          tick={{ fontSize: 10, fill: 'currentColor' }}
                          className="text-ink-faint"
                          axisLine={false}
                          tickLine={false}
                          width={54}
                          domain={[
                            () => {
                              const pad = Math.max((series.max - series.min) * 0.1, Math.abs(series.min) * 0.03);
                              const lo = series.min - pad;
                              return series.min >= 0 ? Math.max(0, lo) : lo;
                            },
                            () => {
                              const pad = Math.max((series.max - series.min) * 0.12, Math.abs(series.max) * 0.03);
                              return series.max + pad;
                            },
                          ]}
                        />
                        <Tooltip
                          content={({ active, payload }) => {
                            if (!active || !payload || !payload.length) return null;
                            const pt = payload[0].payload as SeriesPoint;
                            const v = Number(payload[0].value);
                            return (
                              <div className="rounded-lg border border-border bg-stone-950/95 px-2.5 py-1.5 shadow-xl text-[11px] font-mono">
                                <div className="text-stone-400">{pt.fullLabel}</div>
                                <div className="text-white font-black">
                                  {formatMetricValue(v, series.spec.kind, currencySymbol)}
                                </div>
                              </div>
                            );
                          }}
                        />
                        <ReferenceLine
                          y={series.max}
                          stroke={series.spec.lowerIsCheaper === false ? '#10b981' : '#f43f5e'}
                          strokeDasharray="4 4"
                          strokeWidth={1.1}
                          strokeOpacity={0.75}
                          ifOverflow="extendDomain"
                        />
                        <ReferenceLine
                          y={series.avg}
                          stroke="#f59e0b"
                          strokeDasharray="4 4"
                          strokeWidth={1.2}
                          ifOverflow="extendDomain"
                        />
                        <ReferenceLine
                          y={series.min}
                          stroke={series.spec.lowerIsCheaper === false ? '#f43f5e' : '#10b981'}
                          strokeDasharray="4 4"
                          strokeWidth={1.1}
                          strokeOpacity={0.75}
                          ifOverflow="extendDomain"
                        />
                        <Area
                          type="monotone"
                          dataKey="value"
                          stroke={series.spec.color}
                          strokeWidth={2}
                          fill={`url(#valMiniGrad-${series.spec.key})`}
                          dot={showDots ? { r: 2.5, fill: series.spec.color, strokeWidth: 0 } : false}
                          activeDot={{ r: 4.5, stroke: '#fff', strokeWidth: 1.5 }}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  if (focusModalMode) {
    return (
      <div className="space-y-4">
        {renderSectionContent('hero')}
        {renderSectionContent('averages')}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Compact Workspace Customization Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-card/70 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          {!isCustomizeMode ? (
            <button
              type="button"
              onClick={openCustomizeMode}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer bg-bg text-ink-muted hover:text-ink border-border/80 hover:bg-card-hover"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{tx('Подреди прозорците', 'Customize Layout')}</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={confirmCustomizeMode}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500 shadow-2xs"
                title={tx('Потвърди и запази подредбата (Enter)', 'Confirm and save layout (Enter)')}
              >
                <Check className="w-3.5 h-3.5" />
                <span>{tx('Потвърди', 'Confirm')}</span>
                <kbd className="hidden sm:inline-block px-1 py-0.2 rounded bg-white/15 text-[9.5px] font-mono font-semibold">Enter</kbd>
              </button>
              <button
                type="button"
                onClick={cancelCustomizeMode}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer bg-bg hover:bg-rose-500/10 text-ink-muted hover:text-rose-400 border-border/80 hover:border-rose-500/40"
                title={tx('Откажи промените и върни предишната подредба (Esc)', 'Cancel changes and restore previous layout (Esc)')}
              >
                <X className="w-3.5 h-3.5" />
                <span>{tx('Откажи', 'Cancel')}</span>
                <kbd className="hidden sm:inline-block px-1 py-0.2 rounded bg-card-hover text-[9.5px] font-mono font-semibold">Esc</kbd>
              </button>
            </div>
          )}

          {/* Grid columns switcher */}
          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-bg border border-border/80 text-[11px] font-mono font-bold">
            <span className="px-1.5 text-[10px] text-ink-faint font-sans hidden sm:inline">{tx('Колони:', 'Cols:')}</span>
            {([1, 2, 3] as const).map(cols => (
              <button
                key={cols}
                type="button"
                onClick={() => setLayout(prev => ({ ...prev, gridCols: cols }))}
                className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                  layout.gridCols === cols
                    ? 'bg-indigo-600 text-white'
                    : 'text-ink-muted hover:text-ink hover:bg-card-hover'
                }`}
                title={tx(`${cols} ${cols === 1 ? 'колона' : 'колони'}`, `${cols} ${cols === 1 ? 'column' : 'columns'}`)}
              >
                {cols}
              </button>
            ))}
          </div>

          {/* Windows Show / Hide Manager Dropdown */}
          <div ref={windowsMenuRef} className="relative">
            <button
              type="button"
              onClick={toggleWindowsMenu}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                isWindowsMenuOpen || layout.hiddenCards.length > 0 || layout.hiddenSections.length > 0
                  ? 'bg-indigo-500/10 text-indigo-400 border-indigo-500/40'
                  : 'bg-bg text-ink-muted hover:text-ink border-border/80 hover:bg-card-hover'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>
                {tx('Прозорци', 'Widgets')} ({visibleCardCount}/{orderedComputedSeries.length})
              </span>
            </button>

            {isWindowsMenuOpen && (
              <div className="absolute left-0 top-full mt-1.5 z-50 w-72 sm:w-80 rounded-xl border border-border bg-card shadow-2xl p-3 space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] font-black uppercase tracking-wider text-ink-muted">
                      {tx('Основни панели', 'Main Panels')}
                    </span>
                    {layout.hiddenSections.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setLayout(prev => ({ ...prev, hiddenSections: [] }))}
                        className="text-[10.5px] font-bold text-indigo-400 hover:underline cursor-pointer"
                      >
                        {tx('Покажи всички', 'Show all')}
                      </button>
                    )}
                  </div>
                  <div className="space-y-1">
                    {layout.sectionOrder.map(secId => {
                      const visible = !hiddenSectionSet.has(secId);
                      const isMenuSecDragging = activeDrag?.group === 'menu-section' && activeDrag.key === secId;
                      return (
                        <div
                          key={secId}
                          data-dnd-group="menu-section"
                          data-dnd-key={secId}
                          onPointerDown={e => beginPointerDrag(e, 'menu-section', secId, sectionLabels[secId], '#6366f1', true)}
                          onClick={() => {
                            if (suppressClickRef.current) return;
                            toggleSectionVisibility(secId);
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-grab active:cursor-grabbing select-none ${
                            isMenuSecDragging
                              ? 'opacity-40 border-dashed border-indigo-400 bg-indigo-500/15'
                              : visible
                                ? 'bg-indigo-500/10 border-indigo-500/30 text-ink'
                                : 'bg-bg border-border/60 text-ink-faint hover:text-ink'
                          }`}
                          title={tx('Кликни за показване/скриване · Влачи за преподреждане', 'Click to toggle · Drag to reorder')}
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            <GripVertical data-drag-handle="true" className="w-3 h-3 text-ink-faint shrink-0 touch-none" />
                            <span className="truncate">{sectionLabels[secId]}</span>
                          </span>
                          {visible ? (
                            <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5 text-ink-faint shrink-0" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-border/60 pt-2.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] font-black uppercase tracking-wider text-ink-muted">
                      {tx('Горни карти', 'Top Cards')} ({layout.snapshotOrder.length}/8)
                    </span>
                    <button
                      type="button"
                      onClick={() => setLayout(prev => ({ ...prev, snapshotOrder: [...DEFAULT_SNAPSHOT_ORDER] }))}
                      className="text-[10.5px] font-bold text-indigo-400 hover:underline cursor-pointer"
                    >
                      {tx('По подразбиране', 'Reset default')}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1 max-h-40 overflow-y-auto pr-0.5">
                    {orderedComputedSeries.map(s => {
                      const inTop = layout.snapshotOrder.includes(s.spec.key);
                      const disabledAdd = !inTop && layout.snapshotOrder.length >= 8;
                      return (
                        <button
                          key={`snap_${s.spec.key}`}
                          type="button"
                          disabled={disabledAdd}
                          onClick={() => toggleSnapshotMetric(s.spec.key)}
                          className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-40 ${
                            inTop
                              ? 'bg-indigo-500/10 border-indigo-500/40 text-ink'
                              : 'bg-bg/40 border-border/50 text-ink-faint hover:text-ink'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: s.spec.color }} />
                            <span className="truncate">{s.spec.label}</span>
                          </span>
                          {inTop && <Check className="w-3 h-3 text-indigo-400 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-border/60 pt-2.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] font-black uppercase tracking-wider text-ink-muted">
                      {tx('Графики в мрежата', 'Grid Charts')}
                    </span>
                    {layout.hiddenCards.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setLayout(prev => ({ ...prev, hiddenCards: [] }))}
                        className="text-[10.5px] font-bold text-indigo-400 hover:underline cursor-pointer"
                      >
                        {tx('Покажи всички', 'Show all')}
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-1 max-h-56 overflow-y-auto pr-0.5">
                    {orderedComputedSeries.map(s => {
                      const visible = !hiddenCardSet.has(s.spec.key);
                      const isMenuCardDragging = activeDrag?.group === 'menu-card' && activeDrag.key === s.spec.key;
                      return (
                        <div
                          key={s.spec.key}
                          data-dnd-group="menu-card"
                          data-dnd-key={s.spec.key}
                          onPointerDown={e => beginPointerDrag(e, 'menu-card', s.spec.key, s.spec.label, s.spec.color, true)}
                          onClick={() => {
                            if (suppressClickRef.current) return;
                            toggleCardVisibility(s.spec.key);
                          }}
                          className={`flex items-center justify-between gap-1 px-1.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-grab active:cursor-grabbing select-none ${
                            isMenuCardDragging
                              ? 'opacity-40 border-dashed border-indigo-400 bg-indigo-500/15'
                              : visible
                                ? 'bg-bg border-border/80 text-ink hover:border-indigo-500/40'
                                : 'bg-bg/40 border-border/40 text-ink-faint line-through opacity-70 hover:opacity-100'
                          }`}
                          title={tx('Кликни за показване/скриване · Влачи за преподреждане', 'Click to toggle · Drag to reorder')}
                        >
                          <span className="flex items-center gap-1 truncate">
                            <GripVertical data-drag-handle="true" className="w-3 h-3 text-ink-faint/70 shrink-0 touch-none" />
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: s.spec.color }} />
                            <span className="truncate">{s.spec.label}</span>
                          </span>
                          {visible && <Check className="w-3 h-3 text-emerald-400 shrink-0" />}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-border/60 pt-2 flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={cancelWindowsMenu}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border/80 bg-bg hover:bg-rose-500/10 text-[11px] font-bold text-ink-muted hover:text-rose-400 cursor-pointer"
                  >
                    <span>{tx('Откажи', 'Cancel')}</span>
                    <kbd className="text-[9.5px] font-mono opacity-75">Esc</kbd>
                  </button>
                  <button
                    type="button"
                    onClick={confirmWindowsMenu}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    <span>{tx('Потвърди', 'Confirm')}</span>
                    <kbd className="text-[9.5px] font-mono opacity-85">Enter</kbd>
                  </button>
                </div>
              </div>
            )}
          </div>
          {/* Saved Views / Presets Manager Dropdown */}
          <div ref={presetsMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setIsPresetsMenuOpen(prev => !prev)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                isPresetsMenuOpen || presets.length > 0
                  ? 'bg-indigo-500/10 text-indigo-400 border-indigo-500/40'
                  : 'bg-bg text-ink-muted hover:text-ink border-border/80 hover:bg-card-hover'
              }`}
              title={tx('Запазени изгледи / шаблони за твоя профил', 'Saved layout presets for your profile')}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>{tx('Изгледи', 'Views')}{presets.length > 0 ? ` (${presets.length})` : ''}</span>
            </button>

            {isPresetsMenuOpen && (
              <div className="absolute left-0 top-full mt-1.5 z-50 w-72 sm:w-80 rounded-xl border border-border bg-card shadow-2xl p-3 space-y-3">
                <div className="space-y-1.5">
                  <span className="text-[10.5px] font-black uppercase tracking-wider text-ink-muted">
                    {tx('Запази текущия изглед', 'Save Current View')}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={newPresetName}
                      onChange={e => setNewPresetName(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveNewPreset();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          e.stopPropagation();
                          setNewPresetName('');
                          setIsPresetsMenuOpen(false);
                        }
                      }}
                      placeholder={tx('Напр. Моят основен, EV/EBITDA...', 'e.g. My Main View, EV/EBITDA...')}
                      maxLength={40}
                      autoFocus
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-border bg-bg text-xs text-ink placeholder:text-ink-faint focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={handleSaveNewPreset}
                      disabled={!newPresetName.trim()}
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer shrink-0"
                    >
                      {tx('Запази', 'Save')}
                    </button>
                  </div>
                </div>

                <div className="border-t border-border/60 pt-2.5 space-y-1.5">
                  <span className="text-[10.5px] font-black uppercase tracking-wider text-ink-muted">
                    {tx('Запазени изгледи', 'Saved Views')} ({presets.length}/6)
                  </span>
                  {presets.length === 0 ? (
                    <p className="text-[11px] text-ink-faint py-1">
                      {tx(
                        `Все още нямаш запазени именувани изгледи. Текущата ти подредба се пази автоматично${isCloudSyncedUser ? ' в профила ти' : ' локално'}.`,
                        `No named views saved yet. Your current layout is automatically saved${isCloudSyncedUser ? ' to your profile' : ' locally'}.`
                      )}
                    </p>
                  ) : (
                    <div className="space-y-1 max-h-48 overflow-y-auto">
                      {presets.map(preset => (
                        <div
                          key={preset.id}
                          className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg border border-border/70 bg-bg hover:border-indigo-500/40"
                        >
                          <button
                            type="button"
                            onClick={() => handleApplyPreset(preset)}
                            className="flex-1 text-left text-xs font-bold text-ink hover:text-indigo-400 truncate cursor-pointer"
                            title={tx('Зареди този изглед', 'Load this view')}
                          >
                            {preset.name}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePreset(preset.id)}
                            className="p-1 rounded text-ink-faint hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer shrink-0"
                            title={tx('Изтрий изгледа', 'Delete view')}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Save View Button + Per-User Cloud Sync Status */}
          <button
            type="button"
            onClick={handleManualSaveLayout}
            disabled={cloudSyncStatus === 'saving'}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
              saveToastMsg
                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40'
                : isCloudSyncedUser
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20'
                  : 'bg-bg text-ink-muted hover:text-ink border-border/80 hover:bg-card-hover'
            }`}
            title={
              isCloudSyncedUser
                ? tx('Автоматично се синхронизира в твоя профил на всички устройства — кликни за незабавен запис', 'Automatically synced to your profile across all devices — click to save immediately')
                : tx('Запазва се локално в браузъра. Влез в личен профил, за да се синхронизира на всички устройства.', 'Saved locally in your browser. Sign in to sync across all devices.')
            }
          >
            {cloudSyncStatus === 'saving' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : saveToastMsg ? (
              <Check className="w-3.5 h-3.5" />
            ) : isCloudSyncedUser ? (
              <Cloud className="w-3.5 h-3.5" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>
              {saveToastMsg
                ? saveToastMsg
                : cloudSyncStatus === 'saving'
                  ? tx('Запазване...', 'Saving...')
                  : isCloudSyncedUser
                    ? tx('Запази в профила', 'Save to Profile')
                    : tx('Запази локално', 'Save Locally')}
            </span>
          </button>

          {isLayoutCustomized && (
            <button
              type="button"
              onClick={resetLayout}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border/80 bg-bg hover:bg-card-hover text-[11px] font-bold text-ink-muted hover:text-ink transition-colors cursor-pointer"
              title={tx('Върни оригиналната подредба и размери', 'Reset to default layout and sizes')}
            >
              <RotateCcw className="w-3 h-3" />
              <span>{tx('Нулирай', 'Reset')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Render Ordered Customizable Sections */}
      <div className="space-y-5">
        {visibleOrderedSections.map((secId, secIdx) => {
          const content = renderSectionContent(secId);
          if (!content) return null;
          const isSecDragging = activeDrag?.group === 'section' && activeDrag.key === secId;
          return (
            <div
              key={secId}
              data-dnd-group="section"
              data-dnd-key={secId}
              className={`rounded-xl transition-all ${
                isSecDragging
                  ? 'opacity-40 scale-[0.99] ring-2 ring-indigo-500/60 border border-dashed border-indigo-400'
                  : isCustomizeMode
                    ? 'ring-1 ring-indigo-500/25'
                    : ''
              }`}
            >
              {renderSectionChrome(secId, sectionLabels[secId], secIdx, visibleOrderedSections.length)}
              {content}
            </div>
          );
        })}
      </div>

      {/* Floating 60fps Drag Preview Badge */}
      {activeDrag?.started && (
        <div
          ref={dragOverlayRef}
          style={{
            transform: `translate3d(${activeDrag.curX + 14}px, ${activeDrag.curY - 18}px, 0)`,
          }}
          className="fixed left-0 top-0 z-[9999] pointer-events-none inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-indigo-600/95 text-white text-xs font-bold shadow-2xl border border-indigo-400/70 backdrop-blur-md"
        >
          <GripVertical className="w-3.5 h-3.5 text-white/80 shrink-0" />
          {activeDrag.color && (
            <span className="w-2 h-2 rounded-full shrink-0 ring-2 ring-white/50" style={{ backgroundColor: activeDrag.color }} />
          )}
          <span>{activeDrag.label}</span>
        </div>
      )}
    </div>
  );
}
