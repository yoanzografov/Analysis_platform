import React, { useEffect, useMemo, useState } from 'react';
import {
  RefreshCw,
  Search,
  ExternalLink,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react';
import MetricTooltipLabel from './MetricTooltipLabel';
import { lookupStatisticTooltip } from '../data/statisticsTooltips';
import { useLanguage } from '../contexts/LanguageContext';
import type {
  StatisticRow,
  StatisticSection,
  StockStatisticsResponse,
} from '../utils/stockStatisticsFetcher';

interface Props {
  ticker: string;
  companyName: string;
  exchange?: string;
  onNavigateTab?: (action: NonNullable<StatisticSection['actionTab']>) => void;
}

const ACTION_BUTTON_LABELS: Record<NonNullable<StatisticSection['actionTab']>, string> = {
  'financials-ratios': 'Financial Ratio History',
  'financials-income': 'Full Income Statement',
  'financials-balance': 'Full Balance Sheet',
  'financials-cashflow': 'Full Cash Flow Statement',
  forecast: 'Stock Forecasts',
  dividends: 'Dividend Details',
};

function getValueColorClass(label: string, value: string): string {
  const v = value.trim();
  if (!v || /^n\/a$/i.test(v)) return 'text-ink-faint font-normal';

  if (/upside|price target difference|52-week price change/i.test(label)) {
    if (v.startsWith('+')) return 'text-emerald-400';
    if (v.startsWith('-')) return 'text-rose-400';
    const num = parseFloat(v.replace(/[^0-9.-]/g, ''));
    if (Number.isFinite(num)) {
      if (num > 0) return 'text-emerald-400';
      if (num < 0) return 'text-rose-400';
    }
  }

  if (/analyst consensus/i.test(label)) {
    if (/strong buy|buy/i.test(v)) return 'text-emerald-400';
    if (/sell/i.test(v)) return 'text-rose-400';
    return 'text-amber-400';
  }

  if (/piotroski f-score/i.test(label)) {
    const num = parseFloat(v);
    if (Number.isFinite(num)) {
      if (num >= 7) return 'text-emerald-400';
      if (num <= 3) return 'text-rose-400';
      return 'text-amber-400';
    }
  }

  if (/altman z-score/i.test(label)) {
    const num = parseFloat(v);
    if (Number.isFinite(num)) {
      if (num >= 3) return 'text-emerald-400';
      if (num < 1.8) return 'text-rose-400';
      return 'text-amber-400';
    }
  }

  return 'text-ink';
}

interface SectionCardProps {
  section: StatisticSection;
  onNavigateTab?: Props['onNavigateTab'];
  aaaYieldPct: number | null;
}

const SectionCard: React.FC<SectionCardProps> = ({
  section,
  onNavigateTab,
  aaaYieldPct,
}) => {
  const { tx } = useLanguage();
  return (
    <div className="rounded-xl bg-card border border-border/80 overflow-hidden shadow-xs">
      <div className="px-4 py-3 border-b border-border/60 bg-bg/40">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-black tracking-tight text-ink">{section.title}</h3>
          {section.id === 'fair-value' && (
            <span
              className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-500/30 text-indigo-400"
              title={tx(
                `Изчислено по реални данни${aaaYieldPct ? ` (FRED AAA доходност: ${aaaYieldPct.toFixed(2)}%)` : ''}`,
                `Calculated from live data${aaaYieldPct ? ` (FRED AAA yield: ${aaaYieldPct.toFixed(2)}%)` : ''}`
              )}
            >
              {tx('Изчислено на живо', 'Live Computed')}
            </span>
          )}
        </div>
        {section.description && (
          <p className="text-[11px] text-ink-muted leading-relaxed mt-1.5">
            {section.description}
          </p>
        )}
      </div>

      <table className="w-full text-xs border-collapse">
        <tbody>
          {section.rows.map((row: StatisticRow, idx: number) => (
            <tr
              key={`${section.id}-${row.label}-${idx}`}
              className="border-b last:border-b-0 border-border/40 odd:bg-bg/30 hover:bg-card-hover/50 transition-colors"
            >
              <td className="py-2 px-4 text-ink-muted font-medium">
                <MetricTooltipLabel
                  label={row.label}
                  tooltip={lookupStatisticTooltip(row.label, row.formulaHint)}
                  liveFormulaHint={row.formulaHint}
                />
              </td>
              <td
                className={`py-2 px-4 text-right font-mono font-bold whitespace-nowrap ${getValueColorClass(row.label, row.value)}`}
                title={row.rawTitle || undefined}
              >
                {row.value}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {section.actionTab && onNavigateTab && (
        <div className="p-3 border-t border-border/50 bg-bg/30">
          <button
            type="button"
            onClick={() => onNavigateTab(section.actionTab!)}
            className="w-full py-2 px-3 rounded-lg bg-card hover:bg-indigo-600 text-ink hover:text-white border border-border hover:border-indigo-500 text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
          >
            <span>{ACTION_BUTTON_LABELS[section.actionTab]}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

export default function StockStatisticsView({
  ticker,
  companyName,
  exchange,
  onNavigateTab,
}: Props) {
  const { locale, tx } = useLanguage();
  const [stats, setStats] = useState<StockStatisticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setStats(null);

    const qs = new URLSearchParams({ ticker });
    fetch(`/api/stock-statistics?${qs.toString()}`)
      .then(async res => {
        const json = await res.json().catch(() => null);
        if (!res.ok || !json || json.error) {
          throw new Error(json?.error || `HTTP ${res.status}`);
        }
        return json as StockStatisticsResponse;
      })
      .then(data => {
        if (active) setStats(data);
      })
      .catch(err => {
        if (active) setError(err?.message || tx('Грешка при зареждане на статистиката', 'Failed to load statistics'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [ticker, reloadNonce]);

  const filteredSections = useMemo(() => {
    const all = stats?.sections || [];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all
      .map(sec => {
        if (sec.title.toLowerCase().includes(q)) return sec;
        const matchedRows = sec.rows.filter(
          r => r.label.toLowerCase().includes(q) || r.value.toLowerCase().includes(q)
        );
        if (matchedRows.length === 0) return null;
        return { ...sec, rows: matchedRows };
      })
      .filter((s): s is StatisticSection => s !== null);
  }, [stats?.sections, query]);

  const col1 = useMemo(() => filteredSections.filter(s => s.column === 1), [filteredSections]);
  const col2 = useMemo(() => filteredSections.filter(s => s.column === 2), [filteredSections]);
  const col3 = useMemo(() => filteredSections.filter(s => s.column === 3), [filteredSections]);

  return (
    <div className="space-y-5">
      {/* Header Banner (StockAnalysis Statistics style in platform theme) */}
      <div className="pb-3.5 border-b border-border/60 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base sm:text-lg font-black text-ink tracking-tight">
              {stats?.companyName || companyName} Statistics
            </h2>
            <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
              {ticker}
            </span>
            {(exchange || stats?.currency) && (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-bg text-ink-faint border border-border/60">
                {[exchange, stats?.currency].filter(Boolean).join(' • ')}
              </span>
            )}
          </div>
          <p className="text-[11px] text-ink-faint mt-0.5">
            {tx(
              'Пълни пазарни, оценъчни, финансови, маржови, дивидентни и справедливи метрики на живо — без измислени стойности',
              'Live market, valuation, financial, margin, dividend, and intrinsic value metrics — verified data only'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Quick metric filter */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-ink-faint absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder={tx('Търси метрика (напр. ROIC, EV, RSI)...', 'Search metric (e.g. ROIC, EV, RSI)...')}
              className="pl-8 pr-3 py-1.5 w-52 sm:w-60 rounded-xl bg-bg border border-border text-xs text-ink placeholder:text-ink-faint focus:outline-none focus:border-indigo-500"
            />
          </div>

          {stats?.sourceUrl && (
            <a
              href={stats.sourceUrl}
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
            onClick={() => setReloadNonce(n => n + 1)}
            disabled={loading}
            className="p-1.5 rounded-xl border border-border bg-bg hover:bg-card-hover text-ink-muted hover:text-ink transition-colors cursor-pointer disabled:opacity-50"
            title={tx('Опресни статистиката', 'Refresh statistics')}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-indigo-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {[0, 1, 2].map(col => (
            <div key={`skel-col-${col}`} className="space-y-5">
              {[0, 1, 2].map(card => (
                <div
                  key={`skel-${col}-${card}`}
                  className="rounded-xl bg-card border border-border/70 p-4 space-y-3 animate-pulse"
                >
                  <div className="h-4 w-36 rounded bg-border/60" />
                  <div className="space-y-2">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <div key={i} className="flex justify-between gap-4">
                        <div className="h-3 w-32 rounded bg-border/40" />
                        <div className="h-3 w-16 rounded bg-border/50" />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{tx(`Неуспешно зареждане на реални данни за ${ticker}:`, `Failed to load live statistics for ${ticker}:`)} {error}</span>
          </div>
          <button
            type="button"
            onClick={() => setReloadNonce(n => n + 1)}
            className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
          >
            {tx('Опитай отново', 'Retry')}
          </button>
        </div>
      )}

      {/* 3-Column StockAnalysis 1:1 Statistics Grid */}
      {!loading && !error && stats && (
        <>
          {filteredSections.length === 0 ? (
            <div className="py-12 text-center text-xs text-ink-muted rounded-2xl border border-border bg-card/50">
              {tx(`Няма намерени метрики за „${query}“.`, `No metrics matched "${query}".`)}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
              <div className="space-y-5">
                {col1.map(sec => (
                  <SectionCard
                    key={sec.id}
                    section={sec}
                    onNavigateTab={onNavigateTab}
                    aaaYieldPct={stats.aaaYieldPct}
                  />
                ))}
              </div>
              <div className="space-y-5">
                {col2.map(sec => (
                  <SectionCard
                    key={sec.id}
                    section={sec}
                    onNavigateTab={onNavigateTab}
                    aaaYieldPct={stats.aaaYieldPct}
                  />
                ))}
              </div>
              <div className="space-y-5">
                {col3.map(sec => (
                  <SectionCard
                    key={sec.id}
                    section={sec}
                    onNavigateTab={onNavigateTab}
                    aaaYieldPct={stats.aaaYieldPct}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Transparent Data Provenance Footer */}
          <div className="pt-2 border-t border-border/40 flex flex-wrap items-center justify-between gap-2 text-[10px] text-ink-faint font-mono">
            <span>
              {tx('Източник:', 'Source:')}{' '}
              <strong className="text-ink-muted">
                {stats.source === 'stockanalysis'
                  ? tx('StockAnalysis.com (на живо) + FRED AAA / Yahoo Finance', 'StockAnalysis.com (live) + FRED AAA / Yahoo Finance')
                  : tx('Yahoo Finance (изчислено на живо от официални отчети) + FRED AAA', 'Yahoo Finance (computed live from filings) + FRED AAA')}
              </strong>
              {stats.aaaYieldPct != null && ` • Moody's AAA: ${stats.aaaYieldPct.toFixed(2)}%`}
            </span>
            <span>
              {tx('Обновено:', 'Updated:')} {new Date(stats.updatedAt).toLocaleString(locale)}
            </span>
          </div>
        </>
      )}
    </div>
  );
};
