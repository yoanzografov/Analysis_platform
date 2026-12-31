import React, { useState } from 'react';
import {
  BarChart3,
  Table as TableIcon,
  TrendingUp,
  Sliders,
  EyeOff,
} from 'lucide-react';
import {
  SCENARIO_KEYS,
  SCENARIO_LABELS,
  ScenarioKey,
  ScenarioParams,
  ScenarioRowResult,
} from '../engine/models';
import { v } from '../engine/num';
import { SHEET_COMMENTS } from '../engine/commentsData';
import {
  InfoBadge,
  YellowNumberInput,
  YellowPercentInput,
} from './SpreadsheetWidgets';
import { fmtCompact, fmtNum } from '../utils/format';
import { Num } from '../engine/num';
import { useLanguage } from '../../../contexts/LanguageContext';

interface ScenarioBlocksProps {
  sheetId?: string;
  mode: 'cashflow' | 'backwardsMultiple';
  terminalLabel: string;
  terminalIsPercent?: boolean;
  editableBasePerScenario?: boolean;
  baseMetricLabel?: string;
  scenariosInput: Record<ScenarioKey, ScenarioParams>;
  scenariosResult: Record<ScenarioKey, ScenarioRowResult>;
  onChangeScenario: (key: ScenarioKey, next: ScenarioParams) => void;
  onApplyBaseToAll?: (val: Num) => void;
  decimals?: number;
  isCurrency?: boolean;
  hideProjection?: boolean;
  defaultProjectionView?: 'hidden' | 'both' | 'chart' | 'table';
}

export interface ScenarioProjectionSectionProps {
  mode: 'cashflow' | 'backwardsMultiple';
  scenariosResult: Record<ScenarioKey, ScenarioRowResult>;
  decimals?: number;
  isCurrency?: boolean;
  defaultView?: 'hidden' | 'both' | 'chart' | 'table';
}

const SCENARIO_THEME: Record<
  ScenarioKey,
  {
    titleBg: string;
    titleEn: string;
    subtitleBg: string;
    subtitleEn: string;
    border: string;
    headerBg: string;
    badge: string;
    accentText: string;
    sliderAccent: string;
  }
> = {
  optimistic: {
    titleBg: 'Optimistic (Оптимистичен)',
    titleEn: 'Optimistic',
    subtitleBg: 'Висок растеж / силен мултипъл',
    subtitleEn: 'High growth / strong multiple',
    border: 'border-border hover:border-blue-500/40',
    headerBg: 'bg-blue-500/10 border-b border-border/80',
    badge: 'bg-blue-500/15 text-blue-400 border border-blue-500/30',
    accentText: 'text-blue-400',
    sliderAccent: 'accent-blue-500',
  },
  average: {
    titleBg: 'Average (Базов / Реалистичен)',
    titleEn: 'Average (Base / Realistic)',
    subtitleBg: 'Умерен растеж / историческа норма',
    subtitleEn: 'Moderate growth / historical norm',
    border: 'border-border hover:border-emerald-500/40',
    headerBg: 'bg-emerald-500/10 border-b border-border/80',
    badge: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30',
    accentText: 'text-emerald-400',
    sliderAccent: 'accent-emerald-500',
  },
  worst: {
    titleBg: 'Worst (Консервативен)',
    titleEn: 'Worst (Conservative)',
    subtitleBg: 'Забавен растеж / защитен сценарий',
    subtitleEn: 'Slower growth / defensive scenario',
    border: 'border-border hover:border-rose-500/40',
    headerBg: 'bg-rose-500/10 border-b border-border/80',
    badge: 'bg-rose-500/15 text-rose-400 border border-rose-500/30',
    accentText: 'text-rose-400',
    sliderAccent: 'accent-rose-500',
  },
};

export const ScenarioBlocks: React.FC<ScenarioBlocksProps> = ({
  sheetId = 'dcf10',
  mode,
  terminalLabel,
  terminalIsPercent = false,
  editableBasePerScenario = false,
  baseMetricLabel,
  scenariosInput,
  scenariosResult,
  onChangeScenario,
  onApplyBaseToAll,
  decimals = 2,
  isCurrency = true,
  hideProjection = false,
  defaultProjectionView = 'both',
}) => {
  const { tx } = useLanguage();
  const resolvedBaseMetricLabel = baseMetricLabel ?? tx('Базова стойност (2026)', 'Base Value (2026)');
  const comments = SHEET_COMMENTS[sheetId] ?? {};
  const prefix = isCurrency ? '$' : '';

  const discountCommentEn =
    'Discount rate (Required Rate of Return). A common default is 10%, or higher to be more conservative. Generally avoid using below 8% for established companies or below 10% for tech and newer growth companies.';
  const growth1CommentEn =
    'Expected compound annual growth rate during the first 5 years (based on historical performance and conservative forward estimates).';
  const growth2CommentEn =
    'Expected compound annual growth rate from Year 5 to Year 10 (typically more conservative than Years 1–5).';
  const baseCommentEn =
    sheetId === 'evEbitda'
      ? 'Enter the latest TTM EBITDA (in thousands K) from Yahoo Finance → Financials → Income Statement, or a 5Y/10Y historical average.'
      : 'Enter the latest TTM Free Cash Flow (in thousands K) from Yahoo Finance → Financials → Cash Flow Statement, or a 5Y/10Y historical average.';
  const terminalCommentEn = terminalIsPercent
    ? 'Perpetual long-term terminal growth rate beyond Year 10 (typically 2% – 3%, in line with long-term GDP growth).'
    : sheetId === 'evEbitda'
    ? 'Expected exit EV/EBITDA multiple in Year 10 for each scenario, based on the company’s historical valuation range.'
    : sheetId === 'pe'
    ? 'Expected exit P/E multiple in Year 10 for each scenario, based on historical P/E ranges (e.g. from FinanceCharts).'
    : sheetId === 'dividends'
    ? 'Expected Dividend Multiple in Year 10 (Price / Dividend, or 100 / average Dividend Yield %).'
    : 'Expected exit multiple in Year 10 for each scenario, based on historical valuation ranges.';

  return (
    <div className="space-y-5">
      {/* 1. THREE SIDE-BY-SIDE INTERACTIVE SCENARIO CARDS (RayVes Style) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {SCENARIO_KEYS.map((key) => {
          const inp = scenariosInput[key];
          const res = scenariosResult[key];
          const theme = SCENARIO_THEME[key];
          const update = (patch: Partial<ScenarioParams>) =>
            onChangeScenario(key, { ...inp, ...patch });

          const rowOffset = key === 'optimistic' ? 5 : key === 'average' ? 12 : 19;
          const discountComment =
            comments[`B${rowOffset}`] ||
            comments['B5'] ||
            SHEET_COMMENTS.pe?.B5;
          const growth1Comment =
            comments[`B${rowOffset + 1}`] ||
            comments['B6'] ||
            'Очакван средногодишен темп на растеж през първите 5 години.';
          const growth2Comment =
            comments[`B${rowOffset + 2}`] ||
            comments['B7'] ||
            'Очакван средногодишен темп на растеж от 5-тата до 10-тата година.';
          const terminalComment =
            comments[`B${rowOffset + 3}`] ||
            comments[`A${rowOffset + 3}`] ||
            comments['B8'] ||
            comments['A8'];
          const baseComment =
            comments[`D${rowOffset}`] || comments['D5'] || comments['B2'];

          return (
            <div
              key={key}
              className={`bg-card border ${theme.border} rounded-2xl overflow-hidden shadow-xs flex flex-col justify-between transition-all`}
            >
              {/* Card Header with Intrinsic Value Hero */}
              <div className={`p-4 ${theme.headerBg}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-extrabold ${theme.badge}`}
                    >
                      <Sliders className="w-3 h-3" />
                      {tx(theme.titleBg, theme.titleEn)}
                    </span>
                    <p className="text-xs text-ink-faint mt-1 font-medium">
                      {tx(theme.subtitleBg, theme.subtitleEn)}
                    </p>
                  </div>
                  <div className="text-right tabular-nums min-w-0 shrink-0">
                    <div className="text-[10px] uppercase tracking-wider text-ink dark:text-white font-bold">
                      Intrinsic Value
                    </div>
                    <div
                      title={`${prefix}${fmtNum(res.intrinsicValue, decimals)}`}
                      className={`text-xl font-mono font-extrabold tabular-nums truncate ${theme.accentText}`}
                    >
                      {prefix}
                      {Math.abs(v(res.intrinsicValue)) >= 1_000_000
                        ? fmtCompact(res.intrinsicValue)
                        : fmtNum(res.intrinsicValue, decimals)}
                    </div>
                  </div>
                </div>

                {/* Mini KPI Row inside Scenario Header */}
                <div className="grid grid-cols-2 gap-2 mt-3 pt-2.5 border-t border-border/60 text-xs tabular-nums">
                  <div className="bg-card/80 rounded-xl px-2.5 py-1.5 border border-border/70">
                    <span className="text-ink dark:text-white block font-medium">
                      {mode === 'cashflow'
                        ? tx('Сума PV (Днес):', 'Sum of PV (Today):')
                        : tx('Дисконтирана ст-ст:', 'Discounted Value:')}
                    </span>
                    <span className="font-mono font-extrabold text-ink">
                      {fmtCompact(res.sumPV)}
                    </span>
                  </div>
                  <div className="bg-card/80 rounded-xl px-2.5 py-1.5 border border-border/70">
                    <span className="text-ink dark:text-white block font-medium">
                      {tx('Терминална (Год. 10):', 'Terminal (Year 10):')}
                    </span>
                    <span className="font-mono font-extrabold text-ink">
                      {fmtCompact(res.terminalFuture)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Interactive Sliders + Inputs */}
              <div className="p-4 space-y-3.5 text-xs flex-1">
                {editableBasePerScenario && (
                  <div className="bg-bg/70 border border-border/80 rounded-xl p-2.5">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="font-bold text-ink dark:text-white flex items-center">
                        {resolvedBaseMetricLabel}
                        <InfoBadge
                          title={resolvedBaseMetricLabel}
                          textBg={baseComment}
                          textEn={baseCommentEn}
                        />
                      </span>
                      <div className="flex items-center gap-1.5">
                        {onApplyBaseToAll && (
                          <button
                            type="button"
                            onClick={() => onApplyBaseToAll(inp.baseMetric ?? null)}
                            title={tx(
                              'Приложи тази базова стойност и в трите сценария едновременно',
                              'Apply this base value to all 3 scenarios at once'
                            )}
                            className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-400 border border-indigo-500/30 cursor-pointer transition-colors"
                          >
                            {tx('= Всички 3', '= All 3')}
                          </button>
                        )}
                        <span className="text-[10px] text-indigo-400 font-mono font-bold">
                          D{rowOffset}
                        </span>
                      </div>
                    </div>
                    <YellowNumberInput
                      value={inp.baseMetric ?? null}
                      onChange={(baseMetric) => update({ baseMetric })}
                      className="w-full"
                    />
                  </div>
                )}

                {/* 1. Discount Rate */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-ink dark:text-white flex items-center">
                      {tx('Discount Rate (Дисконтов %)', 'Discount Rate (%)')}
                      <InfoBadge
                        title="Discount Rate (Required Return)"
                        textBg={discountComment}
                        textEn={discountCommentEn}
                      />
                    </span>
                    <YellowPercentInput
                      value={inp.discountRate}
                      onChange={(discountRate) => update({ discountRate })}
                      className="w-24"
                    />
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={25}
                    step={0.5}
                    value={Number((v(inp.discountRate) * 100).toFixed(2))}
                    onChange={(e) =>
                      update({ discountRate: parseFloat(e.target.value) / 100 })
                    }
                    className={`w-full h-1.5 bg-card-hover rounded-lg cursor-pointer ${theme.sliderAccent}`}
                  />
                </div>

                {/* 2. Growth next 5 years */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-ink dark:text-white flex items-center">
                      {tx('Growth 1–5 Years (Ръст 1–5 г.)', 'Growth 1–5 Years')}
                      <InfoBadge
                        title="Growth next 5 years"
                        textBg={growth1Comment}
                        textEn={growth1CommentEn}
                      />
                    </span>
                    <YellowPercentInput
                      value={inp.growth1to5}
                      onChange={(growth1to5) => update({ growth1to5 })}
                      className="w-24"
                    />
                  </div>
                  <input
                    type="range"
                    min={-10}
                    max={40}
                    step={0.5}
                    value={Number((v(inp.growth1to5) * 100).toFixed(2))}
                    onChange={(e) =>
                      update({ growth1to5: parseFloat(e.target.value) / 100 })
                    }
                    className={`w-full h-1.5 bg-card-hover rounded-lg cursor-pointer ${theme.sliderAccent}`}
                  />
                </div>

                {/* 3. Growth 5-10 years */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-ink dark:text-white flex items-center">
                      {tx('Growth 5–10 Years (Ръст 5–10 г.)', 'Growth 5–10 Years')}
                      <InfoBadge
                        title="Growth 5-10 years"
                        textBg={growth2Comment}
                        textEn={growth2CommentEn}
                      />
                    </span>
                    <YellowPercentInput
                      value={inp.growth5to10}
                      onChange={(growth5to10) => update({ growth5to10 })}
                      className="w-24"
                    />
                  </div>
                  <input
                    type="range"
                    min={-10}
                    max={35}
                    step={0.5}
                    value={Number((v(inp.growth5to10) * 100).toFixed(2))}
                    onChange={(e) =>
                      update({ growth5to10: parseFloat(e.target.value) / 100 })
                    }
                    className={`w-full h-1.5 bg-card-hover rounded-lg cursor-pointer ${theme.sliderAccent}`}
                  />
                </div>

                {/* 4. Terminal Parameter */}
                {(() => {
                  const isMissingEvEbitdaMultiple =
                    sheetId === 'evEbitda' &&
                    !terminalIsPercent &&
                    (inp.terminalParam === null ||
                      inp.terminalParam === undefined ||
                      inp.terminalParam <= 0);
                  return (
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-bold text-ink dark:text-white flex items-center gap-1 flex-wrap">
                          <span>{terminalLabel}</span>
                          <InfoBadge
                            title={terminalLabel}
                            textBg={terminalComment}
                            textEn={terminalCommentEn}
                          />
                          {isMissingEvEbitdaMultiple && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-rose-500/15 text-rose-500 dark:text-rose-400 border border-rose-500/40 animate-pulse">
                              {tx('⚠️ Попълни', '⚠️ Required')}
                            </span>
                          )}
                        </span>
                        {terminalIsPercent ? (
                          <YellowPercentInput
                            value={inp.terminalParam}
                            onChange={(terminalParam) => update({ terminalParam })}
                            className="w-24 shrink-0"
                          />
                        ) : (
                          <YellowNumberInput
                            value={inp.terminalParam}
                            onChange={(terminalParam) => update({ terminalParam })}
                            suffix="x"
                            className={`w-24 shrink-0 ${
                              isMissingEvEbitdaMultiple
                                ? 'border-rose-500! ring-2 ring-rose-500/35 bg-rose-50/80! dark:bg-rose-500/15!'
                                : ''
                            }`}
                          />
                        )}
                      </div>
                      {terminalIsPercent ? (
                        <input
                          type="range"
                          min={0}
                          max={8}
                          step={0.25}
                          value={Number((v(inp.terminalParam) * 100).toFixed(2))}
                          onChange={(e) =>
                            update({
                              terminalParam: parseFloat(e.target.value) / 100,
                            })
                          }
                          className={`w-full h-1.5 bg-card-hover rounded-lg cursor-pointer ${theme.sliderAccent}`}
                        />
                      ) : (
                        <input
                          type="range"
                          min={1}
                          max={50}
                          step={0.5}
                          value={v(inp.terminalParam)}
                          onChange={(e) =>
                            update({ terminalParam: parseFloat(e.target.value) })
                          }
                          className={`w-full h-1.5 bg-card-hover rounded-lg cursor-pointer ${theme.sliderAccent}`}
                        />
                      )}
                      {isMissingEvEbitdaMultiple && (
                        <div className="mt-2 p-2 rounded-xl bg-rose-500/12 border border-rose-500/40 text-rose-600 dark:text-rose-400 text-[11px] font-bold leading-snug">
                          {tx(
                            `⚠️ Сигнал: Полето „${terminalLabel}“ не е попълнено! Въведете стойност (напр. 12x – 25x), за да се изчисли терминалната стойност.`,
                            `⚠️ Alert: "${terminalLabel}" is empty! Enter a value (e.g., 12x – 25x) to compute the terminal value.`
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* 5. Margin of Safety */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-ink dark:text-white flex items-center">
                      {tx('Margin of Safety (Марж на сигурност)', 'Margin of Safety')}
                      <InfoBadge
                        title="Margin of Safety"
                        textBg="Отстъпка за сигурност (обикновено 10% – 25%), която намалява изчислената справедлива стойност като буфер срещу непредвидени рискове."
                        textEn="A safety discount (typically 10% – 25%) applied to the calculated Intrinsic Value as a buffer against forecasting errors and unforeseen risks."
                      />
                    </span>
                    <YellowPercentInput
                      value={inp.marginOfSafety}
                      onChange={(marginOfSafety) => update({ marginOfSafety })}
                      className="w-24"
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={50}
                    step={1}
                    value={Number((v(inp.marginOfSafety) * 100).toFixed(2))}
                    onChange={(e) =>
                      update({
                        marginOfSafety: parseFloat(e.target.value) / 100,
                      })
                    }
                    className={`w-full h-1.5 bg-card-hover rounded-lg cursor-pointer ${theme.sliderAccent}`}
                  />
                </div>

                {res.invalidRate && (
                  <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-400 text-[11px] font-bold leading-snug">
                    {tx(
                      '⚠️ Discount Rate трябва да е строго по-висок от Perpetual Growth, за да е валидна терминалната формула!',
                      '⚠️ Discount Rate must be strictly higher than Perpetual Growth for the terminal formula to be valid!'
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* 2. 10-YEAR TRAJECTORY CHART & FULL PROJECTION TABLE (optional inline) */}
      {!hideProjection && (
        <ScenarioProjectionSection
          mode={mode}
          scenariosResult={scenariosResult}
          decimals={decimals}
          isCurrency={isCurrency}
          defaultView={defaultProjectionView}
        />
      )}
    </div>
  );
};

export const ScenarioProjectionSection: React.FC<ScenarioProjectionSectionProps> = ({
  mode,
  scenariosResult,
  decimals = 2,
  isCurrency = true,
  defaultView = 'hidden',
}) => {
  const { tx } = useLanguage();
  const [bottomView, setBottomView] = useState<'hidden' | 'both' | 'chart' | 'table'>(defaultView);
  const prefix = isCurrency ? '$' : '';

  const allProjected = SCENARIO_KEYS.flatMap((k) => scenariosResult[k].projected);
  const maxProj = Math.max(...allProjected.map((x) => Math.abs(x)), 1);
  const years = scenariosResult.optimistic.years;

  return (
      <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-xs">
        <div className={`bg-bg/70 ${bottomView !== 'hidden' ? 'border-b border-border' : ''} px-4 py-3 flex flex-wrap items-center justify-between gap-3`}>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-ink">
                {tx(
                  `10-Годишна Прогноза и Дисконтирани Парични Потоци (${years[0]}–${years[years.length - 1]})`,
                  `10-Year Projection & Discounted Cash Flows (${years[0]}–${years[years.length - 1]})`
                )}
              </h3>
              <p className="text-[11px] text-ink-faint">
                {tx(
                  'Изберете какво да се показва — графика, таблица или и двете',
                  'Choose what to display — chart, table, or both'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 bg-bg border border-border rounded-xl p-1">
            <button
              type="button"
              onClick={() => setBottomView('hidden')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-all flex items-center gap-1 ${
                bottomView === 'hidden'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-600/30'
                  : 'text-ink-muted hover:text-indigo-400 hover:bg-indigo-500/10'
              }`}
            >
              <EyeOff className="w-3.5 h-3.5" />
              {tx('Скрито', 'Hidden')}
            </button>
            <button
              type="button"
              onClick={() => setBottomView('chart')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-all flex items-center gap-1 ${
                bottomView === 'chart'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-600/30'
                  : 'text-ink-muted hover:text-indigo-400 hover:bg-indigo-500/10'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              {tx('Само Графика', 'Chart Only')}
            </button>
            <button
              type="button"
              onClick={() => setBottomView('table')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-all flex items-center gap-1 ${
                bottomView === 'table'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-600/30'
                  : 'text-ink-muted hover:text-indigo-400 hover:bg-indigo-500/10'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" />
              {tx('Само Таблица', 'Table Only')}
            </button>
            <button
              type="button"
              onClick={() => setBottomView('both')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                bottomView === 'both'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-600/30'
                  : 'text-ink-muted hover:text-indigo-400 hover:bg-indigo-500/10'
              }`}
            >
              {tx('Графика + Таблица', 'Chart + Table')}
            </button>
          </div>
        </div>

        {/* Visual Multi-Scenario Trajectory Bar Chart */}
        {(bottomView === 'both' || bottomView === 'chart') && (
          <div className="p-4 bg-bg/40 border-b border-border/70">
            <div className="flex items-center justify-between text-xs text-ink-faint mb-3 px-2">
              <span className="font-semibold">
                {tx(
                  `Прогнозиран растеж по години (${years[0]} – ${years[10]})`,
                  `Projected annual growth (${years[0]} – ${years[10]})`
                )}
              </span>
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5 text-blue-400 font-bold">
                  <span className="w-2.5 h-2.5 rounded-xs bg-blue-500 inline-block" />
                  Optimistic
                </span>
                <span className="inline-flex items-center gap-1.5 text-emerald-400 font-bold">
                  <span className="w-2.5 h-2.5 rounded-xs bg-emerald-400 inline-block" />
                  Average
                </span>
                <span className="inline-flex items-center gap-1.5 text-rose-400 font-bold">
                  <span className="w-2.5 h-2.5 rounded-xs bg-rose-500 inline-block" />
                  Worst
                </span>
              </div>
            </div>

            <div className="grid grid-cols-11 gap-2 items-end h-44 pt-4 px-2 tabular-nums">
              {years.map((yr, idx) => {
                const optVal = scenariosResult.optimistic.projected[idx];
                const avgVal = scenariosResult.average.projected[idx];
                const wstVal = scenariosResult.worst.projected[idx];

                const optH = Math.max(6, Math.round((Math.abs(optVal) / maxProj) * 100));
                const avgH = Math.max(6, Math.round((Math.abs(avgVal) / maxProj) * 100));
                const wstH = Math.max(6, Math.round((Math.abs(wstVal) / maxProj) * 100));

                return (
                  <div
                    key={yr}
                    className="flex flex-col items-center justify-end h-full group"
                  >
                    <div className="text-[10px] font-bold text-blue-400 mb-1 opacity-85 group-hover:opacity-100">
                      {fmtCompact(optVal)}
                    </div>
                    <div className="w-full flex-1 flex items-end justify-center gap-1">
                      <div
                        className="w-2.5 sm:w-3 rounded-t bg-gradient-to-t from-blue-600 to-blue-400 transition-all duration-300"
                        style={{ height: `${optH}%` }}
                        title={`${yr} Optimistic: ${fmtNum(optVal, decimals)}`}
                      />
                      <div
                        className="w-2.5 sm:w-3 rounded-t bg-gradient-to-t from-emerald-600 to-emerald-400 transition-all duration-300"
                        style={{ height: `${avgH}%` }}
                        title={`${yr} Average: ${fmtNum(avgVal, decimals)}`}
                      />
                      <div
                        className="w-2.5 sm:w-3 rounded-t bg-gradient-to-t from-rose-600 to-rose-400 transition-all duration-300"
                        style={{ height: `${wstH}%` }}
                        title={`${yr} Worst: ${fmtNum(wstVal, decimals)}`}
                      />
                    </div>
                    <div className="text-[10px] font-bold text-ink-muted mt-1.5">
                      {yr}
                    </div>
                    <div className="text-[9px] text-ink-faint">Y{idx}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Full 1:1 Year-by-Year Projection & Discounted Cash Flow Table */}
        {(bottomView === 'both' || bottomView === 'table') && (
          <div className="overflow-x-auto p-3 space-y-3">
            {SCENARIO_KEYS.map((key) => {
              const res = scenariosResult[key];
              const theme = SCENARIO_THEME[key];
              return (
                <div
                  key={key}
                  className="bg-bg/60 border border-border rounded-xl overflow-hidden"
                >
                  <div className="px-3.5 py-2 bg-bg border-b border-border flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                    <span className={`font-extrabold ${theme.accentText}`}>
                      {SCENARIO_LABELS[key]} — {tx('Детайлна таблица по години', 'Detailed Yearly Table')}
                    </span>
                    <div className="flex items-center gap-4">
                      {mode === 'cashflow' && (
                        <span className="text-ink-faint">
                          Sum of PV:{' '}
                          <strong className="text-ink">
                            {fmtNum(res.sumPV, decimals)}
                          </strong>
                        </span>
                      )}
                      <span className="text-ink-faint">
                        INTRINSIC VALUE:{' '}
                        <strong className={`text-sm font-extrabold ${theme.accentText}`}>
                          {prefix}
                          {fmtNum(res.intrinsicValue, decimals)}
                        </strong>
                      </span>
                    </div>
                  </div>
                  <table className="w-full text-xs border-collapse tabular-nums">
                    <thead>
                      <tr className="bg-card/80 text-ink-faint border-b border-border">
                        <th className="px-3 py-1.5 text-left font-bold min-w-[160px]">
                          {tx('Ред / Година', 'Row / Year')}
                        </th>
                        {res.years.map((yr) => (
                          <th
                            key={yr}
                            className="px-2.5 py-1.5 text-right font-bold text-ink-muted"
                          >
                            {yr}
                          </th>
                        ))}
                        {mode === 'cashflow' && (
                          <th className="px-3 py-1.5 text-right font-extrabold text-indigo-400 bg-bg/70">
                            Terminal Value
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b border-border/70">
                        <td className="px-3 py-1.5 font-semibold text-ink-muted">
                          {tx('Прогнозен поток (Projected)', 'Projected Cash Flow')}
                        </td>
                        {res.projected.map((val, idx) => (
                          <td
                            key={idx}
                            className="px-2.5 py-1.5 text-right font-bold text-ink whitespace-nowrap"
                          >
                            {fmtNum(val, decimals)}
                          </td>
                        ))}
                        {mode === 'cashflow' && (
                          <td
                            className="px-3 py-1.5 text-right font-bold text-indigo-400 bg-bg/40 whitespace-nowrap"
                            title={tx(
                              'Бъдеща терминална стойност в Година 10',
                              'Future terminal value in Year 10'
                            )}
                          >
                            {fmtNum(res.terminalFuture, decimals)}
                          </td>
                        )}
                      </tr>

                      <tr className="bg-card/50">
                        <td className="px-3 py-1.5 font-semibold text-ink-faint">
                          {mode === 'cashflow'
                            ? tx('Дисконтиран поток (PV)', 'Discounted Cash Flow (PV)')
                            : tx(
                                'Дисконтирана цена (Назад от Год. 10)',
                                'Discounted Price (Back from Year 10)'
                              )}
                        </td>
                        {mode === 'cashflow' ? (
                          <>
                            <td className="px-2.5 py-1.5 text-right text-ink-faint">
                              —
                            </td>
                            {res.discounted.map((d, idx) => (
                              <td
                                key={idx}
                                className="px-2.5 py-1.5 text-right text-ink-faint whitespace-nowrap"
                              >
                                {fmtNum(d, decimals)}
                              </td>
                            ))}
                            <td
                              className="px-3 py-1.5 text-right font-extrabold text-emerald-400 bg-bg/60 whitespace-nowrap"
                              title={tx(
                                'Дисконтирана терминална стойност към днес',
                                'Discounted terminal value today'
                              )}
                            >
                              {fmtNum(res.terminalPV, decimals)}
                            </td>
                          </>
                        ) : (
                          <>
                            {res.discounted.map((d, idx) => (
                              <td
                                key={idx}
                                className={`px-2.5 py-1.5 text-right whitespace-nowrap ${
                                  idx === 0 || idx === 10
                                    ? 'font-extrabold text-indigo-400 bg-indigo-500/10'
                                    : 'text-ink-faint'
                                }`}
                              >
                                {fmtNum(d, decimals)}
                              </td>
                            ))}
                          </>
                        )}
                      </tr>
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>
        )}
      </div>
  );
};
