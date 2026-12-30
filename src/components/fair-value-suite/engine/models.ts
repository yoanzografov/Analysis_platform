import { Num, average, div, isNum, median, signal, sum, upside, v } from './num';
import { HistoryInput, HistoryResult, computeHistory } from './history';
import { RoiInput, RoiResult, computeRoi } from './roi';

export type ScenarioKey = 'optimistic' | 'average' | 'worst';
export const SCENARIO_KEYS: ScenarioKey[] = ['optimistic', 'average', 'worst'];
export const SCENARIO_LABELS: Record<ScenarioKey, string> = {
  optimistic: 'Optimistic Scenario',
  average: 'Average Scenario',
  worst: 'Worst Scenario',
};

export interface ScenarioParams {
  discountRate: Num; // B5 / B12 / B19
  growth1to5: Num; // B6 / B13 / B20
  growth5to10: Num; // B7 / B14 / B21
  terminalParam: Num; // B8 / B15 / B22 (Perpetual Growth or Multiple)
  marginOfSafety: Num; // B9 / B16 / B23
  baseMetric?: Num; // D5 / D12 / D19 when editable per-scenario (DCF, EV/EBITDA)
}

export interface ScenarioRowResult {
  years: number[]; // 11 years: startYear .. startYear+10 (cols D..N)
  projected: number[]; // Row 5/12/19 cols D..N (11 values)
  terminalBase: number; // Col O row 5/12/19 (=N5)
  terminalFuture: Num; // Col O row 6/13/20
  discounted: number[]; // Row 7/14/21 cols E..N (10 values) or cols D..N (11 values for backwards discount)
  terminalPV: Num; // Col O row 7/14/21
  sumPV: Num; // E9 / E16 / E23
  intrinsicValue: Num; // H9 / H16 / H23
  invalidRate?: boolean; // true when Discount Rate <= Perpetual Growth in DCF
}

export interface WeightedRow {
  key: ScenarioKey;
  label: string;
  weight: Num;
  intrinsicValue: Num;
  weightedValue: number;
}

export interface WeightedTableResult {
  rows: WeightedRow[];
  totalWeight: number;
  averageIntrinsicValue: number;
  buySell: 'BUY' | 'SELL';
  underOverValued: Num;
}

/**
 * Helper to project 11 years (cols D..N, indices 0..10).
 * Notice in Excel:
 * - Optimistic (row 5) and Worst (row 19): E..I (indices 1..5, 5 steps) use growth1to5; J..N (indices 6..10, 5 steps) use growth5to10.
 * - Average (row 12) in DCF, PE, EV/EBITDA, Random Multiple: E..H (indices 1..4, 4 steps) use growth1to5; I..N (indices 5..10, 6 steps) use growth5to10!
 * - Average (row 12) in FCF Multiple and Dividends: E..I (indices 1..5, 5 steps) use growth1to5; J..N (indices 6..10, 5 steps) use growth5to10.
 */
function project11Years(
  base: Num,
  g1: Num,
  g2: Num,
  splitAfterIndex: 4 | 5
): number[] {
  const arr: number[] = [v(base)];
  for (let i = 1; i <= 10; i++) {
    const rate = i <= splitAfterIndex ? v(g1) : v(g2);
    arr.push(arr[i - 1] * (1 + rate));
  }
  return arr;
}

// ============================================================================
// 1. OVERVIEW SHEET
// ============================================================================
export interface PriceBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface OverviewState {
  symbol: string; // B5
  exchange: string; // B6
  dataDate: string; // G6
  companyName: string; // B8
  return1Y?: Num;
  return3Y: Num; // C11
  return5Y: Num; // E11
  return10Y: Num; // G11
  currentPrice: Num; // B14
  change: Num; // C14
  changePct: Num; // D14
  low52: Num; // E14
  high52: Num; // F14
  marketCap: Num; // B18 (in thousands)
  shares: Num; // C18 (in thousands)
  peRatio: Num; // D18
  eps: Num; // E18
  beta: Num; // F18
  dividendYield: string; // G18
  roi1: RoiInput; // J14:J16
  roi2: RoiInput; // J24:J26
  priceHistory: PriceBar[];
}

export interface OverviewResult {
  fullSymbol: string; // B23 = IF(ISBLANK(B6),"",B6&":")&B5
  averagePrice: Num; // G14 = AVERAGEIF(F35:F5007,"<>0")
  roi1: RoiResult;
  roi2: RoiResult;
}

export function computeOverview(state: OverviewState): OverviewResult {
  const fullSymbol = state.exchange.trim()
    ? `${state.exchange.trim()}:${state.symbol.trim()}`
    : state.symbol.trim();
  const nonZeroCloses = state.priceHistory
    .map((p) => p.close)
    .filter((c) => isNum(c) && c !== 0);
  const averagePrice = average(nonZeroCloses);
  return {
    fullSymbol,
    averagePrice,
    roi1: computeRoi(state.roi1),
    roi2: computeRoi(state.roi2),
  };
}

// ============================================================================
// 2. DCF 10 YEARS SHEET
// ============================================================================
export interface Dcf10State {
  company: string; // B1
  marketPrice: Num; // E1
  dataDate: string; // L1
  sharesOutstanding: Num; // B2 (in thousands)
  cash?: Num; // Cash & Short-Term Investments (in thousands, optional, default 0)
  totalDebt?: Num; // Total Debt (in thousands, optional, default 0)
  shareChangeRate?: Num; // Annual share count change decimal (e.g. -0.02 for 2% buybacks, +0.02 for 2% dilution)
  startYear: number; // D4 (2026)
  scenarios: Record<ScenarioKey, ScenarioParams>;
  weights: Record<ScenarioKey, Num>; // E26:E28
  marketCapDcf: Num; // E34
  mcWeights: Record<ScenarioKey, Num>; // E37:E39
  billionsInput: Num; // N26
  trillionsInput: Num; // N31
  roi1: RoiInput; // R5:R7
  roi2: RoiInput; // R15:R17
  fcfHistory: HistoryInput; // T6:AD7
  revenueHistory: HistoryInput; // T16:AD17
}

export interface Dcf10Result {
  scenarios: Record<ScenarioKey, ScenarioRowResult>;
  perShareTable: WeightedTableResult;
  marketCapTable: WeightedTableResult;
  effectiveShares: number;
  netCash: number;
  billionsToThousands: number; // O26 = N26*1000000
  trillionsToThousands: number; // O31 = N31*1000000000
  roi1: RoiResult;
  roi2: RoiResult;
  fcfHistory: HistoryResult;
  revenueHistory: HistoryResult;
}

export function computeDcf10(state: Dcf10State): Dcf10Result {
  const scenarios = {} as Record<ScenarioKey, ScenarioRowResult>;
  const rawShares = v(state.sharesOutstanding);
  const shareRate = v(state.shareChangeRate ?? 0);
  const effectiveShares =
    rawShares > 0 ? Math.max(0.0001, rawShares * Math.pow(1 + shareRate, 10)) : 0;
  const netCash = v(state.cash ?? 0) - v(state.totalDebt ?? 0);

  SCENARIO_KEYS.forEach((key) => {
    const sc = state.scenarios[key];
    // Fixed: all 3 scenarios consistently use 5 years (1–5) + 5 years (6–10)
    const projected = project11Years(sc.baseMetric, sc.growth1to5, sc.growth5to10, 5);
    const years = Array.from({ length: 11 }, (_, i) => state.startYear + i);
    const terminalBase = projected[10]; // O5 = N5
    const r = v(sc.discountRate);
    const gPerp = v(sc.terminalParam);
    const invalidRate = r <= gPerp;
    const terminalFuture = invalidRate
      ? null
      : div(terminalBase * (1 + gPerp), r - gPerp);

    const discounted: number[] = [];
    for (let t = 1; t <= 10; t++) {
      discounted.push(projected[t] / Math.pow(1 + r, t));
    }
    const terminalPV =
      terminalFuture === null ? null : terminalFuture / Math.pow(1 + r, 10);
    const enterprisePV =
      terminalPV === null ? null : sum(discounted) + terminalPV;
    // Equity Value = Enterprise Value + Cash - Total Debt
    const sumPV =
      enterprisePV === null ? null : Math.max(0, enterprisePV + netCash);
    const intrinsicValue =
      sumPV === null || effectiveShares === 0
        ? null
        : (sumPV / effectiveShares) * (1 - v(sc.marginOfSafety));

    scenarios[key] = {
      years,
      projected,
      terminalBase,
      terminalFuture,
      discounted,
      terminalPV,
      sumPV,
      intrinsicValue,
      invalidRate,
    };
  });

  // Table 1: Per-Share Intrinsic Value (rows 25-30)
  const perShareRows: WeightedRow[] = SCENARIO_KEYS.map((key) => {
    const w = state.weights[key];
    const iv = scenarios[key].intrinsicValue;
    return {
      key,
      label: key === 'optimistic' ? 'Optimistic' : key === 'average' ? 'Average' : 'Worst',
      weight: w,
      intrinsicValue: iv,
      weightedValue: v(iv) * v(w),
    };
  });
  const avgIV = sum(perShareRows.map((r) => r.weightedValue));
  const perShareTable: WeightedTableResult = {
    rows: perShareRows,
    totalWeight: sum(perShareRows.map((r) => r.weight)),
    averageIntrinsicValue: avgIV,
    buySell: signal(avgIV, state.marketPrice),
    underOverValued: upside(avgIV, state.marketPrice),
  };

  // Table 2: Market Cap DCF (Fixed: each scenario applies its own Margin of Safety so per-share matches 100%)
  const mcRows: WeightedRow[] = SCENARIO_KEYS.map((key) => {
    const w = state.mcWeights[key];
    const sc = state.scenarios[key];
    const eqVal = scenarios[key].sumPV;
    const iv = eqVal === null ? null : eqVal * (1 - v(sc.marginOfSafety));
    return {
      key,
      label: key === 'optimistic' ? 'Optimistic' : key === 'average' ? 'Average' : 'Worst',
      weight: w,
      intrinsicValue: iv,
      weightedValue: v(iv) * v(w),
    };
  });
  const avgMcIV = sum(mcRows.map((r) => r.weightedValue));
  const marketCapTable: WeightedTableResult = {
    rows: mcRows,
    totalWeight: sum(mcRows.map((r) => r.weight)),
    averageIntrinsicValue: avgMcIV,
    buySell: signal(avgMcIV, state.marketCapDcf),
    underOverValued: upside(avgMcIV, state.marketCapDcf),
  };

  return {
    scenarios,
    perShareTable,
    marketCapTable,
    effectiveShares,
    netCash,
    billionsToThousands: v(state.billionsInput) * 1_000_000,
    trillionsToThousands: v(state.trillionsInput) * 1_000_000_000,
    roi1: computeRoi(state.roi1),
    roi2: computeRoi(state.roi2),
    fcfHistory: computeHistory(state.fcfHistory),
    revenueHistory: computeHistory(state.revenueHistory),
  };
}

// ============================================================================
// 3. FCF MULTIPLE & 6. DIVIDENDS SHEETS (Same structure)
// ============================================================================
export interface FcfMultipleState {
  company: string; // B1
  marketCap: Num; // E1 (in FCF Multiple) or Market Price E1 (in Dividends)
  dataDate: string; // L1
  baseValue: Num; // B2 (Free Cash Flow or Dividend per share)
  cash?: Num; // Optional Cash (in thousands, used in FCF Multiple)
  totalDebt?: Num; // Optional Total Debt (in thousands, used in FCF Multiple)
  shareChangeRate?: Num; // Optional annual share count change % (used in FCF Multiple)
  startYear: number; // D4 (2026)
  scenarios: Record<ScenarioKey, ScenarioParams>;
  weights: Record<ScenarioKey, Num>; // E26:E28
  perShareWeights: Record<ScenarioKey, Num>; // E35:E37 (FCF Multiple second table)
  sharesOutstanding: Num; // E41
  marketPrice: Num; // E42
  billionsInput: Num; // N26
  trillionsInput: Num; // N31
  roi1: RoiInput; // R5:R7
  roi2: RoiInput; // R15:R17
  fcfHistory: HistoryInput; // T6:AD7
}

export interface FcfMultipleResult {
  scenarios: Record<ScenarioKey, ScenarioRowResult>;
  primaryTable: WeightedTableResult; // rows 25-30
  perShareTable: WeightedTableResult; // rows 34-39
  effectiveShares: number;
  netCash: number;
  billionsToThousands: number;
  trillionsToThousands: number;
  roi1: RoiResult;
  roi2: RoiResult;
  fcfHistory: HistoryResult;
}

export function computeFcfMultiple(state: FcfMultipleState): FcfMultipleResult {
  const scenarios = {} as Record<ScenarioKey, ScenarioRowResult>;
  const rawShares = v(state.sharesOutstanding);
  const shareRate = v(state.shareChangeRate ?? 0);
  const effectiveShares =
    rawShares > 0 ? Math.max(0.0001, rawShares * Math.pow(1 + shareRate, 10)) : 0;
  const netCash = v(state.cash ?? 0) - v(state.totalDebt ?? 0);

  SCENARIO_KEYS.forEach((key) => {
    const sc = state.scenarios[key];
    // All 3 scenarios split 5 + 5 years
    const projected = project11Years(state.baseValue, sc.growth1to5, sc.growth5to10, 5);
    const years = Array.from({ length: 11 }, (_, i) => state.startYear + i);
    const terminalBase = projected[10];
    const mult = v(sc.terminalParam);
    const terminalFuture = terminalBase * mult;

    const r = v(sc.discountRate);
    const discounted: number[] = [];
    for (let t = 1; t <= 10; t++) {
      discounted.push(projected[t] / Math.pow(1 + r, t));
    }
    // Fixed: every scenario (including Worst) discounts its terminal value with its own Discount Rate
    const terminalPV = terminalFuture / Math.pow(1 + r, 10);
    const sumPV = Math.max(0, sum(discounted) + terminalPV + netCash);
    const intrinsicValue = sumPV * (1 - v(sc.marginOfSafety));

    scenarios[key] = {
      years,
      projected,
      terminalBase,
      terminalFuture,
      discounted,
      terminalPV,
      sumPV,
      intrinsicValue,
    };
  });

  // Table 1 (rows 25-30)
  const primaryRows: WeightedRow[] = SCENARIO_KEYS.map((key) => {
    const w = state.weights[key];
    const iv = scenarios[key].intrinsicValue;
    return {
      key,
      label: key === 'optimistic' ? 'Optimistic' : key === 'average' ? 'Average' : 'Worst',
      weight: w,
      intrinsicValue: iv,
      weightedValue: v(iv) * v(w),
    };
  });
  const avgPrimary = sum(primaryRows.map((r) => r.weightedValue));
  const primaryTable: WeightedTableResult = {
    rows: primaryRows,
    totalWeight: sum(primaryRows.map((r) => r.weight)),
    averageIntrinsicValue: avgPrimary,
    buySell: signal(avgPrimary, state.marketCap),
    underOverValued: upside(avgPrimary, state.marketCap),
  };

  // Table 2: Per-share table in FCF Multiple (uses effectiveShares with buybacks/dilution)
  const perShareRows: WeightedRow[] = SCENARIO_KEYS.map((key) => {
    const w = state.perShareWeights[key];
    const iv =
      effectiveShares === 0 ? null : v(scenarios[key].intrinsicValue) / effectiveShares;
    return {
      key,
      label: key === 'optimistic' ? 'Optimistic' : key === 'average' ? 'Average' : 'Worst',
      weight: w,
      intrinsicValue: iv,
      weightedValue: v(iv) * v(w),
    };
  });
  const avgPerShare = sum(perShareRows.map((r) => r.weightedValue));
  const perShareTable: WeightedTableResult = {
    rows: perShareRows,
    totalWeight: sum(perShareRows.map((r) => r.weight)),
    averageIntrinsicValue: avgPerShare,
    buySell: signal(avgPerShare, state.marketPrice),
    underOverValued: upside(avgPerShare, state.marketPrice),
  };

  return {
    scenarios,
    primaryTable,
    perShareTable,
    effectiveShares,
    netCash,
    billionsToThousands: v(state.billionsInput) * 1_000_000,
    trillionsToThousands: v(state.trillionsInput) * 1_000_000_000,
    roi1: computeRoi(state.roi1),
    roi2: computeRoi(state.roi2),
    fcfHistory: computeHistory(state.fcfHistory),
  };
}

// ============================================================================
// 4. EV/EBITDA SHEET
// ============================================================================
export interface EvEbitdaState {
  company: string; // B1
  marketPrice: Num; // E1 ("Marcet Price")
  dataDate: string; // L1
  sharesOutstanding: Num; // B2 (in thousands)
  cash?: Num; // Cash & Short-Term Investments (in thousands)
  totalDebt?: Num; // Total Debt (in thousands)
  shareChangeRate?: Num; // Annual share count change %
  startYear: number; // D4 (2026)
  scenarios: Record<ScenarioKey, ScenarioParams>;
  weights: Record<ScenarioKey, Num>; // E26:E28
  marketCapDcf: Num; // E34
  roi1: RoiInput; // R5:R7
  roi2: RoiInput; // R15:R17
  ebitdaHistory: HistoryInput; // T6:AD7
}

export interface EvEbitdaResult {
  scenarios: Record<ScenarioKey, ScenarioRowResult>;
  perShareTable: WeightedTableResult;
  marketCapTable: WeightedTableResult;
  effectiveShares: number;
  netCash: number;
  roi1: RoiResult;
  roi2: RoiResult;
  ebitdaHistory: HistoryResult;
}

export function computeEvEbitda(state: EvEbitdaState): EvEbitdaResult {
  const scenarios = {} as Record<ScenarioKey, ScenarioRowResult>;
  const rawShares = v(state.sharesOutstanding);
  const shareRate = v(state.shareChangeRate ?? 0);
  const effectiveShares =
    rawShares > 0 ? Math.max(0.0001, rawShares * Math.pow(1 + shareRate, 10)) : 0;
  const netCash = v(state.cash ?? 0) - v(state.totalDebt ?? 0);

  SCENARIO_KEYS.forEach((key) => {
    const sc = state.scenarios[key];
    // Fixed: all 3 scenarios consistently use 5 + 5 years
    const projected = project11Years(sc.baseMetric, sc.growth1to5, sc.growth5to10, 5);
    const years = Array.from({ length: 11 }, (_, i) => state.startYear + i);
    const terminalBase = projected[10];
    const mult = v(sc.terminalParam);
    const terminalFuture = terminalBase * mult; // Enterprise Value at Year 10

    const r = v(sc.discountRate);
    const discounted: number[] = [];
    for (let t = 1; t <= 10; t++) {
      discounted.push(projected[t] / Math.pow(1 + r, t));
    }
    const terminalPV = terminalFuture / Math.pow(1 + r, 10);
    // Equity Value = Discounted Enterprise Value + Cash - Total Debt
    const sumPV = Math.max(0, terminalPV + netCash);
    // Fixed: each scenario uses its OWN Margin of Safety!
    const mos = v(sc.marginOfSafety);
    const intrinsicValue =
      effectiveShares === 0 ? null : (sumPV / effectiveShares) * (1 - mos);

    scenarios[key] = {
      years,
      projected,
      terminalBase,
      terminalFuture,
      discounted,
      terminalPV,
      sumPV,
      intrinsicValue,
    };
  });

  // Per-share table (rows 25-30)
  const perShareRows: WeightedRow[] = SCENARIO_KEYS.map((key) => {
    const w = state.weights[key];
    const iv = scenarios[key].intrinsicValue;
    return {
      key,
      label: key === 'optimistic' ? 'Optimistic' : key === 'average' ? 'Average' : 'Worst',
      weight: w,
      intrinsicValue: iv,
      weightedValue: v(iv) * v(w),
    };
  });
  const avgIV = sum(perShareRows.map((r) => r.weightedValue));
  const perShareTable: WeightedTableResult = {
    rows: perShareRows,
    totalWeight: sum(perShareRows.map((r) => r.weight)),
    averageIntrinsicValue: avgIV,
    buySell: signal(avgIV, state.marketPrice),
    underOverValued: upside(avgIV, state.marketPrice),
  };

  // Market Cap EV/EBITDA table (Fixed: applies each scenario's own MoS & compares against state.marketCapDcf!)
  const mcRows: WeightedRow[] = SCENARIO_KEYS.map((key) => {
    const w = state.weights[key];
    const sc = state.scenarios[key];
    const eqVal = scenarios[key].sumPV;
    const iv = eqVal === null ? null : eqVal * (1 - v(sc.marginOfSafety));
    return {
      key,
      label: key === 'optimistic' ? 'Optimistic' : key === 'average' ? 'Average' : 'Worst',
      weight: w,
      intrinsicValue: iv,
      weightedValue: v(iv) * v(w),
    };
  });
  const avgMcIV = sum(mcRows.map((r) => r.weightedValue));
  const marketCapTable: WeightedTableResult = {
    rows: mcRows,
    totalWeight: sum(mcRows.map((r) => r.weight)),
    averageIntrinsicValue: avgMcIV,
    // Fixed: compares avgMcIV against state.marketCapDcf instead of empty cell 0!
    buySell: signal(avgMcIV, state.marketCapDcf),
    underOverValued: upside(avgMcIV, state.marketCapDcf),
  };

  return {
    scenarios,
    perShareTable,
    marketCapTable,
    effectiveShares,
    netCash,
    roi1: computeRoi(state.roi1),
    roi2: computeRoi(state.roi2),
    ebitdaHistory: computeHistory(state.ebitdaHistory),
  };
}

// ============================================================================
// 5. P/E & 9. RANDOM MULTIPLE SHEETS (Backwards-discounted exit multiple)
// ============================================================================
export interface PeSheetState {
  company: string; // B1
  marketPrice: Num; // E1 (Market Price in PE, Market Cap in Random Multiple)
  dataDate: string; // L1
  baseValue: Num; // B2 (EPS TTM in PE, Revenue in Random Multiple)
  startYear: number; // D4 (2026)
  scenarios: Record<ScenarioKey, ScenarioParams>;
  weights: Record<ScenarioKey, Num>; // E26:E28
  roi1: RoiInput; // Q5:Q7
  roi2: RoiInput; // Q15:Q17
  peHistory: HistoryInput; // S6:AC7 (used in PE sheet)
  verticalHistory: { year: number; value: Num }[]; // U5:U15 (11 rows, used in Random Multiple)
}

export interface VerticalHistoryRow {
  label: string;
  year: number;
  value: Num;
  yoyLabel: string;
  yoy: Num;
}

export interface PeSheetResult {
  scenarios: Record<ScenarioKey, ScenarioRowResult>;
  summaryTable: WeightedTableResult;
  roi1: RoiResult;
  roi2: RoiResult;
  peHistory: HistoryResult;
  verticalRows: VerticalHistoryRow[];
  verticalAverage: Num;
  verticalAverageGrowth: Num;
}

export function computePeSheet(
  state: PeSheetState,
  applyWorstMos: boolean
): PeSheetResult {
  const scenarios = {} as Record<ScenarioKey, ScenarioRowResult>;

  SCENARIO_KEYS.forEach((key) => {
    const sc = state.scenarios[key];
    // Fixed: all 3 scenarios consistently use 5 + 5 years
    const projected = project11Years(state.baseValue, sc.growth1to5, sc.growth5to10, 5);
    const years = Array.from({ length: 11 }, (_, i) => state.startYear + i);
    const mult = v(sc.terminalParam);
    const r = v(sc.discountRate);

    // Row 7/14/21: N7 = N5 * B8, and backwards D7..M7: col[k] = col[k+1] / (1 + r)
    const discounted = new Array<number>(11).fill(0);
    discounted[10] = projected[10] * mult;
    for (let i = 9; i >= 0; i--) {
      discounted[i] = discounted[i + 1] / (1 + r);
    }

    const d7 = discounted[0];
    // Fixed: all scenarios (including Worst in P/E) apply their own Margin of Safety!
    const intrinsicValue =
      key === 'worst' && !applyWorstMos
        ? d7 * (1 - v(sc.marginOfSafety))
        : d7 * (1 - v(sc.marginOfSafety));

    scenarios[key] = {
      years,
      projected,
      terminalBase: projected[10],
      terminalFuture: discounted[10],
      discounted,
      terminalPV: d7,
      sumPV: d7,
      intrinsicValue,
    };
  });

  const rows: WeightedRow[] = SCENARIO_KEYS.map((key) => {
    const w = state.weights[key];
    const iv = scenarios[key].intrinsicValue;
    return {
      key,
      label: key === 'optimistic' ? 'Optimistic' : key === 'average' ? 'Average' : 'Worst',
      weight: w,
      intrinsicValue: iv,
      weightedValue: v(iv) * v(w),
    };
  });
  const avgIV = sum(rows.map((r) => r.weightedValue));
  const summaryTable: WeightedTableResult = {
    rows,
    totalWeight: sum(rows.map((r) => r.weight)),
    averageIntrinsicValue: avgIV,
    buySell: signal(avgIV, state.marketPrice), // K26 = if(H26>E1,"BUY","SELL")
    underOverValued: upside(avgIV, state.marketPrice), // H30 = H26/E1-1
  };

  // Vertical history (Random Multiple right-hand table, U5:U15)
  const verticalRows: VerticalHistoryRow[] = state.verticalHistory.map((item, idx) => {
    const next = state.verticalHistory[idx + 1];
    let yoy: Num = null;
    if (idx < 10 && next && isNum(item.value) && isNum(next.value) && next.value !== 0) {
      yoy = (item.value - next.value) / Math.abs(next.value); // (U5-U6)/ABS(U6)
    }
    const yearNum = 10 - idx;
    return {
      label: idx <= 10 ? (yearNum >= 0 ? `Year ${yearNum}` : '') : '',
      year: item.year,
      value: item.value,
      yoyLabel: idx < 10 ? `Y${9 - idx} to Y${10 - idx}` : '',
      yoy,
    };
  });

  return {
    scenarios,
    summaryTable,
    roi1: computeRoi(state.roi1),
    roi2: computeRoi(state.roi2),
    peHistory: computeHistory(state.peHistory),
    verticalRows,
    verticalAverage: average(state.verticalHistory.slice(0, 11).map((x) => x.value)),
    verticalAverageGrowth: average(verticalRows.slice(0, 10).map((x) => x.yoy)),
  };
}

// ============================================================================
// 7. PETER LYNCH FAIR VALUE SHEET
// ============================================================================
export interface PeterLynchState {
  ticker: string; // C6
  dataDate: string; // I6
  years5: number[]; // C9:H9 (6 years: 2020..2025)
  netIncome5: Num[]; // C10:H10 (6 values)
  growthRateInput: Num; // C14 (in percent, e.g. 16.04)
  epsTtm: Num; // D14
  peg: Num; // E14
  stockPrice: Num; // G14
  netIncome10: HistoryInput; // K6:U7 + V7 average override if needed
}

export interface PeterLynchResult {
  avg5YNetIncome: Num; // I10 = AVERAGE(D10:H10) (last 5 of the 6 columns!)
  yoy5: Num[]; // D11:H11 (5 YoY values)
  avg5YGrowth: Num; // I11 = AVERAGE(C11:H11)
  fairPrice: number; // F14 = C14 * D14 * E14
  difference: Num; // H14 = F14 / G14 - 1
  buySell: 'BUY' | 'SELL'; // I13 = if(F14>G14,"BUY","SELL")
  netIncome10: HistoryResult;
}

export function computePeterLynch(state: PeterLynchState): PeterLynchResult {
  // I10 = AVERAGE(D10:H10) -> indices 1..5
  const avg5YNetIncome = average(state.netIncome5.slice(1, 6));
  const yoy5: Num[] = [];
  for (let i = 1; i < 6; i++) {
    const prev = state.netIncome5[i - 1];
    const cur = state.netIncome5[i];
    if (!isNum(prev) || prev === 0 || !isNum(cur)) {
      yoy5.push(null);
    } else {
      yoy5.push((cur - prev) / Math.abs(prev));
    }
  }
  const avg5YGrowth = average(yoy5);
  const fairPrice = v(state.growthRateInput) * v(state.epsTtm) * v(state.peg);
  const difference = upside(fairPrice, state.stockPrice);
  const buySell = signal(fairPrice, state.stockPrice);

  return {
    avg5YNetIncome,
    yoy5,
    avg5YGrowth,
    fairPrice,
    difference,
    buySell,
    netIncome10: computeHistory(state.netIncome10),
  };
}

// ============================================================================
// 8. MULTIPLE MODELS (WALL STREET COMPARABLE COMPANY VALUATION MULTIPLES)
// ============================================================================
export interface PeerCompany {
  ticker: string;
  company: string;
  stockPrice: Num; // Share Price ($)
  sharesOutstanding?: Num; // Shares Outstanding (K)
  netDebt?: Num; // Net Debt = Total Debt - Cash (K)
  revenue?: Num; // Revenue TTM (K)
  ebitda?: Num; // EBITDA TTM (K)
  netIncome?: Num; // Net Income TTM (K)
  eps: Num; // EPS TTM ($) fallback
}

export interface MultipleModelsState {
  peers: PeerCompany[]; // Competitor group (excluded from target; rows 10..14 in Excel)
  targetTicker: string;
  targetCompany: string;
  targetCurrentPrice: Num;
  targetShares?: Num; // K
  targetNetDebt?: Num; // K
  targetRevenue?: Num; // K
  targetEbitda?: Num; // K
  targetNetIncome?: Num; // K
  targetEps: Num;
  statBasis?: 'median' | 'average'; // Default: 'median' (Wall Street standard)
  enabledMultiples?: {
    evRevenue: boolean;
    evEbitda: boolean;
    pe: boolean;
  };
}

export interface CompsRowComputed {
  equityValue: Num; // Price * Shares (K)
  enterpriseValue: Num; // Equity Value + Net Debt (K)
  evRevenue: Num; // EV / Revenue (null = NM)
  evEbitda: Num; // EV / EBITDA (null = NM)
  pe: Num; // Equity / Net Income (or Price / EPS fallback; null = NM)
}

export interface CompsStatsSummary {
  high: Num;
  p75: Num;
  average: Num;
  median: Num;
  p25: Num;
  low: Num;
  count: number;
}

export interface ImpliedBridgeResult {
  appliedMultiple: Num; // Median or Average peer multiple
  impliedEV: Num;
  netDebt: Num;
  impliedMarketValue: Num;
  sharesOutstanding: Num;
  impliedPrice: Num;
  priceP25: Num;
  priceP75: Num;
  upsidePct: Num;
  buySell: 'BUY' | 'SELL';
}

export interface MultipleModelsResult {
  targetComputed: CompsRowComputed;
  peerRows: CompsRowComputed[];
  stats: {
    evRevenue: CompsStatsSummary;
    evEbitda: CompsStatsSummary;
    pe: CompsStatsSummary;
  };
  implied: {
    evRevenue: ImpliedBridgeResult;
    evEbitda: ImpliedBridgeResult;
    pe: ImpliedBridgeResult;
  };
  // Backwards-compatible summary fields (fed into Stock Valuation & Sidebar)
  peerMultiples: Num[]; // P/E array
  averagePe: Num;
  medianPe: Num;
  impliedStockPrice: number; // Combined Fair Price of active multiples
  rangeLow: Num; // Combined 25th percentile fair price
  rangeHigh: Num; // Combined 75th percentile fair price
  upsidePct: Num;
  buySell: 'BUY' | 'SELL';
}

function quartileInc(sorted: number[], q: 0.25 | 0.75): Num {
  if (sorted.length === 0) return null;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  const next = sorted[base + 1];
  return next !== undefined ? sorted[base] + rest * (next - sorted[base]) : sorted[base];
}

function computeStatsSummary(vals: Num[]): CompsStatsSummary {
  const valid = vals
    .filter((x): x is number => isNum(x) && x > 0)
    .sort((a, b) => a - b);
  if (valid.length === 0) {
    return {
      high: null,
      p75: null,
      average: null,
      median: null,
      p25: null,
      low: null,
      count: 0,
    };
  }
  return {
    high: valid[valid.length - 1],
    p75: quartileInc(valid, 0.75),
    average: average(valid),
    median: median(valid),
    p25: quartileInc(valid, 0.25),
    low: valid[0],
    count: valid.length,
  };
}

function computeCompanyCompsRow(c: {
  stockPrice: Num;
  sharesOutstanding?: Num;
  netDebt?: Num;
  revenue?: Num;
  ebitda?: Num;
  netIncome?: Num;
  eps?: Num;
}): CompsRowComputed {
  const price = isNum(c.stockPrice) && c.stockPrice > 0 ? c.stockPrice : null;
  const shares =
    isNum(c.sharesOutstanding) && c.sharesOutstanding > 0
      ? c.sharesOutstanding
      : null;
  const equityValue = price !== null && shares !== null ? price * shares : null;
  const enterpriseValue =
    equityValue !== null ? equityValue + v(c.netDebt ?? 0) : null;

  const evRevenue =
    enterpriseValue !== null && isNum(c.revenue) && c.revenue > 0
      ? enterpriseValue / c.revenue
      : null;
  const evEbitda =
    enterpriseValue !== null && isNum(c.ebitda) && c.ebitda > 0
      ? enterpriseValue / c.ebitda
      : null;

  let pe: Num = null;
  if (equityValue !== null && isNum(c.netIncome) && c.netIncome > 0) {
    pe = equityValue / c.netIncome;
  } else if (price !== null && isNum(c.eps) && c.eps > 0) {
    pe = price / c.eps;
  }

  return {
    equityValue,
    enterpriseValue,
    evRevenue: evRevenue !== null && evRevenue > 0 ? evRevenue : null,
    evEbitda: evEbitda !== null && evEbitda > 0 ? evEbitda : null,
    pe: pe !== null && pe > 0 ? pe : null,
  };
}

export function computeMultipleModels(
  state: MultipleModelsState
): MultipleModelsResult {
  const basis = state.statBasis ?? 'median';
  const enabled = state.enabledMultiples ?? {
    evRevenue: true,
    evEbitda: true,
    pe: true,
  };

  const targetComputed = computeCompanyCompsRow({
    stockPrice: state.targetCurrentPrice,
    sharesOutstanding: state.targetShares,
    netDebt: state.targetNetDebt,
    revenue: state.targetRevenue,
    ebitda: state.targetEbitda,
    netIncome: state.targetNetIncome,
    eps: state.targetEps,
  });

  const peerRows = state.peers.map((p) => computeCompanyCompsRow(p));

  const stats = {
    evRevenue: computeStatsSummary(peerRows.map((r) => r.evRevenue)),
    evEbitda: computeStatsSummary(peerRows.map((r) => r.evEbitda)),
    pe: computeStatsSummary(peerRows.map((r) => r.pe)),
  };

  const tShares =
    isNum(state.targetShares) && state.targetShares > 0 ? state.targetShares : null;
  const tNetDebt = v(state.targetNetDebt ?? 0);
  const tRev =
    isNum(state.targetRevenue) && state.targetRevenue > 0
      ? state.targetRevenue
      : null;
  const tEbitda =
    isNum(state.targetEbitda) && state.targetEbitda > 0 ? state.targetEbitda : null;
  const tNetInc =
    isNum(state.targetNetIncome) && state.targetNetIncome > 0
      ? state.targetNetIncome
      : null;
  const tEps = isNum(state.targetEps) && state.targetEps > 0 ? state.targetEps : null;

  const buildEvBridge = (
    stat: CompsStatsSummary,
    targetMetric: Num
  ): ImpliedBridgeResult => {
    const mult = basis === 'average' ? stat.average : stat.median;
    const calcPrice = (m: Num): Num => {
      if (!isNum(m) || !isNum(targetMetric) || !isNum(tShares)) return null;
      const eq = m * targetMetric - tNetDebt;
      return Math.max(0, eq / tShares);
    };
    const impliedEV =
      isNum(mult) && isNum(targetMetric) ? mult * targetMetric : null;
    const impliedMarketValue =
      impliedEV !== null ? Math.max(0, impliedEV - tNetDebt) : null;
    const impliedPrice =
      impliedMarketValue !== null && isNum(tShares)
        ? impliedMarketValue / tShares
        : null;
    return {
      appliedMultiple: mult,
      impliedEV,
      netDebt: tNetDebt,
      impliedMarketValue,
      sharesOutstanding: tShares,
      impliedPrice,
      priceP25: calcPrice(stat.p25),
      priceP75: calcPrice(stat.p75),
      upsidePct: upside(impliedPrice, state.targetCurrentPrice),
      buySell: signal(impliedPrice, state.targetCurrentPrice),
    };
  };

  const buildPeBridge = (stat: CompsStatsSummary): ImpliedBridgeResult => {
    const mult = basis === 'average' ? stat.average : stat.median;
    const calcPrice = (m: Num): Num => {
      if (!isNum(m)) return null;
      if (isNum(tNetInc) && isNum(tShares)) return (m * tNetInc) / tShares;
      if (isNum(tEps)) return m * tEps;
      return null;
    };
    const impliedMarketValue =
      isNum(mult) && isNum(tNetInc)
        ? mult * tNetInc
        : isNum(mult) && isNum(tEps) && isNum(tShares)
        ? mult * tEps * tShares
        : null;
    const impliedEV =
      impliedMarketValue !== null ? impliedMarketValue + tNetDebt : null;
    const impliedPrice = calcPrice(mult);
    return {
      appliedMultiple: mult,
      impliedEV,
      netDebt: tNetDebt,
      impliedMarketValue,
      sharesOutstanding: tShares,
      impliedPrice,
      priceP25: calcPrice(stat.p25),
      priceP75: calcPrice(stat.p75),
      upsidePct: upside(impliedPrice, state.targetCurrentPrice),
      buySell: signal(impliedPrice, state.targetCurrentPrice),
    };
  };

  const implied = {
    evRevenue: buildEvBridge(stats.evRevenue, tRev),
    evEbitda: buildEvBridge(stats.evEbitda, tEbitda),
    pe: buildPeBridge(stats.pe),
  };

  const activePrices: number[] = [];
  const activeP25: number[] = [];
  const activeP75: number[] = [];
  if (enabled.evRevenue && isNum(implied.evRevenue.impliedPrice) && implied.evRevenue.impliedPrice > 0) {
    activePrices.push(implied.evRevenue.impliedPrice);
    if (isNum(implied.evRevenue.priceP25)) activeP25.push(implied.evRevenue.priceP25);
    if (isNum(implied.evRevenue.priceP75)) activeP75.push(implied.evRevenue.priceP75);
  }
  if (enabled.evEbitda && isNum(implied.evEbitda.impliedPrice) && implied.evEbitda.impliedPrice > 0) {
    activePrices.push(implied.evEbitda.impliedPrice);
    if (isNum(implied.evEbitda.priceP25)) activeP25.push(implied.evEbitda.priceP25);
    if (isNum(implied.evEbitda.priceP75)) activeP75.push(implied.evEbitda.priceP75);
  }
  if (enabled.pe && isNum(implied.pe.impliedPrice) && implied.pe.impliedPrice > 0) {
    activePrices.push(implied.pe.impliedPrice);
    if (isNum(implied.pe.priceP25)) activeP25.push(implied.pe.priceP25);
    if (isNum(implied.pe.priceP75)) activeP75.push(implied.pe.priceP75);
  }

  const impliedStockPrice = activePrices.length > 0 ? v(average(activePrices)) : 0;
  const rangeLow = activeP25.length > 0 ? average(activeP25) : null;
  const rangeHigh = activeP75.length > 0 ? average(activeP75) : null;

  return {
    targetComputed,
    peerRows,
    stats,
    implied,
    peerMultiples: peerRows.map((r) => r.pe),
    averagePe: stats.pe.average,
    medianPe: stats.pe.median,
    impliedStockPrice,
    rangeLow,
    rangeHigh,
    upsidePct: upside(impliedStockPrice, state.targetCurrentPrice),
    buySell: signal(impliedStockPrice, state.targetCurrentPrice),
  };
}

// ============================================================================
// 10. STOCK VALUATION (SUMMARY & FINANCIAL RATIOS) SHEET
// ============================================================================
export interface StockValuationState {
  company: string; // B1
  ticker: string; // B2
  dataDate: string; // F1
  industry: string; // B3
  sector: string; // B4
  currentPrice: Num; // B7
  low52: Num; // B8
  high52: Num; // C8
  marketCap: Num; // B9
  peRatio: Num; // B10
  peComment: string; // C10 ("Високо")
  priceToFcf: Num; // B11
  dividendYield: string; // B12
  dividendPayoutRatio: string; // B13
  cashDividendPayoutRatio: string; // B14
  dividendGrowth5to10: string; // B15
  roi5YAnnualized: Num; // B16 (=Overview!J19)
  roi10YAnnualized: Num; // B17 (=Overview!J29)
  sharesOutstanding: Num; // B18
  revenue: Num; // B19
  revenueAvgIncrease3to5: Num; // B20
  grossProfitMargin: Num; // B21
  rdRatio: Num; // B22
  sgaRatio: Num; // B23
  eps: Num; // B24
  epsGrowth5to10: Num; // B25
  netIncome: Num; // B26
  netProfitMargin: Num; // B27
  roe: Num; // B28
  roa: Num; // B29
  roic: Num; // B30
  currentRatio: Num; // B31
  longTermDebt: Num; // B32
  avgDebtIncrease10Y: Num; // B33
  longTermDebtToEquity: Num; // B34
  debtToEquity: Num; // B35
  cashFlowFromOperations: Num; // B36
  cffoIncrease5to10: Num; // B37
  freeCashFlow: Num; // B38
  fcfIncrease5to10: Num; // B39
  cashFlowCoverageRatio: Num; // B45
  operatingCashFlowRatio: Num; // B46
  cashRoa: Num; // B47
  // Model weights (D48:D53) & manual override for Multiple (B53)
  useLinkedModels: boolean;
  manualModels: {
    dcf: Num; // B48
    fcfMultiple: Num; // B49
    evEbitda: Num; // B50
    pe: Num; // B51
    peterLynch?: Num;
    dividend: Num; // B52
    multiple: Num; // B53 (Peers P/E)
  };
  modelWeights: {
    dcf: Num; // D48 (0.3)
    fcfMultiple: Num; // D49 (0.3)
    evEbitda: Num; // D50 (0.2)
    pe: Num; // D51 (0.2)
    peterLynch?: Num;
    dividend: Num; // D52 (0)
    multiple: Num; // D53 (0)
  };
  roi1: RoiInput; // F6:F8
  roi2: RoiInput; // F16:F18
  roi3: RoiInput; // F491:F493
  roi4: RoiInput; // F499:F501
}

export interface StockValuationResult {
  cashFlowMargin: Num; // B40 = B36/B19
  freeCashFlowMargin: Num; // B41 = B38/B19
  freeCashFlowYield: Num; // B42 = 1*(B38/B9)
  earningsYield: Num; // B43 = B24/B7
  fcfToNetIncome: Num; // B44 = B38/B26
  modelValues: {
    dcf: Num;
    fcfMultiple: Num;
    evEbitda: Num;
    pe: Num;
    peterLynch: Num;
    dividend: Num;
    multiple: Num;
  };
  weightedProducts: {
    dcf: number; // B55 = B48*D48
    fcfMultiple: number; // B56 = B49*D49
    evEbitda: number; // B57 = B50*D50
    pe: number; // B58 = B51*D51
    peterLynch: number;
    dividend: number;
    multiple: number; // B59 = B53*D53
  };
  totalWeight: number; // D54 = sum(D48:D53)
  averageFairValue: number; // B54 = SUM(B55:C59) / B60 = SUM(B55:B59)
  underOverValued: Num; // B5 = B54/B7-1
  buySell: 'BUY' | 'SELL';
  roi1: RoiResult;
  roi2: RoiResult;
  roi3: RoiResult;
  roi4: RoiResult;
}

export function computeStockValuation(
  state: StockValuationState,
  linked?: {
    dcf?: Num;
    fcfMultiple?: Num;
    evEbitda?: Num;
    pe?: Num;
    peterLynch?: Num;
    dividend?: Num;
    peersMultiple?: Num;
  }
): StockValuationResult {
  const cashFlowMargin = div(state.cashFlowFromOperations, state.revenue);
  const freeCashFlowMargin = div(state.freeCashFlow, state.revenue);
  const freeCashFlowYield = div(state.freeCashFlow, state.marketCap);
  const earningsYield = div(state.eps, state.currentPrice);
  const fcfToNetIncome = div(state.freeCashFlow, state.netIncome);

  const modelValues = {
    dcf: state.useLinkedModels && linked?.dcf !== undefined ? linked.dcf : state.manualModels.dcf,
    fcfMultiple:
      state.useLinkedModels && linked?.fcfMultiple !== undefined
        ? linked.fcfMultiple
        : state.manualModels.fcfMultiple,
    evEbitda:
      state.useLinkedModels && linked?.evEbitda !== undefined
        ? linked.evEbitda
        : state.manualModels.evEbitda,
    pe: state.useLinkedModels && linked?.pe !== undefined ? linked.pe : state.manualModels.pe,
    peterLynch:
      state.useLinkedModels && linked?.peterLynch !== undefined
        ? linked.peterLynch
        : (state.manualModels.peterLynch ?? 0),
    dividend:
      state.useLinkedModels && linked?.dividend !== undefined
        ? linked.dividend
        : state.manualModels.dividend,
    multiple:
      state.useLinkedModels && linked?.peersMultiple !== undefined
        ? linked.peersMultiple
        : state.manualModels.multiple,
  };

  const weightedProducts = {
    dcf: v(modelValues.dcf) * v(state.modelWeights.dcf),
    fcfMultiple: v(modelValues.fcfMultiple) * v(state.modelWeights.fcfMultiple),
    evEbitda: v(modelValues.evEbitda) * v(state.modelWeights.evEbitda),
    pe: v(modelValues.pe) * v(state.modelWeights.pe),
    peterLynch: v(modelValues.peterLynch) * v(state.modelWeights.peterLynch ?? 0),
    dividend: v(modelValues.dividend) * v(state.modelWeights.dividend),
    multiple: v(modelValues.multiple) * v(state.modelWeights.multiple),
  };

  const averageFairValue =
    weightedProducts.dcf +
    weightedProducts.fcfMultiple +
    weightedProducts.evEbitda +
    weightedProducts.pe +
    weightedProducts.peterLynch +
    weightedProducts.dividend +
    weightedProducts.multiple;

  const totalWeight =
    v(state.modelWeights.dcf) +
    v(state.modelWeights.fcfMultiple) +
    v(state.modelWeights.evEbitda) +
    v(state.modelWeights.pe) +
    v(state.modelWeights.peterLynch ?? 0) +
    v(state.modelWeights.dividend) +
    v(state.modelWeights.multiple);

  const underOverValued = upside(averageFairValue, state.currentPrice);

  return {
    cashFlowMargin,
    freeCashFlowMargin,
    freeCashFlowYield,
    earningsYield,
    fcfToNetIncome,
    modelValues,
    weightedProducts,
    totalWeight,
    averageFairValue,
    underOverValued,
    buySell: signal(averageFairValue, state.currentPrice),
    roi1: computeRoi(state.roi1),
    roi2: computeRoi(state.roi2),
    roi3: computeRoi(state.roi3),
    roi4: computeRoi(state.roi4),
  };
}
