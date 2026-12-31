import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLanguage } from '../contexts/LanguageContext';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import {
  BarChart2,
  ChevronRight,
  ChevronDown,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Download,
  ExternalLink,
  RefreshCw,
  Search,
  AlertTriangle,
  Info,
  X,
  ArrowLeft,
  FileSpreadsheet,
  FileText,
} from 'lucide-react';
import type {
  MetricDataPoint,
  MetricGroup,
  MetricSeries,
  SingleMetricPage,
  StockMetricsResponse,
} from '../utils/stockMetricsFetcher';
import FinancialGrowthSummary, { computeFinancialGrowthStats } from './FinancialGrowthSummary';

interface Props {
  ticker: string;
  companyName: string;
  exchange?: string;
}

type FrequencyMode = 'ttm' | 'quarterly';
type ChartViewMode = 'latest' | 'growth' | 'pct';
type RangeMode = '1Y' | '3Y' | '5Y' | 'ALL';

const SERIES_PALETTE = [
  '#3b82f6', // blue
  '#10b981', // emerald
  '#f59e0b', // amber
  '#8b5cf6', // violet
  '#ec4899', // pink
  '#06b6d4', // cyan
  '#f97316', // orange
  '#14b8a6', // teal
  '#ef4444', // rose
  '#a855f7', // purple
];

function getCcySymbol(ccy: string | undefined): string {
  const c = (ccy || 'USD').toUpperCase();
  if (c === 'USD') return '$';
  if (c === 'EUR') return '€';
  if (c === 'GBP') return '£';
  if (c === 'JPY' || c === 'CNY') return '¥';
  if (c === 'CHF') return 'CHF ';
  if (c === 'CAD') return 'C$';
  if (c === 'AUD') return 'A$';
  return `${c} `;
}

function formatDateHeader(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
}

function formatAxisDate(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  const mon = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(d);
  const yr = String(d.getUTCFullYear()).slice(-2);
  return `${mon} '${yr}`;
}

function formatMetricVal(
  val: number | null | undefined,
  valueType: 'CURRENCY' | 'PERCENT' | 'NUMBER',
  ccySym = '$',
  options?: { withCurrencyPrefix?: boolean; signed?: boolean }
): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const sign = val < 0 ? '-' : options?.signed && val > 0 ? '+' : '';
  const abs = Math.abs(val);

  if (valueType === 'PERCENT') {
    return `${sign}${abs.toFixed(2)}%`;
  }

  const prefix = valueType === 'CURRENCY' && options?.withCurrencyPrefix ? ccySym : '';
  if (abs >= 1e12) return `${sign}${prefix}${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}${prefix}${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}${prefix}${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e4) return `${sign}${prefix}${(abs / 1e3).toFixed(2)}K`;
  if (Number.isInteger(abs) && abs >= 100) return `${sign}${prefix}${abs.toLocaleString('en-US')}`;
  return `${sign}${prefix}${abs.toFixed(2)}`;
}

function formatAxisTick(val: number, valueType: 'CURRENCY' | 'PERCENT' | 'NUMBER'): string {
  if (!Number.isFinite(val)) return '';
  if (valueType === 'PERCENT') return `${val.toFixed(0)}%`;
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs === 0) return '0';
  if (abs >= 1e12) return `${sign}${(abs / 1e12).toFixed(1)}T`;
  if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(abs >= 100e9 ? 0 : 1)}B`;
  if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(abs >= 100e6 ? 0 : 1)}M`;
  if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(0)}K`;
  return `${sign}${abs.toFixed(abs < 10 ? 1 : 0)}`;
}

function getSeriesPoints(series: MetricSeries, freq: FrequencyMode, useAnnual = false): MetricDataPoint[] {
  if (useAnnual && series.annual && series.annual.length > 0) return series.annual;
  if (freq === 'quarterly') {
    if (series.quarterly.length > 0) return series.quarterly;
    if (series.trailing.length > 0) return series.trailing;
    return series.annual || [];
  }
  if (series.trailing.length > 0) return series.trailing;
  if (series.quarterly.length > 0) return series.quarterly;
  return series.annual || [];
}

function filterDatesByRange(dates: string[], range: RangeMode, isAnnual = false): string[] {
  if (range === 'ALL' || dates.length === 0) return dates;
  const years = range === '1Y' ? 1 : range === '3Y' ? 3 : 5;
  const maxCount = isAnnual ? years + 1 : years * 4;
  return dates.slice(0, maxCount);
}

function downloadDelimitedFile(filename: string, headers: string[], rows: string[][], asExcel = false) {
  const esc = (cell: string) => `"${String(cell ?? '').replace(/"/g, '""')}"`;
  const sep = asExcel ? '\t' : ',';
  const body = [headers.map(esc).join(sep), ...rows.map((r) => r.map(esc).join(sep))].join('\n');
  const bom = '\uFEFF';
  const mime = asExcel ? 'application/vnd.ms-excel;charset=utf-8;' : 'text/csv;charset=utf-8;';
  const blob = new Blob([bom + body], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function StockMetricsView({ ticker, companyName, exchange }: Props) {
  const { locale, tx } = useLanguage();
  const [data, setData] = useState<StockMetricsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  // Navigation inside Metrics tab: 'overview' | group:<id> | single:<slug>
  const [activeView, setActiveView] = useState<string>('overview');
  const [freq, setFreq] = useState<FrequencyMode>('ttm');
  const [chartMode, setChartMode] = useState<ChartViewMode>('latest');
  const [range, setRange] = useState<RangeMode>('5Y');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [hiddenSeries, setHiddenSeries] = useState<Set<string>>(new Set());
  const [downloadMenuOpen, setDownloadMenuOpen] = useState<boolean>(false);

  // Sort state for History tables
  const [sortCol, setSortCol] = useState<string>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Inline modal chart when clicking bar-chart icon on any Overview row
  const [modalSeries, setModalSeries] = useState<{ series: MetricSeries; group: MetricGroup } | null>(null);

  // Fetch live metrics whenever ticker changes
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setActiveView('overview');
    setSearchQuery('');
    setHiddenSeries(new Set());
    setModalSeries(null);

    const qs = new URLSearchParams({ ticker });
    if (companyName) qs.set('name', companyName);

    fetch(`/api/stock-metrics?${qs.toString()}`)
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
        return json as StockMetricsResponse;
      })
      .then((json) => {
        if (cancelled) return;
        setData(json);
        if (!json.hasTrailing && json.hasQuarterly) setFreq('quarterly');
        else setFreq('ttm');
        setLoading(false);
      })
      .catch((err: any) => {
        if (cancelled) return;
        setError(err?.message || tx('Грешка при зареждане на оперативните метрики', 'Error loading operational metrics'));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [ticker, companyName, reloadNonce]);

  // Reset detail-view controls when switching sub-views
  useEffect(() => {
    setChartMode('latest');
    setRange('5Y');
    setHiddenSeries(new Set());
    setSortCol('date');
    setSortDir('desc');
    setDownloadMenuOpen(false);
  }, [activeView]);

  // ESC closes row chart modal or download menu
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModalSeries(null);
        setDownloadMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const ccySym = useMemo(() => getCcySymbol(data?.currency), [data?.currency]);

  // Sub-navigation breakdown groups (those with detail views)
  const navGroups = useMemo(() => {
    if (!data?.groups) return [];
    return data.groups.filter((g) => g.slug !== null && g.detailSeries.length > 0);
  }, [data?.groups]);

  const activeGroup: MetricGroup | null = useMemo(() => {
    if (!data?.groups || !activeView.startsWith('group:')) return null;
    const id = activeView.slice(6);
    return data.groups.find((g) => g.id === id || g.slug === id) || null;
  }, [data?.groups, activeView]);

  const activeSinglePage: SingleMetricPage | null = useMemo(() => {
    if (!data?.singlePages || !activeView.startsWith('single:')) return null;
    const slug = activeView.slice(7);
    return data.singlePages.find((s) => s.slug === slug) || null;
  }, [data?.singlePages, activeView]);

  const filteredOverviewGroups = useMemo(() => {
    if (!data?.groups) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return data.groups;
    return data.groups
      .map((g) => {
        if (g.title.toLowerCase().includes(q)) return g;
        const matchedRows = g.rows.filter((r) => r.name.toLowerCase().includes(q));
        if (matchedRows.length === 0) return null;
        return { ...g, rows: matchedRows };
      })
      .filter((g): g is MetricGroup => g !== null);
  }, [data?.groups, searchQuery]);

  // ─── Export Handlers ───
  const handleDownloadOverview = useCallback(
    (asExcel: boolean) => {
      if (!data) return;
      const allDatesSet = new Set<string>();
      for (const g of data.groups) {
        for (const r of g.rows) {
          for (const p of getSeriesPoints(r, freq, g.hasAnnualOnly)) {
            allDatesSet.add(p.date);
          }
        }
      }
      const dates = Array.from(allDatesSet).sort((a, b) => b.localeCompare(a));
      const headers = ['Group', 'Metric', ...dates.map(formatDateHeader)];
      const rows: string[][] = [];
      for (const g of data.groups) {
        for (const r of g.rows) {
          const pts = getSeriesPoints(r, freq, g.hasAnnualOnly);
          const map = new Map(pts.map((p) => [p.date, p.value]));
          rows.push([
            g.title,
            r.name,
            ...dates.map((dt) => {
              const v = map.get(dt);
              return v !== undefined && v !== null ? String(v) : '';
            }),
          ]);
        }
      }
      const ext = asExcel ? 'xls' : 'csv';
      downloadDelimitedFile(`${data.ticker}_metrics_${freq}.${ext}`, headers, rows, asExcel);
      setDownloadMenuOpen(false);
    },
    [data, freq]
  );

  // ─── Active Breakdown Detail Data ───
  const breakdownState = useMemo(() => {
    if (!activeGroup) return null;
    const seriesList = activeGroup.detailSeries;
    const isAnnual = activeGroup.hasAnnualOnly;

    const dateSet = new Set<string>();
    const seriesMaps = seriesList.map((s) => {
      const pts = getSeriesPoints(s, freq, isAnnual);
      const map = new Map<string, MetricDataPoint>();
      for (const p of pts) {
        dateSet.add(p.date);
        map.set(p.date, p);
      }
      return { series: s, map };
    });

    const allDatesDesc = Array.from(dateSet).sort((a, b) => b.localeCompare(a));
    const filteredDatesDesc = filterDatesByRange(allDatesDesc, range, isAnnual);
    const chartDatesAsc = [...filteredDatesDesc].reverse();

    const chartData = chartDatesAsc.map((dt) => {
      const row: Record<string, any> = {
        date: dt,
        label: formatAxisDate(dt),
        fullDate: formatDateHeader(dt),
      };

      let total = 0;
      for (const { series, map } of seriesMaps) {
        const pt = map.get(dt);
        if (pt?.value != null && !hiddenSeries.has(series.name)) {
          total += Math.max(0, pt.value);
        }
      }

      for (const { series, map } of seriesMaps) {
        const pt = map.get(dt);
        if (chartMode === 'latest') {
          row[series.name] = pt?.value ?? null;
        } else if (chartMode === 'growth') {
          row[series.name] = pt?.growth != null ? parseFloat(pt.growth.toFixed(2)) : null;
        } else {
          // % of Total (keep unrounded float so stacked series sum cleanly to 100%)
          row[series.name] =
            pt?.value != null && total > 0 ? (Math.max(0, pt.value) / total) * 100 : 0;
        }
      }
      return row;
    });

    // History table rows (always base values matching StockAnalysis)
    const tableRows = filteredDatesDesc.map((dt) => {
      const vals: Record<string, number | null> = {};
      let sum = 0;
      let hasAny = false;
      for (const { series, map } of seriesMaps) {
        const v = map.get(dt)?.value ?? null;
        vals[series.name] = v;
        if (v !== null) {
          sum += v;
          hasAny = true;
        }
      }
      return { date: dt, values: vals, total: hasAny ? sum : null };
    });

    const sortedTableRows = [...tableRows].sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1;
      if (sortCol === 'date') return a.date.localeCompare(b.date) * dir;
      if (sortCol === '__total') {
        return ((a.total ?? -Infinity) - (b.total ?? -Infinity)) * dir;
      }
      const va = a.values[sortCol] ?? -Infinity;
      const vb = b.values[sortCol] ?? -Infinity;
      return (va - vb) * dir;
    });

    const primaryValueType: 'CURRENCY' | 'PERCENT' | 'NUMBER' =
      chartMode === 'growth' || chartMode === 'pct' || activeGroup.isMarginGroup
        ? 'PERCENT'
        : seriesList[0]?.valueType || 'CURRENCY';

    return {
      seriesList,
      chartData,
      sortedTableRows,
      primaryValueType,
      totalPeriodsAvailable: allDatesDesc.length,
    };
  }, [activeGroup, freq, range, chartMode, hiddenSeries, sortCol, sortDir]);

  const handleDownloadBreakdown = useCallback(
    (asExcel: boolean) => {
      if (!data || !activeGroup || !breakdownState) return;
      const cols = breakdownState.seriesList.map((s) => s.name);
      const headers = ['Date', ...cols, ...(activeGroup.supportsPctOfTotal ? ['Total'] : [])];
      const rows = breakdownState.sortedTableRows.map((r) => [
        formatDateHeader(r.date),
        ...cols.map((c) => (r.values[c] !== null && r.values[c] !== undefined ? String(r.values[c]) : '')),
        ...(activeGroup.supportsPctOfTotal ? [r.total !== null ? String(r.total) : ''] : []),
      ]);
      const ext = asExcel ? 'xls' : 'csv';
      downloadDelimitedFile(`${data.ticker}_${activeGroup.id}_${freq}.${ext}`, headers, rows, asExcel);
      setDownloadMenuOpen(false);
    },
    [data, activeGroup, breakdownState, freq]
  );

  // ─── Active Single Metric Detail Data ───
  const singleMetricState = useMemo(() => {
    if (!activeSinglePage) return null;
    const isSnapshot = activeSinglePage.type === 'snapshot';
    const ptsDesc =
      freq === 'quarterly' || isSnapshot
        ? activeSinglePage.quarterly.length > 0
          ? activeSinglePage.quarterly
          : activeSinglePage.trailing
        : activeSinglePage.trailing.length > 0
          ? activeSinglePage.trailing
          : activeSinglePage.quarterly;

    const allDates = ptsDesc.map((p) => p.date);
    const allowedDates = new Set(filterDatesByRange(allDates, range, false));
    const filteredDesc = ptsDesc.filter((p) => allowedDates.has(p.date));
    const chartAsc = [...filteredDesc].reverse().map((p) => ({
      date: p.date,
      label: formatAxisDate(p.date),
      fullDate: formatDateHeader(p.date),
      value: chartMode === 'growth' ? (p.growth != null ? parseFloat(p.growth.toFixed(2)) : null) : p.value,
      rawValue: p.value,
      change: p.change,
      growth: p.growth,
    }));

    const sortedRows = [...filteredDesc].sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1;
      if (sortCol === 'date') return a.date.localeCompare(b.date) * dir;
      if (sortCol === 'value') return ((a.value ?? -Infinity) - (b.value ?? -Infinity)) * dir;
      if (sortCol === 'change') return ((a.change ?? -Infinity) - (b.change ?? -Infinity)) * dir;
      if (sortCol === 'growth') return ((a.growth ?? -Infinity) - (b.growth ?? -Infinity)) * dir;
      return 0;
    });

    // Growth summary (Total Growth & CAGR) from all real points
    const periodMap: Record<string, number | null> = {};
    const endDateMap: Record<string, string> = {};
    for (const p of ptsDesc) {
      periodMap[p.date] = p.value;
      endDateMap[p.date] = p.date;
    }
    const growthRows = computeFinancialGrowthStats({
      values: periodMap,
      periods: ptsDesc.map((p) => p.date),
      periodEndDates: endDateMap,
      frequency: 'quarterly',
    });

    return {
      isSnapshot,
      latestPoint: ptsDesc[0] || null,
      chartAsc,
      sortedRows,
      growthRows,
      valueType: chartMode === 'growth' ? ('PERCENT' as const) : activeSinglePage.valueType,
    };
  }, [activeSinglePage, freq, range, chartMode, sortCol, sortDir]);

  const handleDownloadSingle = useCallback(
    (asExcel: boolean) => {
      if (!data || !activeSinglePage || !singleMetricState) return;
      const headers = ['Period Ending', 'Value', 'Change', 'Growth (%)'];
      const rows = singleMetricState.sortedRows.map((r) => [
        formatDateHeader(r.date),
        r.value !== null ? String(r.value) : '',
        r.change !== null ? String(r.change) : '',
        r.growth !== null ? r.growth.toFixed(2) : '',
      ]);
      const ext = asExcel ? 'xls' : 'csv';
      downloadDelimitedFile(`${data.ticker}_${activeSinglePage.slug}.${ext}`, headers, rows, asExcel);
      setDownloadMenuOpen(false);
    },
    [data, activeSinglePage, singleMetricState]
  );

  // ─── Inline Row Chart Modal Data ───
  const modalChartState = useMemo(() => {
    if (!modalSeries) return null;
    const { series, group } = modalSeries;
    const ptsDesc = getSeriesPoints(series, freq, group.hasAnnualOnly);
    const chartAsc = [...ptsDesc].reverse().map((p) => ({
      date: p.date,
      label: group.hasAnnualOnly ? p.date.slice(0, 4) : formatAxisDate(p.date),
      fullDate: formatDateHeader(p.date),
      value: p.value,
      growth: p.growth,
    }));

    const valMap: Record<string, number | null> = {};
    const dateMap: Record<string, string> = {};
    for (const p of ptsDesc) {
      valMap[p.date] = p.value;
      dateMap[p.date] = p.date;
    }
    const growthRows = !series.isGrowthRow
      ? computeFinancialGrowthStats({
          values: valMap,
          periods: ptsDesc.map((p) => p.date),
          periodEndDates: dateMap,
          frequency: group.hasAnnualOnly ? 'annual' : 'quarterly',
        })
      : [];

    return {
      latest: ptsDesc[0] || null,
      chartAsc,
      growthRows,
    };
  }, [modalSeries, freq]);

  const toggleSort = (col: string) => {
    if (sortCol === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortCol(col);
      setSortDir('desc');
    }
  };

  const renderSortIcon = (col: string) => {
    if (sortCol !== col) return <ArrowUpDown className="w-3 h-3 opacity-40 inline ml-1" />;
    return sortDir === 'desc' ? (
      <ArrowDown className="w-3 h-3 text-indigo-400 inline ml-1" />
    ) : (
      <ArrowUp className="w-3 h-3 text-indigo-400 inline ml-1" />
    );
  };

  const toggleSeriesVisibility = (name: string) => {
    setHiddenSeries((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  // Operating Metrics summary items for Single Metric sidebar
  const operatingSummaryRows = useMemo(() => {
    if (!data?.groups) return [];
    const opGroup = data.groups.find((g) => g.isOperatingGroup);
    if (opGroup) return opGroup.detailSeries;
    return data.singlePages.map((sp) => ({
      name: sp.name,
      category: sp.category,
      type: sp.type,
      valueType: sp.valueType,
      isGrowthRow: false,
      singlePageSlug: sp.slug,
      definition: sp.definition,
      trailing: sp.trailing,
      quarterly: sp.quarterly,
    }));
  }, [data]);

  return (
    <div className="space-y-5">
      {/* ─── Sub-Navigation Bar (Exact StockAnalysis Metric Groups Navigation) ─── */}
      {!loading && data && (
        <nav
          aria-label="Metric groups navigation"
          className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-border/60"
        >
          <button
            type="button"
            onClick={() => setActiveView('overview')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
              activeView === 'overview'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-ink-muted hover:text-ink hover:bg-card-hover'
            }`}
          >
            Metrics
          </button>
          {navGroups.map((g) => {
            const viewKey = `group:${g.id}`;
            const isActive = activeView === viewKey;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => setActiveView(viewKey)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-ink-muted hover:text-ink hover:bg-card-hover'
                }`}
              >
                {g.title}
              </button>
            );
          })}
        </nav>
      )}

      {/* ─── Loading Skeleton ─── */}
      {loading && (
        <div className="space-y-4 animate-pulse">
          <div className="flex items-center justify-between gap-4">
            <div className="h-6 w-64 rounded bg-border/60" />
            <div className="h-8 w-44 rounded-lg bg-border/50" />
          </div>
          {[0, 1, 2].map((i) => (
            <div key={i} className="rounded-xl bg-card border border-border/70 p-4 space-y-3">
              <div className="h-4 w-48 rounded bg-border/60" />
              <div className="space-y-2">
                {Array.from({ length: 4 }).map((_, r) => (
                  <div key={r} className="flex justify-between gap-4">
                    <div className="h-3.5 w-44 rounded bg-border/40" />
                    <div className="flex gap-4">
                      <div className="h-3.5 w-14 rounded bg-border/40" />
                      <div className="h-3.5 w-14 rounded bg-border/40" />
                      <div className="h-3.5 w-14 rounded bg-border/40" />
                      <div className="h-3.5 w-14 rounded bg-border/40" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ─── Error State ─── */}
      {!loading && error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{tx(`Неуспешно зареждане на оперативните метрики за ${ticker}:`, `Failed to load operating metrics for ${ticker}:`)} {error}</span>
          </div>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
          >
            {tx('Опитай отново', 'Retry')}
          </button>
        </div>
      )}

      {/* ─── Empty State ─── */}
      {!loading && !error && data && data.groups.length === 0 && (
        <div className="rounded-2xl border border-border bg-card p-8 text-center space-y-2">
          <BarChart2 className="w-8 h-8 text-ink-faint mx-auto" />
          <div className="text-sm font-bold text-ink">{tx(`Няма публикувани оперативни метрики за ${data.ticker}`, `No operating metrics published for ${data.ticker}`)}</div>
          <p className="text-xs text-ink-faint max-w-md mx-auto">
            {tx('За тази компания не са налични сегментни или оперативни разбивки от TipRanks / Yahoo Finance.', 'Segment or operating breakdowns are not available for this company.')}
          </p>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* VIEW 1: OVERVIEW (`Metrics` — all groups in scrollable tables) */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      {!loading && !error && data && data.groups.length > 0 && activeView === 'overview' && (
        <div className="space-y-6">
          {/* Header & Toolbar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-ink tracking-tight">
                  {data.companyName} Operating Metrics
                </h2>
                <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
                  {data.ticker}
                </span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-bg text-ink-faint border border-border/60">
                  {[exchange || data.exchange, data.currency].filter(Boolean).join(' • ')}
                </span>
              </div>
              <p className="text-[11px] text-ink-faint mt-0.5">
                {tx(
                  'Реални оперативни KPI показатели, приходи по сегменти, география и разходи — без измислени стойности и без платени ограничения',
                  'Real operating KPIs, revenue by segment, geography, and expenses — live verified data'
                )}
              </p>
            </div>

            {/* Right controls: Search + Quarterly/TTM + Download + Refresh */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-ink-faint absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={tx('Търси метрика...', 'Search metric...')}
                  className="pl-8 pr-3 py-1.5 w-44 sm:w-52 rounded-xl bg-bg border border-border text-xs text-ink placeholder:text-ink-faint focus:outline-none focus:border-indigo-500"
                />
              </div>

              {(data.hasQuarterly || data.hasTrailing) && (
                <div className="inline-flex items-center p-0.5 rounded-xl bg-bg border border-border text-xs font-bold">
                  <button
                    type="button"
                    disabled={!data.hasQuarterly}
                    onClick={() => setFreq('quarterly')}
                    className={`px-3 py-1 rounded-lg transition-colors cursor-pointer disabled:opacity-40 ${
                      freq === 'quarterly'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    Quarterly
                  </button>
                  <button
                    type="button"
                    disabled={!data.hasTrailing}
                    onClick={() => setFreq('ttm')}
                    className={`px-3 py-1 rounded-lg transition-colors cursor-pointer disabled:opacity-40 ${
                      freq === 'ttm'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    TTM
                  </button>
                </div>
              )}

              {/* Download dropdown (FREE CSV & Excel) */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setDownloadMenuOpen((o) => !o)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-bg hover:bg-card-hover border border-border text-xs font-bold text-ink transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                  <ChevronDown className="w-3 h-3 opacity-70" />
                </button>
                {downloadMenuOpen && (
                  <div className="absolute right-0 mt-1.5 w-48 rounded-xl bg-card border border-border shadow-xl py-1 z-30">
                    <button
                      type="button"
                      onClick={() => handleDownloadOverview(false)}
                      className="w-full px-3.5 py-2 text-left text-xs font-semibold text-ink hover:bg-card-hover flex items-center gap-2 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-indigo-400" />
                      <span>Download CSV (.csv)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadOverview(true)}
                      className="w-full px-3.5 py-2 text-left text-xs font-semibold text-ink hover:bg-card-hover flex items-center gap-2 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Download Excel (.xls)</span>
                    </button>
                  </div>
                )}
              </div>

              {data.sourceUrl && (
                <a
                  href={data.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 rounded-xl border border-border bg-bg hover:bg-card-hover text-[11px] font-bold text-ink-muted hover:text-indigo-400 inline-flex items-center gap-1 transition-colors"
                  title={tx('Отвори в StockAnalysis.com', 'Open on StockAnalysis.com')}
                >
                  <span>StockAnalysis</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}

              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                className="p-1.5 rounded-xl border border-border bg-bg hover:bg-card-hover text-ink-muted hover:text-ink transition-colors cursor-pointer"
                title={tx('Опресни данните', 'Refresh data')}
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Notice banner for Yahoo fallback tickers */}
          {data.notice && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 flex items-start gap-2.5 text-xs text-amber-200">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <span>{data.notice}</span>
            </div>
          )}

          {/* Metric Group Tables */}
          {filteredOverviewGroups.map((group) => {
            const dateSet = new Set<string>();
            for (const row of group.rows) {
              for (const p of getSeriesPoints(row, freq, group.hasAnnualOnly)) {
                dateSet.add(p.date);
              }
            }
            const dates = Array.from(dateSet).sort((a, b) => b.localeCompare(a));
            if (dates.length === 0) return null;

            const firstColLabel = group.hasAnnualOnly
              ? 'Annual'
              : freq === 'quarterly'
                ? 'Quarter Ending'
                : 'Period Ending';

            const canOpenDetail = group.slug !== null && group.detailSeries.length > 0;

            return (
              <section key={group.id} className="space-y-2.5">
                {!group.isOperatingGroup ? (
                  <div className="flex items-center justify-between gap-2">
                    {canOpenDetail ? (
                      <button
                        type="button"
                        onClick={() => setActiveView(`group:${group.id}`)}
                        className="group inline-flex items-center gap-1 text-base font-black text-ink hover:text-indigo-400 transition-colors cursor-pointer"
                      >
                        <span>{group.title}</span>
                        <ChevronRight className="w-4 h-4 text-ink-faint group-hover:text-indigo-400 group-hover:translate-x-0.5 transition-all" />
                      </button>
                    ) : (
                      <h3 className="text-base font-black text-ink">{group.title}</h3>
                    )}
                    <span className="text-[10px] font-mono text-ink-faint">
                      {dates.length} {group.hasAnnualOnly ? tx('год.', 'yrs') : tx('тримесечия', 'quarters')}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold text-ink-muted uppercase tracking-wider">
                      {group.title}
                    </h3>
                    <span className="text-[10px] font-mono text-ink-faint">
                      {dates.length} {group.hasAnnualOnly ? tx('год.', 'yrs') : tx('тримесечия', 'quarters')}
                    </span>
                  </div>
                )}

                <div className="rounded-xl bg-card border border-border/80 overflow-hidden shadow-xs">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-bg/70 border-b border-border/80">
                          <th className="sticky left-0 z-10 bg-card/95 backdrop-blur-xs py-2.5 px-3.5 text-left font-bold text-ink-muted border-r border-border/70 min-w-[230px] sm:min-w-[260px]">
                            {firstColLabel}
                          </th>
                          {dates.map((dt) => (
                            <th
                              key={dt}
                              className="py-2.5 px-3 text-right font-bold text-ink-muted whitespace-nowrap border-r last:border-r-0 border-border/40"
                            >
                              {formatDateHeader(dt)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {group.rows.map((row) => {
                          const pts = getSeriesPoints(row, freq, group.hasAnnualOnly);
                          const valByDate = new Map(pts.map((p) => [p.date, p.value]));
                          const hasSinglePage = Boolean(row.singlePageSlug);

                          return (
                            <tr
                              key={`${group.id}-${row.name}`}
                              className={`border-b last:border-b-0 border-border/40 hover:bg-card-hover/60 transition-colors ${
                                row.isGrowthRow ? 'bg-bg/20' : ''
                              }`}
                            >
                              <td className="sticky left-0 z-10 bg-card/95 backdrop-blur-xs py-2 px-3.5 border-r border-border/70">
                                <div className="flex items-center justify-between gap-2">
                                  <div className={`min-w-0 truncate ${row.isGrowthRow ? 'pl-3 text-ink-faint font-medium' : 'text-ink font-semibold'}`}>
                                    {hasSinglePage ? (
                                      <button
                                        type="button"
                                        onClick={() => setActiveView(`single:${row.singlePageSlug}`)}
                                        className="text-indigo-400 hover:text-indigo-300 underline decoration-indigo-400/50 underline-offset-2 cursor-pointer text-left"
                                      >
                                        {row.name}
                                      </button>
                                    ) : (
                                      <span>{row.name}</span>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setModalSeries({ series: row, group })}
                                    className="p-1 rounded-md text-ink-faint hover:text-indigo-400 hover:bg-indigo-500/10 transition-colors shrink-0 cursor-pointer"
                                    title={tx(`Виж графика за ${row.name}`, `View chart for ${row.name}`)}
                                  >
                                    <BarChart2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                              {dates.map((dt) => {
                                const val = valByDate.get(dt) ?? null;
                                const formatted = formatMetricVal(val, row.valueType, ccySym, {
                                  withCurrencyPrefix: false,
                                });
                                let colorClass = row.isGrowthRow ? 'text-ink-muted' : 'text-ink';
                                if (val === null) {
                                  colorClass = 'text-ink-faint';
                                } else if (row.isGrowthRow) {
                                  colorClass = val > 0 ? 'text-emerald-400' : val < 0 ? 'text-rose-400' : 'text-ink-muted';
                                } else if (val < 0) {
                                  colorClass = 'text-rose-400';
                                }
                                return (
                                  <td
                                    key={dt}
                                    className={`py-2 px-3 text-right font-mono whitespace-nowrap border-r last:border-r-0 border-border/30 ${
                                      row.isGrowthRow ? 'font-medium' : 'font-bold'
                                    } ${colorClass}`}
                                  >
                                    {formatted}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* VIEW 2: GROUP BREAKDOWN DETAIL (e.g. Revenue by Segment)       */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      {!loading && !error && data && activeGroup && breakdownState && (
        <div className="space-y-6">
          {/* Header & Controls */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setActiveView('overview')}
                className="p-1.5 rounded-lg border border-border bg-bg hover:bg-card-hover text-ink-muted hover:text-ink transition-colors cursor-pointer shrink-0"
                title={tx('Обратно към всички метрики', 'Back to all metrics')}
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-black text-ink tracking-tight truncate">
                  {data.companyName} ({data.ticker}) {activeGroup.title}
                </h2>
                <p className="text-[11px] text-ink-faint">
                  {activeGroup.hasAnnualOnly ? tx('Годишни данни', 'Annual') : freq === 'ttm' ? 'Trailing Twelve Months (TTM)' : tx('Тримесечни данни (Quarterly)', 'Quarterly')} • {tx('Валута:', 'Currency:')} {data.currency}
                </p>
              </div>
            </div>

            {/* Segmented Toggles */}
            <div className="flex flex-wrap items-center gap-2">
              {!activeGroup.hasAnnualOnly && (
                <div className="inline-flex items-center p-0.5 rounded-xl bg-bg border border-border text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setFreq('quarterly')}
                    className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                      freq === 'quarterly' ? 'bg-indigo-600 text-white shadow-xs' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    Quarterly
                  </button>
                  <button
                    type="button"
                    onClick={() => setFreq('ttm')}
                    className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                      freq === 'ttm' ? 'bg-indigo-600 text-white shadow-xs' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    TTM
                  </button>
                </div>
              )}

              <div className="inline-flex items-center p-0.5 rounded-xl bg-bg border border-border text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setChartMode('latest')}
                  className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                    chartMode === 'latest' ? 'bg-indigo-600 text-white shadow-xs' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Latest
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode('growth')}
                  className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                    chartMode === 'growth' ? 'bg-indigo-600 text-white shadow-xs' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Growth
                </button>
                {activeGroup.supportsPctOfTotal && (
                  <button
                    type="button"
                    onClick={() => setChartMode('pct')}
                    className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                      chartMode === 'pct' ? 'bg-indigo-600 text-white shadow-xs' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    % of Total
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Chart Card */}
          <div className="rounded-2xl bg-card border border-border/80 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {/* Range pills */}
              <div className="inline-flex items-center p-0.5 rounded-lg bg-bg border border-border text-[11px] font-bold">
                {(['1Y', '3Y', '5Y', 'ALL'] as RangeMode[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRange(r)}
                    className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                      range === r ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {r === 'ALL' ? 'All' : r}
                  </button>
                ))}
              </div>

              <div className="text-xs sm:text-sm font-bold text-ink text-center">
                {data.companyName} {activeGroup.title}
                {chartMode === 'growth' ? ' Growth' : chartMode === 'pct' ? ' (% of Total)' : ''}
                {!activeGroup.hasAnnualOnly ? ` (${freq === 'ttm' ? 'TTM' : 'Quarterly'})` : ''}
              </div>

              <span className="text-[11px] font-mono text-ink-faint">
                {breakdownState.chartData.length} {tx('периода', 'periods')}
              </span>
            </div>

            {/* Chart Visualization */}
            <div className="h-[340px] sm:h-[380px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                {chartMode === 'pct' ? (
                  <AreaChart data={breakdownState.chartData} margin={{ top: 10, right: 12, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                    <YAxis
                      orientation="right"
                      domain={[0, 100]}
                      ticks={[0, 25, 50, 75, 100]}
                      allowDataOverflow
                      tickFormatter={(v) => `${v}%`}
                      tick={{ fontSize: 11, fill: '#94a3b8' }}
                      axisLine={false}
                      tickLine={false}
                      width={52}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: '1px solid rgba(148,163,184,0.25)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                      labelFormatter={(_, payload) => payload?.[0]?.payload?.fullDate || ''}
                      formatter={(val: any, name: any) => [`${Number(val).toFixed(2)}%`, name]}
                    />
                    {breakdownState.seriesList.map((s, idx) =>
                      hiddenSeries.has(s.name) ? null : (
                        <Area
                          key={s.name}
                          type="monotone"
                          dataKey={s.name}
                          stackId="pct"
                          stroke={SERIES_PALETTE[idx % SERIES_PALETTE.length]}
                          fill={SERIES_PALETTE[idx % SERIES_PALETTE.length]}
                          fillOpacity={0.78}
                        />
                      )
                    )}
                  </AreaChart>
                ) : chartMode === 'growth' || activeGroup.isMarginGroup ? (
                  <LineChart data={breakdownState.chartData} margin={{ top: 10, right: 12, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                    <YAxis
                      orientation="right"
                      tickFormatter={(v) => formatAxisTick(Number(v), 'PERCENT')}
                      tick={{ fontSize: 11, fill: '#94a3b8' }}
                      axisLine={false}
                      tickLine={false}
                      width={58}
                    />
                    <ReferenceLine y={0} stroke="rgba(148,163,184,0.45)" strokeDasharray="3 3" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: '1px solid rgba(148,163,184,0.25)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                      labelFormatter={(_, payload) => payload?.[0]?.payload?.fullDate || ''}
                      formatter={(val: any, name: any) => [
                        val != null && Number.isFinite(Number(val)) ? `${Number(val).toFixed(2)}%` : '—',
                        name,
                      ]}
                    />
                    {breakdownState.seriesList.map((s, idx) =>
                      hiddenSeries.has(s.name) ? null : (
                        <Line
                          key={s.name}
                          type="monotone"
                          dataKey={s.name}
                          stroke={SERIES_PALETTE[idx % SERIES_PALETTE.length]}
                          strokeWidth={2.5}
                          dot={{ r: 3 }}
                          activeDot={{ r: 5 }}
                          connectNulls
                        />
                      )
                    )}
                  </LineChart>
                ) : (
                  <BarChart data={breakdownState.chartData} margin={{ top: 10, right: 12, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                    <YAxis
                      orientation="right"
                      tickFormatter={(v) => formatAxisTick(Number(v), breakdownState.primaryValueType)}
                      tick={{ fontSize: 11, fill: '#94a3b8' }}
                      axisLine={false}
                      tickLine={false}
                      width={60}
                    />
                    <ReferenceLine y={0} stroke="rgba(148,163,184,0.4)" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: '1px solid rgba(148,163,184,0.25)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                      labelFormatter={(_, payload) => payload?.[0]?.payload?.fullDate || ''}
                      formatter={(val: any, name: any) => [
                        formatMetricVal(Number(val), breakdownState.primaryValueType, ccySym, {
                          withCurrencyPrefix: true,
                        }),
                        name,
                      ]}
                    />
                    {breakdownState.seriesList.map((s, idx) =>
                      hiddenSeries.has(s.name) ? null : (
                        <Bar
                          key={s.name}
                          dataKey={s.name}
                          stackId={activeGroup.supportsPctOfTotal ? 'stack' : undefined}
                          fill={SERIES_PALETTE[idx % SERIES_PALETTE.length]}
                          radius={activeGroup.supportsPctOfTotal ? [0, 0, 0, 0] : [4, 4, 0, 0]}
                          maxBarSize={42}
                        />
                      )
                    )}
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>

            {/* Interactive Clickable Legend */}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1 border-t border-border/50">
              {breakdownState.seriesList.map((s, idx) => {
                const isHidden = hiddenSeries.has(s.name);
                return (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => toggleSeriesVisibility(s.name)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                      isHidden
                        ? 'opacity-40 bg-bg border-border/50 line-through text-ink-faint'
                        : 'bg-bg/70 border-border hover:border-indigo-500/50 text-ink'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: SERIES_PALETTE[idx % SERIES_PALETTE.length] }}
                    />
                    <span>{s.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sortable History Table */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-black text-ink">History</h3>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setDownloadMenuOpen((o) => !o)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-bg hover:bg-card-hover border border-border text-xs font-bold text-ink transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                  <ChevronDown className="w-3 h-3 opacity-70" />
                </button>
                {downloadMenuOpen && (
                  <div className="absolute right-0 mt-1.5 w-48 rounded-xl bg-card border border-border shadow-xl py-1 z-30">
                    <button
                      type="button"
                      onClick={() => handleDownloadBreakdown(false)}
                      className="w-full px-3.5 py-2 text-left text-xs font-semibold text-ink hover:bg-card-hover flex items-center gap-2 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-indigo-400" />
                      <span>Download CSV (.csv)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadBreakdown(true)}
                      className="w-full px-3.5 py-2 text-left text-xs font-semibold text-ink hover:bg-card-hover flex items-center gap-2 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Download Excel (.xls)</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-xl bg-card border border-border/80 overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-bg/70 border-b border-border/80">
                      <th
                        onClick={() => toggleSort('date')}
                        className="py-2.5 px-4 text-left font-bold text-ink-muted cursor-pointer hover:text-ink whitespace-nowrap"
                      >
                        Date {renderSortIcon('date')}
                      </th>
                      {breakdownState.seriesList.map((s) => (
                        <th
                          key={s.name}
                          onClick={() => toggleSort(s.name)}
                          className="py-2.5 px-4 text-right font-bold text-ink-muted cursor-pointer hover:text-ink whitespace-nowrap"
                        >
                          {s.name} {renderSortIcon(s.name)}
                        </th>
                      ))}
                      {activeGroup.supportsPctOfTotal && (
                        <th
                          onClick={() => toggleSort('__total')}
                          className="py-2.5 px-4 text-right font-bold text-ink cursor-pointer hover:text-indigo-400 whitespace-nowrap"
                        >
                          Total {renderSortIcon('__total')}
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {breakdownState.sortedTableRows.map((row) => (
                      <tr
                        key={row.date}
                        className="border-b last:border-b-0 border-border/40 odd:bg-bg/20 hover:bg-card-hover/60 transition-colors"
                      >
                        <td className="py-2.5 px-4 font-semibold text-ink whitespace-nowrap">
                          {formatDateHeader(row.date)}
                        </td>
                        {breakdownState.seriesList.map((s) => {
                          const v = row.values[s.name];
                          return (
                            <td
                              key={s.name}
                              className={`py-2.5 px-4 text-right font-mono font-bold whitespace-nowrap ${
                                v === null ? 'text-ink-faint' : v < 0 ? 'text-rose-400' : 'text-ink'
                              }`}
                            >
                              {formatMetricVal(v, s.valueType, ccySym, { withCurrencyPrefix: false })}
                            </td>
                          );
                        })}
                        {activeGroup.supportsPctOfTotal && (
                          <td className="py-2.5 px-4 text-right font-mono font-black text-indigo-400 whitespace-nowrap">
                            {formatMetricVal(row.total, breakdownState.seriesList[0]?.valueType || 'CURRENCY', ccySym, {
                              withCurrencyPrefix: false,
                            })}
                          </td>
                        )}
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
      {/* VIEW 3: SINGLE OPERATING METRIC DETAIL (e.g. Family DAU, ARPU) */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      {!loading && !error && data && activeSinglePage && singleMetricState && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Main Column */}
          <div className="lg:col-span-8 space-y-5">
            {/* Header & Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveView('overview')}
                  className="p-1.5 rounded-lg border border-border bg-bg hover:bg-card-hover text-ink-muted hover:text-ink transition-colors cursor-pointer shrink-0"
                  title={tx('Обратно към Metrics', 'Back to Metrics')}
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-black text-ink tracking-tight">
                    {data.companyName} ({data.ticker}) {activeSinglePage.name}
                  </h2>
                  {singleMetricState.latestPoint && (
                    <div className="flex items-center gap-2 mt-0.5 text-xs">
                      <span className="font-mono font-black text-indigo-400">
                        {formatMetricVal(singleMetricState.latestPoint.value, activeSinglePage.valueType, ccySym, {
                          withCurrencyPrefix: activeSinglePage.valueType === 'CURRENCY',
                        })}
                      </span>
                      {singleMetricState.latestPoint.growth !== null && (
                        <span
                          className={`font-mono font-bold ${
                            singleMetricState.latestPoint.growth >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          ({singleMetricState.latestPoint.growth >= 0 ? '+' : ''}
                          {singleMetricState.latestPoint.growth.toFixed(2)}% YoY)
                        </span>
                      )}
                      <span className="text-ink-faint">
                        • {formatDateHeader(singleMetricState.latestPoint.date)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {!singleMetricState.isSnapshot && (
                  <div className="inline-flex items-center p-0.5 rounded-xl bg-bg border border-border text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setFreq('quarterly')}
                      className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                        freq === 'quarterly' ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      Quarterly
                    </button>
                    <button
                      type="button"
                      onClick={() => setFreq('ttm')}
                      className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                        freq === 'ttm' ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      TTM
                    </button>
                  </div>
                )}

                <div className="inline-flex items-center p-0.5 rounded-xl bg-bg border border-border text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setChartMode('latest')}
                    className={`px-3 py-1 rounded-lg cursor-pointer ${
                      chartMode === 'latest' ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    Latest
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartMode('growth')}
                    className={`px-3 py-1 rounded-lg cursor-pointer ${
                      chartMode === 'growth' ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    Growth
                  </button>
                </div>
              </div>
            </div>

            {/* Area Chart Card */}
            <div className="rounded-2xl bg-card border border-border/80 p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center p-0.5 rounded-lg bg-bg border border-border text-[11px] font-bold">
                  {(['1Y', '3Y', '5Y', 'ALL'] as RangeMode[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRange(r)}
                      className={`px-2.5 py-1 rounded-md cursor-pointer ${
                        range === r ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {r === 'ALL' ? 'All' : r}
                    </button>
                  ))}
                </div>
                <div className="text-xs sm:text-sm font-bold text-ink">
                  {data.companyName} {activeSinglePage.name} {chartMode === 'growth' ? 'Growth (YoY)' : ''}
                </div>
                <span className="text-[11px] font-mono text-ink-faint">
                  {singleMetricState.chartAsc.length} {tx('периода', 'periods')}
                </span>
              </div>

              <div className="h-[300px] sm:h-[340px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={singleMetricState.chartAsc} margin={{ top: 10, right: 12, left: 0, bottom: 5 }}>
                    <defs>
                      <linearGradient id="singleMetricAreaFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                    <YAxis
                      orientation="right"
                      tickFormatter={(v) => formatAxisTick(Number(v), singleMetricState.valueType)}
                      tick={{ fontSize: 11, fill: '#94a3b8' }}
                      axisLine={false}
                      tickLine={false}
                      width={58}
                    />
                    {chartMode === 'growth' && <ReferenceLine y={0} stroke="rgba(148,163,184,0.45)" strokeDasharray="3 3" />}
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: '1px solid rgba(148,163,184,0.25)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                      labelFormatter={(_, payload) => payload?.[0]?.payload?.fullDate || ''}
                      formatter={(val: any) => [
                        formatMetricVal(Number(val), singleMetricState.valueType, ccySym, {
                          withCurrencyPrefix: singleMetricState.valueType === 'CURRENCY',
                        }),
                        chartMode === 'growth' ? 'YoY Growth' : activeSinglePage.name,
                      ]}
                    />
                    <Area
                      type="monotone"
                      dataKey="value"
                      stroke="#3b82f6"
                      strokeWidth={2.5}
                      fill="url(#singleMetricAreaFill)"
                      dot={{ r: 3.5, fill: '#3b82f6', strokeWidth: 0 }}
                      activeDot={{ r: 5.5 }}
                      connectNulls
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              {/* Total Growth & CAGR side-by-side summary */}
              {singleMetricState.growthRows.length > 0 && (
                <div className="pt-2 border-t border-border/50">
                  <FinancialGrowthSummary rows={singleMetricState.growthRows} />
                </div>
              )}
            </div>

            {/* Sortable History Table */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-black text-ink">History</h3>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setDownloadMenuOpen((o) => !o)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-bg hover:bg-card-hover border border-border text-xs font-bold text-ink transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                    <ChevronDown className="w-3 h-3 opacity-70" />
                  </button>
                  {downloadMenuOpen && (
                    <div className="absolute right-0 mt-1.5 w-48 rounded-xl bg-card border border-border shadow-xl py-1 z-30">
                      <button
                        type="button"
                        onClick={() => handleDownloadSingle(false)}
                        className="w-full px-3.5 py-2 text-left text-xs font-semibold text-ink hover:bg-card-hover flex items-center gap-2 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5 text-indigo-400" />
                        <span>Download CSV (.csv)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadSingle(true)}
                        className="w-full px-3.5 py-2 text-left text-xs font-semibold text-ink hover:bg-card-hover flex items-center gap-2 cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Download Excel (.xls)</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-xl bg-card border border-border/80 overflow-hidden shadow-xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-bg/70 border-b border-border/80">
                        <th
                          onClick={() => toggleSort('date')}
                          className="py-2.5 px-4 text-left font-bold text-ink-muted cursor-pointer hover:text-ink"
                        >
                          Period Ending {renderSortIcon('date')}
                        </th>
                        <th
                          onClick={() => toggleSort('value')}
                          className="py-2.5 px-4 text-right font-bold text-ink-muted cursor-pointer hover:text-ink"
                        >
                          Value {renderSortIcon('value')}
                        </th>
                        <th
                          onClick={() => toggleSort('change')}
                          className="py-2.5 px-4 text-right font-bold text-ink-muted cursor-pointer hover:text-ink"
                        >
                          Change {renderSortIcon('change')}
                        </th>
                        <th
                          onClick={() => toggleSort('growth')}
                          className="py-2.5 px-4 text-right font-bold text-ink-muted cursor-pointer hover:text-ink"
                        >
                          Growth {renderSortIcon('growth')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {singleMetricState.sortedRows.map((row) => (
                        <tr
                          key={row.date}
                          className="border-b last:border-b-0 border-border/40 odd:bg-bg/20 hover:bg-card-hover/60 transition-colors"
                        >
                          <td className="py-2.5 px-4 font-semibold text-ink whitespace-nowrap">
                            {formatDateHeader(row.date)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono font-bold text-ink whitespace-nowrap">
                            {formatMetricVal(row.value, activeSinglePage.valueType, ccySym, {
                              withCurrencyPrefix: false,
                            })}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono font-semibold whitespace-nowrap ${
                              row.change === null
                                ? 'text-ink-faint'
                                : row.change > 0
                                  ? 'text-emerald-400'
                                  : row.change < 0
                                    ? 'text-rose-400'
                                    : 'text-ink-muted'
                            }`}
                          >
                            {formatMetricVal(row.change, activeSinglePage.valueType, ccySym, {
                              withCurrencyPrefix: false,
                              signed: true,
                            })}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono font-bold whitespace-nowrap ${
                              row.growth === null
                                ? 'text-ink-faint'
                                : row.growth > 0
                                  ? 'text-emerald-400'
                                  : row.growth < 0
                                    ? 'text-rose-400'
                                    : 'text-ink-muted'
                            }`}
                          >
                            {formatMetricVal(row.growth, 'PERCENT', ccySym, { signed: true })}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          {/* Right Sidebar (Definition + Ticker Metrics Summary + All Metrics CTA) */}
          <div className="lg:col-span-4 space-y-4">
            {activeSinglePage.definition && (
              <div className="rounded-xl bg-card border border-border/80 p-4 space-y-2 shadow-xs">
                <h3 className="text-sm font-black text-ink">Definition</h3>
                <p className="text-xs text-ink-muted leading-relaxed">{activeSinglePage.definition}</p>
              </div>
            )}

            <div className="rounded-xl bg-card border border-border/80 overflow-hidden shadow-xs">
              <div className="px-4 py-3 border-b border-border/60 bg-bg/40 flex items-center justify-between">
                <h3 className="text-sm font-black text-ink">{data.ticker} Metrics</h3>
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-400">
                  TTM
                </span>
              </div>
              <div className="divide-y divide-border/40">
                {operatingSummaryRows.map((m) => {
                  const latest = (m.trailing[0] || m.quarterly[0])?.value ?? null;
                  const isCurrent = m.name === activeSinglePage.name;
                  return (
                    <div
                      key={m.name}
                      className={`px-4 py-2.5 flex items-center justify-between gap-3 text-xs ${
                        isCurrent ? 'bg-indigo-500/10' : ''
                      }`}
                    >
                      {m.singlePageSlug ? (
                        <button
                          type="button"
                          onClick={() => setActiveView(`single:${m.singlePageSlug}`)}
                          className={`text-left font-semibold cursor-pointer ${
                            isCurrent ? 'text-indigo-400' : 'text-ink-muted hover:text-indigo-400'
                          }`}
                        >
                          {m.name}
                        </button>
                      ) : (
                        <span className="text-ink-muted font-semibold">{m.name}</span>
                      )}
                      <span className="font-mono font-bold text-ink whitespace-nowrap">
                        {formatMetricVal(latest, m.valueType, ccySym, { withCurrencyPrefix: false })}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="p-3 border-t border-border/50 bg-bg/30">
                <button
                  type="button"
                  onClick={() => setActiveView('overview')}
                  className="w-full py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  All Metrics
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── Footer Attribution ─── */}
      {!loading && data && (
        <div className="pt-2 border-t border-border/50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-faint">
          <span>
            {tx('Източник:', 'Source:')} <strong className="text-ink-muted">{data.sourceLabel}</strong>
            {data.lastUpdated ? ` • ${tx('Последна актуализация:', 'Last updated:')} ${data.lastUpdated}` : ''}
          </span>
          <span className="font-mono">
            {tx('Заредено:', 'Fetched:')} {new Date(data.fetchedAt).toLocaleString(locale)}
          </span>
        </div>
      )}

      {/* ─── Centered Modal Chart for Overview Bar-Icon Clicks ─── */}
      {modalSeries &&
        modalChartState &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-4"
            onClick={() => setModalSeries(null)}
          >
            <div
              className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto rounded-2xl bg-card border border-border shadow-2xl p-4 sm:p-5 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-400">
                    {data?.ticker} • {modalSeries.group.title}
                  </div>
                  <h3 className="text-base sm:text-lg font-black text-ink">
                    {modalSeries.series.name}{' '}
                    <span className="text-xs font-bold text-ink-faint">
                      ({modalSeries.group.hasAnnualOnly ? 'Annual' : freq === 'ttm' ? 'TTM' : 'Quarterly'})
                    </span>
                  </h3>
                  {modalChartState.latest && (
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="text-2xl font-black font-mono text-ink">
                        {formatMetricVal(modalChartState.latest.value, modalSeries.series.valueType, ccySym, {
                          withCurrencyPrefix: modalSeries.series.valueType === 'CURRENCY',
                        })}
                      </span>
                      <span className="text-xs text-ink-faint">
                        ({formatDateHeader(modalChartState.latest.date)})
                      </span>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setModalSeries(null)}
                  className="p-1.5 rounded-lg bg-bg hover:bg-card-hover border border-border text-ink-muted hover:text-ink cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={modalChartState.chartAsc} margin={{ top: 8, right: 8, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                    <YAxis
                      orientation="right"
                      tickFormatter={(v) => formatAxisTick(Number(v), modalSeries.series.valueType)}
                      tick={{ fontSize: 10, fill: '#94a3b8' }}
                      axisLine={false}
                      tickLine={false}
                      width={56}
                    />
                    <ReferenceLine y={0} stroke="rgba(148,163,184,0.4)" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: '1px solid rgba(148,163,184,0.25)',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                      labelFormatter={(_, payload) => payload?.[0]?.payload?.fullDate || ''}
                      formatter={(val: any) => [
                        formatMetricVal(Number(val), modalSeries.series.valueType, ccySym, {
                          withCurrencyPrefix: modalSeries.series.valueType === 'CURRENCY',
                        }),
                        modalSeries.series.name,
                      ]}
                    />
                    <Bar dataKey="value" fill="#3b82f6" radius={[4, 4, 0, 0]} maxBarSize={32} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {modalChartState.growthRows.length > 0 && (
                <FinancialGrowthSummary rows={modalChartState.growthRows} />
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/50">
                {modalSeries.series.singlePageSlug ? (
                  <button
                    type="button"
                    onClick={() => {
                      const slug = modalSeries.series.singlePageSlug!;
                      setModalSeries(null);
                      setActiveView(`single:${slug}`);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                  >
                    {tx('Отвори пълна история →', 'View Full History →')}
                  </button>
                ) : modalSeries.group.slug ? (
                  <button
                    type="button"
                    onClick={() => {
                      const id = modalSeries.group.id;
                      setModalSeries(null);
                      setActiveView(`group:${id}`);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                  >
                    {tx(`Отвори ${modalSeries.group.title} →`, `Open ${modalSeries.group.title} →`)}
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => setModalSeries(null)}
                  className="px-3 py-1.5 rounded-lg bg-bg hover:bg-card-hover border border-border text-xs font-bold text-ink-muted cursor-pointer"
                >
                  {tx('Затвори', 'Close')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
