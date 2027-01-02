import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { BarChart3, Loader2, X } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  LabelList,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
} from 'recharts';
import { StockAnalysisData, FinancialStatementRow } from '../../../types/stockAnalysis';
import StockValuationChartsView from '../../StockValuationChartsView';
import FinancialGrowthSummary, { computeFinancialGrowthStats } from '../../FinancialGrowthSummary';
import {
  buildIncomeStatement,
  buildFinancialRatios,
  formatFinancialValue,
  getPeriodEndDate,
} from '../../../utils/financialStatementsBuilder';
import { getSectorForStock } from '../../../utils/sectorHelper';
import { useLanguage } from '../../../contexts/LanguageContext';

export type OverviewValuationMetricKey = 'market_cap' | 'pe' | 'pe_forward' | 'dividend_yield';
export type OverviewStatementMetricKey = 'revenue' | 'net_income' | 'eps_diluted' | 'shares_diluted';

interface Props {
  ticker: string;
  companyName: string;
  currentPrice: number;
  marketCapAbs: number | null;
  sharesAbs: number | null;
  currencyCode: string;
  currencySymbol: string;
  analysisData: StockAnalysisData | null;
  analysisLoading: boolean;
  valuationMetricKey: OverviewValuationMetricKey | null;
  statementMetricKey: OverviewStatementMetricKey | null;
  onClose: () => void;
  onOpenInStocks?: () => void;
}

export const OverviewMetricChartModals: React.FC<Props> = ({
  ticker,
  companyName,
  currentPrice,
  marketCapAbs,
  sharesAbs,
  currencyCode,
  currencySymbol,
  analysisData,
  analysisLoading,
  valuationMetricKey,
  statementMetricKey,
  onClose,
  onOpenInStocks,
}) => {
  const { tx } = useLanguage();
  const [financialFreq, setFinancialFreq] = useState<'annual' | 'quarterly' | 'trailing'>('annual');
  const [selectedBarIndex, setSelectedBarIndex] = useState<number | null>(null);

  const isOpen = Boolean(valuationMetricKey || statementMetricKey);

  useEffect(() => {
    setSelectedBarIndex(null);
  }, [statementMetricKey, financialFreq, ticker]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const buildParams = useMemo(
    () => ({
      ticker,
      companyName: analysisData?.companyName || companyName || ticker,
      currentPrice: currentPrice || analysisData?.overview?.currentPrice || 100,
      marketCap: analysisData?.overview?.marketCap || marketCapAbs || (currentPrice || 100) * 500_000_000,
      totalRevenue: analysisData?.financials?.revenue,
      grossProfit: analysisData?.financials?.grossProfit,
      operatingIncome: analysisData?.financials?.operatingIncome,
      netIncome: analysisData?.financials?.netIncome,
      freeCashFlow: analysisData?.financials?.freeCashFlow,
      sharesOut: analysisData?.overview?.sharesOut || sharesAbs || undefined,
      debtEquity: analysisData?.statistics?.debtToEquity,
      dividendYield: analysisData?.overview?.dividendYield,
      revenueGrowth: analysisData?.overview?.revenueGrowth,
      netIncomeGrowth: analysisData?.overview?.netIncomeGrowth,
      perf1Y: analysisData?.overview?.marketCapGrowth,
      grossMargin: analysisData?.statistics?.grossMargin,
      operatingMargin: analysisData?.statistics?.operatingMargin,
      netMargin: analysisData?.statistics?.netProfitMargin,
      sector: analysisData?.overview?.sector || getSectorForStock(ticker, companyName),
      industry: analysisData?.overview?.industry,
    }),
    [analysisData, ticker, companyName, currentPrice, marketCapAbs, sharesAbs]
  );

  const incomeTable = useMemo(() => {
    if (!ticker) return null;
    if (financialFreq === 'quarterly' && analysisData?.financials?.quarterlyIncomeStatement) {
      return analysisData.financials.quarterlyIncomeStatement;
    }
    if (financialFreq === 'trailing' && analysisData?.financials?.trailingIncomeStatement) {
      return analysisData.financials.trailingIncomeStatement;
    }
    if (financialFreq === 'annual' && analysisData?.financials?.incomeStatement) {
      return analysisData.financials.incomeStatement;
    }
    return buildIncomeStatement(buildParams, financialFreq);
  }, [ticker, financialFreq, analysisData, buildParams]);

  const annualRatiosTable = useMemo(() => {
    if (!ticker) return undefined;
    return analysisData?.financials?.ratios || buildFinancialRatios(buildParams, 'annual');
  }, [ticker, analysisData, buildParams]);

  const quarterlyRatiosTable = useMemo(() => {
    if (!ticker) return undefined;
    return analysisData?.financials?.quarterlyRatios || buildFinancialRatios(buildParams, 'quarterly');
  }, [ticker, analysisData, buildParams]);

  const activeMetricRow: FinancialStatementRow | null = useMemo(() => {
    if (!statementMetricKey || !incomeTable?.rows?.length) return null;
    const fallbackKeys =
      statementMetricKey === 'shares_diluted'
        ? ['shares_diluted', 'shares_basic']
        : [statementMetricKey];
    return incomeTable.rows.find((r) => !r.isHeader && fallbackKeys.includes(r.key)) || null;
  }, [statementMetricKey, incomeTable]);

  const activeChartData = useMemo(() => {
    if (!activeMetricRow || !incomeTable?.periods?.length) return [];
    const reversedPeriods = [...incomeTable.periods].reverse();
    return reversedPeriods.map((period, idx) => {
      const val = activeMetricRow.values[period] ?? 0;
      const prevVal = idx > 0 ? activeMetricRow.values[reversedPeriods[idx - 1]] : null;
      let yoyGrowth: number | null = null;
      if (prevVal != null && prevVal !== 0 && val != null) {
        yoyGrowth = parseFloat((((val - prevVal) / Math.abs(prevVal)) * 100).toFixed(1));
      }

      let compact = '';
      if (val === null || val === undefined) compact = '—';
      else if (activeMetricRow.format === 'percent') compact = `${val.toFixed(1)}%`;
      else if (activeMetricRow.format === 'number') {
        if (
          Math.abs(val) < 2000 &&
          !activeMetricRow.key.includes('shares') &&
          !activeMetricRow.key.includes('headcount')
        ) {
          compact = val.toFixed(2);
        } else {
          compact =
            Math.abs(val) >= 1e9
              ? `${(val / 1e9).toFixed(1)}B`
              : Math.abs(val) >= 1e6
              ? `${(val / 1e6).toFixed(0)}M`
              : Math.round(val).toLocaleString();
        }
      } else {
        const abs = Math.abs(val);
        const sign = val < 0 ? '-' : '';
        if (abs >= 1e12) compact = `${sign}${currencySymbol}${(abs / 1e12).toFixed(1)}T`;
        else if (abs >= 1e9) compact = `${sign}${currencySymbol}${(abs / 1e9).toFixed(1)}B`;
        else if (abs >= 1e6) compact = `${sign}${currencySymbol}${(abs / 1e6).toFixed(0)}M`;
        else if (abs >= 1e3) compact = `${sign}${currencySymbol}${(abs / 1e3).toFixed(0)}K`;
        else compact = `${sign}${currencySymbol}${abs.toFixed(1)}`;
      }

      return {
        period,
        value: val,
        formatted: formatFinancialValue(
          val,
          activeMetricRow.format,
          'billions',
          activeMetricRow.key,
          currencySymbol,
          1
        ),
        formattedCompact: compact,
        yoyGrowth,
      };
    });
  }, [activeMetricRow, incomeTable?.periods, currencySymbol]);

  const currentInspectBar = useMemo(() => {
    if (!activeChartData.length) return null;
    if (selectedBarIndex != null && activeChartData[selectedBarIndex]) {
      return activeChartData[selectedBarIndex];
    }
    return activeChartData[activeChartData.length - 1];
  }, [activeChartData, selectedBarIndex]);

  const activeMetricGrowthRows = useMemo(() => {
    if (!activeMetricRow || !incomeTable?.periods?.length) return [];
    return computeFinancialGrowthStats({
      values: activeMetricRow.values,
      periods: incomeTable.periods,
      periodEndDates: incomeTable.periodEndDates,
      frequency: financialFreq,
    });
  }, [activeMetricRow, incomeTable, financialFreq]);

  if (!isOpen || typeof document === 'undefined' || !ticker) return null;

  // 1. Statement Metric Bar Chart Modal (Revenue, Net Income, EPS, Shares Out)
  if (statementMetricKey) {
    return createPortal(
      <div
        onClick={onClose}
        className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-5 bg-black/65 backdrop-blur-xs animate-in fade-in duration-150 font-sans"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-[680px] max-h-[90dvh] rounded-2xl bg-card border border-border/90 shadow-2xl ring-1 ring-indigo-500/30 animate-in zoom-in-95 duration-150 flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="shrink-0 flex flex-wrap items-start justify-between gap-3 px-4 sm:px-5 pt-4 pb-3 border-b border-border/70 bg-card">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 shrink-0">
                  <BarChart3 className="w-4 h-4" />
                </span>
                <h4 className="text-sm sm:text-base font-black text-ink truncate">
                  {activeMetricRow?.name || statementMetricKey}
                </h4>
              </div>
              <div className="text-[11px] text-ink-faint mt-0.5 font-medium">
                {ticker} · {currencyCode} ·{' '}
                {financialFreq === 'annual'
                  ? tx('Годишни финансови данни', 'Annual financial data')
                  : financialFreq === 'quarterly'
                  ? tx('Тримесечни финансови данни', 'Quarterly financial data')
                  : 'Trailing Twelve Months (TTM)'}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="inline-flex items-center rounded-lg border border-border bg-bg p-0.5 text-[11px] font-bold">
                {(
                  [
                    { id: 'annual', label: tx('Годишни', 'Annual') },
                    { id: 'quarterly', label: tx('Тримесечни', 'Quarterly') },
                    { id: 'trailing', label: 'TTM' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFinancialFreq(opt.id)}
                    className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                      financialFreq === opt.id
                        ? 'bg-indigo-600 text-white'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg border border-border text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
                title={tx('Затвори графиката', 'Close chart')}
                aria-label={tx('Затвори графиката', 'Close chart')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
            {analysisLoading && !analysisData ? (
              <div className="h-52 flex items-center justify-center gap-2 text-xs text-ink-muted">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
                <span>{tx('Зареждане на исторически данни...', 'Loading historical data...')}</span>
              </div>
            ) : activeMetricRow && activeChartData.length > 0 ? (
              <>
                {currentInspectBar && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 mb-2 rounded-xl bg-card-hover/70 border border-border/60 text-xs tabular-nums">
                    <div className="flex items-center gap-1.5 font-semibold text-ink">
                      <span className="text-ink-faint text-[11px]">{tx('Период:', 'Period:')}</span>
                      <span className="font-bold font-mono text-indigo-400">
                        {currentInspectBar.period}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-ink-faint text-[11px]">{tx('Стойност:', 'Value:')}</span>
                      <span className="font-mono font-black text-ink text-sm sm:text-base">
                        {currentInspectBar.formatted}
                      </span>
                      {currentInspectBar.yoyGrowth != null && (
                        <span
                          className={`text-[11px] font-bold px-1.5 py-0.5 rounded ${
                            currentInspectBar.yoyGrowth >= 0
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : 'bg-rose-500/15 text-rose-500'
                          }`}
                        >
                          {currentInspectBar.yoyGrowth >= 0 ? '+' : ''}
                          {currentInspectBar.yoyGrowth}%
                        </span>
                      )}
                    </div>
                  </div>
                )}

                <div className="w-full h-48 sm:h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={activeChartData}
                      margin={{ top: 22, right: 12, left: 10, bottom: 0 }}
                    >
                      <XAxis
                        dataKey="period"
                        stroke="var(--color-ink-faint)"
                        fontSize={11}
                        tickLine={false}
                      />
                      <YAxis
                        stroke="var(--color-ink-faint)"
                        fontSize={9}
                        tickLine={false}
                        width={48}
                        tickFormatter={(val) => {
                          if (activeMetricRow.format === 'percent') return `${val}%`;
                          if (activeMetricRow.format === 'number') {
                            if (Math.abs(val) >= 1e9) return `${(val / 1e9).toFixed(1)}B`;
                            if (Math.abs(val) >= 1e6) return `${(val / 1e6).toFixed(0)}M`;
                            return String(val);
                          }
                          if (Math.abs(val) >= 1e12) return `${currencySymbol}${(val / 1e12).toFixed(1)}T`;
                          if (Math.abs(val) >= 1e9) return `${currencySymbol}${(val / 1e9).toFixed(1)}B`;
                          if (Math.abs(val) >= 1e6) return `${currencySymbol}${(val / 1e6).toFixed(0)}M`;
                          if (Math.abs(val) >= 1e3) return `${currencySymbol}${(val / 1e3).toFixed(0)}K`;
                          return String(val);
                        }}
                      />
                      <RechartsTooltip
                        cursor={{ fill: 'rgba(99, 102, 241, 0.08)' }}
                        content={({ active, payload }) => {
                          if (!active || !payload || !payload.length) return null;
                          const pt = payload[0].payload;
                          return (
                            <div className="bg-stone-950/95 border border-indigo-500/40 rounded-xl px-3 py-2 shadow-xl text-xs space-y-1">
                              <div className="text-stone-400 font-medium">
                                {pt.period} ({tx('Край:', 'Ended:')}{' '}
                                {incomeTable?.periodEndDates?.[pt.period] || getPeriodEndDate(pt.period)})
                              </div>
                              <div className="font-mono font-black text-sm text-indigo-400">
                                {pt.formatted}
                              </div>
                              {pt.yoyGrowth != null && (
                                <div
                                  className={`text-[11px] font-bold ${
                                    pt.yoyGrowth >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                  }`}
                                >
                                  {pt.yoyGrowth >= 0 ? '+' : ''}
                                  {pt.yoyGrowth}% {tx('спрямо предходен', 'vs prior period')}
                                </div>
                              )}
                            </div>
                          );
                        }}
                      />
                      <Bar
                        dataKey="value"
                        radius={[5, 5, 0, 0]}
                        onClick={(_data, index) => setSelectedBarIndex(index)}
                        className="cursor-pointer"
                      >
                        <LabelList
                          dataKey="formattedCompact"
                          position="top"
                          fill="var(--color-ink-muted)"
                          fontSize={10}
                          fontWeight="bold"
                          offset={6}
                        />
                        {activeChartData.map((e, idx) => {
                          const isSelected = selectedBarIndex === idx;
                          const isLatest = idx === activeChartData.length - 1;
                          const isPositive = e.value >= 0;
                          return (
                            <Cell
                              key={`cell-${idx}`}
                              fill={
                                isSelected
                                  ? '#10b981'
                                  : isPositive
                                  ? isLatest
                                    ? '#4f46e5'
                                    : '#6366f1'
                                  : '#ef4444'
                              }
                              fillOpacity={isSelected ? 1 : isLatest ? 1 : 0.85}
                              stroke={isSelected ? '#10b981' : 'transparent'}
                              strokeWidth={isSelected ? 2 : 0}
                            />
                          );
                        })}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <FinancialGrowthSummary
                  rows={activeMetricGrowthRows}
                  formatValue={(val) =>
                    formatFinancialValue(
                      val,
                      activeMetricRow.format,
                      'billions',
                      activeMetricRow.key,
                      currencySymbol,
                      1
                    )
                  }
                />

                <div className="text-center text-[10px] text-ink-faint mt-2">
                  💡 {tx('Кликнете извън прозореца или ✕ за затваряне', 'Click outside or press Esc / ✕ to close')}
                </div>
              </>
            ) : (
              <div className="h-44 flex items-center justify-center text-xs text-ink-faint">
                {tx('Няма налична историческа серия за този показател.', 'No historical series available for this metric.')}
              </div>
            )}
          </div>
        </div>
      </div>,
      document.body
    );
  }

  // 2. Valuation Charts Modal (Market Cap, P/E Ratio, Forward P/E, Dividend Yield)
  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-black/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[92vh] rounded-2xl border border-border bg-bg shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-border bg-card shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <BarChart3 className="w-4 h-4 text-indigo-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-black text-ink truncate">
                {ticker} — Valuation Charts
              </div>
              <div className="text-[11px] text-ink-muted truncate">
                {analysisData?.companyName || companyName || ticker} · {currencyCode}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenInStocks && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenInStocks();
                }}
                className="px-3 py-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400 text-xs font-bold transition-colors cursor-pointer"
              >
                {tx('Отвори в Stocks →', 'Open in Stocks →')}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg border border-border bg-bg hover:bg-card-hover text-ink-muted hover:text-ink transition-colors cursor-pointer"
              aria-label={tx('Затвори', 'Close')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5">
          {analysisLoading && !analysisData ? (
            <div className="h-64 flex items-center justify-center gap-2 text-xs text-ink-muted">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
              <span>{tx('Зареждане на Valuation Charts...', 'Loading Valuation Charts...')}</span>
            </div>
          ) : (
            <StockValuationChartsView
              ticker={ticker}
              companyName={analysisData?.companyName || companyName || ticker}
              ratiosTable={annualRatiosTable}
              annualRatiosTable={annualRatiosTable}
              quarterlyRatiosTable={quarterlyRatiosTable}
              currencySymbol={currencySymbol}
              activeCurrency={currencyCode}
              fxMultiplier={1}
              frequency="annual"
              initialSelectedKey={valuationMetricKey || 'market_cap'}
              focusModalMode
            />
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
