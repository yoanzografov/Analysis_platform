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
import {
  Flame,
  X,
  ExternalLink,
  RotateCcw,
  ArrowLeftRight,
  Download,
  TrendingUp,
  TrendingDown,
  History,
  Clock,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import type {
  CpiRegionKey,
  CpiRegionSeries,
  InflationCpiHistoryResponse,
} from '../utils/inflationCpiFetcher';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  baseCurrency?: 'USD' | 'EUR';
  standalone?: boolean;
}

type CalcTab = 'historical' | 'forward' | 'backward';
type HistChartMode = 'value' | 'yoy';
type FlatCurrency = '€' | '$' | '£' | 'лв.';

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

function formatMoney(val: number, symbol: string): string {
  if (!Number.isFinite(val)) return '—';
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return symbol === 'лв.' ? `${sign}${abs} лв.` : `${sign}${symbol}${abs}`;
}

function formatAxisMoney(val: number, symbol: string): string {
  if (!Number.isFinite(val)) return '';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  const prefix = symbol === 'лв.' ? '' : symbol;
  const suffix = symbol === 'лв.' ? ' лв.' : '';
  if (abs >= 1e6) return `${sign}${prefix}${(abs / 1e6).toFixed(1)}M${suffix}`;
  if (abs >= 1e3) return `${sign}${prefix}${(abs / 1e3).toFixed(abs >= 100e3 ? 0 : 1)}K${suffix}`;
  return `${sign}${prefix}${abs.toFixed(0)}${suffix}`;
}

function formatYmBg(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return ym;
  return `${BG_MONTHS[m - 1]} ${y}`;
}

function exportCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const esc = (c: string | number) => `"${String(c ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function InflationCalculatorModal({
  isOpen,
  onClose,
  baseCurrency = 'EUR',
  standalone = false,
}: Props) {
  const [activeTab, setActiveTab] = useState<CalcTab>('historical');

  // ─── Live Official CPI History State ───
  const [cpiData, setCpiData] = useState<InflationCpiHistoryResponse | null>(null);
  const [cpiLoading, setCpiLoading] = useState<boolean>(false);
  const [cpiError, setCpiError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  const [region, setRegion] = useState<CpiRegionKey>(baseCurrency === 'USD' ? 'US' : 'EU');
  const [histAmount, setHistAmount] = useState<string>('1000');
  const [fromYm, setFromYm] = useState<string>('2015-01');
  const [toYm, setToYm] = useState<string>('');
  const [histChartMode, setHistChartMode] = useState<HistChartMode>('value');

  // ─── Forward Flat-Rate State ───
  const [fwdCurrency, setFwdCurrency] = useState<FlatCurrency>(baseCurrency === 'USD' ? '$' : '€');
  const [fwdAmount, setFwdAmount] = useState<string>('10000');
  const [fwdRate, setFwdRate] = useState<string>('3.0');
  const [fwdYears, setFwdYears] = useState<string>('10');

  // ─── Backward Flat-Rate State ───
  const [bwdCurrency, setBwdCurrency] = useState<FlatCurrency>(baseCurrency === 'USD' ? '$' : '€');
  const [bwdAmount, setBwdAmount] = useState<string>('10000');
  const [bwdRate, setBwdRate] = useState<string>('3.0');
  const [bwdYears, setBwdYears] = useState<string>('10');

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setCpiLoading(true);
    setCpiError(null);
    fetch('/api/inflation-cpi-history')
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
        return json as InflationCpiHistoryResponse;
      })
      .then((json) => {
        if (cancelled) return;
        setCpiData(json);
        setCpiLoading(false);
      })
      .catch((err: any) => {
        if (cancelled) return;
        setCpiError(err?.message || 'Неуспешно зареждане на официалните CPI данни');
        setCpiLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, reloadNonce]);

  const activeSeries: CpiRegionSeries | null = useMemo(() => {
    if (!cpiData?.regions) return null;
    return cpiData.regions[region] || cpiData.regions.US || cpiData.regions.EU || cpiData.regions.BG || null;
  }, [cpiData, region]);

  // Keep fromYm / toYm within valid bounds whenever series loads or region switches
  useEffect(() => {
    if (!activeSeries || activeSeries.points.length === 0) return;
    const minYm = activeSeries.earliestDate;
    const maxYm = activeSeries.latestDate;
    setToYm((prev) => {
      if (!prev || prev > maxYm || prev < minYm) return maxYm;
      return prev;
    });
    setFromYm((prev) => {
      if (!prev || prev < minYm || prev > maxYm) {
        // Default 10 years back if available, else earliest
        const [ly, lm] = maxYm.split('-').map(Number);
        const tenBack = `${ly - 10}-${String(lm).padStart(2, '0')}`;
        return tenBack >= minYm ? tenBack : minYm;
      }
      return prev;
    });
  }, [activeSeries]);

  const availableYears = useMemo(() => {
    if (!activeSeries) return [] as number[];
    const set = new Set<number>();
    for (const p of activeSeries.points) {
      set.add(Number(p.d.slice(0, 4)));
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [activeSeries]);

  const monthsForYear = useMemo(() => {
    const map = new Map<number, number[]>();
    if (!activeSeries) return map;
    for (const p of activeSeries.points) {
      const yr = Number(p.d.slice(0, 4));
      const mo = Number(p.d.slice(5, 7));
      const list = map.get(yr) || [];
      list.push(mo);
      map.set(yr, list);
    }
    return map;
  }, [activeSeries]);

  const pointByYm = useMemo(() => {
    const m = new Map<string, number>();
    if (!activeSeries) return m;
    for (const p of activeSeries.points) m.set(p.d, p.v);
    return m;
  }, [activeSeries]);

  // ─── Historical CPI Calculation ───
  const histResult = useMemo(() => {
    if (!activeSeries || !fromYm || !toYm) return null;
    const amt = Math.max(0, parseFloat(histAmount.replace(/,/g, '.')) || 0);
    const vFrom = pointByYm.get(fromYm);
    const vTo = pointByYm.get(toYm);
    if (vFrom == null || vTo == null || vFrom <= 0 || vTo <= 0) return null;

    const [y1, m1] = fromYm.split('-').map(Number);
    const [y2, m2] = toYm.split('-').map(Number);
    const monthsDiff = (y2 - y1) * 12 + (m2 - m1);
    const absYears = Math.abs(monthsDiff) / 12;

    const ratio = vTo / vFrom;
    const equivalentValue = amt * ratio;
    const purchasingPowerOfCash = amt / ratio;
    const cumulativeInflationPct = (ratio - 1) * 100;
    const purchasingPowerLossPct = (1 - 1 / ratio) * 100;
    const avgAnnualCagrPct =
      absYears > 0 && ratio > 0
        ? (Math.pow(monthsDiff >= 0 ? ratio : 1 / ratio, 1 / absYears) - 1) * 100
        : 0;

    // Build chronological annual timeline between min(fromYm, toYm) and max(fromYm, toYm)
    const startKey = fromYm <= toYm ? fromYm : toYm;
    const endKey = fromYm <= toYm ? toYm : fromYm;
    const baseCpi = pointByYm.get(startKey) || vFrom;
    const targetMonth = Number(endKey.slice(5, 7));

    // Collect one representative point per year in [startYear..endYear]
    const startYear = Number(startKey.slice(0, 4));
    const endYear = Number(endKey.slice(0, 4));
    const yearlyTimeline: Array<{
      year: number;
      date: string;
      cpi: number;
      yoyPct: number | null;
      equivalentValue: number;
      purchasingPower: number;
    }> = [];

    for (let yr = startYear; yr <= endYear; yr++) {
      let ym: string;
      if (yr === startYear) {
        ym = startKey;
      } else if (yr === endYear) {
        ym = endKey;
      } else {
        const cand = `${yr}-${String(targetMonth).padStart(2, '0')}`;
        if (pointByYm.has(cand)) {
          ym = cand;
        } else {
          const mos = monthsForYear.get(yr) || [];
          if (mos.length === 0) continue;
          const lastMo = mos[mos.length - 1];
          ym = `${yr}-${String(lastMo).padStart(2, '0')}`;
        }
      }
      const cpi = pointByYm.get(ym);
      if (cpi == null || cpi <= 0) continue;
      const moNum = Number(ym.slice(5, 7));
      const prevYrCpi = pointByYm.get(`${yr - 1}-${String(moNum).padStart(2, '0')}`);
      const yoyPct = prevYrCpi && prevYrCpi > 0 ? ((cpi - prevYrCpi) / prevYrCpi) * 100 : null;
      const r = cpi / baseCpi;
      yearlyTimeline.push({
        year: yr,
        date: ym,
        cpi,
        yoyPct,
        equivalentValue: amt * r,
        purchasingPower: amt / r,
      });
    }

    return {
      amount: amt,
      vFrom,
      vTo,
      monthsDiff,
      absYears,
      equivalentValue,
      purchasingPowerOfCash,
      cumulativeInflationPct,
      purchasingPowerLossPct,
      avgAnnualCagrPct,
      yearlyTimeline,
    };
  }, [activeSeries, fromYm, toYm, histAmount, pointByYm, monthsForYear]);

  // ─── Forward Flat-Rate Calculation ───
  const fwdResult = useMemo(() => {
    const amt = Math.max(0, parseFloat(fwdAmount.replace(/,/g, '.')) || 0);
    const rPct = parseFloat(fwdRate.replace(/,/g, '.'));
    const rate = Number.isFinite(rPct) ? rPct / 100 : 0;
    const yrs = Math.min(100, Math.max(1, Math.round(parseFloat(fwdYears) || 1)));

    const factor = Math.pow(1 + rate, yrs);
    const futureEquivalentCost = amt * factor;
    const futurePurchasingPower = factor > 0 ? amt / factor : 0;
    const cumulativePriceRisePct = (factor - 1) * 100;
    const purchasingPowerLossPct = factor > 0 ? (1 - 1 / factor) * 100 : 0;

    const rows: Array<{
      year: number;
      calendarYear: number;
      equivalentCost: number;
      purchasingPower: number;
      cumulativePct: number;
      lossPct: number;
    }> = [];
    const curYear = new Date().getFullYear();
    for (let y = 0; y <= yrs; y++) {
      const f = Math.pow(1 + rate, y);
      rows.push({
        year: y,
        calendarYear: curYear + y,
        equivalentCost: amt * f,
        purchasingPower: f > 0 ? amt / f : 0,
        cumulativePct: (f - 1) * 100,
        lossPct: f > 0 ? (1 - 1 / f) * 100 : 0,
      });
    }

    return {
      amt,
      ratePct: rate * 100,
      yrs,
      futureEquivalentCost,
      futurePurchasingPower,
      cumulativePriceRisePct,
      purchasingPowerLossPct,
      rows,
    };
  }, [fwdAmount, fwdRate, fwdYears]);

  // ─── Backward Flat-Rate Calculation ───
  const bwdResult = useMemo(() => {
    const amt = Math.max(0, parseFloat(bwdAmount.replace(/,/g, '.')) || 0);
    const rPct = parseFloat(bwdRate.replace(/,/g, '.'));
    const rate = Number.isFinite(rPct) ? rPct / 100 : 0;
    const yrs = Math.min(100, Math.max(1, Math.round(parseFloat(bwdYears) || 1)));

    const factor = Math.pow(1 + rate, yrs);
    const pastValue = factor > 0 ? amt / factor : 0;
    const cumulativeRisePct = (factor - 1) * 100;
    const diffAmount = amt - pastValue;

    const curYear = new Date().getFullYear();
    const rows: Array<{
      yearOffset: number;
      calendarYear: number;
      equivalentValue: number;
      shareOfTodayPct: number;
    }> = [];
    for (let y = yrs; y >= 0; y--) {
      const f = Math.pow(1 + rate, y);
      const val = f > 0 ? amt / f : 0;
      rows.push({
        yearOffset: -y,
        calendarYear: curYear - y,
        equivalentValue: val,
        shareOfTodayPct: amt > 0 ? (val / amt) * 100 : 0,
      });
    }

    return {
      amt,
      ratePct: rate * 100,
      yrs,
      pastValue,
      cumulativeRisePct,
      diffAmount,
      rows,
    };
  }, [bwdAmount, bwdRate, bwdYears]);

  if (!isOpen) return null;

  const setQuickYearsBack = (yearsBack: number) => {
    if (!activeSeries) return;
    const maxYm = activeSeries.latestDate;
    const [ly, lm] = maxYm.split('-').map(Number);
    const target = `${ly - yearsBack}-${String(lm).padStart(2, '0')}`;
    setToYm(maxYm);
    setFromYm(target >= activeSeries.earliestDate ? target : activeSeries.earliestDate);
  };

  const setFromPart = (nextYr: number, nextMo: number) => {
    const mos = monthsForYear.get(nextYr) || [1];
    const resolvedMo = mos.includes(nextMo) ? nextMo : mos[0];
    setFromYm(`${nextYr}-${String(resolvedMo).padStart(2, '0')}`);
  };

  const setToPart = (nextYr: number, nextMo: number) => {
    const mos = monthsForYear.get(nextYr) || [1];
    const resolvedMo = mos.includes(nextMo) ? nextMo : mos[mos.length - 1];
    setToYm(`${nextYr}-${String(resolvedMo).padStart(2, '0')}`);
  };

  const fromYear = Number((fromYm || '2015-01').slice(0, 4));
  const fromMonth = Number((fromYm || '2015-01').slice(5, 7));
  const toYear = Number((toYm || '2026-10').slice(0, 4));
  const toMonth = Number((toYm || '2026-10').slice(5, 7));

  const ccySym = activeSeries?.currencySymbol || (region === 'US' ? '$' : '€');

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
            ? 'w-full max-w-6xl mx-auto bg-card border border-border rounded-3xl shadow-2xl overflow-hidden flex flex-col'
            : 'w-full max-w-6xl max-h-[92dvh] bg-card border border-border rounded-3xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-150'
        }
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-border bg-card/95">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 shrink-0">
              <Flame className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black text-ink tracking-tight">
                Inflation Calculator — Калкулатор за Инфлация
              </h2>
              <p className="text-[11px] text-ink-faint">
                Реални официални CPI / HICP данни (BLS & Eurostat) за САЩ, Еврозона и България + прогноза на покупателната способност
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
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

        {/* Mode Switcher Tabs */}
        <div className="shrink-0 px-4 sm:px-6 py-3 border-b border-border/70 bg-bg/40 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-bg border border-border">
            <button
              type="button"
              onClick={() => setActiveTab('historical')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === 'historical'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Историческа инфлация (Реален CPI)</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('forward')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === 'forward'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Бъдеща покупателна сила</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('backward')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === 'backward'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Обратна инфлация</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className={standalone ? 'p-4 sm:p-6 space-y-6' : 'flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-6'}>
          {/* ═══════════════════════════════════════════════════════════════ */}
          {/* TAB 1: HISTORICAL REAL CPI INFLATION                           */}
          {/* ═══════════════════════════════════════════════════════════════ */}
          {activeTab === 'historical' && (
            <div className="space-y-6">
              {/* Region selector pills with live YoY badges */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {(['EU', 'BG', 'US'] as CpiRegionKey[]).map((key) => {
                    const s = cpiData?.regions?.[key];
                    const labels: Record<CpiRegionKey, string> = {
                      EU: 'Еврозона (EUR)',
                      BG: 'България (EUR)',
                      US: 'САЩ (USD)',
                    };
                    const isActive = region === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setRegion(key)}
                        className={`px-3.5 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-2 ${
                          isActive
                            ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
                            : 'bg-bg border-border text-ink-muted hover:text-ink hover:border-indigo-500/40'
                        }`}
                      >
                        <span>{labels[key]}</span>
                        {s?.latestYoYPct != null && (
                          <span
                            className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${
                              isActive
                                ? 'bg-white/20 text-white'
                                : 'bg-rose-500/15 text-rose-400'
                            }`}
                          >
                            {s.latestYoYPct >= 0 ? '+' : ''}
                            {s.latestYoYPct.toFixed(2)}% YoY
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  disabled={cpiLoading}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-border bg-bg hover:bg-card-hover text-xs font-bold text-ink-muted hover:text-ink cursor-pointer disabled:opacity-50"
                  title="Опресни официалните CPI данни"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${cpiLoading ? 'animate-spin text-indigo-400' : ''}`} />
                  <span>Опресни CPI</span>
                </button>
              </div>

              {cpiError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 flex items-center gap-2.5 text-xs text-rose-300">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{cpiError}</span>
                </div>
              )}

              {/* Input Card */}
              <div className="rounded-2xl bg-bg/60 border border-border p-4 sm:p-5 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                  {/* Amount */}
                  <div className="md:col-span-4 space-y-1.5">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      Начална сума ({ccySym})
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono font-bold text-ink-muted text-sm">
                        {ccySym}
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={histAmount}
                        onChange={(e) => setHistAmount(e.target.value)}
                        className="w-full pl-8 pr-3 py-2.5 rounded-xl bg-card border border-border text-sm font-mono font-bold text-ink focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  {/* From Date */}
                  <div className="md:col-span-3 space-y-1.5">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      От дата
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={fromMonth}
                        onChange={(e) => setFromPart(fromYear, Number(e.target.value))}
                        className="px-2.5 py-2.5 rounded-xl bg-card border border-border text-xs font-bold text-ink focus:outline-none focus:border-indigo-500"
                      >
                        {(monthsForYear.get(fromYear) || [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]).map((m) => (
                          <option key={m} value={m}>
                            {BG_MONTHS[m - 1]}
                          </option>
                        ))}
                      </select>
                      <select
                        value={fromYear}
                        onChange={(e) => setFromPart(Number(e.target.value), fromMonth)}
                        className="px-2.5 py-2.5 rounded-xl bg-card border border-border text-xs font-mono font-bold text-ink focus:outline-none focus:border-indigo-500"
                      >
                        {availableYears.map((yr) => (
                          <option key={yr} value={yr}>
                            {yr}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Swap button */}
                  <div className="md:col-span-1 flex justify-center">
                    <button
                      type="button"
                      onClick={() => {
                        const a = fromYm;
                        setFromYm(toYm);
                        setToYm(a);
                      }}
                      className="p-2.5 rounded-xl bg-card hover:bg-card-hover border border-border text-ink-muted hover:text-indigo-400 transition-colors cursor-pointer"
                      title="Размени началната и крайната дата"
                    >
                      <ArrowLeftRight className="w-4 h-4" />
                    </button>
                  </div>

                  {/* To Date */}
                  <div className="md:col-span-4 space-y-1.5">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      До дата
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={toMonth}
                        onChange={(e) => setToPart(toYear, Number(e.target.value))}
                        className="px-2.5 py-2.5 rounded-xl bg-card border border-border text-xs font-bold text-ink focus:outline-none focus:border-indigo-500"
                      >
                        {(monthsForYear.get(toYear) || [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]).map((m) => (
                          <option key={m} value={m}>
                            {BG_MONTHS[m - 1]}
                          </option>
                        ))}
                      </select>
                      <select
                        value={toYear}
                        onChange={(e) => setToPart(Number(e.target.value), toMonth)}
                        className="px-2.5 py-2.5 rounded-xl bg-card border border-border text-xs font-mono font-bold text-ink focus:outline-none focus:border-indigo-500"
                      >
                        {availableYears.map((yr) => (
                          <option key={yr} value={yr}>
                            {yr}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Quick presets row */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-ink-faint font-semibold mr-1">Бърз период:</span>
                    {[1, 3, 5, 10, 20, 25].map((y) => (
                      <button
                        key={y}
                        type="button"
                        onClick={() => setQuickYearsBack(y)}
                        className="px-2.5 py-1 rounded-lg bg-card hover:bg-indigo-600 hover:text-white border border-border text-ink-muted font-bold transition-colors cursor-pointer"
                      >
                        {y} г.
                      </button>
                    ))}
                    {activeSeries && activeSeries.earliestDate <= '2000-01' && (
                      <button
                        type="button"
                        onClick={() => {
                          setFromYm('2000-01');
                          setToYm(activeSeries.latestDate);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-card hover:bg-indigo-600 hover:text-white border border-border text-ink-muted font-bold transition-colors cursor-pointer"
                      >
                        От 2000
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-ink-faint font-semibold mr-1">Сума:</span>
                    {['100', '1000', '10000', '100000'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setHistAmount(preset)}
                        className="px-2 py-1 rounded-lg bg-card hover:bg-card-hover border border-border text-ink-muted hover:text-ink font-mono font-bold cursor-pointer"
                      >
                        {ccySym}
                        {Number(preset).toLocaleString('en-US')}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Loading skeleton */}
              {cpiLoading && !histResult && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 animate-pulse">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="h-24 rounded-2xl bg-bg/60 border border-border" />
                  ))}
                </div>
              )}

              {/* Results */}
              {histResult && activeSeries && (
                <>
                  {/* Narrative Banner */}
                  <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-400">
                        Резултат по официални CPI данни ({activeSeries.shortLabel})
                      </div>
                      <p className="text-sm sm:text-base font-bold text-ink leading-relaxed">
                        <span className="font-mono text-indigo-400">{formatMoney(histResult.amount, ccySym)}</span> през{' '}
                        <span className="underline decoration-border underline-offset-4">{formatYmBg(fromYm)}</span> има същата покупателна способност като{' '}
                        <span className="font-mono text-emerald-400 text-lg sm:text-xl font-black">
                          {formatMoney(histResult.equivalentValue, ccySym)}
                        </span>{' '}
                        през <span className="underline decoration-border underline-offset-4">{formatYmBg(toYm)}</span>.
                      </p>
                    </div>
                  </div>

                  {/* 4 KPI Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="rounded-2xl bg-bg/60 border border-border p-4 space-y-1">
                      <div className="text-[11px] font-bold text-ink-faint uppercase">Еквивалентна сума</div>
                      <div className="text-xl sm:text-2xl font-black font-mono text-emerald-400">
                        {formatMoney(histResult.equivalentValue, ccySym)}
                      </div>
                      <div className="text-[11px] text-ink-faint">
                        Разлика: {formatMoney(histResult.equivalentValue - histResult.amount, ccySym)}
                      </div>
                    </div>

                    <div className="rounded-2xl bg-bg/60 border border-border p-4 space-y-1">
                      <div className="text-[11px] font-bold text-ink-faint uppercase">Кумулативна инфлация</div>
                      <div
                        className={`text-xl sm:text-2xl font-black font-mono ${
                          histResult.cumulativeInflationPct >= 0 ? 'text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        {histResult.cumulativeInflationPct >= 0 ? '+' : ''}
                        {histResult.cumulativeInflationPct.toFixed(2)}%
                      </div>
                      <div className="text-[11px] font-mono text-ink-faint">
                        CPI: {histResult.vFrom.toFixed(2)} → {histResult.vTo.toFixed(2)}
                      </div>
                    </div>

                    <div className="rounded-2xl bg-bg/60 border border-border p-4 space-y-1">
                      <div className="text-[11px] font-bold text-ink-faint uppercase">Средногодишна (CAGR)</div>
                      <div className="text-xl sm:text-2xl font-black font-mono text-amber-400">
                        {histResult.avgAnnualCagrPct >= 0 ? '+' : ''}
                        {histResult.avgAnnualCagrPct.toFixed(2)}%
                      </div>
                      <div className="text-[11px] text-ink-faint">
                        Период: {histResult.absYears.toFixed(1)} години
                      </div>
                    </div>

                    <div className="rounded-2xl bg-bg/60 border border-border p-4 space-y-1">
                      <div className="text-[11px] font-bold text-ink-faint uppercase">Покупателна сила (в брой)</div>
                      <div className="text-xl sm:text-2xl font-black font-mono text-indigo-400">
                        {formatMoney(histResult.purchasingPowerOfCash, ccySym)}
                      </div>
                      <div className="text-[11px] text-rose-400 font-mono font-bold">
                        {histResult.purchasingPowerLossPct >= 0 ? '-' : '+'}
                        {Math.abs(histResult.purchasingPowerLossPct).toFixed(1)}% реална стойност
                      </div>
                    </div>
                  </div>

                  {/* Chart Section */}
                  {histResult.yearlyTimeline.length >= 2 && (
                    <div className="rounded-2xl bg-bg/50 border border-border p-4 sm:p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-ink">
                          {histChartMode === 'value'
                            ? 'Динамика на покупателната способност във времето'
                            : 'Реална годишна инфлация (% YoY) по години'}
                        </h3>
                        <div className="inline-flex items-center p-0.5 rounded-xl bg-card border border-border text-[11px] font-bold">
                          <button
                            type="button"
                            onClick={() => setHistChartMode('value')}
                            className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                              histChartMode === 'value' ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink'
                            }`}
                          >
                            Стойност ({ccySym})
                          </button>
                          <button
                            type="button"
                            onClick={() => setHistChartMode('yoy')}
                            className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                              histChartMode === 'yoy' ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink'
                            }`}
                          >
                            Годишна % (YoY)
                          </button>
                        </div>
                      </div>

                      <div className="h-[290px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          {histChartMode === 'value' ? (
                            <AreaChart data={histResult.yearlyTimeline} margin={{ top: 8, right: 12, left: 0, bottom: 5 }}>
                              <defs>
                                <linearGradient id="inflEqGrad" x1="0" y1="0" x2="0" y2="1">
                                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                                </linearGradient>
                                <linearGradient id="inflPpGrad" x1="0" y1="0" x2="0" y2="1">
                                  <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.25} />
                                  <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.02} />
                                </linearGradient>
                              </defs>
                              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" vertical={false} />
                              <XAxis dataKey="year" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                              <YAxis
                                orientation="right"
                                tickFormatter={(v) => formatAxisMoney(Number(v), ccySym)}
                                tick={{ fontSize: 11, fill: '#94a3b8' }}
                                axisLine={false}
                                tickLine={false}
                                width={66}
                              />
                              <Tooltip
                                contentStyle={{
                                  backgroundColor: '#0f172a',
                                  border: '1px solid rgba(148,163,184,0.25)',
                                  borderRadius: '12px',
                                  fontSize: '12px',
                                }}
                                labelFormatter={(yr) => `Година ${yr}`}
                                formatter={(val: any, name: any) => [
                                  formatMoney(Number(val), ccySym),
                                  name === 'equivalentValue' ? 'Нужна еквивалентна сума' : 'Покупателна сила на кеш',
                                ]}
                              />
                              <Area
                                type="monotone"
                                dataKey="equivalentValue"
                                stroke="#10b981"
                                strokeWidth={2.5}
                                fill="url(#inflEqGrad)"
                              />
                              <Area
                                type="monotone"
                                dataKey="purchasingPower"
                                stroke="#f43f5e"
                                strokeWidth={2}
                                fill="url(#inflPpGrad)"
                              />
                            </AreaChart>
                          ) : (
                            <BarChart data={histResult.yearlyTimeline} margin={{ top: 8, right: 12, left: 0, bottom: 5 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" vertical={false} />
                              <XAxis dataKey="year" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                              <YAxis
                                orientation="right"
                                tickFormatter={(v) => `${Number(v).toFixed(1)}%`}
                                tick={{ fontSize: 11, fill: '#94a3b8' }}
                                axisLine={false}
                                tickLine={false}
                                width={54}
                              />
                              <ReferenceLine y={0} stroke="rgba(148,163,184,0.4)" />
                              <ReferenceLine y={2} stroke="rgba(16,185,129,0.5)" strokeDasharray="4 4" />
                              <Tooltip
                                contentStyle={{
                                  backgroundColor: '#0f172a',
                                  border: '1px solid rgba(148,163,184,0.25)',
                                  borderRadius: '12px',
                                  fontSize: '12px',
                                }}
                                labelFormatter={(yr) => `Година ${yr}`}
                                formatter={(val: any) => [
                                  val != null ? `${Number(val).toFixed(2)}%` : '—',
                                  'Годишна инфлация (YoY)',
                                ]}
                              />
                              <Bar dataKey="yoyPct" fill="#f43f5e" radius={[4, 4, 0, 0]} maxBarSize={32} />
                            </BarChart>
                          )}
                        </ResponsiveContainer>
                      </div>
                    </div>
                  )}

                  {/* Yearly Breakdown Table */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-ink">
                        Годишна CPI таблица ({histResult.yearlyTimeline.length} години)
                      </h3>
                      <button
                        type="button"
                        onClick={() =>
                          exportCsv(
                            `inflation_${region}_${fromYm}_to_${toYm}.csv`,
                            ['Date', 'CPI Index', 'Annual Inflation %', 'Equivalent Value', 'Cash Purchasing Power'],
                            histResult.yearlyTimeline.map((r) => [
                              r.date,
                              r.cpi.toFixed(3),
                              r.yoyPct != null ? r.yoyPct.toFixed(2) : '',
                              r.equivalentValue.toFixed(2),
                              r.purchasingPower.toFixed(2),
                            ])
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-bg hover:bg-card-hover border border-border text-xs font-bold text-ink cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>CSV</span>
                      </button>
                    </div>

                    <div className="rounded-xl border border-border overflow-hidden">
                      <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
                        <table className="w-full text-xs border-collapse">
                          <thead className="sticky top-0 bg-bg z-10 border-b border-border">
                            <tr className="text-ink-muted font-bold">
                              <th className="py-2.5 px-4 text-left">Период</th>
                              <th className="py-2.5 px-4 text-right">CPI Индекс</th>
                              <th className="py-2.5 px-4 text-right">Годишна инфлация</th>
                              <th className="py-2.5 px-4 text-right">Еквивалентна сума</th>
                              <th className="py-2.5 px-4 text-right">Покупателна сила (кеш)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {[...histResult.yearlyTimeline].reverse().map((r) => (
                              <tr
                                key={r.date}
                                className="border-b last:border-b-0 border-border/40 odd:bg-bg/20 hover:bg-card-hover/60"
                              >
                                <td className="py-2 px-4 font-semibold text-ink whitespace-nowrap">
                                  {formatYmBg(r.date)}
                                </td>
                                <td className="py-2 px-4 text-right font-mono text-ink-muted">
                                  {r.cpi.toFixed(2)}
                                </td>
                                <td
                                  className={`py-2 px-4 text-right font-mono font-bold ${
                                    r.yoyPct == null
                                      ? 'text-ink-faint'
                                      : r.yoyPct > 3
                                        ? 'text-rose-400'
                                        : r.yoyPct < 0
                                          ? 'text-emerald-400'
                                          : 'text-amber-400'
                                  }`}
                                >
                                  {r.yoyPct != null ? `${r.yoyPct >= 0 ? '+' : ''}${r.yoyPct.toFixed(2)}%` : '—'}
                                </td>
                                <td className="py-2 px-4 text-right font-mono font-bold text-emerald-400 whitespace-nowrap">
                                  {formatMoney(r.equivalentValue, ccySym)}
                                </td>
                                <td className="py-2 px-4 text-right font-mono font-bold text-indigo-400 whitespace-nowrap">
                                  {formatMoney(r.purchasingPower, ccySym)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>

                  {/* Official source footer */}
                  <div className="pt-2 border-t border-border/50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-faint">
                    <span>
                      Източник: <strong className="text-ink-muted">{activeSeries.source}</strong>
                    </span>
                    <span className="font-mono">
                      Налични данни: {activeSeries.earliestDate} — {activeSeries.latestDate}
                    </span>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════ */}
          {/* TAB 2: FORWARD FLAT-RATE INFLATION PROJECTOR                   */}
          {/* ═══════════════════════════════════════════════════════════════ */}
          {activeTab === 'forward' && (
            <div className="space-y-6">
              <div className="rounded-2xl bg-bg/60 border border-border p-4 sm:p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold uppercase text-ink-muted">Валута</label>
                    <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-card border border-border">
                      {(['€', '$', '£', 'лв.'] as FlatCurrency[]).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setFwdCurrency(c)}
                          className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                            fwdCurrency === c ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold uppercase text-ink-muted">
                      Начална сума ({fwdCurrency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={fwdAmount}
                      onChange={(e) => setFwdAmount(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-card border border-border text-sm font-mono font-bold text-ink focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold uppercase text-ink-muted">
                      Годишна инфлация (%)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      value={fwdRate}
                      onChange={(e) => setFwdRate(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-card border border-border text-sm font-mono font-bold text-ink focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold uppercase text-ink-muted">
                      Период (години)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={fwdYears}
                      onChange={(e) => setFwdYears(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-card border border-border text-sm font-mono font-bold text-ink focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                {/* Quick Presets */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-ink-faint font-semibold">Сценарии:</span>
                    {[
                      { label: '2% (цел ЕЦБ/Фед)', val: '2.0' },
                      { label: '3% (истор. средна)', val: '3.0' },
                      { label: '5% (повишена)', val: '5.0' },
                      { label: '8% (висока)', val: '8.0' },
                    ].map((p) => (
                      <button
                        key={p.val}
                        type="button"
                        onClick={() => setFwdRate(p.val)}
                        className="px-2.5 py-1 rounded-lg bg-card hover:bg-indigo-600 hover:text-white border border-border text-ink-muted font-bold cursor-pointer transition-colors"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFwdAmount('10000');
                      setFwdRate('3.0');
                      setFwdYears('10');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-card hover:bg-card-hover border border-border text-ink-muted hover:text-ink font-bold cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Нулирай</span>
                  </button>
                </div>
              </div>

              {/* 4 KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-2xl bg-bg/60 border border-border p-4 space-y-1">
                  <div className="text-[11px] font-bold text-ink-faint uppercase">
                    Нужна сума след {fwdResult.yrs} г.
                  </div>
                  <div className="text-xl sm:text-2xl font-black font-mono text-emerald-400">
                    {formatMoney(fwdResult.futureEquivalentCost, fwdCurrency)}
                  </div>
                  <div className="text-[11px] text-ink-faint">За да купиш същото като днес</div>
                </div>

                <div className="rounded-2xl bg-bg/60 border border-border p-4 space-y-1">
                  <div className="text-[11px] font-bold text-ink-faint uppercase">
                    Стойност на кеш след {fwdResult.yrs} г.
                  </div>
                  <div className="text-xl sm:text-2xl font-black font-mono text-rose-400">
                    {formatMoney(fwdResult.futurePurchasingPower, fwdCurrency)}
                  </div>
                  <div className="text-[11px] text-ink-faint">В днешна покупателна сила</div>
                </div>

                <div className="rounded-2xl bg-bg/60 border border-border p-4 space-y-1">
                  <div className="text-[11px] font-bold text-ink-faint uppercase">Загуба на покупателна сила</div>
                  <div className="text-xl sm:text-2xl font-black font-mono text-rose-400">
                    -{fwdResult.purchasingPowerLossPct.toFixed(2)}%
                  </div>
                  <div className="text-[11px] text-ink-faint">Ако парите стоят неинвестирани</div>
                </div>

                <div className="rounded-2xl bg-bg/60 border border-border p-4 space-y-1">
                  <div className="text-[11px] font-bold text-ink-faint uppercase">Кумулативно поскъпване</div>
                  <div className="text-xl sm:text-2xl font-black font-mono text-amber-400">
                    +{fwdResult.cumulativePriceRisePct.toFixed(2)}%
                  </div>
                  <div className="text-[11px] text-ink-faint">При {fwdResult.ratePct.toFixed(2)}% годишно</div>
                </div>
              </div>

              {/* Dual Projection Chart */}
              <div className="rounded-2xl bg-bg/50 border border-border p-4 sm:p-5 space-y-3">
                <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-ink">
                  Прогноза: Нужна сума vs Реална стойност на парите в брой
                </h3>
                <div className="h-[290px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={fwdResult.rows} margin={{ top: 8, right: 12, left: 0, bottom: 5 }}>
                      <defs>
                        <linearGradient id="fwdCostGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id="fwdPpGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" vertical={false} />
                      <XAxis dataKey="calendarYear" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                      <YAxis
                        orientation="right"
                        tickFormatter={(v) => formatAxisMoney(Number(v), fwdCurrency)}
                        tick={{ fontSize: 11, fill: '#94a3b8' }}
                        axisLine={false}
                        tickLine={false}
                        width={68}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          border: '1px solid rgba(148,163,184,0.25)',
                          borderRadius: '12px',
                          fontSize: '12px',
                        }}
                        labelFormatter={(yr) => `Година ${yr}`}
                        formatter={(val: any, name: any) => [
                          formatMoney(Number(val), fwdCurrency),
                          name === 'equivalentCost' ? 'Нужна сума за същата стойност' : 'Реална стойност на кеш',
                        ]}
                      />
                      <Area type="monotone" dataKey="equivalentCost" stroke="#10b981" strokeWidth={2.5} fill="url(#fwdCostGrad)" />
                      <Area type="monotone" dataKey="purchasingPower" stroke="#f43f5e" strokeWidth={2.5} fill="url(#fwdPpGrad)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Forward Yearly Table */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-ink">
                    Годишна прогнозна таблица
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      exportCsv(
                        `forward_inflation_${fwdResult.yrs}y_${fwdResult.ratePct}pct.csv`,
                        ['Year', 'Calendar Year', 'Equivalent Cost', 'Cash Purchasing Power', 'Cumulative Inflation %', 'Purchasing Power Loss %'],
                        fwdResult.rows.map((r) => [
                          r.year,
                          r.calendarYear,
                          r.equivalentCost.toFixed(2),
                          r.purchasingPower.toFixed(2),
                          r.cumulativePct.toFixed(2),
                          r.lossPct.toFixed(2),
                        ])
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-bg hover:bg-card-hover border border-border text-xs font-bold text-ink cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV</span>
                  </button>
                </div>
                <div className="rounded-xl border border-border overflow-hidden">
                  <div className="overflow-x-auto max-h-[320px] overflow-y-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead className="sticky top-0 bg-bg z-10 border-b border-border text-ink-muted font-bold">
                        <tr>
                          <th className="py-2.5 px-4 text-left">Година</th>
                          <th className="py-2.5 px-4 text-right">Нужна еквивалентна сума</th>
                          <th className="py-2.5 px-4 text-right">Покупателна сила (кеш)</th>
                          <th className="py-2.5 px-4 text-right">Кумул. инфлация</th>
                          <th className="py-2.5 px-4 text-right">Загуба на стойност</th>
                        </tr>
                      </thead>
                      <tbody>
                        {fwdResult.rows.map((r) => (
                          <tr key={r.year} className="border-b last:border-b-0 border-border/40 odd:bg-bg/20">
                            <td className="py-2 px-4 font-semibold text-ink">
                              {r.calendarYear} <span className="text-ink-faint font-mono">(+{r.year} г.)</span>
                            </td>
                            <td className="py-2 px-4 text-right font-mono font-bold text-emerald-400">
                              {formatMoney(r.equivalentCost, fwdCurrency)}
                            </td>
                            <td className="py-2 px-4 text-right font-mono font-bold text-rose-400">
                              {formatMoney(r.purchasingPower, fwdCurrency)}
                            </td>
                            <td className="py-2 px-4 text-right font-mono text-amber-400">
                              +{r.cumulativePct.toFixed(2)}%
                            </td>
                            <td className="py-2 px-4 text-right font-mono text-rose-400">
                              -{r.lossPct.toFixed(2)}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════ */}
          {/* TAB 3: BACKWARD FLAT-RATE INFLATION CALCULATOR                 */}
          {/* ═══════════════════════════════════════════════════════════════ */}
          {activeTab === 'backward' && (
            <div className="space-y-6">
              <div className="rounded-2xl bg-bg/60 border border-border p-4 sm:p-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold uppercase text-ink-muted">Валута</label>
                    <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-card border border-border">
                      {(['€', '$', '£', 'лв.'] as FlatCurrency[]).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setBwdCurrency(c)}
                          className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                            bwdCurrency === c ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold uppercase text-ink-muted">
                      Сума днес ({bwdCurrency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={bwdAmount}
                      onChange={(e) => setBwdAmount(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-card border border-border text-sm font-mono font-bold text-ink focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold uppercase text-ink-muted">
                      Средна годишна инфлация (%)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      value={bwdRate}
                      onChange={(e) => setBwdRate(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-card border border-border text-sm font-mono font-bold text-ink focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold uppercase text-ink-muted">
                      Преди колко години
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={bwdYears}
                      onChange={(e) => setBwdYears(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-card border border-border text-sm font-mono font-bold text-ink focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>

              {/* Result Banner */}
              <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-4 sm:p-5">
                <p className="text-sm sm:text-base font-bold text-ink">
                  Днешните <span className="font-mono text-indigo-400">{formatMoney(bwdResult.amt, bwdCurrency)}</span> при средна инфлация{' '}
                  <span className="font-mono text-amber-400">{bwdResult.ratePct.toFixed(2)}%</span> са се равнявали на{' '}
                  <span className="font-mono text-emerald-400 text-lg sm:text-xl font-black">
                    {formatMoney(bwdResult.pastValue, bwdCurrency)}
                  </span>{' '}
                  преди {bwdResult.yrs} години.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-2xl bg-bg/60 border border-border p-4 space-y-1">
                  <div className="text-[11px] font-bold text-ink-faint uppercase">Еквивалент преди {bwdResult.yrs} г.</div>
                  <div className="text-2xl font-black font-mono text-emerald-400">
                    {formatMoney(bwdResult.pastValue, bwdCurrency)}
                  </div>
                </div>
                <div className="rounded-2xl bg-bg/60 border border-border p-4 space-y-1">
                  <div className="text-[11px] font-bold text-ink-faint uppercase">Натрупана разлика</div>
                  <div className="text-2xl font-black font-mono text-indigo-400">
                    {formatMoney(bwdResult.diffAmount, bwdCurrency)}
                  </div>
                </div>
                <div className="rounded-2xl bg-bg/60 border border-border p-4 space-y-1">
                  <div className="text-[11px] font-bold text-ink-faint uppercase">Кумулативна инфлация</div>
                  <div className="text-2xl font-black font-mono text-rose-400 flex items-center gap-1">
                    <TrendingDown className="w-5 h-5" />
                    <span>+{bwdResult.cumulativeRisePct.toFixed(2)}%</span>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-bg/50 border border-border p-4 sm:p-5 space-y-3">
                <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-ink">
                  Еквивалентна стойност назад във времето
                </h3>
                <div className="h-[260px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={bwdResult.rows} margin={{ top: 8, right: 12, left: 0, bottom: 5 }}>
                      <defs>
                        <linearGradient id="bwdGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#6366f1" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#6366f1" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" vertical={false} />
                      <XAxis dataKey="calendarYear" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                      <YAxis
                        orientation="right"
                        tickFormatter={(v) => formatAxisMoney(Number(v), bwdCurrency)}
                        tick={{ fontSize: 11, fill: '#94a3b8' }}
                        axisLine={false}
                        tickLine={false}
                        width={68}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          border: '1px solid rgba(148,163,184,0.25)',
                          borderRadius: '12px',
                          fontSize: '12px',
                        }}
                        labelFormatter={(yr) => `Година ${yr}`}
                        formatter={(val: any) => [formatMoney(Number(val), bwdCurrency), 'Еквивалентна стойност']}
                      />
                      <Area type="monotone" dataKey="equivalentValue" stroke="#6366f1" strokeWidth={2.5} fill="url(#bwdGrad)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
