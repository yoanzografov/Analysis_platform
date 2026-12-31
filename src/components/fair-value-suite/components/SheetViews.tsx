import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  TrendingUp,
  TrendingDown,
  BarChart3,
  Layers,
  ShieldCheck,
  Sparkles,
  RotateCcw,
  Plus,
  Trash2,
  Award,
  DollarSign,
  PieChart,
  Search,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  GripVertical,
  BookOpen,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import { LiveTickerData, fetchLiveTickerData } from '../engine/tickerLookup';
import GoogleFinanceChart from '../../GoogleFinanceChart';
import MetricTooltipLabel from '../../MetricTooltipLabel';
import { lookupStatisticTooltip } from '../../../data/statisticsTooltips';
import { useLanguage } from '../../../contexts/LanguageContext';
import {
  Dcf10State,
  EvEbitdaState,
  FcfMultipleState,
  MultipleModelsState,
  OverviewState,
  PeSheetState,
  PeterLynchState,
  StockValuationState,
  computeDcf10,
  computeEvEbitda,
  computeFcfMultiple,
  computeMultipleModels,
  computeOverview,
  computePeSheet,
  computePeterLynch,
  computeStockValuation,
} from '../engine/models';
import { Num, isNum, v } from '../engine/num';
import { SHEET_COMMENTS } from '../engine/commentsData';
import { ScenarioBlocks, ScenarioProjectionSection } from './ScenarioBlock';
import {
  BalanceSheetAdjustmentsBar,
  HeroValuationCard,
  History10YTable,
  InfoBadge,
  RoiCalculatorCard,
  SheetTopBanner,
  UnitConverterCard,
  WeightedSummaryTable,
  YellowDateInput,
  YellowNumberInput,
  YellowPercentInput,
  YellowTextInput,
} from './SpreadsheetWidgets';
import { fmtCompact, fmtNum, fmtPct } from '../utils/format';

// ============================================================================
// 1. OVERVIEW VIEW (1:1 Stocks Overview 2-Col Key Stats + GoogleFinanceChart)
// ============================================================================
interface OverviewAnalysisSnapshot {
  currency?: string;
  overview?: {
    currentPrice?: number;
    dailyChangePct?: number;
    marketCap?: number;
    marketCapGrowth?: number | null;
    revenueGrowth?: number | null;
    netIncomeGrowth?: number | null;
    epsGrowth?: number | null;
    sharesOut?: number | null;
    peRatio?: number | null;
    forwardPE?: number | null;
    dividendYield?: number | null;
    dividendAmount?: number | null;
    exDividendDate?: string | null;
    volume?: number | null;
    open?: number | null;
    previousClose?: number | null;
    dayLow?: number | null;
    dayHigh?: number | null;
    week52Low?: number | null;
    week52High?: number | null;
    beta?: number | null;
    analystsRecommendation?: string | null;
    priceTarget?: number | null;
    nextEarningsDate?: string | null;
  };
  financials?: {
    revenue?: number | null;
    netIncome?: number | null;
  };
  metrics?: {
    epsTrailing?: number | null;
  };
  forecast?: {
    recommendationKey?: string | null;
    targetMean?: number | null;
  };
}

const overviewAnalysisCache = new Map<
  string,
  { data: OverviewAnalysisSnapshot; ts: number }
>();

function formatOverviewCurrencyLarge(
  rawNum: number | null | undefined,
  sym: string
): string {
  if (rawNum == null || !Number.isFinite(rawNum) || rawNum === 0) return '—';
  const abs = Math.abs(rawNum);
  const sign = rawNum < 0 ? '-' : '';
  if (abs >= 1e12) return `${sign}${sym}${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}${sym}${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}${sym}${(abs / 1e6).toFixed(1)}M`;
  return `${sign}${sym}${abs.toLocaleString('en-US')}`;
}

function formatOverviewCount(val: number | null | undefined): string {
  if (val == null || !Number.isFinite(val) || val === 0) return '—';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1e12) return `${sign}${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(1)}K`;
  return `${sign}${abs.toLocaleString('en-US')}`;
}

export const OverviewView: React.FC<{
  state: OverviewState;
  onChange: (next: OverviewState) => void;
  onReset: () => void;
  onLiveTickerLoaded?: (data: LiveTickerData) => void;
}> = ({ state, onChange, onReset, onLiveTickerLoaded }) => {
  const { tx } = useLanguage();
  const res = computeOverview(state);

  const [lookupStatus, setLookupStatus] = useState<
    'idle' | 'loading' | 'success' | 'error'
  >('idle');
  const [lookupMessage, setLookupMessage] = useState<string | null>(null);
  const [analysisData, setAnalysisData] =
    useState<OverviewAnalysisSnapshot | null>(() => {
      const sym = state.symbol.trim().toUpperCase();
      if (!sym) return null;
      const hit = overviewAnalysisCache.get(sym);
      return hit && Date.now() - hit.ts < 300_000 ? hit.data : null;
    });
  const [analysisLoading, setAnalysisLoading] = useState<boolean>(false);

  const lastFetchedRef = useRef<string>(state.symbol.trim().toUpperCase());
  const userEditedTickerRef = useRef<boolean>(false);
  const abortRef = useRef<AbortController | null>(null);
  const analysisAbortRef = useRef<AbortController | null>(null);

  const fetchAnalysisDetails = (rawSym: string, force = false) => {
    const sym = rawSym.trim().toUpperCase();
    if (!sym) {
      setAnalysisData(null);
      setAnalysisLoading(false);
      return;
    }
    const cached = overviewAnalysisCache.get(sym);
    if (!force && cached && Date.now() - cached.ts < 300_000) {
      setAnalysisData(cached.data);
      setAnalysisLoading(false);
      return;
    }

    analysisAbortRef.current?.abort();
    const controller = new AbortController();
    analysisAbortRef.current = controller;
    setAnalysisLoading(true);

    fetch(`/api/stock-analysis-details?symbol=${encodeURIComponent(sym)}`, {
      signal: controller.signal,
      cache: 'no-store',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((json: OverviewAnalysisSnapshot | null) => {
        if (!json) return;
        overviewAnalysisCache.set(sym, { data: json, ts: Date.now() });
        setAnalysisData(json);
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          console.warn('Overview analysis details fetch error:', err);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setAnalysisLoading(false);
        }
      });
  };

  const triggerTickerLookup = async (rawSym: string) => {
    const sym = rawSym.trim().toUpperCase();
    if (!sym) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLookupStatus('loading');
    setLookupMessage(tx(`Зареждане на ${sym}...`, `Loading ${sym}...`));
    fetchAnalysisDetails(sym, true);

    try {
      const data = await fetchLiveTickerData(sym, controller.signal);
      lastFetchedRef.current = data.symbol;
      userEditedTickerRef.current = false;

      if (onLiveTickerLoaded) {
        onLiveTickerLoaded(data);
      } else {
        onChange({
          ...state,
          symbol: data.symbol,
          companyName: data.companyName,
          exchange: data.exchange,
          dataDate: data.dataDate,
          currentPrice: data.currentPrice ?? state.currentPrice,
          change: data.change ?? state.change,
          changePct: data.changePct ?? state.changePct,
          low52: data.low52 ?? state.low52,
          high52: data.high52 ?? state.high52,
          marketCap: data.marketCapK ?? state.marketCap,
          shares: data.sharesK ?? state.shares,
          peRatio: data.peRatio ?? state.peRatio,
          eps: data.eps ?? state.eps,
          beta: data.beta ?? state.beta,
          dividendYield: data.dividendYield || state.dividendYield,
          return1Y: data.return1Y ?? state.return1Y,
          return3Y: data.return3Y ?? state.return3Y,
          return5Y: data.return5Y ?? state.return5Y,
          return10Y: data.return10Y ?? state.return10Y,
          priceHistory:
            data.priceHistory.length > 1 ? data.priceHistory : state.priceHistory,
        });
      }

      setLookupStatus('success');
      setLookupMessage(
        tx(
          `Заредено (${data.symbol} • ${data.companyName})`,
          `Loaded (${data.symbol} • ${data.companyName})`
        )
      );
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      setLookupStatus('error');
      setLookupMessage(
        err?.message || tx(`Грешка при зареждане на ${sym}`, `Error loading ${sym}`)
      );
    }
  };

  useEffect(() => {
    const sym = state.symbol.trim().toUpperCase();
    if (!sym) {
      lastFetchedRef.current = '';
      setLookupStatus('idle');
      setLookupMessage(null);
      setAnalysisData(null);
      return;
    }
    if (!userEditedTickerRef.current) {
      fetchAnalysisDetails(sym, false);
      return;
    }
    if (sym === lastFetchedRef.current) return;
    const timer = window.setTimeout(() => {
      triggerTickerLookup(sym);
    }, 700);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.symbol]);

  useEffect(() => {
    const sym = state.symbol.trim().toUpperCase();
    if (sym) {
      fetchAnalysisDetails(sym, false);
      if (state.priceHistory.length === 0) {
        triggerTickerLookup(sym);
      }
    }
    return () => {
      abortRef.current?.abort();
      analysisAbortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cleanSym = state.symbol.trim().toUpperCase();
  const ov = analysisData?.overview;
  const fin = analysisData?.financials;
  const met = analysisData?.metrics;
  const fc = analysisData?.forecast;
  const currencyCode = analysisData?.currency || 'USD';
  const currencySymbol =
    currencyCode === 'EUR' ? '€' : currencyCode === 'GBP' ? '£' : '$';
  const activeStockPrice =
    isNum(state.currentPrice) && state.currentPrice > 0
      ? state.currentPrice
      : ov?.currentPrice && ov.currentPrice > 0
      ? ov.currentPrice
      : 0;

  // Fallback-aware values so manually edited or ticker-lookup numbers always appear cleanly
  const marketCapAbs =
    ov?.marketCap && ov.marketCap > 0
      ? ov.marketCap
      : isNum(state.marketCap) && state.marketCap > 0
      ? state.marketCap * 1000
      : null;
  const sharesAbs =
    ov?.sharesOut && ov.sharesOut > 0
      ? ov.sharesOut
      : isNum(state.shares) && state.shares > 0
      ? state.shares * 1000
      : null;
  const epsVal =
    met?.epsTrailing != null
      ? met.epsTrailing
      : isNum(state.eps) && state.eps !== 0
      ? state.eps
      : ov?.peRatio && activeStockPrice > 0
      ? activeStockPrice / ov.peRatio
      : null;
  const peVal =
    ov?.peRatio && ov.peRatio > 0
      ? ov.peRatio
      : isNum(state.peRatio) && state.peRatio > 0
      ? state.peRatio
      : null;
  const betaVal =
    typeof ov?.beta === 'number' && Number.isFinite(ov.beta)
      ? ov.beta
      : isNum(state.beta) && state.beta !== 0
      ? state.beta
      : null;
  const week52LowVal =
    typeof ov?.week52Low === 'number' && ov.week52Low > 0
      ? ov.week52Low
      : isNum(state.low52) && state.low52 > 0
      ? state.low52
      : null;
  const week52HighVal =
    typeof ov?.week52High === 'number' && ov.week52High > 0
      ? ov.week52High
      : isNum(state.high52) && state.high52 > 0
      ? state.high52
      : null;

  const openInStocksAnalysis = () => {
    if (!cleanSym) return;
    window.open(
      `${window.location.origin}/#stocks?ticker=${encodeURIComponent(cleanSym)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  return (
    <div className="space-y-4">
      {/* Compact Executive Ticker & Live Price Header */}
      <div className="bg-card border border-border rounded-2xl p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-end gap-3 text-xs">
              <div className="flex flex-col gap-1">
                <span className="text-xs font-bold uppercase tracking-wider text-ink dark:text-white">
                  {tx('Тикър', 'Ticker')}
                </span>
                <div className="flex items-center gap-1.5">
                  <div
                    title={tx(
                      'Въведете тикър (напр. META, AAPL, MSFT) и данните ще се заредят автоматично',
                      'Enter a ticker (e.g. META, AAPL, MSFT) to load live data automatically'
                    )}
                    className="inline-flex items-center bg-indigo-50/75 hover:bg-indigo-50 dark:bg-indigo-500/[0.12] dark:hover:bg-indigo-500/[0.18] border border-indigo-300/80 dark:border-indigo-400/35 hover:border-indigo-400 dark:hover:border-indigo-400/60 focus-within:bg-white dark:focus-within:bg-indigo-500/[0.22] focus-within:border-indigo-600 dark:focus-within:border-indigo-300 focus-within:ring-[3px] focus-within:ring-indigo-500/20 dark:focus-within:ring-indigo-400/25 rounded-xl px-2.5 py-1.5 transition-all shadow-[0_1px_2px_rgba(79,70,229,0.06)] dark:shadow-none w-24"
                  >
                    <input
                      type="text"
                      value={state.symbol}
                      placeholder={tx('Тикър...', 'Ticker...')}
                      onChange={(e) => {
                        const nextSym = e.target.value.toUpperCase();
                        userEditedTickerRef.current = true;
                        onChange({ ...state, symbol: nextSym });
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          triggerTickerLookup(state.symbol);
                        }
                      }}
                      className="w-full bg-transparent text-xs font-mono font-bold uppercase text-indigo-950 dark:text-indigo-100 placeholder-indigo-400/60 dark:placeholder-indigo-300/40 focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={lookupStatus === 'loading' || !state.symbol.trim()}
                    onClick={() => triggerTickerLookup(state.symbol)}
                    title={tx(
                      'Зареди актуални данни от Yahoo Finance',
                      'Fetch live data from Yahoo Finance'
                    )}
                    className="h-[30px] px-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer shadow-xs transition-colors shrink-0"
                  >
                    {lookupStatus === 'loading' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Search className="w-3.5 h-3.5" />
                    )}
                    <span className="hidden sm:inline">{tx('Зареди', 'Load')}</span>
                  </button>
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-xs font-bold uppercase tracking-wider text-ink dark:text-white">
                  {tx('Име на компания', 'Company Name')}
                </span>
                <YellowTextInput
                  value={state.companyName}
                  onChange={(companyName) => onChange({ ...state, companyName })}
                  placeholder={tx('Име на компания...', 'Company name...')}
                  className="w-52"
                />
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-xs font-bold uppercase tracking-wider text-ink dark:text-white">
                  {tx('Борса', 'Exchange')}
                </span>
                <YellowTextInput
                  value={state.exchange}
                  onChange={(exchange) => onChange({ ...state, exchange })}
                  placeholder={tx('Борса...', 'Exchange...')}
                  className="w-36"
                />
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-xs font-bold uppercase tracking-wider text-ink dark:text-white">
                  {tx('Дата', 'Date')}
                </span>
                <YellowDateInput
                  value={state.dataDate}
                  onChange={(dataDate) => onChange({ ...state, dataDate })}
                  className="w-36"
                />
              </div>
            </div>

            {lookupStatus !== 'idle' && lookupMessage && (
              <div
                className={`text-[11px] font-bold inline-flex items-center gap-1.5 ${
                  lookupStatus === 'loading'
                    ? 'text-indigo-400'
                    : lookupStatus === 'success'
                    ? 'text-emerald-400'
                    : 'text-rose-400'
                }`}
              >
                {lookupStatus === 'loading' && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                )}
                {lookupStatus === 'success' && (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                )}
                {lookupStatus === 'error' && (
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{lookupMessage}</span>
              </div>
            )}
          </div>

          {/* Right Live Price & Reset */}
          <div className="flex flex-wrap items-center gap-4">
            <div className="text-right">
              <div className="text-xs uppercase tracking-wider text-ink dark:text-white font-bold">
                {tx('Текуща Пазарна Цена', 'Current Market Price')}
              </div>
              <div className="flex items-baseline gap-2.5 mt-1 justify-end">
                {activeStockPrice > 0 ? (
                  <>
                    <span className="text-2xl font-mono font-extrabold tabular-nums text-ink">
                      {currencySymbol}
                      {fmtNum(activeStockPrice, 2)}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-lg text-xs font-bold ${
                        v(state.change) >= 0
                          ? 'bg-emerald-500/15 text-emerald-500 dark:text-emerald-300 border border-emerald-500/30'
                          : 'bg-rose-500/15 text-rose-500 dark:text-rose-300 border border-rose-500/30'
                      }`}
                    >
                      {v(state.change) >= 0 ? '+' : ''}
                      {fmtNum(state.change, 2)} ({fmtPct(state.changePct, 2)})
                    </span>
                  </>
                ) : (
                  <span className="text-2xl font-mono font-extrabold tabular-nums text-ink-faint">
                    —
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setAnalysisData(null);
                setLookupStatus('idle');
                setLookupMessage(null);
                onReset();
              }}
              className="px-3 py-2 rounded-xl bg-bg hover:bg-card-hover border border-border text-xs font-bold text-ink-muted hover:text-ink flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{tx('Нулирай', 'Reset')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* ─── 1:1 STOCKS OVERVIEW 2-COLUMN SPLIT (EXACT STOCKANALYSIS LAYOUT) ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-0 border border-border/70 rounded-xl bg-card overflow-hidden shadow-xs relative">
        {analysisLoading && cleanSym && !analysisData && (
          <div className="absolute top-2.5 right-3 z-10 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-indigo-500/10 border border-indigo-500/25 text-[10px] font-bold text-indigo-400">
            <Loader2 className="w-3 h-3 animate-spin" />
            <span>{tx('Зареждане...', 'Syncing...')}</span>
          </div>
        )}

        {/* LEFT: 2-Column Key Statistics Table (18 Rows) */}
        <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 text-xs p-3 sm:p-4 border-b lg:border-b-0 lg:border-r border-border/70">
          {/* Sub-column 1 */}
          <div className="divide-y divide-border/60 sm:border-r sm:border-border/60 sm:pr-4">
            <div
              onClick={openInStocksAnalysis}
              className="group py-2 px-1.5 -mx-1.5 rounded-lg flex items-center justify-between hover:bg-indigo-500/8 transition-colors cursor-pointer"
              title={tx(
                'Отвори детайлна графика Market Cap в Stocks Deep Analysis',
                'Open Market Cap chart in Stocks Deep Analysis'
              )}
            >
              <span className="text-ink-faint group-hover:text-indigo-400 transition-colors inline-flex items-center gap-1.5">
                <MetricTooltipLabel
                  label="Market Cap"
                  tooltip={lookupStatisticTooltip('Market Cap')}
                  allowClickBubble
                />
                <BarChart3 className="w-3 h-3 text-indigo-400/70 opacity-60 group-hover:opacity-100 transition-opacity shrink-0" />
              </span>
              <span className="font-bold text-ink tabular-nums flex items-center font-mono">
                {formatOverviewCurrencyLarge(marketCapAbs, currencySymbol)}
                {ov?.marketCapGrowth != null && (
                  <span
                    className={`ml-1.5 text-[11px] font-bold ${
                      ov.marketCapGrowth < 0 ? 'text-rose-500' : 'text-emerald-500'
                    }`}
                  >
                    {`${ov.marketCapGrowth > 0 ? '+' : ''}${ov.marketCapGrowth}%`}
                  </span>
                )}
              </span>
            </div>

            <div
              onClick={openInStocksAnalysis}
              className="group py-2 px-1.5 -mx-1.5 rounded-lg flex items-center justify-between hover:bg-indigo-500/8 transition-colors cursor-pointer"
              title={tx(
                'Отвори историческа графика на приходите (Revenue)',
                'Open historical Revenue chart'
              )}
            >
              <span className="text-ink-faint group-hover:text-indigo-400 transition-colors inline-flex items-center gap-1.5">
                <MetricTooltipLabel
                  label="Revenue (ttm)"
                  tooltip={lookupStatisticTooltip('Revenue (ttm)')}
                  allowClickBubble
                />
                <BarChart3 className="w-3 h-3 text-indigo-400/70 opacity-60 group-hover:opacity-100 transition-opacity shrink-0" />
              </span>
              <span className="font-bold text-ink tabular-nums flex items-center font-mono">
                {fin?.revenue != null
                  ? formatOverviewCurrencyLarge(fin.revenue, currencySymbol)
                  : '—'}
                {ov?.revenueGrowth != null && (
                  <span
                    className={`ml-1.5 text-[11px] font-bold ${
                      ov.revenueGrowth < 0 ? 'text-rose-500' : 'text-emerald-500'
                    }`}
                  >
                    {`${ov.revenueGrowth > 0 ? '+' : ''}${ov.revenueGrowth}%`}
                  </span>
                )}
              </span>
            </div>

            <div
              onClick={openInStocksAnalysis}
              className="group py-2 px-1.5 -mx-1.5 rounded-lg flex items-center justify-between hover:bg-indigo-500/8 transition-colors cursor-pointer"
              title={tx(
                'Отвори историческа графика на нетната печалба (Net Income)',
                'Open historical Net Income chart'
              )}
            >
              <span className="text-ink-faint group-hover:text-indigo-400 transition-colors inline-flex items-center gap-1.5">
                <MetricTooltipLabel
                  label="Net Income"
                  tooltip={lookupStatisticTooltip('Net Income')}
                  allowClickBubble
                />
                <BarChart3 className="w-3 h-3 text-indigo-400/70 opacity-60 group-hover:opacity-100 transition-opacity shrink-0" />
              </span>
              <span className="font-bold text-ink tabular-nums flex items-center font-mono">
                {fin?.netIncome != null
                  ? formatOverviewCurrencyLarge(fin.netIncome, currencySymbol)
                  : '—'}
                {ov?.netIncomeGrowth != null && (
                  <span
                    className={`ml-1.5 text-[11px] font-bold ${
                      ov.netIncomeGrowth < 0 ? 'text-rose-500' : 'text-emerald-500'
                    }`}
                  >
                    {`${ov.netIncomeGrowth > 0 ? '+' : ''}${ov.netIncomeGrowth}%`}
                  </span>
                )}
              </span>
            </div>

            <div
              onClick={openInStocksAnalysis}
              className="group py-2 px-1.5 -mx-1.5 rounded-lg flex items-center justify-between hover:bg-indigo-500/8 transition-colors cursor-pointer"
              title={tx(
                'Отвори историческа графика на EPS (Diluted)',
                'Open historical EPS (Diluted) chart'
              )}
            >
              <span className="text-ink-faint group-hover:text-indigo-400 transition-colors inline-flex items-center gap-1.5">
                <MetricTooltipLabel
                  label="EPS"
                  tooltip={lookupStatisticTooltip('EPS')}
                  allowClickBubble
                />
                <BarChart3 className="w-3 h-3 text-indigo-400/70 opacity-60 group-hover:opacity-100 transition-opacity shrink-0" />
              </span>
              <span className="font-bold text-ink tabular-nums flex items-center font-mono">
                {epsVal != null ? epsVal.toFixed(2) : '—'}
                {ov?.epsGrowth != null && (
                  <span
                    className={`ml-1.5 text-[11px] font-bold ${
                      ov.epsGrowth < 0 ? 'text-rose-500' : 'text-emerald-500'
                    }`}
                  >
                    {`${ov.epsGrowth > 0 ? '+' : ''}${ov.epsGrowth}%`}
                  </span>
                )}
              </span>
            </div>

            <div
              onClick={openInStocksAnalysis}
              className="group py-2 px-1.5 -mx-1.5 rounded-lg flex items-center justify-between hover:bg-indigo-500/8 transition-colors cursor-pointer"
              title={tx(
                'Отвори историческа графика на броя акции (Shares Out)',
                'Open historical Shares Out chart'
              )}
            >
              <span className="text-ink-faint group-hover:text-indigo-400 transition-colors inline-flex items-center gap-1.5">
                <MetricTooltipLabel
                  label="Shares Out"
                  tooltip={lookupStatisticTooltip('Shares Out')}
                  allowClickBubble
                />
                <BarChart3 className="w-3 h-3 text-indigo-400/70 opacity-60 group-hover:opacity-100 transition-opacity shrink-0" />
              </span>
              <span className="font-bold text-ink tabular-nums font-mono">
                {formatOverviewCount(sharesAbs)}
              </span>
            </div>

            <div
              onClick={openInStocksAnalysis}
              className="group py-2 px-1.5 -mx-1.5 rounded-lg flex items-center justify-between hover:bg-indigo-500/8 transition-colors cursor-pointer"
              title={tx(
                'Отвори интерактивна графика P/E Ratio',
                'Open interactive P/E Ratio chart'
              )}
            >
              <span className="text-ink-faint group-hover:text-indigo-400 transition-colors inline-flex items-center gap-1.5">
                <MetricTooltipLabel
                  label="PE Ratio"
                  tooltip={lookupStatisticTooltip('PE Ratio')}
                  allowClickBubble
                />
                <BarChart3 className="w-3 h-3 text-indigo-400/70 opacity-60 group-hover:opacity-100 transition-opacity shrink-0" />
              </span>
              <span className="font-bold text-ink tabular-nums font-mono">
                {peVal != null ? peVal.toFixed(2) : '—'}
              </span>
            </div>

            <div
              onClick={openInStocksAnalysis}
              className="group py-2 px-1.5 -mx-1.5 rounded-lg flex items-center justify-between hover:bg-indigo-500/8 transition-colors cursor-pointer"
              title={tx(
                'Отвори интерактивна графика Forward P/E',
                'Open interactive Forward P/E chart'
              )}
            >
              <span className="text-ink-faint group-hover:text-indigo-400 transition-colors inline-flex items-center gap-1.5">
                <MetricTooltipLabel
                  label="Forward PE"
                  tooltip={lookupStatisticTooltip('Forward PE')}
                  allowClickBubble
                />
                <BarChart3 className="w-3 h-3 text-indigo-400/70 opacity-60 group-hover:opacity-100 transition-opacity shrink-0" />
              </span>
              <span className="font-bold text-ink tabular-nums font-mono">
                {ov?.forwardPE && ov.forwardPE > 0 ? ov.forwardPE.toFixed(2) : '—'}
              </span>
            </div>

            <div
              onClick={openInStocksAnalysis}
              className="group py-2 px-1.5 -mx-1.5 rounded-lg flex items-center justify-between hover:bg-indigo-500/8 transition-colors cursor-pointer"
              title={tx(
                'Отвори детайли за дивидентите',
                'Open dividend details'
              )}
            >
              <span className="text-ink-faint group-hover:text-indigo-400 transition-colors inline-flex items-center gap-1.5">
                <MetricTooltipLabel
                  label="Dividend"
                  tooltip={lookupStatisticTooltip('Dividend')}
                  allowClickBubble
                />
                <BarChart3 className="w-3 h-3 text-indigo-400/70 opacity-60 group-hover:opacity-100 transition-opacity shrink-0" />
              </span>
              <span className="font-bold text-ink tabular-nums font-mono">
                {ov?.dividendYield && ov.dividendYield > 0
                  ? `${currencySymbol}${
                      ov.dividendAmount
                        ? ov.dividendAmount.toFixed(2)
                        : (activeStockPrice * (ov.dividendYield / 100)).toFixed(2)
                    } (${ov.dividendYield.toFixed(2)}%)`
                  : state.dividendYield &&
                    state.dividendYield !== 'N/A' &&
                    state.dividendYield !== '—' &&
                    state.dividendYield !== '0%' &&
                    state.dividendYield !== '0.00%'
                  ? state.dividendYield
                  : '—'}
              </span>
            </div>

            <div
              onClick={openInStocksAnalysis}
              className="group py-2 px-1.5 -mx-1.5 rounded-lg flex items-center justify-between hover:bg-indigo-500/8 transition-colors cursor-pointer"
              title={tx(
                'Отвори пълна история на дивидентите',
                'Open full dividend history'
              )}
            >
              <span className="text-ink-faint group-hover:text-indigo-400 transition-colors">
                <MetricTooltipLabel
                  label="Ex-Dividend Date"
                  tooltip={lookupStatisticTooltip('Ex-Dividend Date')}
                  allowClickBubble
                />
              </span>
              <span className="font-bold text-ink tabular-nums">
                {ov?.exDividendDate || '—'}
              </span>
            </div>
          </div>

          {/* Sub-column 2 */}
          <div className="divide-y divide-border/60 sm:pl-4">
            <div className="py-2 flex items-center justify-between">
              <span className="text-ink-faint">
                <MetricTooltipLabel
                  label="Volume"
                  tooltip={lookupStatisticTooltip('Volume')}
                />
              </span>
              <span className="font-bold text-ink tabular-nums font-mono">
                {ov?.volume ? ov.volume.toLocaleString('en-US') : '—'}
              </span>
            </div>

            <div className="py-2 flex items-center justify-between">
              <span className="text-ink-faint">
                <MetricTooltipLabel
                  label="Open"
                  tooltip={lookupStatisticTooltip('Open')}
                />
              </span>
              <span className="font-bold text-ink tabular-nums font-mono">
                {typeof ov?.open === 'number' && ov.open > 0
                  ? ov.open.toFixed(2)
                  : '—'}
              </span>
            </div>

            <div className="py-2 flex items-center justify-between">
              <span className="text-ink-faint">
                <MetricTooltipLabel
                  label="Previous Close"
                  tooltip={lookupStatisticTooltip('Previous Close')}
                />
              </span>
              <span className="font-bold text-ink tabular-nums font-mono">
                {typeof ov?.previousClose === 'number' && ov.previousClose > 0
                  ? ov.previousClose.toFixed(2)
                  : '—'}
              </span>
            </div>

            <div className="py-2 flex items-center justify-between">
              <span className="text-ink-faint">
                <MetricTooltipLabel
                  label="Day's Range"
                  tooltip={lookupStatisticTooltip("Day's Range")}
                />
              </span>
              <span className="font-bold text-ink tabular-nums font-mono">
                {typeof ov?.dayLow === 'number' &&
                typeof ov?.dayHigh === 'number' &&
                ov.dayLow > 0 &&
                ov.dayHigh > 0
                  ? `${ov.dayLow.toFixed(2)} - ${ov.dayHigh.toFixed(2)}`
                  : '—'}
              </span>
            </div>

            <div className="py-2 flex items-center justify-between">
              <span className="text-ink-faint">
                <MetricTooltipLabel
                  label="52-Week Range"
                  tooltip={lookupStatisticTooltip('52-Week Range')}
                />
              </span>
              <span className="font-bold text-ink tabular-nums font-mono">
                {week52LowVal !== null && week52HighVal !== null
                  ? `${week52LowVal.toFixed(2)} - ${week52HighVal.toFixed(2)}`
                  : '—'}
              </span>
            </div>

            <div className="py-2 flex items-center justify-between">
              <span className="text-ink-faint">
                <MetricTooltipLabel
                  label="Beta"
                  tooltip={lookupStatisticTooltip('Beta')}
                />
              </span>
              <span className="font-bold text-ink tabular-nums font-mono">
                {betaVal !== null ? betaVal.toFixed(2) : '—'}
              </span>
            </div>

            <div className="py-2 flex items-center justify-between">
              <span className="text-ink-faint">
                <MetricTooltipLabel
                  label="Analysts"
                  tooltip={lookupStatisticTooltip('Analysts')}
                />
              </span>
              <span
                onClick={openInStocksAnalysis}
                className="font-bold text-ink hover:text-indigo-400 underline cursor-pointer tabular-nums"
              >
                {ov?.analystsRecommendation || fc?.recommendationKey || '—'}
              </span>
            </div>

            <div
              onClick={openInStocksAnalysis}
              className="group py-2 px-1.5 -mx-1.5 rounded-lg flex items-center justify-between hover:bg-indigo-500/8 transition-colors cursor-pointer"
              title={tx(
                'Отвори прогнозите на анализаторите (Forecast)',
                'Open analyst forecasts'
              )}
            >
              <span className="text-ink-faint group-hover:text-indigo-400 transition-colors">
                <MetricTooltipLabel
                  label="Price Target"
                  tooltip={lookupStatisticTooltip('Price Target')}
                  allowClickBubble
                />
              </span>
              <span className="font-bold text-ink tabular-nums font-mono">
                {(() => {
                  const rawPt =
                    typeof ov?.priceTarget === 'number' && ov.priceTarget > 0
                      ? ov.priceTarget
                      : typeof fc?.targetMean === 'number' && fc.targetMean > 0
                      ? fc.targetMean
                      : null;
                  if (rawPt === null) return '—';
                  const upsidePct =
                    activeStockPrice > 0
                      ? ((rawPt - activeStockPrice) / activeStockPrice) * 100
                      : null;
                  return (
                    <>
                      {currencySymbol}
                      {rawPt.toFixed(2)}
                      {upsidePct !== null && Number.isFinite(upsidePct) && (
                        <span
                          className={`ml-1 text-[11px] font-bold font-mono ${
                            upsidePct >= 0 ? 'text-emerald-500' : 'text-rose-500'
                          }`}
                        >
                          ({upsidePct >= 0 ? '+' : ''}
                          {upsidePct.toFixed(1)}%)
                        </span>
                      )}
                    </>
                  );
                })()}
              </span>
            </div>

            <div className="py-2 flex items-center justify-between">
              <span className="text-ink-faint">
                <MetricTooltipLabel
                  label="Earnings Date"
                  tooltip={lookupStatisticTooltip('Earnings Date')}
                />
              </span>
              <span className="font-bold text-ink tabular-nums">
                {ov?.nextEarningsDate || '—'}
              </span>
            </div>
          </div>
        </div>

        {/* RIGHT: Interactive Timeframe Price Chart (StockAnalysis 1:1) */}
        <div className="lg:col-span-6 flex flex-col p-2 sm:p-3 bg-card justify-between">
          <GoogleFinanceChart
            ticker={state.symbol}
            companyName={state.companyName}
            currentPrice={activeStockPrice}
            currency={currencyCode}
            height={235}
          />
        </div>
      </div>

      {/* Bottom Strip: Historical Returns + Manual Override (Left 8) & Symmetrical ROI Calculator (Right 4) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-8 bg-card border border-border rounded-2xl overflow-hidden shadow-xs flex flex-col">
          <div className="bg-bg/70 border-b border-border px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-ink flex items-center justify-between gap-2 shrink-0">
            <span className="flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-400" />
              {tx(
                'Историческа доходност & Ръчни параметри',
                'Historical Returns & Manual Override'
              )}
            </span>
            <span className="text-[10px] font-semibold normal-case tracking-normal text-ink-faint">
              {tx('Market Cap и Shares са в хиляди (K)', 'Market Cap & Shares in thousands (K)')}
            </span>
          </div>

          <div className="p-4 flex-1 flex flex-col justify-between gap-3">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
              <div className="bg-bg/70 border border-border/80 rounded-xl p-2.5 flex flex-col justify-between gap-1.5">
                <span className="text-ink dark:text-white font-bold text-[11px]">1Y Return</span>
                <YellowPercentInput
                  value={state.return1Y ?? null}
                  onChange={(return1Y) => onChange({ ...state, return1Y })}
                  className="w-full"
                />
              </div>
              <div className="bg-bg/70 border border-border/80 rounded-xl p-2.5 flex flex-col justify-between gap-1.5">
                <span className="text-ink dark:text-white font-bold text-[11px]">3Y Return</span>
                <YellowPercentInput
                  value={state.return3Y}
                  onChange={(return3Y) => onChange({ ...state, return3Y })}
                  className="w-full"
                />
              </div>
              <div className="bg-bg/70 border border-border/80 rounded-xl p-2.5 flex flex-col justify-between gap-1.5">
                <span className="text-ink dark:text-white font-bold text-[11px]">5Y Return</span>
                <YellowPercentInput
                  value={state.return5Y}
                  onChange={(return5Y) => onChange({ ...state, return5Y })}
                  className="w-full"
                />
              </div>
              <div className="bg-bg/70 border border-border/80 rounded-xl p-2.5 flex flex-col justify-between gap-1.5">
                <span className="text-ink dark:text-white font-bold text-[11px]">10Y Return</span>
                <YellowPercentInput
                  value={state.return10Y}
                  onChange={(return10Y) => onChange({ ...state, return10Y })}
                  className="w-full"
                />
              </div>
              <div className="col-span-2 sm:col-span-1 bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-2.5 flex flex-col justify-between gap-1.5">
                <span className="text-emerald-500 dark:text-emerald-400 font-bold text-[11px]">
                  10Y Avg Price
                </span>
                <div className="text-base font-mono font-extrabold text-emerald-500 dark:text-emerald-400 text-right tabular-nums">
                  {res.averagePrice > 0
                    ? `${currencySymbol}${fmtNum(res.averagePrice, 2)}`
                    : '—'}
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-border/70 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="bg-bg/70 border border-border/80 rounded-xl p-2.5 flex flex-col justify-between gap-1.5">
                <span className="text-ink dark:text-white font-bold text-[11px]">
                  Current Price ({currencySymbol})
                </span>
                <YellowNumberInput
                  value={state.currentPrice}
                  onChange={(currentPrice) => onChange({ ...state, currentPrice })}
                  prefix={currencySymbol}
                  className="w-full"
                />
              </div>
              <div className="bg-bg/70 border border-border/80 rounded-xl p-2.5 flex flex-col justify-between gap-1.5">
                <span className="text-ink dark:text-white font-bold text-[11px]">
                  Market Cap (K)
                </span>
                <YellowNumberInput
                  value={state.marketCap}
                  onChange={(marketCap) => onChange({ ...state, marketCap })}
                  className="w-full"
                />
              </div>
              <div className="bg-bg/70 border border-border/80 rounded-xl p-2.5 flex flex-col justify-between gap-1.5">
                <span className="text-ink dark:text-white font-bold text-[11px]">
                  Shares (K)
                </span>
                <YellowNumberInput
                  value={state.shares}
                  onChange={(shares) => onChange({ ...state, shares })}
                  className="w-full"
                />
              </div>
              <div className="bg-bg/70 border border-border/80 rounded-xl p-2.5 flex flex-col justify-between gap-1.5">
                <span className="text-ink dark:text-white font-bold text-[11px]">P/E Ratio</span>
                <YellowNumberInput
                  value={state.peRatio}
                  onChange={(peRatio) => onChange({ ...state, peRatio })}
                  suffix="x"
                  className="w-full"
                />
              </div>
              <div className="bg-bg/70 border border-border/80 rounded-xl p-2.5 flex flex-col justify-between gap-1.5">
                <span className="text-ink dark:text-white font-bold text-[11px]">EPS (TTM)</span>
                <YellowNumberInput
                  value={state.eps}
                  onChange={(eps) => onChange({ ...state, eps })}
                  prefix={currencySymbol}
                  className="w-full"
                />
              </div>
              <div className="bg-bg/70 border border-border/80 rounded-xl p-2.5 flex flex-col justify-between gap-1.5">
                <span className="text-ink dark:text-white font-bold text-[11px]">Beta</span>
                <YellowNumberInput
                  value={state.beta}
                  onChange={(beta) => onChange({ ...state, beta })}
                  className="w-full"
                />
              </div>
              <div className="bg-bg/70 border border-border/80 rounded-xl p-2.5 flex flex-col justify-between gap-1.5">
                <span className="text-ink dark:text-white font-bold text-[11px]">52W Low</span>
                <YellowNumberInput
                  value={state.low52}
                  onChange={(low52) => onChange({ ...state, low52 })}
                  prefix={currencySymbol}
                  className="w-full"
                />
              </div>
              <div className="bg-bg/70 border border-border/80 rounded-xl p-2.5 flex flex-col justify-between gap-1.5">
                <span className="text-ink dark:text-white font-bold text-[11px]">52W High</span>
                <YellowNumberInput
                  value={state.high52}
                  onChange={(high52) => onChange({ ...state, high52 })}
                  prefix={currencySymbol}
                  className="w-full"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right 4 Cols: Symmetrical ROI Calculator */}
        <div className="lg:col-span-4 flex flex-col">
          <RoiCalculatorCard
            title={tx('ROI Калкулатор (10Y Return)', 'ROI Calculator (10Y Return)')}
            input={state.roi1}
            result={res.roi1}
            onChange={(roi1) => onChange({ ...state, roi1 })}
            className="h-full"
          />
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 2. DCF 10 YEARS VIEW
// ============================================================================
export const Dcf10View: React.FC<{
  state: Dcf10State;
  onChange: (next: Dcf10State) => void;
  onReset: () => void;
}> = ({ state, onChange, onReset }) => {
  const { tx } = useLanguage();
  const res = computeDcf10(state);
  const comments = SHEET_COMMENTS.dcf10 ?? {};

  return (
    <div className="space-y-5">
      <SheetTopBanner
        modelTitle={tx('DCF 10 Years — Дисконтирани Свободни Парични Потоци', 'DCF 10 Years — Discounted Free Cash Flow')}
        modelSubtitle={tx('3-сценариен 10-годишен DCF модел с терминален растеж завинаги (Perpetual Growth) + оценка по Market Cap', '3-scenario 10-year DCF model with Perpetual Growth terminal value & Market Cap bridge')}
        companyValue={state.company}
        onCompanyChange={(company) => onChange({ ...state, company })}
        priceLabel={tx('Пазарна цена (E1)', 'Market Price (E1)')}
        priceValue={state.marketPrice}
        onPriceChange={(marketPrice) => onChange({ ...state, marketPrice })}
        extraLeftLabel={tx('Акции в обръщение (K)', 'Shares Out (K)')}
        extraLeftValue={state.sharesOutstanding}
        onExtraLeftChange={(sharesOutstanding) =>
          onChange({ ...state, sharesOutstanding })
        }
        dataDate={state.dataDate}
        onDateChange={(dataDate) => onChange({ ...state, dataDate })}
        onResetSheet={onReset}
      />

      {/* Primary Hero Valuation Card (Per-Share Fair Value) */}
      <HeroValuationCard
        title={tx('Справедлива Цена на Акция (DCF 10Y Fair Value)', 'Fair Value Per Share (DCF 10Y)')}
        subtitle={tx('Претеглена стойност от 3-те сценария', 'Probability-weighted across 3 scenarios')}
        table={res.perShareTable}
        marketBenchmark={state.marketPrice}
        marketBenchmarkLabel={tx('Пазарна цена', 'Market Price')}
        onWeightChange={(key, w) =>
          onChange({ ...state, weights: { ...state.weights, [key]: w } })
        }
        isCurrency={true}
        decimals={2}
      />

      {/* Institutional Adjustments: Cash, Total Debt & Buybacks/Dilution */}
      <BalanceSheetAdjustmentsBar
        cash={state.cash ?? 0}
        totalDebt={state.totalDebt ?? 0}
        shareChangeRate={state.shareChangeRate ?? 0}
        sharesOutstanding={state.sharesOutstanding}
        effectiveShares={res.effectiveShares}
        netCash={res.netCash}
        onCashChange={(cash) => onChange({ ...state, cash })}
        onDebtChange={(totalDebt) => onChange({ ...state, totalDebt })}
        onShareChangeRateChange={(shareChangeRate) =>
          onChange({ ...state, shareChangeRate })
        }
      />

      {/* 3 Interactive Scenario Cards */}
      <ScenarioBlocks
        sheetId="dcf10"
        mode="cashflow"
        terminalLabel={tx('Perpetual Growth (Вечен ръст)', 'Perpetual Growth Rate')}
        terminalIsPercent={true}
        editableBasePerScenario={true}
        baseMetricLabel={tx('Базов Free Cash Flow (2026)', 'Base Free Cash Flow (TTM)')}
        scenariosInput={state.scenarios}
        scenariosResult={res.scenarios}
        onChangeScenario={(key, next) =>
          onChange({
            ...state,
            scenarios: { ...state.scenarios, [key]: next },
          })
        }
        onApplyBaseToAll={(val) =>
          onChange({
            ...state,
            scenarios: {
              optimistic: { ...state.scenarios.optimistic, baseMetric: val },
              average: { ...state.scenarios.average, baseMetric: val },
              worst: { ...state.scenarios.worst, baseMetric: val },
            },
          })
        }
        decimals={2}
        isCurrency={true}
        hideProjection={true}
      />

      {/* Secondary Market Cap DCF Valuation + Unit Converter */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8">
          <WeightedSummaryTable
            title={tx('Market Cap DCF — Оценка на Пазарната Капитализация (в хил.)', 'Market Cap DCF — Total Equity Valuation (in K)')}
            table={res.marketCapTable}
            sharesOutstanding={res.effectiveShares}
            currentSharesForMarketPrice={state.sharesOutstanding}
            marketCapBenchmark={state.marketCapDcf}
            rowPerShareValues={{
              optimistic: res.scenarios.optimistic.intrinsicValue,
              average: res.scenarios.average.intrinsicValue,
              worst: res.scenarios.worst.intrinsicValue,
            }}
            onWeightChange={(key, w) =>
              onChange({
                ...state,
                mcWeights: { ...state.mcWeights, [key]: w },
              })
            }
            decimals={2}
            extraHeader={
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-ink-faint flex items-center">
                  Market Cap DCF (E34):
                  <InfoBadge
                    title="Market Cap DCF"
                    textBg={comments.D33}
                    align="right"
                  />
                </span>
                <YellowNumberInput
                  value={state.marketCapDcf}
                  onChange={(marketCapDcf) =>
                    onChange({ ...state, marketCapDcf })
                  }
                  className="w-40"
                />
              </div>
            }
          />
        </div>
        <div className="lg:col-span-4">
          <UnitConverterCard
            billions={state.billionsInput}
            onBillionsChange={(billionsInput) =>
              onChange({ ...state, billionsInput })
            }
            billionsOut={res.billionsToThousands}
            trillions={state.trillionsInput}
            onTrillionsChange={(trillionsInput) =>
              onChange({ ...state, trillionsInput })
            }
            trillionsOut={res.trillionsToThousands}
          />
        </div>
      </div>

      {/* Bottom Projection Toggle (Hidden by default) */}
      <ScenarioProjectionSection
        mode="cashflow"
        scenariosResult={res.scenarios}
        decimals={2}
        isCurrency={true}
        defaultView="hidden"
      />
    </div>
  );
};

// ============================================================================
// 3. FCF MULTIPLE VIEW
// ============================================================================
export const FcfMultipleView: React.FC<{
  state: FcfMultipleState;
  onChange: (next: FcfMultipleState) => void;
  onReset: () => void;
}> = ({ state, onChange, onReset }) => {
  const { tx } = useLanguage();
  const res = computeFcfMultiple(state);
  const comments = SHEET_COMMENTS.fcfMultiple ?? {};

  return (
    <div className="space-y-5">
      <SheetTopBanner
        modelTitle={tx('FCF Multiple — Оценка чрез Множител на Свободния Паричен Поток', 'FCF Multiple — Free Cash Flow Exit Multiple Model')}
        modelSubtitle={tx('10-годишен DCF модел с изходен FCF Multiple (Price / FCF) на 10-тата година', '10-year FCF projection with Year-10 Price / FCF terminal multiple')}
        companyValue={state.company}
        onCompanyChange={(company) => onChange({ ...state, company })}
        priceLabel="Market Cap (E1, K)"
        priceValue={state.marketCap}
        onPriceChange={(marketCap) => onChange({ ...state, marketCap })}
        extraLeftLabel="Free Cash Flow (B2, K)"
        extraLeftValue={state.baseValue}
        onExtraLeftChange={(baseValue) => onChange({ ...state, baseValue })}
        extraLeftComment={comments.B2}
        dataDate={state.dataDate}
        onDateChange={(dataDate) => onChange({ ...state, dataDate })}
        onResetSheet={onReset}
      />

      {/* Per-Share Hero Valuation Card */}
      <HeroValuationCard
        title={tx('Справедлива Цена на Акция (FCF Multiple Per-Share)', 'Fair Value Per Share (FCF Multiple)')}
        subtitle={tx('Изчислена спрямо броя акции и пазарната цена', 'Implied per share from shares outstanding and market price')}
        table={res.perShareTable}
        marketBenchmark={state.marketPrice}
        marketBenchmarkLabel={tx('Пазарна цена (E42)', 'Market Price (E42)')}
        onWeightChange={(key, w) =>
          onChange({
            ...state,
            perShareWeights: { ...state.perShareWeights, [key]: w },
          })
        }
        isCurrency={true}
        decimals={2}
      />

      {/* Per-share inputs bar */}
      <div className="bg-card border border-border rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-ink dark:text-white font-bold">
              {tx('Брой акции в обръщение (E41, в хил.):', 'Shares Outstanding (E41, in K):')}
            </span>
            <YellowNumberInput
              value={state.sharesOutstanding}
              onChange={(sharesOutstanding) =>
                onChange({ ...state, sharesOutstanding })
              }
              className="w-36"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-ink dark:text-white font-bold">
              {tx('Пазарна цена на акция (E42):', 'Market Price per Share (E42):')}
            </span>
            <YellowNumberInput
              value={state.marketPrice}
              onChange={(marketPrice) => onChange({ ...state, marketPrice })}
              prefix="$"
              className="w-32"
            />
          </div>
        </div>
        <span className="text-[11px] text-ink-faint">
          {tx('Справедлива пазарна капитализация (Market Cap IV):', 'Implied Fair Market Cap (IV):')}{' '}
          <strong className="text-emerald-400">
            {fmtNum(res.primaryTable.averageIntrinsicValue, 0)} K
          </strong>
        </span>
      </div>

      {/* Institutional Adjustments: Cash, Total Debt & Buybacks/Dilution */}
      <BalanceSheetAdjustmentsBar
        cash={state.cash ?? 0}
        totalDebt={state.totalDebt ?? 0}
        shareChangeRate={state.shareChangeRate ?? 0}
        sharesOutstanding={state.sharesOutstanding}
        effectiveShares={res.effectiveShares}
        netCash={res.netCash}
        onCashChange={(cash) => onChange({ ...state, cash })}
        onDebtChange={(totalDebt) => onChange({ ...state, totalDebt })}
        onShareChangeRateChange={(shareChangeRate) =>
          onChange({ ...state, shareChangeRate })
        }
      />

      {/* 3 Scenario Cards */}
      <ScenarioBlocks
        sheetId="fcfMultiple"
        mode="cashflow"
        terminalLabel={tx('FCF Multiple (Множител P/FCF)', 'FCF Multiple (P/FCF)')}
        terminalIsPercent={false}
        editableBasePerScenario={false}
        scenariosInput={state.scenarios}
        scenariosResult={res.scenarios}
        onChangeScenario={(key, next) =>
          onChange({
            ...state,
            scenarios: { ...state.scenarios, [key]: next },
          })
        }
        decimals={2}
        isCurrency={false}
        hideProjection={true}
      />

      {/* Market Cap Table + Converter */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8">
          <WeightedSummaryTable
            title={tx('Оценка на цялата компания (Market Cap Intrinsic Value vs Текущ Market Cap)', 'Total Company Valuation (Market Cap Intrinsic Value vs Current Market Cap)')}
            table={res.primaryTable}
            sharesOutstanding={res.effectiveShares}
            currentSharesForMarketPrice={state.sharesOutstanding}
            marketCapBenchmark={state.marketCap}
            onWeightChange={(key, w) =>
              onChange({ ...state, weights: { ...state.weights, [key]: w } })
            }
            decimals={2}
          />
        </div>
        <div className="lg:col-span-4">
          <UnitConverterCard
            billions={state.billionsInput}
            onBillionsChange={(billionsInput) =>
              onChange({ ...state, billionsInput })
            }
            billionsOut={res.billionsToThousands}
            trillions={state.trillionsInput}
            onTrillionsChange={(trillionsInput) =>
              onChange({ ...state, trillionsInput })
            }
            trillionsOut={res.trillionsToThousands}
          />
        </div>
      </div>

      {/* Bottom Projection Toggle (Hidden by default) */}
      <ScenarioProjectionSection
        mode="cashflow"
        scenariosResult={res.scenarios}
        decimals={2}
        isCurrency={false}
        defaultView="hidden"
      />
    </div>
  );
};

// ============================================================================
// 4. EV/EBITDA VIEW
// ============================================================================
export const EvEbitdaView: React.FC<{
  state: EvEbitdaState;
  onChange: (next: EvEbitdaState) => void;
  onReset: () => void;
}> = ({ state, onChange, onReset }) => {
  const { tx } = useLanguage();
  const res = computeEvEbitda(state);
  const missingMultipleScenarios = (
    [
      ['optimistic', 'Optimistic'],
      ['average', 'Average'],
      ['worst', 'Worst'],
    ] as const
  )
    .filter(([k]) => {
      const m = state.scenarios[k]?.terminalParam;
      return m === null || m === undefined || m <= 0;
    })
    .map(([, label]) => label);

  return (
    <div className="space-y-5">
      <SheetTopBanner
        modelTitle={tx('EV / EBITDA Модел — Оценка чрез Предприятие към EBITDA', 'EV / EBITDA Model — Enterprise Value Multiple')}
        modelSubtitle={tx('10-годишна проекция на EBITDA и оценка чрез изходен EV/EBITDA мултипъл', '10-year EBITDA projection with Year-10 EV/EBITDA exit multiple')}
        companyValue={state.company}
        onCompanyChange={(company) => onChange({ ...state, company })}
        priceLabel={tx('Пазарна цена (E1)', 'Market Price (E1)')}
        priceValue={state.marketPrice}
        onPriceChange={(marketPrice) => onChange({ ...state, marketPrice })}
        extraLeftLabel={tx('Акции в обръщение (K)', 'Shares Out (K)')}
        extraLeftValue={state.sharesOutstanding}
        onExtraLeftChange={(sharesOutstanding) =>
          onChange({ ...state, sharesOutstanding })
        }
        dataDate={state.dataDate}
        onDateChange={(dataDate) => onChange({ ...state, dataDate })}
        onResetSheet={onReset}
      />

      {missingMultipleScenarios.length > 0 && (
        <div className="flex items-start sm:items-center gap-3 px-4 py-3 rounded-2xl bg-rose-500/12 border border-rose-500/40 text-rose-600 dark:text-rose-400 text-xs font-bold shadow-xs">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0 animate-pulse" />
          <div className="flex-1">
            <span>
              {tx('Сигнал: Полето', 'Alert: Field')} <strong>„EBITDA Multiple (EV/EBITDA)“</strong> {tx('не е попълнено в', 'is empty in')}{' '}
              <strong>{missingMultipleScenarios.join(', ')}</strong>. {tx('Въведете стойност по-голяма от 0 (напр. 12x – 25x), иначе оценката е непълна!', 'Enter a value greater than 0 (e.g. 12x – 25x), otherwise the valuation is incomplete!')}
            </span>
          </div>
        </div>
      )}

      <HeroValuationCard
        title={tx('Справедлива Цена на Акция (EV/EBITDA Fair Value)', 'Fair Value Per Share (EV/EBITDA)')}
        subtitle={tx('Претеглена стойност от 3-те сценария', 'Probability-weighted across 3 scenarios')}
        table={res.perShareTable}
        marketBenchmark={state.marketPrice}
        marketBenchmarkLabel={tx('Пазарна цена', 'Market Price')}
        onWeightChange={(key, w) =>
          onChange({ ...state, weights: { ...state.weights, [key]: w } })
        }
        isCurrency={true}
        decimals={2}
      />

      {/* Institutional Adjustments: Cash, Total Debt & Buybacks/Dilution */}
      <BalanceSheetAdjustmentsBar
        cash={state.cash ?? 0}
        totalDebt={state.totalDebt ?? 0}
        shareChangeRate={state.shareChangeRate ?? 0}
        sharesOutstanding={state.sharesOutstanding}
        effectiveShares={res.effectiveShares}
        netCash={res.netCash}
        onCashChange={(cash) => onChange({ ...state, cash })}
        onDebtChange={(totalDebt) => onChange({ ...state, totalDebt })}
        onShareChangeRateChange={(shareChangeRate) =>
          onChange({ ...state, shareChangeRate })
        }
      />

      <ScenarioBlocks
        sheetId="evEbitda"
        mode="cashflow"
        terminalLabel="EBITDA Multiple (EV/EBITDA)"
        terminalIsPercent={false}
        editableBasePerScenario={true}
        baseMetricLabel={tx('Базова EBITDA (2026)', 'Base EBITDA (TTM)')}
        scenariosInput={state.scenarios}
        scenariosResult={res.scenarios}
        onChangeScenario={(key, next) =>
          onChange({
            ...state,
            scenarios: { ...state.scenarios, [key]: next },
          })
        }
        onApplyBaseToAll={(val) =>
          onChange({
            ...state,
            scenarios: {
              optimistic: { ...state.scenarios.optimistic, baseMetric: val },
              average: { ...state.scenarios.average, baseMetric: val },
              worst: { ...state.scenarios.worst, baseMetric: val },
            },
          })
        }
        decimals={2}
        isCurrency={true}
        hideProjection={true}
      />

      <WeightedSummaryTable
        title={tx('Market Cap EV/EBITDA Оценка (в хил.)', 'Market Cap EV/EBITDA Valuation (in K)')}
        table={res.marketCapTable}
        sharesOutstanding={res.effectiveShares}
        currentSharesForMarketPrice={state.sharesOutstanding}
        marketCapBenchmark={state.marketCapDcf}
        onWeightChange={(key, w) =>
          onChange({ ...state, weights: { ...state.weights, [key]: w } })
        }
        rowPerShareValues={{
          optimistic: res.scenarios.optimistic.intrinsicValue,
          average: res.scenarios.average.intrinsicValue,
          worst: res.scenarios.worst.intrinsicValue,
        }}
        decimals={2}
        extraHeaderAlign="center"
        extraHeader={
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-ink-faint">Market Cap DCF (E34):</span>
            <YellowNumberInput
              value={state.marketCapDcf}
              onChange={(marketCapDcf) =>
                onChange({ ...state, marketCapDcf })
              }
              className="w-40"
            />
          </div>
        }
      />

      {/* Bottom Projection Toggle (Hidden by default) */}
      <ScenarioProjectionSection
        mode="cashflow"
        scenariosResult={res.scenarios}
        decimals={2}
        isCurrency={true}
        defaultView="hidden"
      />
    </div>
  );
};

// ============================================================================
// 5. P/E MODEL VIEW
// ============================================================================
export const PeView: React.FC<{
  state: PeSheetState;
  onChange: (next: PeSheetState) => void;
  onReset: () => void;
}> = ({ state, onChange, onReset }) => {
  const { tx } = useLanguage();
  const res = computePeSheet(state, false);
  const comments = SHEET_COMMENTS.pe ?? {};

  return (
    <div className="space-y-5">
      <SheetTopBanner
        modelTitle={tx('P/E Multiple Модел — Оценка чрез Печалба на Акция (EPS) и P/E Множител', 'P/E Multiple Model — EPS & Terminal P/E Valuation')}
        modelSubtitle={tx('10-годишна проекция на EPS и обратно дисконтиране от терминалния P/E Multiple', '10-year EPS projection discounted back from terminal P/E multiple')}
        companyValue={state.company}
        onCompanyChange={(company) => onChange({ ...state, company })}
        priceLabel={tx('Пазарна цена (E1)', 'Market Price (E1)')}
        priceValue={state.marketPrice}
        onPriceChange={(marketPrice) => onChange({ ...state, marketPrice })}
        extraLeftLabel="EPS TTM (B2)"
        extraLeftValue={state.baseValue}
        onExtraLeftChange={(baseValue) => onChange({ ...state, baseValue })}
        extraLeftComment={comments.D5}
        dataDate={state.dataDate}
        onDateChange={(dataDate) => onChange({ ...state, dataDate })}
        onResetSheet={onReset}
      />

      <HeroValuationCard
        title={tx('Справедлива Цена на Акция (P/E Multiple Fair Value)', 'Fair Value Per Share (P/E Multiple)')}
        subtitle={tx('Обратно дисконтирана от 10-тата година', 'Discounted back from Year 10')}
        table={res.summaryTable}
        marketBenchmark={state.marketPrice}
        marketBenchmarkLabel={tx('Пазарна цена (E1)', 'Market Price (E1)')}
        onWeightChange={(key, w) =>
          onChange({ ...state, weights: { ...state.weights, [key]: w } })
        }
        isCurrency={true}
        decimals={2}
      />

      <ScenarioBlocks
        sheetId="pe"
        mode="backwardsMultiple"
        terminalLabel={tx('P/E Multiple (Година 10)', 'Terminal P/E Multiple (Year 10)')}
        terminalIsPercent={false}
        editableBasePerScenario={false}
        scenariosInput={state.scenarios}
        scenariosResult={res.scenarios}
        onChangeScenario={(key, next) =>
          onChange({
            ...state,
            scenarios: { ...state.scenarios, [key]: next },
          })
        }
        decimals={2}
        isCurrency={true}
        hideProjection={true}
      />

      <History10YTable
        title={tx('10 Years EPS — Исторически Анализатор', '10 Years EPS — Historical Analyzer')}
        input={state.peHistory}
        result={res.peHistory}
        onChange={(peHistory) => onChange({ ...state, peHistory })}
        decimals={2}
        onApplyAverage={(avg) =>
          onChange({ ...state, baseValue: Number(avg.toFixed(2)) })
        }
      />

      {/* Bottom Projection Toggle (Hidden by default) */}
      <ScenarioProjectionSection
        mode="backwardsMultiple"
        scenariosResult={res.scenarios}
        decimals={2}
        isCurrency={true}
        defaultView="hidden"
      />
    </div>
  );
};

// ============================================================================
// 6. DIVIDENDS VIEW
// ============================================================================
export const DividendsView: React.FC<{
  state: FcfMultipleState;
  onChange: (next: FcfMultipleState) => void;
  onReset: () => void;
}> = ({ state, onChange, onReset }) => {
  const { tx } = useLanguage();
  const res = computeFcfMultiple(state);

  return (
    <div className="space-y-5">
      <SheetTopBanner
        modelTitle={tx('Dividend Discount & Multiple Модел — Оценка на Дивидентни Акции', 'Dividend Discount & Multiple Model')}
        modelSubtitle={tx('10-годишна проекция на дивидента за 1 дял + терминален Dividend Multiple', '10-year dividend per share projection + terminal Dividend Multiple')}
        companyValue={state.company}
        onCompanyChange={(company) => onChange({ ...state, company })}
        priceLabel={tx('Пазарна цена (E1)', 'Market Price (E1)')}
        priceValue={state.marketCap}
        onPriceChange={(marketCap) => onChange({ ...state, marketCap })}
        extraLeftLabel={tx('Дивидент / акция (B2)', 'Dividend / Share (B2)')}
        extraLeftValue={state.baseValue}
        onExtraLeftChange={(baseValue) => onChange({ ...state, baseValue })}
        dataDate={state.dataDate}
        onDateChange={(dataDate) => onChange({ ...state, dataDate })}
        onResetSheet={onReset}
      />

      <HeroValuationCard
        title={tx('Справедлива Цена по Дивидентен Модел', 'Fair Value Per Share (Dividend Model)')}
        subtitle={tx('Дисконтирани бъдещи дивиденти + терминален дивидент мултипъл', 'Discounted future dividends + terminal dividend multiple')}
        table={res.primaryTable}
        marketBenchmark={state.marketCap}
        marketBenchmarkLabel={tx('Пазарна цена (E1)', 'Market Price (E1)')}
        onWeightChange={(key, w) =>
          onChange({ ...state, weights: { ...state.weights, [key]: w } })
        }
        isCurrency={true}
        decimals={2}
      />

      <ScenarioBlocks
        sheetId="dividends"
        mode="cashflow"
        terminalLabel={tx('Dividend Multiple (Цена / Дивидент)', 'Dividend Multiple (Price / Dividend)')}
        terminalIsPercent={false}
        editableBasePerScenario={false}
        scenariosInput={state.scenarios}
        scenariosResult={res.scenarios}
        onChangeScenario={(key, next) =>
          onChange({
            ...state,
            scenarios: { ...state.scenarios, [key]: next },
          })
        }
        decimals={2}
        isCurrency={true}
        hideProjection={true}
      />

      {/* Bottom Projection Toggle (Hidden by default) */}
      <ScenarioProjectionSection
        mode="cashflow"
        scenariosResult={res.scenarios}
        decimals={2}
        isCurrency={true}
        defaultView="hidden"
      />
    </div>
  );
};

// ============================================================================
// 7. PETER LYNCH FAIR VALUE VIEW
// ============================================================================
export const PeterLynchView: React.FC<{
  state: PeterLynchState;
  onChange: (next: PeterLynchState) => void;
  onReset: () => void;
}> = ({ state, onChange, onReset }) => {
  const { tx } = useLanguage();
  const res = computePeterLynch(state);
  const isBuy = res.buySell === 'BUY';
  const diffPct = (res.difference ?? 0) * 100;

  const updateYear5 = (idx: number, yr: Num) => {
    const next = [...state.years5];
    next[idx] = yr ?? 2020 + idx;
    onChange({ ...state, years5: next });
  };

  const updateNetIncome5 = (idx: number, val: Num) => {
    const next = [...state.netIncome5];
    next[idx] = val;
    onChange({ ...state, netIncome5: next });
  };

  return (
    <div className="space-y-5">
      {/* Top Banner */}
      <div className="bg-card border border-border rounded-2xl p-4 sm:p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-ink flex items-center gap-2">
              {tx('Peter Lynch Fair Value — Оценка по Формулата на Питър Линч', 'Peter Lynch Fair Value — Growth × EPS × PEG')}
              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                PEG × Growth × EPS
              </span>
            </h2>
            <p className="text-xs text-ink-faint">
              {tx('Справедлива цена = Среден годишен ръст на нетната печалба (%) × EPS (TTM) × PEG Ratio', 'Fair Value = Expected Annual Earnings Growth (%) × EPS (TTM) × PEG Ratio')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-ink dark:text-white font-bold">{tx('Тикър:', 'Ticker:')}</span>
            <YellowTextInput
              value={state.ticker}
              onChange={(ticker) => onChange({ ...state, ticker })}
              className="w-24"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-ink dark:text-white font-bold">{tx('Дата:', 'Date:')}</span>
            <YellowDateInput
              value={state.dataDate}
              onChange={(dataDate) => onChange({ ...state, dataDate })}
              className="w-36"
            />
          </div>
          <button
            type="button"
            onClick={onReset}
            className="px-3 py-1.5 rounded-xl bg-bg hover:bg-card-hover border border-border text-ink-muted hover:text-ink font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{tx('Нулирай', 'Reset')}</span>
          </button>
        </div>
      </div>

      {/* Hero Peter Lynch Valuation Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 5 Cols: Interactive Formula Inputs */}
        <div className="lg:col-span-5 bg-card border border-border rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <h3 className="text-sm font-extrabold text-ink uppercase tracking-wider">
              {tx('Параметри на Питър Линч', 'Peter Lynch Inputs')}
            </h3>
            {isNum(res.avg5YGrowth) && (() => {
              const rawPct = res.avg5YGrowth! * 100;
              const cappedPct = Number(Math.min(25, Math.max(5, rawPct)).toFixed(2));
              const isCapped = rawPct < 5 || rawPct > 25;
              return (
                <div className="flex flex-wrap items-center gap-1.5">
                  {isCapped && (
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...state,
                          growthRateInput: cappedPct,
                        })
                      }
                      title={tx(
                        'Класическо правило на Питър Линч (ValueInvesting.io): ограничава автоматичния ръст в диапазона 5%–25%',
                        'Classic Peter Lynch rule (ValueInvesting.io): caps automatic growth between 5% and 25%'
                      )}
                      className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-500 dark:text-emerald-300 border border-emerald-500/30 cursor-pointer flex items-center gap-1"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>{tx('Lynch Cap (5–25%)', 'Lynch Cap (5–25%)')}: {cappedPct}%</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...state,
                        growthRateInput: Number(rawPct.toFixed(2)),
                      })
                    }
                    className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-500 dark:text-indigo-300 border border-indigo-500/30 cursor-pointer flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>{tx('Ползвай 5Y ръст', 'Use 5Y growth')} ({fmtPct(res.avg5YGrowth, 2)})</span>
                  </button>
                </div>
              );
            })()}
          </div>

          {/* Growth Rate Input */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-bold text-ink dark:text-white inline-flex items-center gap-1.5">
                {tx('1. Очакван Ръст (Growth Rate)', '1. Expected Growth Rate')}
                <InfoBadge
                  title={tx('Очакван годишен ръст (Growth Rate)', 'Expected Annual Growth Rate')}
                  textBg="Средногодишният темп на растеж на печалбата (в %), въведен като число (напр. 17.4 за 17.4%). По подразбиране се попълва автоматично от 5-годишния среден YoY ръст на Net Income, ограничен по класическото правило на Питър Линч между 5% и 25%."
                  textEn="Expected annual earnings growth rate entered as a percentage number (e.g., 17.4 for 17.4%). Auto-populated from the 5-year average YoY Net Income growth, capped between 5% and 25% per Peter Lynch's classic guideline."
                  formula="5Y Avg YoY Net Income Growth (capped 5% – 25%)"
                />
              </span>
              <YellowNumberInput
                value={state.growthRateInput}
                onChange={(growthRateInput) =>
                  onChange({ ...state, growthRateInput })
                }
                suffix="%"
                className="w-28"
              />
            </div>
            <input
              type="range"
              min={1}
              max={45}
              step={0.25}
              value={v(state.growthRateInput)}
              onChange={(e) =>
                onChange({
                  ...state,
                  growthRateInput: parseFloat(e.target.value),
                })
              }
              className="w-full h-1.5 bg-card-hover rounded-lg accent-indigo-500 cursor-pointer"
            />
          </div>

          {/* EPS TTM */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-bold text-ink dark:text-white inline-flex items-center gap-1.5">
                {tx('2. Печалба на Акция', '2. Earnings Per Share')}
                <InfoBadge
                  title={tx('Печалба на акция — EPS (TTM)', 'Earnings Per Share — EPS (TTM)')}
                  textBg="Разводнената нетна печалба на една акция за последните 12 месеца (Trailing Twelve Months — TTM). Попълва се автоматично от официалните отчети (SEC EDGAR / Yahoo Finance). Можете да въведете и прогнозен Forward EPS."
                  textEn="Diluted net earnings per share over the trailing twelve months (TTM). Automatically synced from official filings (SEC EDGAR / Yahoo Finance). You may also override it with Forward EPS."
                  formula="EPS (TTM) = Net Income (TTM) / Diluted Shares"
                />
              </span>
              <YellowNumberInput
                value={state.epsTtm}
                onChange={(epsTtm) => onChange({ ...state, epsTtm })}
                prefix="$"
                className="w-28"
              />
            </div>
          </div>

          {/* PEG Ratio */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-bold text-ink dark:text-white inline-flex items-center gap-1.5">
                {tx('3. Целеви PEG Коефициент', '3. Target PEG Ratio')}
                <InfoBadge
                  title={tx('Целеви PEG коефициент (Еталон = 1.0)', 'Target PEG Ratio (Benchmark = 1.0)')}
                  textBg="Според Питър Линч справедливо оценената растяща компания има P/E, равно на нейния темп на растеж — т.е. PEG = 1.0.\n• PEG = 1.0 — класически еталон за справедлива цена (Fair Value).\n• PEG < 1.0 (напр. 0.8) — по-консервативна оценка с допълнителен буфер.\n• PEG > 1.0 (напр. 1.2–1.5) — премия за компании с изключително силен Moat."
                  textEn="According to Peter Lynch, a fairly valued growth company trades at a P/E equal to its growth rate — i.e., PEG = 1.0.\n• PEG = 1.0 — classic Fair Value benchmark.\n• PEG < 1.0 (e.g., 0.8) — more conservative valuation with extra safety buffer.\n• PEG > 1.0 (e.g., 1.2–1.5) — quality premium for wide-moat businesses."
                  formula="PEG = (P / E) / Annual Earnings Growth (%)"
                />
              </span>
              <YellowNumberInput
                value={state.peg}
                onChange={(peg) => onChange({ ...state, peg })}
                suffix="x"
                className="w-28"
              />
            </div>
            <input
              type="range"
              min={0.5}
              max={2.5}
              step={0.05}
              value={v(state.peg)}
              onChange={(e) =>
                onChange({ ...state, peg: parseFloat(e.target.value) })
              }
              className="w-full h-1.5 bg-card-hover rounded-lg accent-indigo-500 cursor-pointer"
            />
          </div>

          {/* Current Stock Price */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-bold text-ink dark:text-white inline-flex items-center gap-1.5">
                {tx('4. Текуща Пазарна Цена', '4. Current Stock Price')}
                <InfoBadge
                  title={tx('Текуща пазарна цена', 'Current Stock Price')}
                  textBg="Актуалната борсова цена на акцията, спрямо която се изчисляват процентната разлика (Upside / Downside) и сигналът BUY / SELL."
                  textEn="Live market price of the stock used to calculate Upside / Downside percentage and the BUY / SELL signal."
                  formula="Upside % = (Fair Price / Current Stock Price) − 1"
                />
              </span>
              <YellowNumberInput
                value={state.stockPrice}
                onChange={(stockPrice) => onChange({ ...state, stockPrice })}
                prefix="$"
                className="w-28"
              />
            </div>
          </div>
        </div>

        {/* Right 7 Cols: Peter Lynch Result Hero + 5Y Net Income Table */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          <div className="bg-card border border-border rounded-2xl p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-ink dark:text-white">
                Peter Lynch Fair Price (F14 = Growth × EPS × PEG)
              </span>
              <div className="mt-1.5 flex items-baseline gap-3 flex-wrap">
                <span className="text-2xl font-mono font-extrabold tabular-nums text-ink">
                  ${fmtNum(res.fairPrice, 2)}
                </span>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-bold inline-flex items-center gap-1 ${
                    isBuy
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                  }`}
                >
                  {isBuy ? (
                    <TrendingUp className="w-3.5 h-3.5" />
                  ) : (
                    <TrendingDown className="w-3.5 h-3.5" />
                  )}
                  {diffPct >= 0 ? `+${diffPct.toFixed(2)}%` : `${diffPct.toFixed(2)}%`}
                </span>
              </div>
              <div className="text-xs text-ink-faint mt-2 font-mono">
                {fmtNum(state.growthRateInput, 2)} × ${fmtNum(state.epsTtm, 2)} ×{' '}
                {fmtNum(state.peg, 2)} ={' '}
                <strong className="text-indigo-300">
                  ${fmtNum(res.fairPrice, 2)}
                </strong>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="text-right">
                <div className="text-xs uppercase text-ink dark:text-white font-bold">
                  {tx('Текуща цена', 'Current Price')}
                </div>
                <div className="text-xl font-mono font-extrabold tabular-nums text-ink">
                  ${fmtNum(state.stockPrice, 2)}
                </div>
              </div>
              <div
                className={`px-4 py-2 rounded-xl font-extrabold text-sm tracking-wider border ${
                  isBuy
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                    : 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                }`}
              >
                {res.buySell}
              </div>
            </div>
          </div>

          {/* 5-Year Historical Net Income Analyzer (2020 - 2025) */}
          <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-xs flex-1">
            <div className="bg-bg/70 px-4 py-2.5 border-b border-border flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-extrabold text-ink">
                {tx(
                  `5-Годишен Ръст на Нетната Печалба (Net Income ${state.years5[0] ?? 2020}–${state.years5[state.years5.length - 1] ?? 2025}, в хил. K)`,
                  `5-Year Net Income Growth (${state.years5[0] ?? 2020}–${state.years5[state.years5.length - 1] ?? 2025}, in K)`
                )}
              </span>
              <div className="flex items-center gap-3">
                <span className="text-ink-faint">
                  {tx('5Y Средна печалба:', '5Y Avg Net Income:')}{' '}
                  <strong className="text-ink">
                    {fmtNum(res.avg5YNetIncome, 0)}
                  </strong>
                </span>
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold">
                  {tx('5Y Среден ръст:', '5Y Avg Growth:')} {fmtPct(res.avg5YGrowth, 2)}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto p-3">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-bg/70 text-ink-faint border-b border-border">
                    <th className="p-2 text-left">{tx('Показател', 'Metric')}</th>
                    {state.years5.map((yr, i) => (
                      <th key={i} className="p-1.5 text-center min-w-[96px]">
                        <YellowNumberInput
                          value={yr}
                          onChange={(v) => updateYear5(i, v)}
                          align="center"
                          className="w-full"
                        />
                      </th>
                    ))}
                    <th className="p-2 text-right text-amber-300">Average</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-border/70">
                    <td className="p-2 font-bold text-ink-muted">Net Income</td>
                    {state.netIncome5.map((val, i) => (
                      <td key={i} className="p-1.5">
                        <YellowNumberInput
                          value={val}
                          onChange={(v) => updateNetIncome5(i, v)}
                          className="w-full"
                        />
                      </td>
                    ))}
                    <td className="p-2 text-right font-extrabold text-ink">
                      {fmtNum(res.avg5YNetIncome, 0)}
                    </td>
                  </tr>
                  <tr className="bg-bg/40">
                    <td className="p-2 font-semibold text-ink-faint">YoY Growth %</td>
                    <td className="p-2 text-center text-ink-faint/60">—</td>
                    {res.yoy5.map((g, i) => (
                      <td
                        key={i}
                        className={`p-2 text-right font-bold ${
                          (g ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {fmtPct(g, 2)}
                      </td>
                    ))}
                    <td className="p-2 text-right font-extrabold text-emerald-400">
                      {fmtPct(res.avg5YGrowth, 2)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* 10 Years Net Income History */}
      <History10YTable
        title={tx('10 Years Net Income — Десетилетна История на Нетната Печалба', '10 Years Net Income — Historical Analyzer')}
        input={state.netIncome10}
        result={res.netIncome10}
        onChange={(netIncome10) => onChange({ ...state, netIncome10 })}
        decimals={0}
      />

      {/* Peter Lynch Philosophy & Formula Guide */}
      <div className="bg-card border border-border rounded-2xl p-5 shadow-xs space-y-3">
        <div className="flex items-center gap-2 border-b border-border/70 pb-2.5">
          <BookOpen className="w-4 h-4 text-indigo-400 shrink-0" />
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink dark:text-white">
            {tx('За модела на Питър Линч (Peter Lynch Fair Value)', 'About Peter Lynch Fair Value')}
          </h3>
        </div>
        <div className="text-xs leading-relaxed text-ink-muted space-y-2.5">
          <p>
            {tx(
              'Питър Линч е един от най-легендарните инвеститори и фонд мениджъри на всички времена. Неговата философия за инвестиране в акции е изключително проста и ясна: той инвестира в подценени компании, чийто P/E коефициент е по-малък или равен на темпа на растеж на печалбата им. Той вярва, че ако една акция се търгува на своята справедлива стойност, PEG коефициентът (създаден именно от него) трябва да бъде равен на 1.',
              'Peter Lynch is one of the most legendary investors/fund managers of all time. His philosophy for stock investing is very simple and straightforward: he invests in stocks that are undervalued, meaning its P/E is less than or equal to its earnings growth rate. He believes that if a stock is trading at its fair value, the PEG ratio, which was also invented by him, should be 1.'
            )}
          </p>
          <p>
            {tx(
              'Затова неговата формула за определяне на справедливата стойност на една компания е:',
              "Therefore, his formula to determine a company's fair value is:"
            )}
          </p>
          <div className="px-4 py-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/25 font-mono text-xs font-extrabold text-indigo-600 dark:text-indigo-300">
            Peter Lynch Fair Value = Earnings Growth Rate * EPS * PEG
          </div>
          <p>
            {tx(
              'Когато PEG е зададен на 1, той на практика не променя крайния резултат. Според формулата, ако темпът на растеж на печалбата на една компания е 15%, Питър Линч е готов да купува нейните акции до P/E = 15.',
              'PEG is set to 1 so we can ignore it in the calculation. Based on the formula, if the earnings growth rate of a company is 15%, Peter Lynch is willing to buy its share up to P/E = 15.'
            )}
          </p>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 8. MULTIPLE MODELS (WALL STREET COMPARABLE COMPANY VALUATION MULTIPLES)
// ============================================================================
export const MultipleModelsView: React.FC<{
  state: MultipleModelsState;
  onChange: (next: MultipleModelsState) => void;
  onReset: () => void;
}> = ({ state, onChange, onReset }) => {
  const { tx } = useLanguage();
  const res = computeMultipleModels(state);
  const [tableMode, setTableMode] = useState<'compact' | 'full'>('full');
  const [editNumbers, setEditNumbers] = useState<boolean>(false);
  const [showDesc, setShowDesc] = useState<boolean>(false);
  const [loadingTarget, setLoadingTarget] = useState<boolean>(false);
  const [loadingPeerIdx, setLoadingPeerIdx] = useState<Record<number, boolean>>({});
  const [loadingAll, setLoadingAll] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const basis = state.statBasis ?? 'median';
  const enabled = state.enabledMultiples ?? {
    evRevenue: true,
    evEbitda: true,
    pe: true,
  };

  const curP = v(state.targetCurrentPrice);
  const combinedFv = res.impliedStockPrice;
  const diffAbs = combinedFv - curP;
  const diffPct = curP > 0 ? (combinedFv / curP - 1) * 100 : 0;
  const isBuy = combinedFv > curP && combinedFv > 0;

  const setBasis = (nextBasis: 'median' | 'average') => {
    onChange({ ...state, statBasis: nextBasis });
  };

  const toggleMultiple = (key: 'evRevenue' | 'evEbitda' | 'pe') => {
    const nextEnabled = { ...enabled, [key]: !enabled[key] };
    // Ensure at least one multiple stays active
    if (!nextEnabled.evRevenue && !nextEnabled.evEbitda && !nextEnabled.pe) {
      return;
    }
    onChange({ ...state, enabledMultiples: nextEnabled });
  };

  const updatePeer = (
    idx: number,
    patch: Partial<MultipleModelsState['peers'][number]>
  ) => {
    const next = state.peers.map((p, i) => (i === idx ? { ...p, ...patch } : p));
    onChange({ ...state, peers: next });
  };

  const addPeer = () => {
    onChange({
      ...state,
      peers: [
        ...state.peers,
        {
          ticker: '',
          company: '',
          stockPrice: null,
          sharesOutstanding: null,
          netDebt: null,
          revenue: null,
          ebitda: null,
          netIncome: null,
          eps: null,
        },
      ],
    });
  };

  const removePeer = (idx: number) => {
    if (state.peers.length <= 1) return;
    onChange({
      ...state,
      peers: state.peers.filter((_, i) => i !== idx),
    });
  };

  const fetchTargetLive = async () => {
    const sym = state.targetTicker.trim().toUpperCase();
    if (!sym) return;
    setLoadingTarget(true);
    setStatusMsg(null);
    try {
      const data = await fetchLiveTickerData(sym, undefined, { fast: true });
      onChange({
        ...state,
        targetTicker: data.symbol,
        targetCompany: data.companyName,
        targetCurrentPrice: data.currentPrice ?? state.targetCurrentPrice,
        targetShares: data.sharesK ?? state.targetShares,
        targetNetDebt: data.netDebtK ?? state.targetNetDebt,
        targetRevenue: data.revenueK ?? state.targetRevenue,
        targetEbitda: data.ebitdaK ?? state.targetEbitda,
        targetNetIncome: data.netIncomeK ?? state.targetNetIncome,
        targetEps: data.eps ?? state.targetEps,
      });
      setStatusMsg({
        type: 'ok',
        text: tx(`Заредени данни за целевата компания ${data.symbol} (${data.companyName})`, `Loaded target company ${data.symbol} (${data.companyName})`),
      });
    } catch (err: any) {
      setStatusMsg({
        type: 'err',
        text: err?.message || tx(`Грешка при зареждане на ${sym}`, `Error loading ${sym}`),
      });
    } finally {
      setLoadingTarget(false);
    }
  };

  const fetchPeerLive = async (idx: number, symOverride?: string) => {
    const peer = state.peers[idx];
    const sym = (symOverride ?? peer?.ticker ?? '').trim().toUpperCase();
    if (!sym) return;
    setLoadingPeerIdx((prev) => ({ ...prev, [idx]: true }));
    setStatusMsg(null);
    try {
      const data = await fetchLiveTickerData(sym, undefined, { fast: true });
      updatePeer(idx, {
        ticker: data.symbol,
        company: data.companyName,
        stockPrice: data.currentPrice,
        sharesOutstanding: data.sharesK,
        netDebt: data.netDebtK,
        revenue: data.revenueK,
        ebitda: data.ebitdaK,
        netIncome: data.netIncomeK,
        eps: data.eps,
      });
      setStatusMsg({
        type: 'ok',
        text: tx(`Зареден конкурент ${data.symbol} (${data.companyName}) от Yahoo Finance`, `Loaded peer ${data.symbol} (${data.companyName}) from Yahoo Finance`),
      });
    } catch (err: any) {
      setStatusMsg({
        type: 'err',
        text: err?.message || tx(`Грешка при зареждане на ${sym}`, `Error loading ${sym}`),
      });
    } finally {
      setLoadingPeerIdx((prev) => ({ ...prev, [idx]: false }));
    }
  };

  const fetchAllFromYahoo = async () => {
    setLoadingAll(true);
    setStatusMsg(null);
    try {
      const targetSym = state.targetTicker.trim().toUpperCase();
      const targetPromise = targetSym
        ? fetchLiveTickerData(targetSym, undefined, { fast: true }).catch(() => null)
        : Promise.resolve(null);

      const peerPromises = state.peers.map((p) => {
        const s = p.ticker.trim().toUpperCase();
        return s
          ? fetchLiveTickerData(s, undefined, { fast: true }).catch(() => null)
          : Promise.resolve(null);
      });

      const [tData, ...pDatas] = await Promise.all([targetPromise, ...peerPromises]);

      const nextPeers = state.peers.map((p, idx) => {
        const d = pDatas[idx];
        if (!d) return p;
        return {
          ticker: d.symbol,
          company: d.companyName,
          stockPrice: d.currentPrice,
          sharesOutstanding: d.sharesK,
          netDebt: d.netDebtK,
          revenue: d.revenueK,
          ebitda: d.ebitdaK,
          netIncome: d.netIncomeK,
          eps: d.eps,
        };
      });

      const loadedCount =
        (tData ? 1 : 0) + pDatas.filter((x) => x !== null).length;

      onChange({
        ...state,
        ...(tData
          ? {
              targetTicker: tData.symbol,
              targetCompany: tData.companyName,
              targetCurrentPrice: tData.currentPrice ?? state.targetCurrentPrice,
              targetShares: tData.sharesK ?? state.targetShares,
              targetNetDebt: tData.netDebtK ?? state.targetNetDebt,
              targetRevenue: tData.revenueK ?? state.targetRevenue,
              targetEbitda: tData.ebitdaK ?? state.targetEbitda,
              targetNetIncome: tData.netIncomeK ?? state.targetNetIncome,
              targetEps: tData.eps ?? state.targetEps,
            }
          : {}),
        peers: nextPeers,
      });

      setStatusMsg(
        loadedCount > 0
          ? {
              type: 'ok',
              text: tx(`Обновени реални данни от Yahoo Finance за ${loadedCount} компании (всички в хил. K)!`, `Refreshed live Yahoo Finance data for ${loadedCount} companies (all in K)!`),
            }
          : {
              type: 'err',
              text: tx('Въведи поне един валиден тикър (напр. PFE, AMGN, MRK, LLY), за да заредиш данни.', 'Enter at least one valid ticker (e.g. PFE, AMGN, MRK, LLY) to load data.'),
            }
      );
    } finally {
      setLoadingAll(false);
    }
  };

  const fmtMult = (val: Num) => (isNum(val) ? `${fmtNum(val, 2)}x` : 'NM');
  const fmtStatMult = (val: Num) => (isNum(val) ? `${fmtNum(val, 2)}x` : 'n/a');

  // Human-readable financial formatter for values stored in thousands (K)
  const fmtFromK = (valInK: Num | undefined, isCurrency = true): string => {
    if (!isNum(valInK)) return '—';
    const sign = valInK < 0 ? '-' : '';
    const absK = Math.abs(valInK);
    const pfx = isCurrency ? '$' : '';
    if (absK >= 1_000_000_000) return `${sign}${pfx}${(absK / 1_000_000_000).toFixed(2)}T`;
    if (absK >= 1_000_000) return `${sign}${pfx}${(absK / 1_000_000).toFixed(2)}B`;
    if (absK >= 1_000) return `${sign}${pfx}${(absK / 1_000).toFixed(2)}M`;
    return `${sign}${pfx}${absK.toFixed(2)}K`;
  };

  const multipleCards: {
    key: 'evRevenue' | 'evEbitda' | 'pe';
    title: string;
    subtitle: string;
    color: string;
    targetMult: Num;
    peerMult: Num;
    bridge: typeof res.implied.evRevenue;
  }[] = [
    {
      key: 'evRevenue',
      title: 'EV / Revenue',
      subtitle: tx('Стойност на бизнеса към приходи (идеален за растящи/Tech)', 'Enterprise Value to Revenue (ideal for high-growth / Tech)'),
      color: '#6366f1',
      targetMult: res.targetComputed.evRevenue,
      peerMult: res.implied.evRevenue.appliedMultiple,
      bridge: res.implied.evRevenue,
    },
    {
      key: 'evEbitda',
      title: 'EV / EBITDA',
      subtitle: tx('Wall Street стандарт — отчита Net Debt и оперативната печалба', 'Wall Street standard — accounts for Net Debt and operating profit'),
      color: '#0ea5e9',
      targetMult: res.targetComputed.evEbitda,
      peerMult: res.implied.evEbitda.appliedMultiple,
      bridge: res.implied.evEbitda,
    },
    {
      key: 'pe',
      title: 'P / E Ratio',
      subtitle: tx('Пазарна капитализация към нетна печалба (зрели компании)', 'Market Cap to Net Income (mature profitable companies)'),
      color: '#10b981',
      targetMult: res.targetComputed.pe,
      peerMult: res.implied.pe.appliedMultiple,
      bridge: res.implied.pe,
    },
  ];

  const activeCount = [enabled.evRevenue, enabled.evEbitda, enabled.pe].filter(
    Boolean
  ).length;

  return (
    <div className="space-y-4">
      {/* 1. HEADER BAR */}
      <div className="bg-card border border-border rounded-2xl p-4 sm:p-5 shadow-xs space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-extrabold text-ink tracking-tight">
                  {tx('Peers Comps — Сравнителна Оценка (Multiples)', 'Peers Comps — Comparable Multiples Valuation')}
                </h2>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
                  EV/Rev • EV/EBITDA • P/E
                </span>
              </div>
              <p className="text-xs text-ink-faint mt-0.5">
                {tx('Институционален Wall Street Comps модел с автоматично зареждане на конкурентите от Yahoo Finance', 'Institutional Wall Street Comps model with automatic Yahoo Finance peer sync')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Median vs Average Segmented Toggle */}
            <div className="inline-flex items-center bg-bg border border-border rounded-xl p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setBasis('median')}
                className={`px-2.5 py-1 rounded-lg cursor-pointer transition-all ${
                  basis === 'median'
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-600/30'
                    : 'text-ink-muted hover:text-indigo-400'
                }`}
              >
                {tx('Медиана (Median)', 'Median')}
              </button>
              <button
                type="button"
                onClick={() => setBasis('average')}
                className={`px-2.5 py-1 rounded-lg cursor-pointer transition-all ${
                  basis === 'average'
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-600/30'
                    : 'text-ink-muted hover:text-indigo-400'
                }`}
              >
                {tx('Средна (Average)', 'Average')}
              </button>
            </div>

            {/* Full vs Compact Table Toggle (Full 1:1 Excel by default) */}
            <div className="inline-flex items-center bg-bg border border-border rounded-xl p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setTableMode('full')}
                className={`px-2.5 py-1 rounded-lg cursor-pointer transition-all ${
                  tableMode === 'full'
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-600/30'
                    : 'text-ink-muted hover:text-indigo-400'
                }`}
              >
                {tx('Пълен', 'Full')}
              </button>
              <button
                type="button"
                onClick={() => setTableMode('compact')}
                className={`px-2.5 py-1 rounded-lg cursor-pointer transition-all ${
                  tableMode === 'compact'
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-600/30'
                    : 'text-ink-muted hover:text-indigo-400'
                }`}
              >
                {tx('Компактен', 'Compact')}
              </button>
            </div>

            {/* Description Toggle */}
            <button
              type="button"
              onClick={() => setShowDesc((p) => !p)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 cursor-pointer transition-all ${
                showDesc
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-indigo-500 shadow-sm shadow-indigo-600/30'
                  : 'bg-bg hover:bg-indigo-500/10 text-ink-muted hover:text-indigo-400 border-border'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{tx('Описание', 'Guide')}</span>
            </button>

            <button
              type="button"
              onClick={onReset}
              className="px-2.5 py-1.5 rounded-xl bg-bg hover:bg-card-hover border border-border text-xs font-bold text-ink-muted hover:text-ink flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
              <span>{tx('Нулирай', 'Reset')}</span>
            </button>
          </div>
        </div>

        {/* 2. CLEAR BULGARIAN DESCRIPTION BOX */}
        {showDesc && (
          <div className="bg-indigo-500/[0.06] dark:bg-indigo-500/[0.09] border border-indigo-500/25 rounded-xl p-3.5 text-xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-extrabold uppercase tracking-wider text-indigo-400 flex items-center gap-1.5 text-[11px]">
                <BookOpen className="w-3.5 h-3.5" />
                {tx('Как работи сравнителната оценка (Wall Street Comps) и как да я ползваш', 'How Comparable Company Valuation (Wall Street Comps) Works')}
              </span>
              <button
                type="button"
                onClick={() => setShowDesc(false)}
                className="text-[11px] font-bold text-ink-faint hover:text-ink cursor-pointer"
              >
                {tx('Скрий ✕', 'Hide ✕')}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px] leading-relaxed text-ink-muted">
              <div className="bg-card/80 border border-border/70 rounded-xl p-2.5">
                <div className="font-extrabold text-indigo-400 mb-1">{tx('1. EV / Revenue (Приходи)', '1. EV / Revenue')}</div>
                {tx('Сравнява общата стойност на бизнеса (EV = Market Cap + Net Debt) спрямо годишните приходи. Най-полезен за бързорастящи / Tech / SaaS компании или бизнеси с временно ниска печалба.', 'Compares Enterprise Value (EV = Market Cap + Net Debt) to annual revenue. Best for high-growth / Tech / SaaS businesses or temporarily low-margin firms.')}
              </div>
              <div className="bg-card/80 border border-border/70 rounded-xl p-2.5">
                <div className="font-extrabold text-sky-400 mb-1">{tx('2. EV / EBITDA (Оперативна печалба)', '2. EV / EBITDA')}</div>
                {tx('Златният стандарт на инвестиционните банки — отчита нетния дълг (Net Debt = Дълг − Кеш) и позволява честно сравнение на компании с различна задлъжнялост и данъци.', 'The investment-banking gold standard — accounts for Net Debt (Debt − Cash) and enables capital-structure-neutral comparisons across peers.')}
              </div>
              <div className="bg-card/80 border border-border/70 rounded-xl p-2.5">
                <div className="font-extrabold text-emerald-400 mb-1">{tx('3. P / E (Нетна печалба)', '3. P / E (Net Income)')}</div>
                {tx('Класическо сравнение Equity Value / Net Income. Най-точен за зрели, стабилно печеливши компании. Всички 3 мултипъла се включват/изключват с 1 клик от картите отдолу.', 'Classic Equity Value / Net Income comparison. Most accurate for mature, consistently profitable firms. Toggle any multiple with 1 click below.')}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-faint pt-1 border-t border-indigo-500/20">
              <span>{tx('• Целевата компания е умишлено изключена от статистиката на конкурентите.', '• The target company is intentionally excluded from peer statistics.')}</span>
              <span>• <strong>{tx('Медиана (Median)', 'Median')}</strong> е препоръчителна, защото не се изкривява от екстремни компании.</span>
              <span>{tx('• NM = отрицателна или нулева база (автоматично се игнорира).', '• NM = Not Meaningful (negative or zero base, automatically ignored).')}</span>
              <span>{tx('• Бърз старт: напиши само тикърите на 3–5 конкурента и кликни „⚡ Зареди всички от Yahoo“!', '• Quick start: enter 3–5 peer tickers and click "⚡ Load All from Yahoo"!')}</span>
            </div>
          </div>
        )}
      </div>

      {/* 3. EXECUTIVE HERO VALUATION CARD */}
      <div className="bg-gradient-to-br from-card via-card to-indigo-950/10 border border-border rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
        {/* Top Row: 3 Equal Symmetrical Master KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
          {/* Card 1: Combined Fair Value */}
          <div className="bg-bg/80 border border-emerald-500/35 rounded-xl p-3.5 flex flex-col justify-between gap-1.5 relative overflow-hidden">
            <div className="absolute top-0 inset-x-0 h-0.5 bg-gradient-to-r from-emerald-500 to-teal-400" />
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-400">
                {tx('Справедлива цена', 'Implied Fair Value')} ({basis === 'median' ? 'Median' : 'Average'})
              </span>
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
            </div>
            <div className="text-xl sm:text-2xl font-mono font-extrabold tabular-nums text-ink tracking-tight leading-tight">
              ${fmtNum(combinedFv, 2)}
            </div>
            <div className="text-xs font-medium text-ink-faint">
              {isNum(res.rangeLow) && isNum(res.rangeHigh) ? (
                <>
                  {tx('25th–75th диапазон:', '25th–75th Range:')}{' '}
                  <strong className="text-ink-muted">
                    ${fmtNum(res.rangeLow, 2)} – ${fmtNum(res.rangeHigh, 2)}
                  </strong>
                </>
              ) : (
                tx(`Средно от ${activeCount} избрани мултипъла`, `Average of ${activeCount} selected multiples`)
              )}
            </div>
          </div>

          {/* Card 2: Current Target Price */}
          <div className="bg-bg/80 border border-border rounded-xl p-3.5 flex flex-col justify-between gap-1.5 relative overflow-hidden">
            <div className="absolute top-0 inset-x-0 h-0.5 bg-gradient-to-r from-indigo-500 to-violet-500" />
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-ink dark:text-white">
                {tx('Текуща пазарна цена', 'Current Market Price')} ({state.targetTicker || 'Target'})
              </span>
              <span className="w-2 h-2 rounded-full bg-indigo-400 shrink-0" />
            </div>
            <div className="text-xl sm:text-2xl font-mono font-extrabold tabular-nums text-ink tracking-tight leading-tight">
              ${fmtNum(curP, 2)}
            </div>
            <div className="text-xs font-medium text-ink-faint truncate">
              {state.targetCompany || tx('Целева компания', 'Target Company')} • {state.peers.length} {tx('конкурента', 'peers')}
            </div>
          </div>

          {/* Card 3: Upside/Downside + Signal */}
          <div
            className={`rounded-xl p-3.5 border flex flex-col justify-between gap-1.5 relative overflow-hidden ${
              isBuy
                ? 'bg-emerald-500/10 border-emerald-500/35'
                : 'bg-rose-500/10 border-rose-500/35'
            }`}
          >
            <div
              className={`absolute top-0 inset-x-0 h-0.5 ${
                isBuy ? 'bg-emerald-500' : 'bg-rose-500'
              }`}
            />
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-[11px] font-extrabold uppercase tracking-wider ${
                  isBuy ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {isBuy ? tx('Подценена (Upside)', 'Undervalued (Upside)') : tx('Надценена (Downside)', 'Overvalued (Downside)')}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-md font-extrabold text-[10px] tracking-widest border ${
                  isBuy
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                    : 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                }`}
              >
                {res.buySell}
              </span>
            </div>
            <div
              className={`text-xl sm:text-2xl font-mono font-extrabold tabular-nums tracking-tight leading-tight flex items-center gap-1.5 ${
                isBuy ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {isBuy ? (
                <TrendingUp className="w-5 h-5 shrink-0" />
              ) : (
                <TrendingDown className="w-5 h-5 shrink-0" />
              )}
              <span>
                {diffPct >= 0 ? `+${diffPct.toFixed(2)}%` : `${diffPct.toFixed(2)}%`}
              </span>
            </div>
            <div className="text-xs font-bold text-ink-muted">
              {tx('Разлика:', 'Difference:')}{' '}
              <span className={isBuy ? 'text-emerald-400' : 'text-rose-400'}>
                {diffAbs >= 0 ? '+' : '-'}${fmtNum(Math.abs(diffAbs), 2)}
              </span>
            </div>
          </div>
        </div>

        {/* Bottom Row: 3 Interactive Multiple Selector Cards (EV/Revenue | EV/EBITDA | P/E) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 tabular-nums">
          {multipleCards.map((mc) => {
            const isOn = enabled[mc.key];
            const impliedP = mc.bridge.impliedPrice;
            const mcUp = (mc.bridge.upsidePct ?? 0) * 100;
            const mcBuy = isNum(impliedP) && impliedP > curP;

            return (
              <div
                key={mc.key}
                onClick={() => toggleMultiple(mc.key)}
                className={`rounded-xl p-3.5 border transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                  isOn
                    ? 'bg-indigo-500/[0.07] dark:bg-indigo-500/[0.11] border-indigo-500/50 ring-1 ring-violet-500/30 shadow-xs'
                    : 'bg-bg/50 border-border/70 opacity-60 hover:opacity-90'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: mc.color }}
                    />
                    <span className="text-xs font-extrabold uppercase tracking-wider text-ink">
                      {mc.title}
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isOn}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleMultiple(mc.key);
                    }}
                    className={`relative inline-flex h-5 w-9 items-center rounded-full transition-all cursor-pointer ${
                      isOn
                        ? 'bg-gradient-to-r from-indigo-600 to-violet-600 shadow-sm shadow-indigo-600/35'
                        : 'bg-card-hover border border-border'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                        isOn ? 'translate-x-4.5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-ink-faint">
                      {tx('Implied Цена', 'Implied Price')}
                    </div>
                    <div className="text-2xl font-extrabold text-ink">
                      {isNum(impliedP) ? `$${fmtNum(impliedP, 2)}` : 'n/a'}
                    </div>
                  </div>
                  {isNum(impliedP) && curP > 0 && (
                    <div className="text-right">
                      <span
                        className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded border ${
                          mcBuy
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                            : 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                        }`}
                      >
                        {mcBuy ? 'BUY' : 'SELL'}
                      </span>
                      <div
                        className={`text-xs font-bold mt-0.5 ${
                          mcUp >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {mcUp >= 0 ? `+${mcUp.toFixed(2)}%` : `${mcUp.toFixed(2)}%`}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-border/60 text-ink-faint">
                  <span>
                    {tx('Конкуренти', 'Peers')} ({basis === 'median' ? 'Med' : 'Avg'}):{' '}
                    <strong className="text-indigo-400">{fmtStatMult(mc.peerMult)}</strong>
                  </span>
                  <span>
                    {state.targetTicker || 'Target'}:{' '}
                    <strong className="text-ink-muted">{fmtMult(mc.targetMult)}</strong>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. UNIFIED 1:1 COMPARABLE COMPANY VALUATION MULTIPLES TABLE (EXACT EXCEL STRUCTURE) */}
      <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-xs">
        <div className="bg-bg/70 px-4 py-3 border-b border-border flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <div className="text-xs font-extrabold uppercase tracking-wider text-ink flex items-center gap-2 flex-wrap">
              <span>Comparable Company Valuation Multiples</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
                {tx('Суми в хил. (K)', 'Values in K')}
              </span>
            </div>
            <p className="text-[11px] text-ink-faint mt-0.5">
              {tx('Ред 1 е целевата компания (изключена от статистиката). Въведи тикър + Enter/🔍 или зареди всички от Yahoo.', 'Row 1 is the target company (excluded from peer stats). Type a ticker + Enter/🔍 or load all from Yahoo.')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setEditNumbers((p) => !p)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 cursor-pointer transition-all ${
                editNumbers
                  ? 'bg-amber-400/20 border-amber-400/60 text-amber-400 shadow-xs'
                  : 'bg-bg hover:bg-indigo-500/10 border-border text-ink-muted hover:text-indigo-400'
              }`}
              title={tx('Превключи между прегледен изглед ($B / $M) и ръчно редактиране на числата в хиляди (K)', 'Toggle between formatted view ($B / $M) and manual editing in thousands (K)')}
            >
              <span>{editNumbers ? tx('✓ Готово (Преглед)', '✓ Done (View)') : tx('✎ Редактирай числата', '✎ Edit Numbers')}</span>
            </button>

            <button
              type="button"
              disabled={loadingAll}
              onClick={fetchAllFromYahoo}
              className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:opacity-95 disabled:opacity-50 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-sm shadow-indigo-600/30 transition-all"
            >
              {loadingAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>{tx('⚡ Зареди всички от Yahoo', '⚡ Load All from Yahoo')}</span>
            </button>

            <button
              type="button"
              onClick={addPeer}
              className="px-3 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/35 text-indigo-400 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{tx('Добави конкурент', 'Add Peer')}</span>
            </button>
          </div>
        </div>

        {statusMsg && (
          <div
            className={`px-4 py-2 text-xs font-bold border-b border-border flex items-center gap-2 ${
              statusMsg.type === 'ok'
                ? 'bg-emerald-500/10 text-emerald-400'
                : 'bg-rose-500/10 text-rose-400'
            }`}
          >
            {statusMsg.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{statusMsg.text}</span>
          </div>
        )}

        <div className="overflow-x-auto">
          {(() => {
            const leftSpan = tableMode === 'full' ? 10 : 3;
            return (
              <table className="w-full text-[10.5px] 2xl:text-xs border-collapse tabular-nums">
                <thead>
                  {/* Row 4: Section Group Headers (Exact Excel: Market Data | Financials | Valuation) */}
                  <tr className="bg-slate-900 dark:bg-slate-950 text-white text-[9px] 2xl:text-[10px] uppercase tracking-wider font-extrabold border-b border-slate-700/80">
                    <th colSpan={2} className="py-1.5 px-1.5 text-left text-slate-300">
                      Ticker & Company
                    </th>
                    <th
                      colSpan={tableMode === 'full' ? 5 : 1}
                      className="py-1.5 px-1 text-center text-indigo-300 border-l border-slate-700/80"
                    >
                      Market Data
                    </th>
                    {tableMode === 'full' && (
                      <th
                        colSpan={3}
                        className="py-1.5 px-1 text-center text-sky-300 border-l border-slate-700/80"
                      >
                        Financials
                      </th>
                    )}
                    <th
                      colSpan={3}
                      className="py-1.5 px-1 text-center text-emerald-300 border-l border-slate-700/80"
                    >
                      Valuation
                    </th>
                    <th className="w-6" />
                  </tr>

                  {/* Row 5-6: Column Headers */}
                  <tr className="bg-slate-800/95 dark:bg-slate-900 text-slate-200 border-b border-border text-[9px] 2xl:text-[10px] uppercase tracking-tight whitespace-nowrap">
                    <th className="py-1.5 px-1.5 text-left font-bold">Ticker</th>
                    <th className="py-1.5 px-1 text-left font-bold">Company</th>
                    <th className="py-1.5 px-1 2xl:px-1.5 text-right font-bold border-l border-slate-700/70">
                      Price
                    </th>
                    {tableMode === 'full' && (
                      <>
                        <th className="py-1.5 px-1 2xl:px-1.5 text-right font-bold">Shares</th>
                        <th className="py-1.5 px-1 2xl:px-1.5 text-right font-bold">Equity</th>
                        <th className="py-1.5 px-1 2xl:px-1.5 text-right font-bold">Net Debt</th>
                        <th className="py-1.5 px-1 2xl:px-1.5 text-right font-bold">EV</th>
                        <th className="py-1.5 px-1 2xl:px-1.5 text-right font-bold border-l border-slate-700/70">
                          Rev
                        </th>
                        <th className="py-1.5 px-1 2xl:px-1.5 text-right font-bold">EBITDA</th>
                        <th className="py-1.5 px-1 2xl:px-1.5 text-right font-bold">Net Inc</th>
                      </>
                    )}
                    <th className="py-1.5 px-1 2xl:px-1.5 text-right font-extrabold text-indigo-300 border-l border-slate-700/70">
                      EV/Rev
                    </th>
                    <th className="py-1.5 px-1 2xl:px-1.5 text-right font-extrabold text-sky-300">
                      EV/EBITDA
                    </th>
                    <th className="py-1.5 px-1 2xl:px-1.5 text-right font-extrabold text-emerald-300">
                      P/E
                    </th>
                    <th className="py-1.5 px-0.5 text-center w-6" />
                  </tr>
                </thead>

                <tbody className="divide-y divide-border/60">
                  {/* ROW 9: TARGET COMPANY (Excluded from Peer Statistics) */}
                  <tr className="bg-indigo-500/[0.08] dark:bg-indigo-500/[0.14]">
                    <td className="py-1.5 px-1.5 whitespace-nowrap border-l-2 border-l-indigo-500">
                      <div className="flex items-center gap-1">
                        <div className="inline-flex items-center bg-indigo-50/75 hover:bg-indigo-50 dark:bg-indigo-500/[0.12] dark:hover:bg-indigo-500/[0.18] border border-indigo-300/80 dark:border-indigo-400/35 focus-within:bg-white dark:focus-within:bg-indigo-500/[0.22] focus-within:border-indigo-600 dark:focus-within:border-indigo-300 rounded-md px-1 py-0.5 w-[44px] transition-all">
                          <input
                            type="text"
                            value={state.targetTicker}
                            placeholder="JNJ"
                            onChange={(e) =>
                              onChange({
                                ...state,
                                targetTicker: e.target.value.toUpperCase(),
                              })
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                fetchTargetLive();
                              }
                            }}
                            className="w-full bg-transparent text-[10.5px] font-mono font-extrabold uppercase text-indigo-950 dark:text-indigo-100 focus:outline-none"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={loadingTarget || !state.targetTicker.trim()}
                          onClick={fetchTargetLive}
                          title={tx('Зареди целевата компания от Yahoo Finance', 'Load target company from Yahoo Finance')}
                          className="h-5 w-5 rounded bg-gradient-to-r from-indigo-600 to-violet-600 hover:opacity-90 disabled:opacity-40 text-white inline-flex items-center justify-center cursor-pointer shrink-0"
                        >
                          {loadingTarget ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Search className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="py-1.5 px-1 max-w-[90px] 2xl:max-w-[160px]">
                      {editNumbers ? (
                        <YellowTextInput
                          value={state.targetCompany}
                          onChange={(targetCompany) =>
                            onChange({ ...state, targetCompany })
                          }
                          placeholder={tx('Целева компания', 'Target Company')}
                          className="w-32 py-0.5!"
                        />
                      ) : (
                        <span
                          title={`${state.targetCompany} (${tx('Целева компания', 'Target Company')})`}
                          className="font-extrabold text-indigo-400 truncate block"
                        >
                          {state.targetCompany || '—'}
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 px-1 2xl:px-1.5 text-right border-l border-border/50 whitespace-nowrap">
                      {editNumbers ? (
                        <YellowNumberInput
                          value={state.targetCurrentPrice}
                          onChange={(targetCurrentPrice) =>
                            onChange({ ...state, targetCurrentPrice })
                          }
                          prefix="$"
                          className="w-24 py-0.5!"
                        />
                      ) : (
                        <span className="font-extrabold text-ink">
                          ${fmtNum(state.targetCurrentPrice, 2)}
                        </span>
                      )}
                    </td>
                    {tableMode === 'full' && (
                      <>
                        <td
                          className="py-1.5 px-1 2xl:px-1.5 text-right whitespace-nowrap text-ink-muted"
                          title={isNum(state.targetShares) ? `${fmtNum(state.targetShares, 2)} K` : ''}
                        >
                          {editNumbers ? (
                            <YellowNumberInput
                              value={state.targetShares ?? null}
                              onChange={(targetShares) =>
                                onChange({ ...state, targetShares })
                              }
                              className="w-24 py-0.5!"
                            />
                          ) : (
                            fmtFromK(state.targetShares, false)
                          )}
                        </td>
                        <td
                          className="py-1.5 px-1 2xl:px-1.5 text-right font-semibold text-ink-muted whitespace-nowrap"
                          title={isNum(res.targetComputed.equityValue) ? `$${fmtNum(res.targetComputed.equityValue, 2)} K` : ''}
                        >
                          {fmtFromK(res.targetComputed.equityValue, true)}
                        </td>
                        <td
                          className="py-1.5 px-1 2xl:px-1.5 text-right whitespace-nowrap text-ink-muted"
                          title={isNum(state.targetNetDebt) ? `$${fmtNum(state.targetNetDebt, 2)} K` : ''}
                        >
                          {editNumbers ? (
                            <YellowNumberInput
                              value={state.targetNetDebt ?? null}
                              onChange={(targetNetDebt) =>
                                onChange({ ...state, targetNetDebt })
                              }
                              className="w-24 py-0.5!"
                            />
                          ) : (
                            fmtFromK(state.targetNetDebt, true)
                          )}
                        </td>
                        <td
                          className="py-1.5 px-1 2xl:px-1.5 text-right font-bold text-ink whitespace-nowrap"
                          title={isNum(res.targetComputed.enterpriseValue) ? `$${fmtNum(res.targetComputed.enterpriseValue, 2)} K` : ''}
                        >
                          {fmtFromK(res.targetComputed.enterpriseValue, true)}
                        </td>
                        <td
                          className="py-1.5 px-1 2xl:px-1.5 text-right border-l border-border/50 whitespace-nowrap text-ink-muted"
                          title={isNum(state.targetRevenue) ? `$${fmtNum(state.targetRevenue, 2)} K` : ''}
                        >
                          {editNumbers ? (
                            <YellowNumberInput
                              value={state.targetRevenue ?? null}
                              onChange={(targetRevenue) =>
                                onChange({ ...state, targetRevenue })
                              }
                              className="w-24 py-0.5!"
                            />
                          ) : (
                            fmtFromK(state.targetRevenue, true)
                          )}
                        </td>
                        <td
                          className="py-1.5 px-1 2xl:px-1.5 text-right whitespace-nowrap text-ink-muted"
                          title={isNum(state.targetEbitda) ? `$${fmtNum(state.targetEbitda, 2)} K` : ''}
                        >
                          {editNumbers ? (
                            <YellowNumberInput
                              value={state.targetEbitda ?? null}
                              onChange={(targetEbitda) =>
                                onChange({ ...state, targetEbitda })
                              }
                              className="w-24 py-0.5!"
                            />
                          ) : (
                            fmtFromK(state.targetEbitda, true)
                          )}
                        </td>
                        <td
                          className="py-1.5 px-1 2xl:px-1.5 text-right whitespace-nowrap text-ink-muted"
                          title={isNum(state.targetNetIncome) ? `$${fmtNum(state.targetNetIncome, 2)} K` : ''}
                        >
                          {editNumbers ? (
                            <YellowNumberInput
                              value={state.targetNetIncome ?? null}
                              onChange={(targetNetIncome) =>
                                onChange({ ...state, targetNetIncome })
                              }
                              className="w-24 py-0.5!"
                            />
                          ) : (
                            fmtFromK(state.targetNetIncome, true)
                          )}
                        </td>
                      </>
                    )}
                    <td className="py-1.5 px-1 2xl:px-1.5 text-right font-extrabold text-indigo-400 border-l border-border/60 whitespace-nowrap">
                      {fmtMult(res.targetComputed.evRevenue)}
                    </td>
                    <td className="py-1.5 px-1 2xl:px-1.5 text-right font-extrabold text-sky-400 whitespace-nowrap">
                      {fmtMult(res.targetComputed.evEbitda)}
                    </td>
                    <td className="py-1.5 px-1 2xl:px-1.5 text-right font-extrabold text-emerald-400 whitespace-nowrap">
                      {fmtMult(res.targetComputed.pe)}
                    </td>
                    <td
                      className="py-1.5 px-0.5 text-center text-indigo-400 font-extrabold"
                      title={tx('Целева компания (изключена от статистиката)', 'Target company (excluded from peer stats)')}
                    >
                      ★
                    </td>
                  </tr>

                  {/* ROWS 10-14+: PEER COMPANIES */}
                  {state.peers.map((p, idx) => {
                    const pr = res.peerRows[idx];
                    const isRowLoading = Boolean(loadingPeerIdx[idx]);
                    return (
                      <tr
                        key={idx}
                        className={`${
                          idx % 2 === 1 ? 'bg-bg/35' : 'bg-card'
                        } hover:bg-indigo-500/[0.06] transition-colors`}
                      >
                        <td className="py-1.5 px-1.5 whitespace-nowrap">
                          <div className="flex items-center gap-1">
                            <div className="inline-flex items-center bg-indigo-50/75 hover:bg-indigo-50 dark:bg-indigo-500/[0.12] dark:hover:bg-indigo-500/[0.18] border border-indigo-300/80 dark:border-indigo-400/35 focus-within:bg-white dark:focus-within:bg-indigo-500/[0.22] focus-within:border-indigo-600 dark:focus-within:border-indigo-300 rounded-md px-1 py-0.5 w-[44px] transition-all">
                              <input
                                type="text"
                                value={p.ticker}
                                placeholder="PFE"
                                onChange={(e) =>
                                  updatePeer(idx, {
                                    ticker: e.target.value.toUpperCase(),
                                  })
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    fetchPeerLive(idx, p.ticker);
                                  }
                                }}
                                className="w-full bg-transparent text-[10.5px] font-mono font-bold uppercase text-indigo-950 dark:text-indigo-100 focus:outline-none"
                              />
                            </div>
                            <button
                              type="button"
                              disabled={isRowLoading || !p.ticker.trim()}
                              onClick={() => fetchPeerLive(idx)}
                              title={tx('Зареди конкурента от Yahoo Finance', 'Load peer from Yahoo Finance')}
                              className="h-5 w-5 rounded bg-bg hover:bg-indigo-600 hover:text-white border border-border disabled:opacity-40 text-ink-muted inline-flex items-center justify-center cursor-pointer transition-colors shrink-0"
                            >
                              {isRowLoading ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Search className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                        </td>
                        <td className="py-1.5 px-1 max-w-[90px] 2xl:max-w-[160px]">
                          {editNumbers ? (
                            <YellowTextInput
                              value={p.company}
                              onChange={(company) => updatePeer(idx, { company })}
                              placeholder={tx('Конкурент', 'Peer')}
                              className="w-32 py-0.5!"
                            />
                          ) : (
                            <span
                              title={p.company}
                              className="font-semibold text-ink truncate block"
                            >
                              {p.company || '—'}
                            </span>
                          )}
                        </td>
                        <td className="py-1.5 px-1 2xl:px-1.5 text-right border-l border-border/50 whitespace-nowrap">
                          {editNumbers ? (
                            <YellowNumberInput
                              value={p.stockPrice}
                              onChange={(stockPrice) => updatePeer(idx, { stockPrice })}
                              prefix="$"
                              className="w-24 py-0.5!"
                            />
                          ) : (
                            <span className="font-bold text-ink">
                              ${fmtNum(p.stockPrice, 2)}
                            </span>
                          )}
                        </td>
                        {tableMode === 'full' && (
                          <>
                            <td
                              className="py-1.5 px-1 2xl:px-1.5 text-right whitespace-nowrap text-ink-muted"
                              title={isNum(p.sharesOutstanding) ? `${fmtNum(p.sharesOutstanding, 2)} K` : ''}
                            >
                              {editNumbers ? (
                                <YellowNumberInput
                                  value={p.sharesOutstanding ?? null}
                                  onChange={(sharesOutstanding) =>
                                    updatePeer(idx, { sharesOutstanding })
                                  }
                                  className="w-24 py-0.5!"
                                />
                              ) : (
                                fmtFromK(p.sharesOutstanding, false)
                              )}
                            </td>
                            <td
                              className="py-1.5 px-1 2xl:px-1.5 text-right font-medium text-ink-muted whitespace-nowrap"
                              title={isNum(pr?.equityValue) ? `$${fmtNum(pr?.equityValue, 2)} K` : ''}
                            >
                              {fmtFromK(pr?.equityValue, true)}
                            </td>
                            <td
                              className="py-1.5 px-1 2xl:px-1.5 text-right whitespace-nowrap text-ink-muted"
                              title={isNum(p.netDebt) ? `$${fmtNum(p.netDebt, 2)} K` : ''}
                            >
                              {editNumbers ? (
                                <YellowNumberInput
                                  value={p.netDebt ?? null}
                                  onChange={(netDebt) => updatePeer(idx, { netDebt })}
                                  className="w-24 py-0.5!"
                                />
                              ) : (
                                fmtFromK(p.netDebt, true)
                              )}
                            </td>
                            <td
                              className="py-1.5 px-1 2xl:px-1.5 text-right font-semibold text-ink whitespace-nowrap"
                              title={isNum(pr?.enterpriseValue) ? `$${fmtNum(pr?.enterpriseValue, 2)} K` : ''}
                            >
                              {fmtFromK(pr?.enterpriseValue, true)}
                            </td>
                            <td
                              className="py-1.5 px-1 2xl:px-1.5 text-right border-l border-border/50 whitespace-nowrap text-ink-muted"
                              title={isNum(p.revenue) ? `$${fmtNum(p.revenue, 2)} K` : ''}
                            >
                              {editNumbers ? (
                                <YellowNumberInput
                                  value={p.revenue ?? null}
                                  onChange={(revenue) => updatePeer(idx, { revenue })}
                                  className="w-24 py-0.5!"
                                />
                              ) : (
                                fmtFromK(p.revenue, true)
                              )}
                            </td>
                            <td
                              className="py-1.5 px-1 2xl:px-1.5 text-right whitespace-nowrap text-ink-muted"
                              title={isNum(p.ebitda) ? `$${fmtNum(p.ebitda, 2)} K` : ''}
                            >
                              {editNumbers ? (
                                <YellowNumberInput
                                  value={p.ebitda ?? null}
                                  onChange={(ebitda) => updatePeer(idx, { ebitda })}
                                  className="w-24 py-0.5!"
                                />
                              ) : (
                                fmtFromK(p.ebitda, true)
                              )}
                            </td>
                            <td
                              className="py-1.5 px-1 2xl:px-1.5 text-right whitespace-nowrap text-ink-muted"
                              title={isNum(p.netIncome) ? `$${fmtNum(p.netIncome, 2)} K` : ''}
                            >
                              {editNumbers ? (
                                <YellowNumberInput
                                  value={p.netIncome ?? null}
                                  onChange={(netIncome) => updatePeer(idx, { netIncome })}
                                  className="w-24 py-0.5!"
                                />
                              ) : (
                                fmtFromK(p.netIncome, true)
                              )}
                            </td>
                          </>
                        )}
                        <td className="py-1.5 px-1 2xl:px-1.5 text-right font-bold text-ink border-l border-border/60 whitespace-nowrap">
                          {fmtMult(pr?.evRevenue)}
                        </td>
                        <td className="py-1.5 px-1 2xl:px-1.5 text-right font-bold text-ink whitespace-nowrap">
                          {fmtMult(pr?.evEbitda)}
                        </td>
                        <td className="py-1.5 px-1 2xl:px-1.5 text-right font-bold text-ink whitespace-nowrap">
                          {fmtMult(pr?.pe)}
                        </td>
                        <td className="py-1.5 px-0.5 text-center">
                          {state.peers.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removePeer(idx)}
                              className="p-0.5 rounded hover:bg-rose-500/20 text-ink-faint hover:text-rose-400 cursor-pointer"
                              title={tx('Премахни конкурент', 'Remove peer')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}

                  {/* VISUAL SEPARATOR */}
                  <tr className="bg-bg/80 h-2">
                    <td colSpan={leftSpan + 4} />
                  </tr>

                  {/* ROWS 16-21: PEER STATISTICS (High -> Low, aligned directly under Valuation columns 1:1 with Excel) */}
                  {(
                    [
                      { label: 'High', key: 'high' as const, active: false },
                      { label: '75th Percentile', key: 'p75' as const, active: false },
                      {
                        label: 'Average',
                        key: 'average' as const,
                        active: basis === 'average',
                      },
                      {
                        label: 'Median',
                        key: 'median' as const,
                        active: basis === 'median',
                      },
                      { label: '25th Percentile', key: 'p25' as const, active: false },
                      { label: 'Low', key: 'low' as const, active: false },
                    ]
                  ).map((row) => (
                    <tr
                      key={row.key}
                      className={
                        row.active
                          ? 'bg-indigo-500/15 dark:bg-indigo-500/20 font-extrabold'
                          : 'bg-sky-500/[0.06] dark:bg-sky-500/[0.08]'
                      }
                    >
                      <td
                        colSpan={leftSpan}
                        className="py-1.5 px-3 font-bold text-ink"
                      >
                        <div className="flex items-center gap-2">
                          <span>{row.label}</span>
                          {row.active && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase bg-gradient-to-r from-indigo-600 to-violet-600 text-white">
                              {tx('Избрана база', 'Selected Basis')}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-1.5 px-1 2xl:px-2 text-right font-extrabold text-ink border-l border-border/60 whitespace-nowrap">
                        {fmtStatMult(res.stats.evRevenue[row.key])}
                      </td>
                      <td className="py-1.5 px-1 2xl:px-2 text-right font-extrabold text-ink whitespace-nowrap">
                        {fmtStatMult(res.stats.evEbitda[row.key])}
                      </td>
                      <td className="py-1.5 px-1 2xl:px-2 text-right font-extrabold text-ink whitespace-nowrap">
                        {fmtStatMult(res.stats.pe[row.key])}
                      </td>
                      <td />
                    </tr>
                  ))}

                  {/* VISUAL SEPARATOR */}
                  <tr className="bg-bg/80 h-2">
                    <td colSpan={leftSpan + 4} />
                  </tr>

                  {/* ROW 23: TARGET IMPLIED VALUATION SUBHEADER (Exact Excel Row 23) */}
                  <tr className="bg-slate-900 dark:bg-slate-950 text-white text-[10px] uppercase tracking-wider font-extrabold">
                    <td colSpan={leftSpan} className="py-2 px-3">
                      {state.targetCompany || state.targetTicker || 'Target Company'} — {tx('Оценка по конкуренти', 'Peer Implied Valuation')} ({basis === 'median' ? 'Median' : 'Average'})
                    </td>
                    <td className="py-2 px-2 text-right text-indigo-300 border-l border-slate-700/80 whitespace-nowrap">
                      EV/REV
                    </td>
                    <td className="py-2 px-2 text-right text-sky-300 whitespace-nowrap">
                      EV/EBITDA
                    </td>
                    <td className="py-2 px-2 text-right text-emerald-300 whitespace-nowrap">
                      P/E
                    </td>
                    <td />
                  </tr>

                  {/* ROW 24: Implied Enterprise Value */}
                  <tr className="bg-card">
                    <td colSpan={leftSpan} className="py-2 px-3 font-semibold text-ink-muted">
                      <span className="inline-flex items-center">
                        Implied Enterprise Value
                        <InfoBadge
                          title="Implied Enterprise Value"
                          textBg={
                            tx('„Приблизителна стойност на предприятието“.\n\nТеоретична оценка на общата стойност на компанията (собствен капитал + нетен дълг), изчислена чрез умножаване на секторния мултипъл по Приходите или EBITDA на целевата компания.', 'Implied Enterprise Value.\n\nTotal theoretical firm value (Equity + Net Debt) calculated by multiplying the peer group multiple by target Revenue or EBITDA.')
                          }
                        />
                      </span>
                    </td>
                    <td
                      className="py-2 px-2 text-right font-semibold text-ink border-l border-border/60 whitespace-nowrap"
                      title={isNum(res.implied.evRevenue.impliedEV) ? `$${fmtNum(res.implied.evRevenue.impliedEV, 2)} K` : ''}
                    >
                      {fmtFromK(res.implied.evRevenue.impliedEV, true)}
                    </td>
                    <td
                      className="py-2 px-2 text-right font-semibold text-ink whitespace-nowrap"
                      title={isNum(res.implied.evEbitda.impliedEV) ? `$${fmtNum(res.implied.evEbitda.impliedEV, 2)} K` : ''}
                    >
                      {fmtFromK(res.implied.evEbitda.impliedEV, true)}
                    </td>
                    <td
                      className="py-2 px-2 text-right font-semibold text-ink whitespace-nowrap"
                      title={isNum(res.implied.pe.impliedEV) ? `$${fmtNum(res.implied.pe.impliedEV, 2)} K` : ''}
                    >
                      {fmtFromK(res.implied.pe.impliedEV, true)}
                    </td>
                    <td />
                  </tr>

                  {/* ROW 25: Net Debt */}
                  <tr className="bg-bg/30">
                    <td colSpan={leftSpan} className="py-2 px-3 font-semibold text-ink-faint">
                      (−) Net Debt
                    </td>
                    <td className="py-2 px-2 text-right text-ink-faint border-l border-border/60 whitespace-nowrap">
                      {fmtFromK(res.implied.evRevenue.netDebt, true)}
                    </td>
                    <td className="py-2 px-2 text-right text-ink-faint whitespace-nowrap">
                      {fmtFromK(res.implied.evEbitda.netDebt, true)}
                    </td>
                    <td className="py-2 px-2 text-right text-ink-faint whitespace-nowrap">
                      {fmtFromK(res.implied.pe.netDebt, true)}
                    </td>
                    <td />
                  </tr>

                  {/* ROW 26: Implied Market Value */}
                  <tr className="bg-card">
                    <td colSpan={leftSpan} className="py-2 px-3 font-bold text-ink">
                      <span className="inline-flex items-center">
                        Implied Market Value
                        <InfoBadge
                          title="Implied Market Value"
                          textBg={
                            tx('„Приблизителна пазарна стойност“ (Equity Value).\n\nИзчислена стойност на собствения капитал на акционерите: Implied EV − Net Debt (или Median P/E × Net Income).', 'Implied Market Value (Equity Value).\n\nCalculated shareholder equity value: Implied EV − Net Debt (or Peer P/E × Net Income).')
                          }
                        />
                      </span>
                    </td>
                    <td
                      className="py-2 px-2 text-right font-bold text-ink border-l border-border/60 whitespace-nowrap"
                      title={isNum(res.implied.evRevenue.impliedMarketValue) ? `$${fmtNum(res.implied.evRevenue.impliedMarketValue, 2)} K` : ''}
                    >
                      {fmtFromK(res.implied.evRevenue.impliedMarketValue, true)}
                    </td>
                    <td
                      className="py-2 px-2 text-right font-bold text-ink whitespace-nowrap"
                      title={isNum(res.implied.evEbitda.impliedMarketValue) ? `$${fmtNum(res.implied.evEbitda.impliedMarketValue, 2)} K` : ''}
                    >
                      {fmtFromK(res.implied.evEbitda.impliedMarketValue, true)}
                    </td>
                    <td
                      className="py-2 px-2 text-right font-bold text-ink whitespace-nowrap"
                      title={isNum(res.implied.pe.impliedMarketValue) ? `$${fmtNum(res.implied.pe.impliedMarketValue, 2)} K` : ''}
                    >
                      {fmtFromK(res.implied.pe.impliedMarketValue, true)}
                    </td>
                    <td />
                  </tr>

                  {/* ROW 27: Shares Outstanding */}
                  <tr className="bg-bg/30">
                    <td colSpan={leftSpan} className="py-2 px-3 font-semibold text-ink-faint">
                      (÷) Shares Outstanding
                    </td>
                    <td className="py-2 px-2 text-right text-ink-faint border-l border-border/60 whitespace-nowrap">
                      {fmtFromK(state.targetShares, false)}
                    </td>
                    <td className="py-2 px-2 text-right text-ink-faint whitespace-nowrap">
                      {fmtFromK(state.targetShares, false)}
                    </td>
                    <td className="py-2 px-2 text-right text-ink-faint whitespace-nowrap">
                      {fmtFromK(state.targetShares, false)}
                    </td>
                    <td />
                  </tr>

                  {/* ROW 28: Implied Value Per Share (Exact Excel Blue/Indigo Result Row) */}
                  <tr className="bg-indigo-500/15 dark:bg-indigo-500/20 font-extrabold border-t-2 border-indigo-500/40">
                    <td colSpan={leftSpan} className="py-2.5 px-3 text-ink uppercase text-[11px]">
                      <span className="inline-flex items-center">
                        Implied Value Per Share ($)
                        <InfoBadge
                          title="Implied Value Per Share"
                          textBg={
                            tx('„Приблизителна справедлива стойност на 1 акция“.\n\nИзчислява се като Implied Market Value се раздели на Shares Outstanding.', 'Implied Fair Value per Share.\n\nCalculated as Implied Market Value divided by Shares Outstanding.')
                          }
                        />
                      </span>
                    </td>
                    <td className="py-2.5 px-1 2xl:px-2 text-right text-xs 2xl:text-sm font-extrabold text-indigo-400 border-l border-border/60 whitespace-nowrap">
                      {isNum(res.implied.evRevenue.impliedPrice)
                        ? `$${fmtNum(res.implied.evRevenue.impliedPrice, 2)}`
                        : 'n/a'}
                    </td>
                    <td className="py-2.5 px-1 2xl:px-2 text-right text-xs 2xl:text-sm font-extrabold text-sky-400 whitespace-nowrap">
                      {isNum(res.implied.evEbitda.impliedPrice)
                        ? `$${fmtNum(res.implied.evEbitda.impliedPrice, 2)}`
                        : 'n/a'}
                    </td>
                    <td className="py-2.5 px-1 2xl:px-2 text-right text-xs 2xl:text-sm font-extrabold text-emerald-400 whitespace-nowrap">
                      {isNum(res.implied.pe.impliedPrice)
                        ? `$${fmtNum(res.implied.pe.impliedPrice, 2)}`
                        : 'n/a'}
                    </td>
                    <td />
                  </tr>
                </tbody>
              </table>
            );
          })()}
        </div>

        {/* ROWS 30-33: EXACT NOTES FROM UPLOADED EXCEL */}
        <div className="bg-bg/60 border-t border-border px-4 py-3 text-[11px] text-ink-faint space-y-1">
          <div className="font-extrabold text-ink-muted uppercase tracking-wider text-[10px]">
            {tx('Бележки:', 'Notes:')}
          </div>
          <div>
            {tx('• Сините полета са входни данни (в хиляди K) — можеш да ги попълваш ръчно или автоматично от Yahoo Finance.', '• Blue fields are editable inputs (in thousands K) — enter manually or load automatically from Yahoo Finance.')}
          </div>
          <div>
            {tx('• Статистиката (High…Low) е само по конкурентите; целевата компания (първият ред) е умишлено изключена.', '• Summary statistics (High…Low) cover peers only; the target company (Row 1) is intentionally excluded.')}
          </div>
          <div>
            {tx('• "NM" = не е смислено (отрицателна или нулева база); "n/a" = недостатъчно данни. И двете се игнорират в статистиката.', '• "NM" = Not Meaningful (negative or zero base); "n/a" = insufficient data. Both are excluded from statistics.')}
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 9. RANDOM MULTIPLE VIEW
// ============================================================================
export const RandomMultipleView: React.FC<{
  state: PeSheetState;
  onChange: (next: PeSheetState) => void;
  onReset: () => void;
}> = ({ state, onChange, onReset }) => {
  const { tx } = useLanguage();
  const res = computePeSheet(state, true);

  return (
    <div className="space-y-5">
      <SheetTopBanner
        modelTitle={tx('Random Multiple — Универсален Модел с Избран Множител (P/S, P/FCF, EV/Sales)', 'Random Multiple — Custom Exit Multiple Model (P/S, P/FCF, EV/Sales)')}
        modelSubtitle={tx('Проекция на базова метрика (Revenue / FCF) и обратно дисконтиране от избран мултипъл на 10-тата година', '10-year projection of any base metric (Revenue / FCF) discounted back from Year-10 multiple')}
        companyValue={state.company}
        onCompanyChange={(company) => onChange({ ...state, company })}
        priceLabel={tx('Market Cap / Цена (E1)', 'Market Cap / Price (E1)')}
        priceValue={state.marketPrice}
        onPriceChange={(marketPrice) => onChange({ ...state, marketPrice })}
        extraLeftLabel={tx('Базова метрика (B2)', 'Base Metric (B2)')}
        extraLeftValue={state.baseValue}
        onExtraLeftChange={(baseValue) => onChange({ ...state, baseValue })}
        dataDate={state.dataDate}
        onDateChange={(dataDate) => onChange({ ...state, dataDate })}
        onResetSheet={onReset}
      />

      <HeroValuationCard
        title={tx('Справедлива Стойност по Избран Множител (Random Multiple)', 'Fair Value by Custom Multiple (Random Multiple)')}
        subtitle={tx('Обратно дисконтирана от Година 10 с Margin of Safety', 'Discounted back from Year 10 with Margin of Safety')}
        table={res.summaryTable}
        marketBenchmark={state.marketPrice}
        marketBenchmarkLabel={tx('Текущ Market Cap (E1)', 'Current Market Cap (E1)')}
        onWeightChange={(key, w) =>
          onChange({ ...state, weights: { ...state.weights, [key]: w } })
        }
        isCurrency={false}
        decimals={2}
      />

      <ScenarioBlocks
        sheetId="randomMultiple"
        mode="backwardsMultiple"
        terminalLabel={tx('Price to FCF / Избран Множител', 'Price to FCF / Custom Multiple')}
        terminalIsPercent={false}
        editableBasePerScenario={false}
        scenariosInput={state.scenarios}
        scenariosResult={res.scenarios}
        onChangeScenario={(key, next) =>
          onChange({
            ...state,
            scenarios: { ...state.scenarios, [key]: next },
          })
        }
        decimals={2}
        isCurrency={false}
        hideProjection={true}
      />

      {/* Bottom Projection Toggle (Hidden by default) */}
      <ScenarioProjectionSection
        mode="backwardsMultiple"
        scenariosResult={res.scenarios}
        decimals={2}
        isCurrency={false}
        defaultView="hidden"
      />
    </div>
  );
};

// ============================================================================
// 10. STOCK VALUATION (MASTER DASHBOARD & FUNDAMENTAL RATIOS) VIEW
// ============================================================================
export const StockValuationView: React.FC<{
  state: StockValuationState;
  linkedModels: {
    dcf: Num;
    fcfMultiple: Num;
    evEbitda: Num;
    pe: Num;
    dividend: Num;
    peterLynch?: Num;
    peersMultiple?: Num;
  };
  onChange: (next: StockValuationState) => void;
  onReset: () => void;
  onNavigateTab?: (tabId: any) => void;
}> = ({ state, linkedModels, onChange, onReset, onNavigateTab }) => {
  const { tx } = useLanguage();
  const res = computeStockValuation(state, linkedModels);
  const isBuy = res.buySell === 'BUY';
  const curPrice = v(state.currentPrice);
  const fv = res.averageFairValue;
  const diffPct = (res.underOverValued ?? 0) * 100;
  const diffAbs = fv - curPrice;
  const isWeightExact = Math.abs(res.totalWeight - 1) <= 0.001;

  // Detect active preset so the selected preset pill lights up in RayVes purple-indigo
  const activePreset: 'aed' | 'equal' | 'cashflow' | 'growth' | 'dividend' | null = (() => {
    const w = state.modelWeights;
    const eq = (a: Num, b: number) => Math.abs(v(a) - b) < 0.002;
    if (eq(w.dcf, 0.3) && eq(w.fcfMultiple, 0.3) && eq(w.evEbitda, 0.2) && eq(w.pe, 0.2) && eq(w.dividend, 0) && eq(w.peterLynch, 0) && eq(w.multiple, 0)) return 'aed';
    if (eq(w.dcf, 0.45) && eq(w.fcfMultiple, 0.45) && eq(w.evEbitda, 0.1) && eq(w.pe, 0) && eq(w.dividend, 0) && eq(w.peterLynch, 0) && eq(w.multiple, 0)) return 'cashflow';
    if (eq(w.dcf, 0.25) && eq(w.fcfMultiple, 0.15) && eq(w.evEbitda, 0.1) && eq(w.pe, 0.2) && eq(w.peterLynch, 0.2) && eq(w.dividend, 0) && eq(w.multiple, 0.1)) return 'growth';
    if (eq(w.dcf, 0.25) && eq(w.fcfMultiple, 0.2) && eq(w.evEbitda, 0.1) && eq(w.pe, 0.15) && eq(w.dividend, 0.3) && eq(w.peterLynch, 0) && eq(w.multiple, 0)) return 'dividend';
    const activeW = [w.dcf, w.fcfMultiple, w.evEbitda, w.pe, w.dividend, w.peterLynch, w.multiple].map((x) => v(x)).filter((x) => x > 0.001);
    if (activeW.length >= 2 && isWeightExact && activeW.every((x) => Math.abs(x - activeW[0]) < 0.005)) return 'equal';
    return null;
  })();

  type ModelWeightKey = keyof StockValuationState['modelWeights'];

  const modelRows: {
    key: ModelWeightKey;
    label: string;
    shortLabel: string;
    subtitle: string;
    tabId: string;
    color: string;
    value: Num;
    weight: Num;
    weighted: number;
  }[] = [
    {
      key: 'dcf',
      label: 'DCF 10 Years',
      shortLabel: 'DCF 10Y',
      subtitle: tx('Дисконтирани свободни парични потоци (10 г.)', 'Discounted Free Cash Flow (10Y)'),
      tabId: 'dcf10',
      color: '#6366f1',
      value: res.modelValues.dcf,
      weight: state.modelWeights.dcf,
      weighted: res.weightedProducts.dcf,
    },
    {
      key: 'fcfMultiple',
      label: 'FCF Multiple',
      shortLabel: 'FCF Mult',
      subtitle: tx('Множител на свободния паричен поток (P/FCF)', 'Free Cash Flow Exit Multiple (P/FCF)'),
      tabId: 'fcfMultiple',
      color: '#10b981',
      value: res.modelValues.fcfMultiple,
      weight: state.modelWeights.fcfMultiple,
      weighted: res.weightedProducts.fcfMultiple,
    },
    {
      key: 'evEbitda',
      label: 'EV / EBITDA',
      shortLabel: 'EV/EBITDA',
      subtitle: tx('Оценка чрез Enterprise Value към EBITDA', 'Enterprise Value to EBITDA Valuation'),
      tabId: 'evEbitda',
      color: '#0ea5e9',
      value: res.modelValues.evEbitda,
      weight: state.modelWeights.evEbitda,
      weighted: res.weightedProducts.evEbitda,
    },
    {
      key: 'pe',
      label: 'P/E Model',
      shortLabel: 'P/E',
      subtitle: tx('Проекция на EPS и терминален P/E множител', 'EPS Projection & Terminal P/E Multiple'),
      tabId: 'pe',
      color: '#8b5cf6',
      value: res.modelValues.pe,
      weight: state.modelWeights.pe,
      weighted: res.weightedProducts.pe,
    },
    {
      key: 'dividend',
      label: 'Dividends Model',
      shortLabel: 'Dividends',
      subtitle: tx('Дисконтирани дивиденти и дивидент мултипъл', 'Discounted Dividends & Dividend Multiple'),
      tabId: 'dividends',
      color: '#06b6d4',
      value: res.modelValues.dividend,
      weight: state.modelWeights.dividend,
      weighted: res.weightedProducts.dividend,
    },
    {
      key: 'peterLynch',
      label: 'Peter Lynch',
      shortLabel: 'Lynch',
      subtitle: tx('Формула на Питър Линч (Growth × EPS × PEG)', 'Peter Lynch Formula (Growth × EPS × PEG)'),
      tabId: 'peterLynch',
      color: '#ec4899',
      value: res.modelValues.peterLynch,
      weight: state.modelWeights.peterLynch ?? 0,
      weighted: res.weightedProducts.peterLynch,
    },
    {
      key: 'multiple',
      label: 'Peers P/E (Multiples)',
      shortLabel: 'Peers P/E',
      subtitle: tx('Сравнителна оценка спрямо конкурентите', 'Relative Valuation vs. Peer Group'),
      tabId: 'multipleModels',
      color: '#f59e0b',
      value: res.modelValues.multiple,
      weight: state.modelWeights.multiple,
      weighted: res.weightedProducts.multiple,
    },
  ];

  const activeModels = modelRows.filter((m) => v(m.weight) > 0);
  const positivePrices = modelRows
    .map((m) => v(m.value))
    .filter((x) => x > 0)
    .sort((a, b) => a - b);
  const minModelPrice = positivePrices.length > 0 ? positivePrices[0] : 0;
  const maxModelPrice =
    positivePrices.length > 0 ? positivePrices[positivePrices.length - 1] : 0;
  const medianModelPrice =
    positivePrices.length === 0
      ? 0
      : positivePrices.length % 2 === 1
      ? positivePrices[Math.floor(positivePrices.length / 2)]
      : (positivePrices[positivePrices.length / 2 - 1] +
          positivePrices[positivePrices.length / 2]) /
        2;

  const updateWeight = (key: ModelWeightKey, weight: Num) => {
    onChange({
      ...state,
      modelWeights: {
        ...state.modelWeights,
        [key]: weight,
      },
    });
  };

  const toggleModel = (key: ModelWeightKey) => {
    const currentW = v(state.modelWeights[key]);
    updateWeight(key, currentW > 0 ? 0 : 0.15);
  };

  const normalizeWeightsTo100 = () => {
    const total = res.totalWeight;
    if (total <= 0) {
      const positiveKeys = modelRows.filter((m) => v(m.value) > 0).map((m) => m.key);
      if (positiveKeys.length === 0) return;
      const each = Number((1 / positiveKeys.length).toFixed(4));
      const next = { ...state.modelWeights };
      modelRows.forEach((m) => {
        next[m.key] = positiveKeys.includes(m.key) ? each : 0;
      });
      const sumAll = positiveKeys.reduce((acc, k) => acc + v(next[k]), 0);
      next[positiveKeys[0]] = Number((v(next[positiveKeys[0]]) + (1 - sumAll)).toFixed(4));
      onChange({ ...state, modelWeights: next });
      return;
    }

    const activeKeys = modelRows
      .filter((m) => v(state.modelWeights[m.key]) > 0)
      .map((m) => m.key);
    const next = { ...state.modelWeights };
    let running = 0;
    activeKeys.forEach((k, idx) => {
      if (idx === activeKeys.length - 1) {
        next[k] = Number(Math.max(0, 1 - running).toFixed(4));
      } else {
        const scaled = Number((v(state.modelWeights[k]) / total).toFixed(4));
        next[k] = scaled;
        running += scaled;
      }
    });
    onChange({ ...state, modelWeights: next });
  };

  const applyPreset = (
    preset: 'aed' | 'equal' | 'cashflow' | 'growth' | 'dividend'
  ) => {
    if (preset === 'aed') {
      onChange({
        ...state,
        modelWeights: {
          dcf: 0.3,
          fcfMultiple: 0.3,
          evEbitda: 0.2,
          pe: 0.2,
          peterLynch: 0,
          dividend: 0,
          multiple: 0,
        },
      });
    } else if (preset === 'cashflow') {
      onChange({
        ...state,
        modelWeights: {
          dcf: 0.45,
          fcfMultiple: 0.45,
          evEbitda: 0.1,
          pe: 0,
          peterLynch: 0,
          dividend: 0,
          multiple: 0,
        },
      });
    } else if (preset === 'growth') {
      onChange({
        ...state,
        modelWeights: {
          dcf: 0.25,
          fcfMultiple: 0.15,
          evEbitda: 0.1,
          pe: 0.2,
          peterLynch: 0.2,
          dividend: 0,
          multiple: 0.1,
        },
      });
    } else if (preset === 'dividend') {
      onChange({
        ...state,
        modelWeights: {
          dcf: 0.25,
          fcfMultiple: 0.2,
          evEbitda: 0.1,
          pe: 0.15,
          peterLynch: 0,
          dividend: 0.3,
          multiple: 0,
        },
      });
    } else if (preset === 'equal') {
      const positiveKeys = modelRows.filter((m) => v(m.value) > 0).map((m) => m.key);
      const keys = positiveKeys.length > 0 ? positiveKeys : modelRows.map((m) => m.key);
      const next: StockValuationState['modelWeights'] = {
        dcf: 0,
        fcfMultiple: 0,
        evEbitda: 0,
        pe: 0,
        peterLynch: 0,
        dividend: 0,
        multiple: 0,
      };
      let running = 0;
      keys.forEach((k, idx) => {
        if (idx === keys.length - 1) {
          next[k] = Number(Math.max(0, 1 - running).toFixed(4));
        } else {
          const share = Number((1 / keys.length).toFixed(4));
          next[k] = share;
          running += share;
        }
      });
      onChange({ ...state, modelWeights: next });
    }
  };

  const maxModelVal =
    Math.max(
      ...modelRows.map((m) => v(m.value)),
      curPrice,
      fv,
      1
    ) * 1.15;
  const pctOfScale = (val: number) =>
    Math.min(98, Math.max(2, (val / maxModelVal) * 100));

  // SVG Donut ring geometry
  const donutRadius = 42;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const weightSumForDonut = Math.max(res.totalWeight, 0.0001);
  let cumulativeArc = 0;
  const donutSegments = activeModels.map((m) => {
    const frac = Math.min(1, v(m.weight) / Math.max(weightSumForDonut, 1));
    const dashLen = frac * donutCircumference;
    const offset = -cumulativeArc;
    cumulativeArc += dashLen;
    return {
      ...m,
      dashLen,
      offset,
    };
  });

  return (
    <div className="space-y-4">
      {/* 1. EXECUTIVE HERO STUDIO (RayVes Capital 1:1 Style) */}
      <div className="bg-gradient-to-br from-card via-card to-indigo-950/10 border border-border rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
        {/* Top Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-3.5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shadow-xs shrink-0">
              <PieChart className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-extrabold text-ink tracking-tight">
                  {tx('Stock Valuation — Модели и Тегла', 'Stock Valuation — Models & Weights')}
                </h2>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
                  {state.ticker || '—'}
                  {state.sector ? ` • ${state.sector}` : ''}
                </span>
              </div>
              <p className="text-xs text-ink-faint mt-0.5">
                {tx('Интерактивно претегляне на справедливата стойност от всички активни модели', 'Interactive probability-weighted Fair Value across all active models')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Segmented Mode Switch */}
            <div className="inline-flex items-center bg-bg border border-border rounded-xl p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => onChange({ ...state, useLinkedModels: true })}
                className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                  state.useLinkedModels
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-600/30'
                    : 'text-ink-muted hover:text-indigo-400'
                }`}
              >
                {tx('🔗 Автоматично', '🔗 Auto-Linked')}
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...state, useLinkedModels: false })}
                className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                  !state.useLinkedModels
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-600/30'
                    : 'text-ink-muted hover:text-indigo-400'
                }`}
              >
                {tx('✍️ Ръчно', '✍️ Manual')}
              </button>
            </div>

            <button
              type="button"
              onClick={onReset}
              className="px-3 py-1.5 rounded-xl bg-bg hover:bg-card-hover border border-border text-xs font-bold text-ink-muted hover:text-ink flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
              <span>{tx('Нулирай', 'Reset')}</span>
            </button>
          </div>
        </div>

        {/* Main 12-Col Executive Grid: Left 7 Cols (3 KPI Cards + Range Gauge) | Right 5 Cols (Donut + Presets) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Left 7 Cols */}
          <div className="lg:col-span-7 flex flex-col justify-between gap-3.5">
            {/* 3 Symmetrical Hero KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
              {/* Card 1: Composite Fair Value */}
              <div className="bg-bg/80 border border-emerald-500/35 rounded-xl p-3.5 flex flex-col justify-between gap-1.5 relative overflow-hidden min-w-0">
                <div className="absolute top-0 inset-x-0 h-0.5 bg-gradient-to-r from-emerald-500 to-teal-400" />
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-400 truncate">
                    {tx('Справедлива цена', 'Fair Value')}
                  </span>
                  <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                </div>
                <div className="text-xl sm:text-2xl font-mono font-extrabold tabular-nums text-ink tracking-tight leading-tight truncate">
                  ${fmtNum(fv, 2)}
                </div>
                <div className="text-xs font-medium text-ink-faint truncate">
                  {tx('Претеглена', 'Weighted')} ({activeModels.length} {tx('активни модела', 'active models')})
                </div>
              </div>

              {/* Card 2: Current Market Price */}
              <div className="bg-bg/80 border border-border rounded-xl p-3.5 flex flex-col justify-between gap-1.5 relative overflow-hidden min-w-0">
                <div className="absolute top-0 inset-x-0 h-0.5 bg-gradient-to-r from-indigo-500 to-sky-400" />
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-ink dark:text-white truncate">
                    {tx('Пазарна цена', 'Market Price')}
                  </span>
                  <span className="w-2 h-2 rounded-full bg-indigo-400 shrink-0" />
                </div>
                <div className="text-xl sm:text-2xl font-mono font-extrabold tabular-nums text-ink tracking-tight leading-tight truncate">
                  ${fmtNum(state.currentPrice, 2)}
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold text-ink dark:text-white shrink-0">
                    {tx('Цена:', 'Price:')}
                  </span>
                  <YellowNumberInput
                    value={state.currentPrice}
                    onChange={(currentPrice) => onChange({ ...state, currentPrice })}
                    prefix="$"
                    className="flex-1 min-w-0 py-0.5! px-2!"
                  />
                </div>
              </div>

              {/* Card 3: Signal & Upside/Downside */}
              <div
                className={`rounded-xl p-3.5 border flex flex-col justify-between gap-1.5 relative overflow-hidden min-w-0 ${
                  isBuy
                    ? 'bg-emerald-500/10 border-emerald-500/35'
                    : 'bg-rose-500/10 border-rose-500/35'
                }`}
              >
                <div
                  className={`absolute top-0 inset-x-0 h-0.5 ${
                    isBuy ? 'bg-emerald-500' : 'bg-rose-500'
                  }`}
                />
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    className={`text-[11px] font-extrabold uppercase tracking-wider truncate ${
                      isBuy ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {isBuy ? tx('Подценена', 'Undervalued') : tx('Надценена', 'Overvalued')}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md font-extrabold text-[10px] tracking-widest border shrink-0 ${
                      isBuy
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                        : 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                    }`}
                  >
                    {res.buySell}
                  </span>
                </div>
                <div
                  className={`text-xl sm:text-2xl font-mono font-extrabold tabular-nums tracking-tight leading-tight flex items-center gap-1 whitespace-nowrap ${
                    isBuy ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {isBuy ? (
                    <TrendingUp className="w-4 h-4 xl:w-5 xl:h-5 shrink-0" />
                  ) : (
                    <TrendingDown className="w-4 h-4 xl:w-5 xl:h-5 shrink-0" />
                  )}
                  <span>
                    {diffPct >= 0 ? `+${diffPct.toFixed(2)}%` : `${diffPct.toFixed(2)}%`}
                  </span>
                </div>
                <div className="text-xs font-bold text-ink-muted truncate">
                  {tx('Разлика:', 'Difference:')}{' '}
                  <span className={isBuy ? 'text-emerald-400' : 'text-rose-400'}>
                    {diffAbs >= 0 ? '+' : '-'}${fmtNum(Math.abs(diffAbs), 2)}
                  </span>
                </div>
              </div>
            </div>

            {/* Visual Fair Value Range Gauge */}
            <div className="bg-bg/80 border border-border/80 rounded-xl p-3.5 space-y-2.5 tabular-nums">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-ink-faint">
                  {tx('Диапазон на моделите спрямо пазарната цена', 'Model Range vs. Current Market Price')}
                </span>
                <div className="flex items-center gap-3 text-ink-faint">
                  <span>
                    {tx('Мин:', 'Min:')} <strong className="text-ink-muted">${fmtNum(minModelPrice, 2)}</strong>
                  </span>
                  <span>
                    {tx('Медиана:', 'Median:')} <strong className="text-indigo-400">${fmtNum(medianModelPrice, 2)}</strong>
                  </span>
                  <span>
                    {tx('Макс:', 'Max:')} <strong className="text-ink-muted">${fmtNum(maxModelPrice, 2)}</strong>
                  </span>
                </div>
              </div>

              <div className="relative h-3.5 rounded-full bg-card-hover overflow-hidden">
                <div
                  className={`absolute top-0 bottom-0 left-0 rounded-full transition-all duration-300 ${
                    isBuy
                      ? 'bg-gradient-to-r from-emerald-600 to-emerald-400'
                      : 'bg-gradient-to-r from-indigo-600 to-indigo-400'
                  }`}
                  style={{ width: `${fv > 0 ? pctOfScale(fv) : 0}%` }}
                />
                {fv > 0 && (
                  <div
                    className="absolute top-0 bottom-0 w-1 bg-emerald-400 shadow-[0_0_8px_#34d399] z-10"
                    style={{ left: `${pctOfScale(fv)}%` }}
                    title={`${tx('Комбинирана Fair Value:', 'Composite Fair Value:')} $${fmtNum(fv, 2)}`}
                  />
                )}
                {curPrice > 0 && (
                  <div
                    className="absolute top-0 bottom-0 w-1 bg-rose-500 shadow-[0_0_8px_#f43f5e] z-20"
                    style={{ left: `${pctOfScale(curPrice)}%` }}
                    title={`${tx('Пазарна цена:', 'Market Price:')} $${fmtNum(curPrice, 2)}`}
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 text-emerald-400 font-bold">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 inline-block" />
                    Fair Value: ${fmtNum(fv, 2)}
                  </span>
                  {curPrice > 0 && (
                    <span className="inline-flex items-center gap-1.5 text-rose-400 font-bold">
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
                      {tx('Пазар:', 'Market:')} ${fmtNum(curPrice, 2)}
                    </span>
                  )}
                </div>
                <span className="text-ink-faint">
                  {tx('Тегло:', 'Weight:')} <strong className={isWeightExact ? 'text-emerald-400' : 'text-rose-400'}>{fmtPct(res.totalWeight, 0)}</strong>
                </span>
              </div>
            </div>
          </div>

          {/* Right 5 Cols: Live Allocation Donut + Strategy Presets */}
          <div className="lg:col-span-5 bg-bg/70 border border-border rounded-xl p-3.5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-indigo-400" />
                <span>{tx('Разпределение на теглата', 'Weight Allocation')}</span>
              </span>
              {!isWeightExact ? (
                <button
                  type="button"
                  onClick={normalizeWeightsTo100}
                  className="px-2.5 py-0.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-extrabold cursor-pointer shadow-xs flex items-center gap-1 transition-colors"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>{tx('До 100%', 'Normalize 100%')}</span>
                </button>
              ) : (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-500/15 text-emerald-400 border border-emerald-500/35">
                  {tx('✓ 100% Балансирано', '✓ 100% Balanced')}
                </span>
              )}
            </div>

            {/* Donut Ring + Active Legend */}
            <div className="flex items-center gap-4">
              <div className="relative w-28 h-28 shrink-0">
                <svg viewBox="0 0 108 108" className="w-full h-full -rotate-90">
                  <circle
                    cx="54"
                    cy="54"
                    r={donutRadius}
                    fill="none"
                    stroke="currentColor"
                    className="text-card-hover"
                    strokeWidth="12"
                  />
                  {donutSegments.map((seg) => (
                    <circle
                      key={seg.key}
                      cx="54"
                      cy="54"
                      r={donutRadius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth="12"
                      strokeDasharray={`${Math.max(0, seg.dashLen - 1.5)} ${donutCircumference}`}
                      strokeDashoffset={seg.offset}
                      strokeLinecap="butt"
                      className="transition-all duration-300"
                    />
                  ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center tabular-nums">
                  <span
                    className={`text-lg font-extrabold leading-none ${
                      isWeightExact ? 'text-ink' : 'text-rose-400'
                    }`}
                  >
                    {fmtPct(res.totalWeight, 0)}
                  </span>
                  <span className="text-[9px] font-bold uppercase tracking-wider text-ink-faint mt-1">
                    {tx('Общо', 'Total')}
                  </span>
                </div>
              </div>

              <div className="flex-1 min-w-0 space-y-1.5 text-[11px] tabular-nums">
                {activeModels.length === 0 ? (
                  <p className="text-ink-faint italic">
                    {tx('Включи поне един модел от списъка отдолу или избери готов пресет.', 'Enable at least one model below or pick a preset.')}
                  </p>
                ) : (
                  activeModels.map((m) => (
                    <div
                      key={m.key}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="inline-flex items-center gap-1.5 text-ink-muted font-semibold truncate">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: m.color }}
                        />
                        <span className="truncate">{m.shortLabel}</span>
                      </span>
                      <span className="font-extrabold text-ink shrink-0">
                        {fmtPct(m.weight, 0)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Quick Presets Row */}
            <div className="pt-2 border-t border-border/70 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-ink-faint mr-0.5">
                {tx('Пресети:', 'Presets:')}
              </span>
              {(
                [
                  { id: 'aed', label: tx('АЕД (30/30/20/20)', 'Core (30/30/20/20)') },
                  { id: 'equal', label: tx('Равни', 'Equal') },
                  { id: 'cashflow', label: 'Cash Flow' },
                  { id: 'growth', label: 'Growth' },
                  { id: 'dividend', label: tx('Дивидентна', 'Dividend') },
                ] as const
              ).map((p) => {
                const isSelected = activePreset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p.id)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-indigo-500 shadow-sm shadow-indigo-600/30'
                        : 'bg-card hover:bg-indigo-500/15 hover:text-indigo-400 hover:border-indigo-500/40 border-border text-ink-muted'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* 2. INTERACTIVE MODEL WEIGHTING MATRIX (Compact & Executive) */}
      <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-xs">
        <div className="bg-bg/70 border-b border-border px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-indigo-400 shrink-0" />
            <span className="text-xs font-extrabold uppercase tracking-wider text-ink">
              {tx('Конфигурация на 7-те Модела за Оценка', '7 Valuation Models Configuration')}
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 tabular-nums">
              {activeModels.length} / {modelRows.length} {tx('активни', 'active')}
            </span>
          </div>
          <span className="text-[11px] text-ink-faint">
            {tx('Кликни името на модел, за да го отвориш директно ↗', 'Click any model name to jump directly to it ↗')}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse tabular-nums">
            <thead>
              <tr className="bg-bg/50 text-ink-faint border-b border-border text-[10px] uppercase tracking-wider">
                <th className="py-2.5 pl-4 pr-2 text-left font-extrabold w-14">{tx('Статус', 'Status')}</th>
                <th className="py-2.5 px-2 text-left font-extrabold">{tx('Модел', 'Model')}</th>
                <th className="py-2.5 px-2 text-right font-extrabold">{tx('Справедлива цена', 'Fair Value')}</th>
                <th className="py-2.5 px-3 text-left font-extrabold hidden xl:table-cell w-44">
                  {tx('Спрямо пазара', 'vs. Market')}
                </th>
                <th className="py-2.5 px-2 text-center font-extrabold min-w-[215px]">
                  {tx('Тегло (%)', 'Weight (%)')}
                </th>
                <th className="py-2.5 pl-2 pr-4 text-right font-extrabold">{tx('Принос ($)', 'Contribution ($)')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {modelRows.map((m) => {
                const wNum = v(m.weight);
                const isActive = wNum > 0;
                const val = v(m.value);
                const modelBuy = val > curPrice && val > 0;
                const wPct = Math.min(100, Math.max(2, (val / maxModelVal) * 100));
                const mpPct = Math.min(100, Math.max(2, (curPrice / maxModelVal) * 100));

                return (
                  <tr
                    key={m.key}
                    className={`transition-colors ${
                      isActive
                        ? 'bg-indigo-500/[0.04] dark:bg-indigo-500/[0.07] hover:bg-indigo-500/[0.09]'
                        : 'bg-bg/25 opacity-60 hover:opacity-100'
                    }`}
                  >
                    {/* Custom Pill Switch */}
                    <td className="py-2.5 pl-4 pr-2">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isActive}
                        onClick={() => toggleModel(m.key)}
                        title={isActive ? tx('Изключи модела (0%)', 'Disable model (0%)') : tx('Включи модела (15%)', 'Enable model (15%)')}
                        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-all cursor-pointer ${
                          isActive
                            ? 'bg-gradient-to-r from-indigo-600 to-violet-600 shadow-sm shadow-indigo-600/35'
                            : 'bg-card-hover border border-border'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                            isActive ? 'translate-x-4.5' : 'translate-x-0.5'
                          }`}
                        />
                      </button>
                    </td>

                    {/* Model Name + Color Dot + Signal */}
                    <td className="py-2.5 px-2 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: isActive ? m.color : 'var(--color-border-hover)',
                          }}
                        />
                        <div>
                          <div className="flex items-center gap-1.5">
                            {onNavigateTab ? (
                              <button
                                type="button"
                                onClick={() => onNavigateTab(m.tabId)}
                                className="font-extrabold text-ink hover:text-indigo-400 cursor-pointer text-left transition-colors"
                                title={`${tx('Отвори', 'Open')} ${m.label}`}
                              >
                                {m.label} ↗
                              </button>
                            ) : (
                              <span className="font-extrabold text-ink">{m.label}</span>
                            )}
                            {val > 0 && curPrice > 0 && (
                              <span
                                className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-md border ${
                                  modelBuy
                                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                    : 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                                }`}
                              >
                                {modelBuy ? 'BUY' : 'SELL'}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-ink-faint hidden sm:block">
                            {m.subtitle}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Fair Value Price */}
                    <td className="py-2 px-2 text-right whitespace-nowrap">
                      {!state.useLinkedModels ? (
                        <YellowNumberInput
                          value={state.manualModels[m.key] ?? 0}
                          onChange={(nextVal) =>
                            onChange({
                              ...state,
                              manualModels: {
                                ...state.manualModels,
                                [m.key]: nextVal,
                              },
                            })
                          }
                          prefix="$"
                          className="w-28 py-1!"
                        />
                      ) : (
                        <div className="flex flex-col items-end">
                          <span className="font-extrabold text-sm text-ink">
                            ${fmtNum(m.value, 2)}
                          </span>
                          {val > 0 && curPrice > 0 && (
                            <span
                              className={`text-[10px] font-bold ${
                                val >= curPrice ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {val >= curPrice ? '+' : ''}
                              {fmtPct(val / curPrice - 1, 2)}
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Comparison Bar vs Market Price */}
                    <td className="py-2.5 px-3 hidden xl:table-cell">
                      <div className="relative h-2.5 bg-card-hover rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${val > 0 ? wPct : 0}%`,
                            backgroundColor: isActive ? m.color : '#64748b',
                          }}
                        />
                        {curPrice > 0 && (
                          <div
                            className="absolute top-0 bottom-0 w-0.5 bg-rose-500 z-10"
                            style={{ left: `${mpPct}%` }}
                            title={`${tx('Пазарна цена:', 'Market Price:')} $${fmtNum(curPrice, 2)}`}
                          />
                        )}
                      </div>
                    </td>

                    {/* Weight Slider + Yellow % Input */}
                    <td className="py-2 px-2">
                      <div className="flex items-center gap-2.5">
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={Math.round(wNum * 100)}
                          onChange={(e) =>
                            updateWeight(m.key, parseFloat(e.target.value) / 100)
                          }
                          style={{ accentColor: m.color }}
                          className="flex-1 h-1.5 bg-card-hover rounded-lg cursor-pointer"
                        />
                        <YellowPercentInput
                          value={m.weight}
                          onChange={(valW) => updateWeight(m.key, valW)}
                          className="w-20 py-1! shrink-0"
                        />
                      </div>
                    </td>

                    {/* Dollar Contribution */}
                    <td
                      className={`py-2.5 pl-2 pr-4 text-right font-extrabold text-sm whitespace-nowrap ${
                        isActive ? 'text-ink' : 'text-ink-faint'
                      }`}
                    >
                      ${fmtNum(m.weighted, 2)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-bg/80 border-t border-border font-extrabold">
                <td colSpan={3} className="py-3 pl-4 pr-2 text-ink uppercase text-[11px] tracking-wider">
                  {tx('Комбинирана Справедлива Цена', 'Composite Fair Value')} ({activeModels.length} {tx('модела', 'models')})
                </td>
                <td className="hidden xl:table-cell" />
                <td className="py-3 px-2 text-right">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs border ${
                      isWeightExact
                        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
                        : 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                    }`}
                  >
                    {tx('Общо тегло:', 'Total Weight:')} {fmtPct(res.totalWeight, 0)}
                  </span>
                </td>
                <td className="py-3 pl-2 pr-4 text-right text-base text-emerald-400">
                  ${fmtNum(fv, 2)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
