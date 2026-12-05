// Pure mathematical engine for Bulgaria / Eurozone (EUR) Inflation & Purchasing Power Calculator
// Uses strictly real monthly HICP (Eurostat) and SXR8.DE (Yahoo Finance) historical series.

export interface CpiDataset {
  lastUpdated: string;
  baseUnit: string;
  dataset?: string;
  source?: string;
  firstAvailableMonth?: string;
  lastAvailableMonth?: string;
  data: Record<string, number>;
}

export interface Sxr8Dataset {
  ticker: string;
  name?: string;
  currency: string;
  firstAvailableMonth: string;
  lastAvailableMonth?: string;
  lastPrice?: number;
  lastUpdated?: string;
  data: Record<string, number>;
}

export interface MonthlyComparisonPoint {
  month: string; // YYYY-MM
  monthsPassed: number;
  cpi: number;
  cashNominal: number;
  cashReal: number;
  cashLossPct: number; // (1 - CPI_start / CPI_month) * 100
  bondNominal: number;
  bondReal: number;
  sxr8Price: number | null;
  sxr8Nominal: number | null;
  sxr8Real: number | null;
}

export interface AssetSummaryRow {
  id: 'cash' | 'bonds' | 'sxr8';
  label: string;
  available: boolean;
  nominalAmount: number | null;
  realPurchasingPower: number | null;
  realChangePct: number | null;
  nominalCagrPct: number | null;
  realCagrPct: number | null;
  spreadVsInflationPct: number | null;
}

export interface InflationComparisonResult {
  amount: number;
  startDate: string;
  endDate: string;
  monthsDiff: number;
  cpiStart: number;
  cpiEnd: number;
  cumulativeInflation: number;
  annualizedInflation: number;
  realPurchasingPower: number;
  lostAmount: number;
  lostPercentage: number;
  remainingPercentage: number;
  equivalentNeededToday: number;
  taxRate: number;
  requiredGrossReturn: number | null;
  bondYield: number;
  sxr8Available: boolean;
  sxr8StartPrice: number | null;
  sxr8EndPrice: number | null;
  nominalCagrSXR8: number | null;
  realCagrSXR8: number | null;
  monthlySeries: MonthlyComparisonPoint[];
  comparisonRows: AssetSummaryRow[];
}

export const SXR8_MIN_MONTH = '2010-06';

export function parseYm(ym: string): { year: number; month: number } {
  const [y, m] = ym.split('-').map(Number);
  return { year: y, month: m };
}

export function formatYm(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function diffMonths(startYm: string, endYm: string): number {
  const s = parseYm(startYm);
  const e = parseYm(endYm);
  return (e.year - s.year) * 12 + (e.month - s.month);
}

export function subtractMonths(ym: string, monthsBack: number): string {
  const { year, month } = parseYm(ym);
  const total = year * 12 + (month - 1) - monthsBack;
  const targetYear = Math.floor(total / 12);
  const targetMonth = (total % 12) + 1;
  return formatYm(targetYear, targetMonth);
}

export function addMonths(ym: string, monthsForward: number): string {
  return subtractMonths(ym, -monthsForward);
}

export function calculateInflationComparison(params: {
  amount: number;
  startDate: string;
  endDate: string;
  bondYield: number;
  taxRate: number;
  cpiMap: Record<string, number>;
  sxr8Map: Record<string, number>;
}): InflationComparisonResult | null {
  const { amount, startDate, endDate, bondYield, taxRate, cpiMap, sxr8Map } = params;

  if (!Number.isFinite(amount) || amount <= 0) return null;
  const monthsDiff = diffMonths(startDate, endDate);
  if (monthsDiff <= 0) return null;

  const cpiStart = cpiMap[startDate];
  const cpiEnd = cpiMap[endDate];
  if (!Number.isFinite(cpiStart) || !Number.isFinite(cpiEnd) || cpiStart <= 0 || cpiEnd <= 0) {
    return null;
  }

  // Core Cash Inflation & Purchasing Power Math (exact formulas from specification)
  const cumulativeInflation = (cpiEnd / cpiStart - 1) * 100;
  const annualizedInflation = (Math.pow(cpiEnd / cpiStart, 12 / monthsDiff) - 1) * 100;
  const realPurchasingPower = amount * (cpiStart / cpiEnd);
  const lostAmount = amount - realPurchasingPower;
  const lostPercentage = (1 - cpiStart / cpiEnd) * 100;
  const remainingPercentage = (cpiStart / cpiEnd) * 100;
  const equivalentNeededToday = amount * (cpiEnd / cpiStart);

  // Break-even gross return needed to preserve 100% of purchasing power after tax
  const safeTax = Math.min(99.9, Math.max(0, Number.isFinite(taxRate) ? taxRate : 0));
  const requiredGrossReturn =
    safeTax < 100 ? annualizedInflation / (1 - safeTax / 100) : null;

  // SXR8.DE availability check (strictly startDate >= "2010-06" and real prices present)
  const sxr8StartPrice =
    startDate >= SXR8_MIN_MONTH && Number.isFinite(sxr8Map[startDate]) && sxr8Map[startDate] > 0
      ? sxr8Map[startDate]
      : null;
  const sxr8EndPrice =
    sxr8StartPrice !== null && Number.isFinite(sxr8Map[endDate]) && sxr8Map[endDate] > 0
      ? sxr8Map[endDate]
      : null;
  const sxr8Available = sxr8StartPrice !== null && sxr8EndPrice !== null;

  // Build month-by-month comparison series
  const monthlySeries: MonthlyComparisonPoint[] = [];
  let lastValidCpi = cpiStart;
  let lastValidSxr8 = sxr8StartPrice;

  for (let i = 0; i <= monthsDiff; i++) {
    const ym = addMonths(startDate, i);
    const cpiMonth = Number.isFinite(cpiMap[ym]) && cpiMap[ym] > 0 ? cpiMap[ym] : lastValidCpi;
    lastValidCpi = cpiMonth;

    const deflator = cpiStart / cpiMonth;
    const cashNominal = amount;
    const cashReal = amount * deflator;
    const cashLossPct = (1 - deflator) * 100;

    const bondNominal = amount * Math.pow(1 + bondYield / 100, i / 12);
    const bondReal = bondNominal * deflator;

    let sxr8Price: number | null = null;
    let sxr8Nominal: number | null = null;
    let sxr8Real: number | null = null;

    if (sxr8Available && sxr8StartPrice !== null) {
      const p = Number.isFinite(sxr8Map[ym]) && sxr8Map[ym] > 0 ? sxr8Map[ym] : lastValidSxr8;
      if (p !== null && p > 0) {
        lastValidSxr8 = p;
        sxr8Price = p;
        sxr8Nominal = amount * (p / sxr8StartPrice);
        sxr8Real = sxr8Nominal * deflator;
      }
    }

    monthlySeries.push({
      month: ym,
      monthsPassed: i,
      cpi: cpiMonth,
      cashNominal,
      cashReal,
      cashLossPct,
      bondNominal,
      bondReal,
      sxr8Price,
      sxr8Nominal,
      sxr8Real,
    });
  }

  const lastPt = monthlySeries[monthlySeries.length - 1];

  // Cash final stats
  const cashRealChangePct = (realPurchasingPower / amount - 1) * 100;
  const cashRealCagrPct = (1 / (1 + annualizedInflation / 100) - 1) * 100;
  const cashSpreadPct = 0 - annualizedInflation;

  // Bonds final stats
  const bondNominalEnd = lastPt.bondNominal;
  const bondRealEnd = lastPt.bondReal;
  const bondRealChangePct = (bondRealEnd / amount - 1) * 100;
  const bondRealCagrPct = ((1 + bondYield / 100) / (1 + annualizedInflation / 100) - 1) * 100;
  const bondSpreadPct = bondYield - annualizedInflation;

  // SXR8 final stats
  let nominalCagrSXR8: number | null = null;
  let realCagrSXR8: number | null = null;
  let sxr8RealChangePct: number | null = null;
  let sxr8SpreadPct: number | null = null;

  if (sxr8Available && sxr8StartPrice !== null && sxr8EndPrice !== null && lastPt.sxr8Real !== null) {
    nominalCagrSXR8 = (Math.pow(sxr8EndPrice / sxr8StartPrice, 12 / monthsDiff) - 1) * 100;
    realCagrSXR8 = ((1 + nominalCagrSXR8 / 100) / (1 + annualizedInflation / 100) - 1) * 100;
    sxr8RealChangePct = (lastPt.sxr8Real / amount - 1) * 100;
    sxr8SpreadPct = nominalCagrSXR8 - annualizedInflation;
  }

  const comparisonRows: AssetSummaryRow[] = [
    {
      id: 'cash',
      label: 'Кеш (в брой / разплащателна)',
      available: true,
      nominalAmount: amount,
      realPurchasingPower,
      realChangePct: cashRealChangePct,
      nominalCagrPct: 0,
      realCagrPct: cashRealCagrPct,
      spreadVsInflationPct: cashSpreadPct,
    },
    {
      id: 'bonds',
      label: `Държавни облигации (${bondYield.toFixed(1)}%)`,
      available: true,
      nominalAmount: bondNominalEnd,
      realPurchasingPower: bondRealEnd,
      realChangePct: bondRealChangePct,
      nominalCagrPct: bondYield,
      realCagrPct: bondRealCagrPct,
      spreadVsInflationPct: bondSpreadPct,
    },
    {
      id: 'sxr8',
      label: 'SXR8 (S&P 500 EUR)',
      available: sxr8Available,
      nominalAmount: lastPt.sxr8Nominal,
      realPurchasingPower: lastPt.sxr8Real,
      realChangePct: sxr8RealChangePct,
      nominalCagrPct: nominalCagrSXR8,
      realCagrPct: realCagrSXR8,
      spreadVsInflationPct: sxr8SpreadPct,
    },
  ];

  return {
    amount,
    startDate,
    endDate,
    monthsDiff,
    cpiStart,
    cpiEnd,
    cumulativeInflation,
    annualizedInflation,
    realPurchasingPower,
    lostAmount,
    lostPercentage,
    remainingPercentage,
    equivalentNeededToday,
    taxRate: safeTax,
    requiredGrossReturn,
    bondYield,
    sxr8Available,
    sxr8StartPrice,
    sxr8EndPrice,
    nominalCagrSXR8,
    realCagrSXR8,
    monthlySeries,
    comparisonRows,
  };
}
