import React, { useState } from 'react';
import { Info } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';

export interface GrowthHorizonRow {
  horizon: '1Y' | '3Y' | '5Y' | '10Y';
  years: number;
  startPeriod: string | null;
  endPeriod: string | null;
  startValue: number | null;
  endValue: number | null;
  totalGrowthPct: number | null;
  cagrPct: number | null;
}

function parseFiscalYear(period: string): number | null {
  const m = period.trim().match(/^(?:FY\s*)?(\d{4})(?:-\d{2}-\d{2})?$/i);
  if (!m) return null;
  const yr = parseInt(m[1], 10);
  return Number.isFinite(yr) && yr >= 1900 && yr <= 2100 ? yr : null;
}

function parseQuarter(period: string): { year: number; q: number } | null {
  const trimmed = period.trim();
  const m1 = trimmed.match(/^Q([1-4])\s*(\d{4})$/i);
  if (m1) return { q: parseInt(m1[1], 10), year: parseInt(m1[2], 10) };
  const m2 = trimmed.match(/^(\d{4})-?Q([1-4])$/i);
  if (m2) return { year: parseInt(m2[1], 10), q: parseInt(m2[2], 10) };
  const mIso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (mIso) {
    const year = parseInt(mIso[1], 10);
    const month = parseInt(mIso[2], 10);
    if (year >= 1900 && year <= 2100 && month >= 1 && month <= 12) {
      return { year, q: Math.ceil(month / 3) };
    }
  }
  return null;
}

function parseEndDateMs(raw?: string): number | null {
  if (!raw) return null;
  const t = Date.parse(raw);
  return Number.isFinite(t) ? t : null;
}

/**
 * Strictly calculates Total Growth and CAGR from real historical financial statement points.
 * - Never fabricates missing points or treats null as 0.
 * - CAGR is only returned when both startValue > 0 and endValue > 0 (mathematically defined).
 * - Total Growth is only returned when startValue !== 0.
 */
export function computeFinancialGrowthStats(params: {
  values: Record<string, number | null | undefined>;
  periods: string[]; // ordered newest -> oldest (as stored in FinancialStatementTable)
  periodEndDates?: Record<string, string>;
  frequency: 'annual' | 'quarterly' | 'trailing';
}): GrowthHorizonRow[] {
  const { values, periods, periodEndDates, frequency } = params;

  const isRealNum = (v: number | null | undefined): v is number =>
    typeof v === 'number' && Number.isFinite(v);

  const calcPair = (
    horizon: GrowthHorizonRow['horizon'],
    years: number,
    endPeriod: string | null,
    endValue: number | null,
    startPeriod: string | null,
    startValue: number | null
  ): GrowthHorizonRow => {
    if (endValue === null || startValue === null || !endPeriod || !startPeriod) {
      return {
        horizon,
        years,
        startPeriod,
        endPeriod,
        startValue,
        endValue,
        totalGrowthPct: null,
        cagrPct: null,
      };
    }

    const totalGrowthPct =
      startValue !== 0 ? ((endValue - startValue) / Math.abs(startValue)) * 100 : null;
    const cagrPct =
      startValue > 0 && endValue > 0
        ? (Math.pow(endValue / startValue, 1 / years) - 1) * 100
        : null;

    return {
      horizon,
      years,
      startPeriod,
      endPeriod,
      startValue,
      endValue,
      totalGrowthPct: totalGrowthPct !== null && Number.isFinite(totalGrowthPct) ? totalGrowthPct : null,
      cagrPct: cagrPct !== null && Number.isFinite(cagrPct) ? cagrPct : null,
    };
  };

  // --- QUARTERLY / TRAILING-QUARTER MODE ---
  if (frequency === 'quarterly' || (frequency === 'trailing' && periods.some(p => /^TTM\s+Q[1-4]\s+\d{4}$/i.test(p.trim())))) {
    const qPoints: Array<{ period: string; year: number; q: number; value: number; endMs: number | null }> = [];
    for (const p of periods) {
      const val = values[p];
      if (!isRealNum(val)) continue;
      const cleaned = p.trim().replace(/^TTM\s+/i, '');
      const parsed = parseQuarter(cleaned);
      if (parsed) {
        qPoints.push({
          period: p,
          year: parsed.year,
          q: parsed.q,
          value: val,
          endMs: parseEndDateMs(periodEndDates?.[p]) ?? parseEndDateMs(cleaned),
        });
      }
    }
    qPoints.sort((a, b) => (b.year !== a.year ? b.year - a.year : b.q - a.q));
    const latest = qPoints[0];
    const baseHorizons: Array<{ h: GrowthHorizonRow['horizon']; y: number }> = [
      { h: '1Y', y: 1 },
      { h: '3Y', y: 3 },
      { h: '5Y', y: 5 },
    ];
    const findQuarterTarget = (y: number) => {
      if (!latest) return undefined;
      const exact = qPoints.find(pt => pt.year === latest.year - y && pt.q === latest.q);
      if (exact) return exact;
      // Fallback for 52/53-week fiscal calendars where quarter end shifts across month/quarter boundary (e.g. Sep 28 vs Oct 1)
      if (latest.endMs !== null) {
        const targetMs = latest.endMs - y * 365.25 * 86400_000;
        let best: typeof qPoints[number] | undefined;
        let bestDiff = Infinity;
        for (const pt of qPoints) {
          if (pt.endMs === null) continue;
          const diff = Math.abs(pt.endMs - targetMs);
          if (diff < bestDiff && diff <= 45 * 86400_000) {
            bestDiff = diff;
            best = pt;
          }
        }
        return best;
      }
      return undefined;
    };
    if (findQuarterTarget(10)) {
      baseHorizons.push({ h: '10Y', y: 10 });
    }
    return baseHorizons.map(({ h, y }) => {
      if (!latest) return calcPair(h, y, null, null, null, null);
      const target = findQuarterTarget(y);
      return calcPair(
        h,
        y,
        latest.period,
        latest.value,
        target?.period ?? null,
        target?.value ?? null
      );
    });
  }

  // --- ANNUAL / TRAILING MODE ---
  const fyPoints: Array<{ period: string; year: number; value: number; endMs: number | null }> = [];
  for (const p of periods) {
    const val = values[p];
    if (!isRealNum(val)) continue;
    const yr = parseFiscalYear(p);
    if (yr !== null) {
      fyPoints.push({
        period: p,
        year: yr,
        value: val,
        endMs: parseEndDateMs(periodEndDates?.[p]),
      });
    }
  }
  fyPoints.sort((a, b) => b.year - a.year);

  const byYear = new Map<number, { period: string; year: number; value: number; endMs: number | null }>();
  for (const pt of fyPoints) {
    if (!byYear.has(pt.year)) byYear.set(pt.year, pt);
  }

  const latestFy = fyPoints[0] || null;
  const ttmVal = values['TTM'];
  const hasTtm = isRealNum(ttmVal);
  const ttmEndMs = parseEndDateMs(periodEndDates?.['TTM']);

  // Anchor selection:
  // - Always anchor on TTM when present so Total Growth / CAGR reflect the latest trailing 12M bar
  //   and match the modal header's TTM YoY% badge 1:1 (InvestoLens convention).
  // - If TTM represents the exact same closed fiscal year as latestFy (<= 45 days apart), anchorYear = latestFy.year
  //   so 1Y compares TTM vs (latestFy.year - 1) instead of returning 0.0%.
  // - If TTM is newer than latestFy (> 45 days ahead), anchorYear = latestFy.year + 1 so 1Y compares TTM vs latestFy,
  //   3Y compares TTM vs (latestFy.year - 2), 5Y compares TTM vs (latestFy.year - 4), 10Y vs (latestFy.year - 9).
  let anchorPeriod: string | null = latestFy?.period ?? null;
  let anchorValue: number | null = latestFy?.value ?? null;
  let anchorYear: number | null = latestFy?.year ?? null;

  if (hasTtm && latestFy) {
    const ttmSameAsLatestFy =
      ttmEndMs !== null &&
      latestFy.endMs !== null &&
      Math.abs(ttmEndMs - latestFy.endMs) <= 45 * 86400_000;
    anchorPeriod = 'TTM';
    anchorValue = ttmVal;
    anchorYear = ttmSameAsLatestFy ? latestFy.year : latestFy.year + 1;
  }

  const horizons: Array<{ h: GrowthHorizonRow['horizon']; y: number }> = [
    { h: '1Y', y: 1 },
    { h: '3Y', y: 3 },
    { h: '5Y', y: 5 },
  ];

  // Add 10Y automatically if genuine 10-year historical data exists
  if (anchorYear !== null && byYear.has(anchorYear - 10)) {
    horizons.push({ h: '10Y', y: 10 });
  }

  return horizons.map(({ h, y }) => {
    if (anchorYear === null || anchorValue === null || !anchorPeriod) {
      return calcPair(h, y, null, null, null, null);
    }
    const start = byYear.get(anchorYear - y);
    return calcPair(
      h,
      y,
      anchorPeriod,
      anchorValue,
      start?.period ?? null,
      start?.value ?? null
    );
  });
}

interface Props {
  rows: GrowthHorizonRow[];
  formatValue?: (val: number) => string;
}

function GrowthTooltip({ title, body }: { title: string; body: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span
      className="relative inline-flex items-center"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={e => {
          e.stopPropagation();
          setOpen(v => !v);
        }}
        className="w-4 h-4 rounded-full bg-indigo-500/20 text-indigo-400 hover:bg-indigo-500/35 flex items-center justify-center transition-colors cursor-pointer"
        aria-label={title}
      >
        <Info className="w-2.5 h-2.5" />
      </button>
      {open && (
        <span className="absolute z-50 bottom-full left-1/2 -translate-x-1/2 mb-2 w-60 p-2.5 rounded-xl bg-slate-950/95 border border-indigo-500/40 text-[11px] leading-relaxed text-slate-100 shadow-2xl pointer-events-none normal-case tracking-normal text-left font-normal">
          <strong className="font-bold text-white">{title}</strong> {body}
        </span>
      )}
    </span>
  );
}

export default function FinancialGrowthSummary({ rows, formatValue }: Props) {
  const { tx } = useLanguage();
  if (!rows || rows.length === 0) return null;

  const maxTotalAbs = Math.max(
    ...rows.map(r => (r.totalGrowthPct !== null ? Math.abs(r.totalGrowthPct) : 0)),
    1
  );
  const maxCagrAbs = Math.max(
    ...rows.map(r => (r.cagrPct !== null ? Math.abs(r.cagrPct) : 0)),
    1
  );

  const buildRowTooltip = (r: GrowthHorizonRow, kind: 'total' | 'cagr'): string => {
    if (!r.startPeriod || !r.endPeriod || r.startValue === null || r.endValue === null) {
      return tx(
        `Няма достатъчно исторически данни за ${r.horizon}`,
        `Insufficient historical data for ${r.horizon}`
      );
    }
    const sFmt = formatValue ? formatValue(r.startValue) : r.startValue.toLocaleString('en-US');
    const eFmt = formatValue ? formatValue(r.endValue) : r.endValue.toLocaleString('en-US');
    if (kind === 'cagr' && r.cagrPct === null) {
      return tx(
        `${r.startPeriod} (${sFmt}) → ${r.endPeriod} (${eFmt}): CAGR е недефиниран при отрицателна или нулева стойност`,
        `${r.startPeriod} (${sFmt}) → ${r.endPeriod} (${eFmt}): CAGR is undefined for negative or zero values`
      );
    }
    return `${r.startPeriod} (${sFmt}) → ${r.endPeriod} (${eFmt})`;
  };

  const renderBarRow = (
    r: GrowthHorizonRow,
    val: number | null,
    maxAbs: number,
    decimals: number,
    kind: 'total' | 'cagr'
  ) => {
    const isPos = val !== null && val >= 0;
    const widthPct =
      val !== null
        ? Math.min(100, Math.max(28, (Math.abs(val) / maxAbs) * 100))
        : 28;
    const text =
      val !== null
        ? `${val >= 0 ? '+' : ''}${val.toFixed(decimals)}%`
        : 'N/A';

    return (
      <div
        key={`${kind}-${r.horizon}`}
        className="flex items-center gap-2.5"
        title={buildRowTooltip(r, kind)}
      >
        <span className="w-7 text-[11px] font-mono font-bold text-ink-faint shrink-0">
          {r.horizon}
        </span>
        <div className="flex-1 min-w-0">
          <div
            className={`h-7 rounded-lg px-2.5 flex items-center font-mono text-xs font-extrabold transition-all duration-300 whitespace-nowrap overflow-hidden ${
              val === null
                ? 'bg-border/25 text-ink-faint border border-border/40'
                : isPos
                  ? 'bg-emerald-500/18 text-emerald-400 border border-emerald-500/25'
                  : 'bg-rose-500/18 text-rose-400 border border-rose-500/25'
            }`}
            style={{ width: `${widthPct}%` }}
          >
            {text}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-3 mt-3 border-t border-border/60">
      {/* Horizontal Table 1: TOTAL GROWTH */}
      <div className="rounded-xl bg-bg/50 border border-border/60 p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-ink-muted">
          <span>TOTAL GROWTH</span>
          <GrowthTooltip
            title="Total Growth"
            body={tx(
              'показва общото кумулативно процентно изменение за избрания период: (Крайна − Начална) / |Начална| × 100.',
              'shows the total cumulative percentage change over the selected period: (End − Start) / |Start| × 100.'
            )}
          />
        </div>
        <div className="space-y-1.5">
          {rows.map(r => renderBarRow(r, r.totalGrowthPct, maxTotalAbs, 1, 'total'))}
        </div>
      </div>

      {/* Horizontal Table 2: CAGR */}
      <div className="rounded-xl bg-bg/50 border border-border/60 p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-ink-muted">
          <span>CAGR</span>
          <GrowthTooltip
            title="CAGR (Compound Annual Growth Rate)"
            body={tx(
              'е средният годишен темп на сложен растеж за периода, отчитащ натрупването: ((Крайна / Начална)^(1/N) − 1) × 100.',
              'is the annualized compound growth rate over the period, accounting for compounding: ((End / Start)^(1/N) − 1) × 100.'
            )}
          />
        </div>
        <div className="space-y-1.5">
          {rows.map(r => renderBarRow(r, r.cagrPct, maxCagrAbs, 2, 'cagr'))}
        </div>
      </div>
    </div>
  );
}
