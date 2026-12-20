import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { BarChart3, TrendingUp, Maximize2, Layers, Loader2 } from 'lucide-react';
import type { FinancialStatementTable, FinancialStatementRow } from '../types/stockAnalysis';
import MetricTooltipLabel from './MetricTooltipLabel';
import { lookupStatisticTooltip } from '../data/statisticsTooltips';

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
}

type ValuationRange = '1D' | '5D' | '1M' | 'YTD' | '3M' | '6M' | '1Y' | '5Y' | '10Y' | 'Max';

const VALUATION_RANGES: ValuationRange[] = ['1D', '5D', '1M', 'YTD', '3M', '6M', '1Y', '5Y', '10Y', 'Max'];

const INTRADAY_RANGES = new Set<ValuationRange>(['1D', '5D']);
const DAILY_RANGES = new Set<ValuationRange>(['1M', 'YTD', '3M', '6M', '1Y']);
const PRICE_BASED_RANGES = new Set<ValuationRange>(['1D', '5D', '1M', 'YTD', '3M', '6M', '1Y']);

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

function formatPriceTimestamp(ts: number, range: ValuationRange): { short: string; full: string } {
  const d = new Date(ts * 1000);
  if (range === '1D') {
    return {
      short: d.toLocaleTimeString('bg-BG', { hour: '2-digit', minute: '2-digit' }),
      full: d.toLocaleString('bg-BG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
    };
  }
  if (range === '5D') {
    return {
      short: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      full: d.toLocaleString('bg-BG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
    };
  }
  if (range === '1Y') {
    return {
      short: d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
      full: d.toLocaleDateString('bg-BG', { day: 'numeric', month: 'short', year: 'numeric' }),
    };
  }
  return {
    short: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    full: d.toLocaleDateString('bg-BG', { day: 'numeric', month: 'short', year: 'numeric' }),
  };
}

function parsePeriodEndTimestamp(dateStr: string | undefined): number | null {
  if (!dateStr) return null;
  const parsed = Date.parse(dateStr);
  if (!Number.isFinite(parsed)) return null;
  return Math.round(parsed / 1000);
}

function findNearestPrice(points: PricePoint[], targetTs: number, maxDriftDays = 18): number | null {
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
    default:
      return 0;
  }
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
}: Props) {
  const [selectedKey, setSelectedKey] = useState<string>('pe');
  const [chartMode, setChartMode] = useState<'area' | 'bar'>('area');
  const [groupFilter, setGroupFilter] = useState<'all' | 'multiples' | 'enterprise' | 'size' | 'yields'>('all');
  const [selectedRange, setSelectedRange] = useState<ValuationRange>('Max');
  const [pricePoints, setPricePoints] = useState<PricePoint[] | null>(null);
  const [loadingPrices, setLoadingPrices] = useState(false);

  const isPriceDrivenRange = PRICE_BASED_RANGES.has(selectedRange);
  const isDailyRange = DAILY_RANGES.has(selectedRange);
  const isQuarterly = frequency === 'quarterly';

  // Fetch real intraday prices for 1D/5D, or 2Y unadjusted-for-dividends daily closes once for 1M/3M/6M/YTD/1Y
  // (2Y covers Q3/Q4 of the prior year so every quarterly fundamental snapshot has an exact anchor price!)
  useEffect(() => {
    if (!isPriceDrivenRange || !ticker) {
      setPricePoints(null);
      setLoadingPrices(false);
      return;
    }

    const fetchRange = isDailyRange ? '2y' : selectedRange.toLowerCase();
    const rawCloseParam = isDailyRange ? '&rawClose=1' : '';
    const cacheKey = `${ticker.toUpperCase()}:${fetchRange}${rawCloseParam}`;
    const cached = priceSeriesCache.get(cacheKey);
    if (cached && cached.length >= 2) {
      setPricePoints(cached);
      setLoadingPrices(false);
      return;
    }

    let active = true;
    setLoadingPrices(true);

    fetch(`/api/chart-history?ticker=${encodeURIComponent(ticker)}&range=${encodeURIComponent(fetchRange)}${rawCloseParam}`)
      .then(r => (r.ok ? r.json() : null))
      .then(json => {
        if (!active) return;
        if (json && Array.isArray(json.prices) && Array.isArray(json.timestamps) && json.prices.length >= 2) {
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
            setPricePoints(pts);
            return;
          }
        }
        setPricePoints(null);
      })
      .catch(() => {
        if (active) setPricePoints(null);
      })
      .finally(() => {
        if (active) setLoadingPrices(false);
      });

    return () => {
      active = false;
    };
  }, [ticker, selectedRange, isPriceDrivenRange, isDailyRange]);

  const computedSeriesList = useMemo<ComputedSeries[]>(() => {
    const primaryTable = ratiosTable || annualRatiosTable;
    if (!primaryTable || !Array.isArray(primaryTable.rows) || !Array.isArray(primaryTable.periods)) {
      return [];
    }

    const annTable = annualRatiosTable || primaryTable;
    const qtrTable = quarterlyRatiosTable || null;

    const buildRowMap = (tbl: FinancialStatementTable | null | undefined) => {
      const m = new Map<string, FinancialStatementRow>();
      for (const r of tbl?.rows || []) {
        if (r.key) m.set(r.key, r);
      }
      return m;
    };

    const primaryRowMap = buildRowMap(primaryTable);
    const annRowMap = buildRowMap(annTable);

    // Helper: extract snapshot values object for a given period from a table
    const extractSnapshotValues = (tbl: FinancialStatementTable, period: string): Record<string, number | null> => {
      const vals: Record<string, number | null> = {};
      for (const r of tbl.rows || []) {
        if (!r.key) continue;
        const v = r.values?.[period];
        vals[r.key] = typeof v === 'number' && Number.isFinite(v) ? v : null;
      }
      return vals;
    };

    // Helper: pick the latest valid TTM/recent values from annualRatiosTable (or primaryTable)
    const getLiveTtmValues = (): { period: string; values: Record<string, number | null> } => {
      const periods = annTable.periods || [];
      const preferred = periods.includes('TTM') ? 'TTM' : periods[0];
      const base = preferred ? extractSnapshotValues(annTable, preferred) : {};
      // Backfill any null key from the next most recent period if needed
      for (const p of periods) {
        if (p === preferred) continue;
        for (const r of annTable.rows || []) {
          if (!r.key || base[r.key] != null) continue;
          const v = r.values?.[p];
          if (typeof v === 'number' && Number.isFinite(v)) {
            base[r.key] = v;
          }
        }
      }
      return { period: preferred || 'TTM', values: base };
    };

    // ─── Mode A: Price-driven intraday/daily ranges (1D, 5D, 1M, YTD, 3M, 6M, 1Y) ───
    if (isPriceDrivenRange && pricePoints && pricePoints.length >= 2) {
      const lastPoint = pricePoints[pricePoints.length - 1];
      if (!Number.isFinite(lastPoint.price) || lastPoint.price <= 0) return [];

      const liveTtm = getLiveTtmValues();

      // Build dated quarterly fundamental snapshots (for 1M/3M/6M/YTD/1Y) so earnings releases step accurately!
      const datedSnapshots: DatedSnapshot[] = [];
      if (isDailyRange) {
        const seenTs: number[] = [];
        const addTableSnapshots = (tbl: FinancialStatementTable | null | undefined) => {
          if (!tbl?.periodEndDates) return;
          for (const p of tbl.periods || []) {
            if (p === 'TTM') continue;
            const ts = parsePeriodEndTimestamp(tbl.periodEndDates[p]);
            if (!ts) continue;
            // Avoid duplicates within 25 days (quarterly takes priority over annual)
            if (seenTs.some(prevTs => Math.abs(prevTs - ts) < 25 * 86400)) continue;
            const anchorPrice = findNearestPrice(pricePoints, ts, 18);
            if (!anchorPrice || anchorPrice <= 0) continue;
            seenTs.push(ts);
            datedSnapshots.push({
              period: p,
              ts,
              anchorPrice,
              values: extractSnapshotValues(tbl, p),
            });
          }
        };
        addTableSnapshots(qtrTable);
        addTableSnapshots(annTable);
        datedSnapshots.sort((a, b) => a.ts - b.ts);
      }

      const liveSnapshot: DatedSnapshot = {
        period: liveTtm.period,
        ts: lastPoint.ts,
        anchorPrice: lastPoint.price,
        values: liveTtm.values,
      };

      const latestQuarterEndTs =
        datedSnapshots.length > 0 ? datedSnapshots[datedSnapshots.length - 1].ts : 0;

      // Slice pricePoints to the exact requested display window
      const windowStartTs = INTRADAY_RANGES.has(selectedRange)
        ? 0
        : getDisplayWindowStartTs(lastPoint.ts, selectedRange);
      const windowPts = windowStartTs > 0
        ? pricePoints.filter(p => p.ts >= windowStartTs)
        : pricePoints;
      const sourcePts = windowPts.length >= 2 ? windowPts : pricePoints;

      // Downsample cleanly while preserving endpoints
      const maxPts = 160;
      const step = sourcePts.length > maxPts ? Math.ceil(sourcePts.length / maxPts) : 1;
      const sampled: PricePoint[] = [];
      for (let i = 0; i < sourcePts.length; i += step) {
        sampled.push(sourcePts[i]);
      }
      if (sampled[sampled.length - 1] !== sourcePts[sourcePts.length - 1]) {
        sampled.push(sourcePts[sourcePts.length - 1]);
      }

      // Resolve the active fundamental snapshot for timestamp ts and metric key
      const resolveSnapshot = (ts: number, metricKey: string): DatedSnapshot | null => {
        if (!isDailyRange || datedSnapshots.length === 0) {
          return liveSnapshot.values[metricKey] != null ? liveSnapshot : null;
        }
        // After the latest reported quarter-end date, live TTM is the active trailing denominator
        if (ts >= latestQuarterEndTs && liveSnapshot.values[metricKey] != null) {
          return liveSnapshot;
        }
        // Otherwise pick the most recent quarter ended at or before ts that has this metric
        let chosen: DatedSnapshot | null = null;
        for (const snap of datedSnapshots) {
          if (snap.ts <= ts && snap.values[metricKey] != null) {
            chosen = snap;
          }
        }
        if (chosen) return chosen;
        // If ts is earlier than the earliest available quarterly snapshot, use the earliest snapshot that has this metric
        for (const snap of datedSnapshots) {
          if (snap.values[metricKey] != null) return snap;
        }
        return liveSnapshot.values[metricKey] != null ? liveSnapshot : null;
      };

      const out: ComputedSeries[] = [];

      for (const spec of VALUATION_METRICS) {
        if (liveSnapshot.values[spec.key] == null && !datedSnapshots.some(s => s.values[spec.key] != null)) {
          continue;
        }

        const points: SeriesPoint[] = [];
        for (const pt of sampled) {
          const snap = resolveSnapshot(pt.ts, spec.key);
          if (!snap) continue;
          const anchorVal = snap.values[spec.key];
          if (typeof anchorVal !== 'number' || !Number.isFinite(anchorVal)) continue;
          if (spec.kind === 'multiple' && anchorVal <= 0) continue;
          if (spec.kind === 'percent' && anchorVal <= 0) continue;

          const priceRatio = pt.price / snap.anchorPrice;
          if (!Number.isFinite(priceRatio) || priceRatio <= 0) continue;

          const snapMc = snap.values['market_cap'];
          const snapEv = snap.values['ev'];
          const snapNetDebt =
            typeof snapMc === 'number' && typeof snapEv === 'number' ? snapEv - snapMc : 0;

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

          if (!Number.isFinite(val)) continue;
          const lbl = formatPriceTimestamp(pt.ts, selectedRange);
          points.push({ period: lbl.short, fullLabel: lbl.full, value: val });
        }

        if (points.length < 2) continue;
        const nums = points.map(p => p.value);
        const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
        const median = computeMedian(nums);
        const min = Math.min(...nums);
        const max = Math.max(...nums);
        const latestPt = points[points.length - 1];
        const diffVsAvgPct = Math.abs(avg) > 1e-9 ? ((latestPt.value - avg) / Math.abs(avg)) * 100 : null;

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
        });
      }

      return out;
    }

    // ─── Mode B: Historical fundamental periods (5Y, 10Y & Max) ───
    const rawPeriods = [...primaryTable.periods];
    const hasTtm = rawPeriods.includes('TTM');
    const nonTtm = rawPeriods.filter(p => p !== 'TTM');
    const allChronoNonTtm = [...nonTtm].reverse();

    const sliceCount =
      selectedRange === '5Y'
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
      const latestPt = points[points.length - 1];
      const diffVsAvgPct = Math.abs(avg) > 1e-9 ? ((latestPt.value - avg) / Math.abs(avg)) * 100 : null;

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
      });
    }

    return out;
  }, [
    ratiosTable,
    annualRatiosTable,
    quarterlyRatiosTable,
    fxMultiplier,
    selectedRange,
    isPriceDrivenRange,
    isDailyRange,
    pricePoints,
    isQuarterly,
  ]);

  const activeSeries = useMemo(() => {
    return (
      computedSeriesList.find(s => s.spec.key === selectedKey) ||
      computedSeriesList[0] ||
      null
    );
  }, [computedSeriesList, selectedKey]);

  const visibleGridSeries = useMemo(() => {
    if (groupFilter === 'all') return computedSeriesList;
    return computedSeriesList.filter(s => s.spec.group === groupFilter);
  }, [computedSeriesList, groupFilter]);

  const summaryHighlights = useMemo(() => {
    const pick = ['pe', 'ev_ebitda', 'pfcf', 'ps', 'ev_sales', 'pb'];
    return pick
      .map(k => computedSeriesList.find(s => s.spec.key === k))
      .filter((s): s is ComputedSeries => Boolean(s));
  }, [computedSeriesList]);

  const showDots = !isPriceDrivenRange || (activeSeries?.points.length ?? 0) <= 24;

  if (!activeSeries) {
    return (
      <div className="rounded-xl border border-border/80 bg-card p-10 text-center space-y-2">
        {loadingPrices ? (
          <div className="inline-flex items-center gap-2 text-xs font-bold text-ink-muted">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
            <span>Зареждане на данни за {selectedRange}...</span>
          </div>
        ) : (
          <>
            <div className="text-sm font-bold text-ink">Няма достатъчно исторически данни за Valuation Charts</div>
            <p className="text-xs text-ink-muted">
              За {companyName} ({ticker}) в момента няма достатъчно исторически периоди за построяване на оценъчни графики.
            </p>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* 1. Quick Valuation Snapshot Strip (Current vs Historical Average) */}
      {summaryHighlights.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {summaryHighlights.map(item => {
            const isSelected = activeSeries.spec.key === item.spec.key;
            return (
              <button
                key={item.spec.key}
                type="button"
                onClick={() => setSelectedKey(item.spec.key)}
                className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-indigo-500/10 border-indigo-500/60 ring-1 ring-indigo-500/30'
                    : 'bg-card border-border/80 hover:border-border hover:bg-card-hover/50'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-bold text-ink-muted truncate">{item.spec.label}</span>
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: item.spec.color }}
                  />
                </div>
                <div className="mt-1 text-base font-black font-mono text-ink">
                  {formatMetricValue(item.latest, item.spec.kind, currencySymbol)}
                </div>
                <div className="mt-1 flex items-center justify-between gap-1 text-[10px] font-mono text-ink-faint">
                  <span>Ср: {formatMetricValue(item.avg, item.spec.kind, currencySymbol)}</span>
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
              </button>
            );
          })}
        </div>
      )}

      {/* 2. Hero Interactive Valuation Chart */}
      <div className="rounded-xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs space-y-4">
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
              <span className="text-ink-muted">
                Текущо ({activeSeries.latestPeriod}):{' '}
                <strong className="text-ink font-black">
                  {formatMetricValue(activeSeries.latest, activeSeries.spec.kind, currencySymbol)}
                </strong>
              </span>
              <span className="text-ink-muted">
                Средно:{' '}
                <strong className="text-amber-400">
                  {formatMetricValue(activeSeries.avg, activeSeries.spec.kind, currencySymbol)}
                </strong>
              </span>
              <span className="text-ink-muted">
                Медиана:{' '}
                <strong className="text-ink">
                  {formatMetricValue(activeSeries.median, activeSeries.spec.kind, currencySymbol)}
                </strong>
              </span>
              <span className="text-ink-faint">
                Min: {formatMetricValue(activeSeries.min, activeSeries.spec.kind, currencySymbol)} · Max:{' '}
                {formatMetricValue(activeSeries.max, activeSeries.spec.kind, currencySymbol)}
              </span>
            </div>
          </div>

          {/* Timeframe Selector (1D, 5D, 1M, YTD, 3M, 6M, 1Y, 5Y, 10Y, Max) + Area/Bar Toggle */}
          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start lg:self-center">
            <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-bg border border-border/80 text-[11px] font-mono font-bold overflow-x-auto max-w-full no-scrollbar">
              {VALUATION_RANGES.map(r => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setSelectedRange(r)}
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
                onClick={() => setChartMode('area')}
                className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  chartMode === 'area'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Линия</span>
              </button>
              <button
                type="button"
                onClick={() => setChartMode('bar')}
                className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  chartMode === 'bar'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Стълбове</span>
              </button>
            </div>
          </div>
        </div>

        {/* Metric Switcher Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {computedSeriesList.map(s => {
            const active = s.spec.key === activeSeries.spec.key;
            return (
              <button
                key={s.spec.key}
                type="button"
                onClick={() => setSelectedKey(s.spec.key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap border transition-colors cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-500 shadow-2xs'
                    : 'bg-bg text-ink-muted hover:text-ink border-border/70 hover:bg-card-hover'
                }`}
              >
                {s.spec.label}
              </button>
            );
          })}
        </div>

        {/* Large Interactive Chart */}
        <div className="h-[300px] sm:h-[340px] w-full">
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
                  domain={['auto', 'auto']}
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
                            Спрямо средното ({formatMetricValue(activeSeries.avg, activeSeries.spec.kind, currencySymbol)}):{' '}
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
                  y={activeSeries.avg}
                  stroke="#f59e0b"
                  strokeDasharray="5 5"
                  strokeWidth={1.5}
                  label={{
                    value: `Средно: ${formatMetricValue(activeSeries.avg, activeSeries.spec.kind, currencySymbol)}`,
                    position: 'insideTopRight',
                    fill: '#f59e0b',
                    fontSize: 11,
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
                  domain={['auto', 'auto']}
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
                  y={activeSeries.avg}
                  stroke="#f59e0b"
                  strokeDasharray="5 5"
                  strokeWidth={1.5}
                />
                <Bar dataKey="value" fill={activeSeries.spec.color} radius={[4, 4, 0, 0]} maxBarSize={44} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>

      {/* 3. All Valuation Multiples Grid (2-column Small Multiples) */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-indigo-400" />
            <h4 className="text-xs font-black uppercase tracking-wider text-ink">
              Всички оценъчни графики ({visibleGridSeries.length})
            </h4>
            <span className="text-[11px] text-ink-faint hidden sm:inline">
              • Валута: {activeCurrency} • Жълта линия = средно за {selectedRange}
            </span>
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {([
              { id: 'all', label: 'Всички' },
              { id: 'multiples', label: 'P/E · P/S · P/B · P/FCF' },
              { id: 'enterprise', label: 'EV Мултипликатори' },
              { id: 'size', label: 'Market Cap & EV' },
              { id: 'yields', label: 'Доходности (%)' },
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

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleGridSeries.map(series => {
            const isHero = activeSeries.spec.key === series.spec.key;
            return (
              <div
                key={series.spec.key}
                className={`rounded-xl border bg-card p-4 shadow-xs transition-all flex flex-col gap-2.5 ${
                  isHero ? 'border-indigo-500/60 ring-1 ring-indigo-500/20' : 'border-border/80 hover:border-border'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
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
                    <div className="mt-1 flex items-baseline gap-2 font-mono">
                      <span className="text-base font-black text-ink">
                        {formatMetricValue(series.latest, series.spec.kind, currencySymbol)}
                      </span>
                      <span className="text-[11px] text-amber-400 font-bold">
                        Ср: {formatMetricValue(series.avg, series.spec.kind, currencySymbol)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedKey(series.spec.key);
                        window.scrollTo({ top: 180, behavior: 'smooth' });
                      }}
                      className="p-1.5 rounded-lg border border-border/70 bg-bg hover:bg-card-hover text-ink-faint hover:text-indigo-400 transition-colors cursor-pointer"
                      title="Отвори в голямата графика"
                    >
                      <Maximize2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="h-[165px] w-full">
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
                        domain={['auto', 'auto']}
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
                        y={series.avg}
                        stroke="#f59e0b"
                        strokeDasharray="4 4"
                        strokeWidth={1.2}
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
      </div>
    </div>
  );
}
