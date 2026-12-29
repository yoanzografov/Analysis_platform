import { FinancialStatementRow, FinancialStatementTable } from '../types/stockAnalysis';

export interface YahooTsRecord {
  date: Date | string | number;
  [key: string]: any;
}

export interface ParsedStatementsBundle {
  incomeStatement: FinancialStatementTable;
  balanceSheet: FinancialStatementTable;
  cashFlow: FinancialStatementTable;
  ratios: FinancialStatementTable;
  kpis: FinancialStatementTable;
  quarterlyIncomeStatement: FinancialStatementTable;
  quarterlyBalanceSheet: FinancialStatementTable;
  quarterlyCashFlow: FinancialStatementTable;
  quarterlyRatios: FinancialStatementTable;
  trailingIncomeStatement: FinancialStatementTable;
  trailingCashFlow: FinancialStatementTable;
  trailingRatios: FinancialStatementTable;
  latestTtm: {
    revenue: number | null;
    grossProfit: number | null;
    operatingIncome: number | null;
    netIncome: number | null;
    operatingCashFlow: number | null;
    freeCashFlow: number | null;
    totalCash: number | null;
    totalDebt: number | null;
    totalAssets: number | null;
    stockholdersEquity: number | null;
    sharesDiluted: number | null;
    epsDiluted: number | null;
  };
}

function toDate(d: Date | string | number | undefined): Date | null {
  if (d === undefined || d === null) return null;
  if (d instanceof Date) return isNaN(d.getTime()) ? null : d;
  if (typeof d === 'number') {
    const ms = d < 1e12 ? d * 1000 : d;
    const dt = new Date(ms);
    return isNaN(dt.getTime()) ? null : dt;
  }
  const dt = new Date(d);
  return isNaN(dt.getTime()) ? null : dt;
}

function formatPeriodEnd(dt: Date): string {
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function getQuarterLabel(dt: Date): string {
  const month = dt.getUTCMonth() + 1;
  const year = dt.getUTCFullYear();
  const q = Math.ceil(month / 3);
  return `Q${q} ${year}`;
}

function num(rec: YahooTsRecord | undefined, ...keys: string[]): number | null {
  if (!rec) return null;
  for (const k of keys) {
    const v = rec[k];
    if (typeof v === 'number' && !isNaN(v) && isFinite(v)) return v;
  }
  return null;
}

function sortDescByDate(records: YahooTsRecord[]): YahooTsRecord[] {
  return [...records]
    .filter(r => toDate(r.date) !== null)
    .sort((a, b) => (toDate(b.date)!.getTime() - toDate(a.date)!.getTime()));
}

function buildGrowthRow(
  periods: string[],
  parentValues: Record<string, number | null>,
  name: string,
  key: string
): FinancialStatementRow {
  const values: Record<string, number | null> = {};
  for (let i = 0; i < periods.length; i++) {
    const p = periods[i];
    const nextPeriod = periods[i + 1];
    const cur = parentValues[p];
    const prev = nextPeriod ? parentValues[nextPeriod] : null;
    if (cur !== null && prev !== null && prev !== 0) {
      values[p] = parseFloat((((cur - prev) / Math.abs(prev)) * 100).toFixed(1));
    } else {
      values[p] = null;
    }
  }
  return { name, key, indent: 1, format: 'percent', values };
}

function buildMarginRow(
  periods: string[],
  numerator: Record<string, number | null>,
  denominator: Record<string, number | null>,
  name: string,
  key: string
): FinancialStatementRow {
  const values: Record<string, number | null> = {};
  for (const p of periods) {
    const n = numerator[p];
    const d = denominator[p];
    if (n !== null && d !== null && d !== 0) {
      values[p] = parseFloat(((n / d) * 100).toFixed(1));
    } else {
      values[p] = null;
    }
  }
  return { name, key, indent: 1, format: 'percent', values };
}

function extractRow(
  periods: string[],
  byPeriod: Record<string, YahooTsRecord>,
  name: string,
  key: string,
  opts: { isBold?: boolean; indent?: number; format?: 'currency' | 'percent' | 'number' },
  extractor: (rec: YahooTsRecord | undefined) => number | null
): FinancialStatementRow {
  const values: Record<string, number | null> = {};
  for (const p of periods) {
    values[p] = extractor(byPeriod[p]);
  }
  return { name, key, ...opts, values };
}

export function buildStatementsFromYahoo(
  annualRaw: YahooTsRecord[],
  quarterlyRaw: YahooTsRecord[],
  trailingRaw: YahooTsRecord[],
  marketCtx: {
    currentPrice: number;
    marketCap: number;
    employees?: number | null;
    finToTradeFx?: number;
    trailingEps?: number | null;
    forwardPe?: number | null;
    pegRatio?: number | null;
    dividendYield?: number | null;
    historicalPrices?: Array<{ dateMs: number; close: number }>;
    stockAnalysisRatios?: {
      annual?: Record<string, Record<string, number | null>>;
      quarterly?: Record<string, Record<string, number | null>>;
    } | null;
  }
): ParsedStatementsBundle | null {
  const annualSorted = sortDescByDate(annualRaw).filter(
    r => num(r, 'totalRevenue', 'netIncome', 'totalAssets', 'operatingCashFlow') !== null
  );
  const quarterlySorted = sortDescByDate(quarterlyRaw).filter(
    r => num(r, 'totalRevenue', 'netIncome', 'totalAssets', 'operatingCashFlow') !== null
  );
  const trailingSorted = sortDescByDate(trailingRaw).filter(
    r => num(r, 'totalRevenue', 'netIncome', 'operatingCashFlow') !== null
  );

  if (annualSorted.length === 0 && quarterlySorted.length === 0) {
    return null;
  }

  // --- Map Annual + Latest TTM ---
  const annualPeriods: string[] = [];
  const annualEndDates: Record<string, string> = {};
  const annualByPeriod: Record<string, YahooTsRecord> = {};

  // Build or enrich TTM record using trailingSorted[0] and summing last 4 quarters for any missing flow fields
  let latestTtmRec: YahooTsRecord | undefined = trailingSorted[0] ? { ...trailingSorted[0] } : undefined;
  if (quarterlySorted.length >= 4) {
    const last4Q = quarterlySorted.slice(0, 4);
    const latestQDateMs = toDate(last4Q[0]?.date)?.getTime() ?? 0;
    const ttmDateMs = toDate(latestTtmRec?.date)?.getTime() ?? 0;
    // Only backfill missing TTM flow keys by summing last4Q if last4Q is NOT stale relative to latestTtmRec
    const qMatchesTtm = !latestTtmRec || Math.abs(ttmDateMs - latestQDateMs) <= 45 * 86400_000;
    const flowKeys = [
      'totalRevenue', 'operatingRevenue', 'costOfRevenue', 'reconciledCostOfRevenue',
      'grossProfit', 'researchAndDevelopment', 'sellingGeneralAndAdministration',
      'operatingExpense', 'operatingIncome', 'totalOperatingIncomeAsReported',
      'interestExpense', 'interestExpenseNonOperating', 'netInterestIncome',
      'pretaxIncome', 'taxProvision', 'netIncome', 'netIncomeCommonStockholders',
      'netIncomeContinuousOperations', 'depreciationAndAmortization',
      'depreciationAmortizationDepletion', 'reconciledDepreciation',
      'stockBasedCompensation', 'changeInWorkingCapital', 'operatingCashFlow',
      'cashFlowFromContinuingOperatingActivities', 'capitalExpenditure', 'purchaseOfPPE',
      'freeCashFlow', 'cashDividendsPaid', 'commonStockDividendPaid',
      'repurchaseOfCapitalStock', 'commonStockPayments', 'investingCashFlow',
      'cashFlowFromContinuingInvestingActivities', 'financingCashFlow',
      'cashFlowFromContinuingFinancingActivities', 'changesInCash', 'dilutedEPS', 'basicEPS'
    ];
    if (!latestTtmRec) {
      latestTtmRec = { date: last4Q[0].date };
    }
    if (qMatchesTtm) {
      for (const fk of flowKeys) {
        if (latestTtmRec[fk] === undefined || latestTtmRec[fk] === null) {
          const vals = last4Q.map(q => q[fk]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
          if (vals.length === 4) {
            latestTtmRec[fk] = vals.reduce((a, b) => a + b, 0);
          }
        }
      }
    }
    // Share counts are point-in-time / latest-quarter averages
    for (const sk of ['dilutedAverageShares', 'basicAverageShares', 'ordinarySharesNumber', 'shareIssued']) {
      if (latestTtmRec[sk] === undefined || latestTtmRec[sk] === null) {
        const latestVal = last4Q.map(q => q[sk]).find((v): v is number => typeof v === 'number' && Number.isFinite(v));
        if (latestVal !== undefined) latestTtmRec[sk] = latestVal;
      }
    }
  }

  if (latestTtmRec && num(latestTtmRec, 'totalRevenue', 'operatingRevenue', 'netIncome', 'operatingCashFlow') !== null) {
    annualPeriods.push('TTM');
    const dt = toDate(latestTtmRec.date)!;
    annualEndDates['TTM'] = formatPeriodEnd(dt);
    annualByPeriod['TTM'] = latestTtmRec;
  }

  for (const rec of annualSorted) {
    if (annualPeriods.length >= 11) break;
    const dt = toDate(rec.date)!;
    const yr = String(dt.getUTCFullYear());
    if (!annualByPeriod[yr]) {
      annualPeriods.push(yr);
      annualEndDates[yr] = formatPeriodEnd(dt);
      annualByPeriod[yr] = rec;
    }
  }

  // --- Map Quarterly ---
  const quarterlyPeriods: string[] = [];
  const quarterlyEndDates: Record<string, string> = {};
  const quarterlyByPeriod: Record<string, YahooTsRecord> = {};

  for (const rec of quarterlySorted.slice(0, 12)) {
    const dt = toDate(rec.date)!;
    const lbl = getQuarterLabel(dt);
    if (!quarterlyByPeriod[lbl]) {
      quarterlyPeriods.push(lbl);
      quarterlyEndDates[lbl] = formatPeriodEnd(dt);
      quarterlyByPeriod[lbl] = rec;
    }
  }

  // Strict component-based calculation helpers (consistent across all statements & ratios)
  const fx = marketCtx.finToTradeFx && marketCtx.finToTradeFx > 0 ? marketCtx.finToTradeFx : 1;
  const scaleMoney = (v: number | null, decimals?: number): number | null => {
    if (v === null || !Number.isFinite(v)) return null;
    const scaled = v * fx;
    return decimals !== undefined ? parseFloat(scaled.toFixed(decimals)) : scaled;
  };
  const perShareKeys = new Set(['eps_basic', 'eps_diluted', 'fcf_per_share', 'rev_per_share', 'bvps', 'bv_per_share']);
  const scaleCurrencyTable = (table: FinancialStatementTable): FinancialStatementTable => {
    if (fx === 1) return table;
    return {
      ...table,
      rows: table.rows.map(row => {
        if (row.format !== 'currency') return row;
        const isPerShare = perShareKeys.has(row.key);
        const scaled: Record<string, number | null> = {};
        for (const [k, v] of Object.entries(row.values)) {
          scaled[k] = typeof v === 'number' && Number.isFinite(v)
            ? (isPerShare ? parseFloat((v * fx).toFixed(2)) : v * fx)
            : v;
        }
        return { ...row, values: scaled };
      }),
    };
  };
  const calcRevenue = (r: YahooTsRecord | undefined) => num(r, 'totalRevenue', 'operatingRevenue');
  const calcNetIncome = (r: YahooTsRecord | undefined) =>
    num(r, 'netIncome', 'netIncomeCommonStockholders', 'netIncomeContinuousOperations', 'netIncomeFromContinuingOperations');
  const calcCostOfRev = (r: YahooTsRecord | undefined) => num(r, 'costOfRevenue', 'reconciledCostOfRevenue');
  const calcGrossProfit = (r: YahooTsRecord | undefined) => {
    const rev = calcRevenue(r);
    const cor = calcCostOfRev(r);
    return (rev !== null && cor !== null) ? (rev - cor) : num(r, 'grossProfit');
  };
  const calcEbit = (r: YahooTsRecord | undefined) => num(r, 'operatingIncome', 'totalOperatingIncomeAsReported', 'EBIT');
  const calcDa = (r: YahooTsRecord | undefined) => num(r, 'depreciationAndAmortization', 'depreciationAmortizationDepletion', 'reconciledDepreciation');
  const calcEbitda = (r: YahooTsRecord | undefined) => {
    const ebit = calcEbit(r);
    const da = calcDa(r);
    return (ebit !== null && da !== null) ? (ebit + da) : num(r, 'EBITDA', 'normalizedEBITDA');
  };
  const calcTotalDebt = (r: YahooTsRecord | undefined) => {
    const direct = num(r, 'totalDebt');
    if (direct !== null) return direct;
    const st = num(r, 'currentDebt', 'currentDebtAndCapitalLeaseObligation');
    const lt = num(r, 'longTermDebt', 'longTermDebtAndCapitalLeaseObligation');
    if (st !== null && lt !== null) return st + lt;
    return lt ?? st;
  };
  const calcOcf = (r: YahooTsRecord | undefined) => num(r, 'operatingCashFlow', 'cashFlowFromContinuingOperatingActivities');
  const calcCapex = (r: YahooTsRecord | undefined) => num(r, 'capitalExpenditure', 'purchaseOfPPE');
  const calcFcf = (r: YahooTsRecord | undefined) => {
    const ocf = calcOcf(r);
    const capex = calcCapex(r);
    return (ocf !== null && capex !== null) ? (ocf - Math.abs(capex)) : num(r, 'freeCashFlow');
  };

  // Helper to build Income Statement for given periods & map
  const makeIncome = (periods: string[], endDates: Record<string, string>, map: Record<string, YahooTsRecord>): FinancialStatementTable => {
    const revRow = extractRow(periods, map, 'Revenue', 'revenue', { isBold: true, format: 'currency' }, calcRevenue);
    const corRow = extractRow(periods, map, 'Cost of Revenue', 'cor', { indent: 1, format: 'currency' }, calcCostOfRev);
    const gpRow = extractRow(periods, map, 'Gross Profit', 'gross_profit', { isBold: true, format: 'currency' }, calcGrossProfit);
    const rndRow = extractRow(periods, map, 'Research & Development (R&D)', 'rnd', { indent: 1, format: 'currency' }, r => num(r, 'researchAndDevelopment'));
    const sgaRow = extractRow(periods, map, 'Selling, General & Admin (SG&A)', 'sga', { indent: 1, format: 'currency' }, r => num(r, 'sellingGeneralAndAdministration'));
    const opExpRow = extractRow(periods, map, 'Total Operating Expenses', 'total_op_exp', { isBold: true, format: 'currency' }, r => {
      const direct = num(r, 'operatingExpense');
      if (direct !== null) return direct;
      const rnd = num(r, 'researchAndDevelopment');
      const sga = num(r, 'sellingGeneralAndAdministration');
      if (rnd !== null || sga !== null) return (rnd ?? 0) + (sga ?? 0);
      return null;
    });
    const opIncomeRow = extractRow(periods, map, 'Operating Income', 'operating_income', { isBold: true, format: 'currency' }, calcEbit);
    const ebitStandaloneRow = extractRow(periods, map, 'EBIT', 'ebit', { isBold: true, format: 'currency' }, r => num(r, 'EBIT') ?? calcEbit(r));
    const intRow = extractRow(periods, map, 'Interest Expense / (Income)', 'interest_exp', { indent: 1, format: 'currency' }, r => num(r, 'interestExpense', 'interestExpenseNonOperating', 'netInterestIncome'));
    const ebtRow = extractRow(periods, map, 'Pretax Income (EBT)', 'ebt', { isBold: true, format: 'currency' }, r => num(r, 'pretaxIncome'));
    const taxRow = extractRow(periods, map, 'Income Tax', 'income_tax', { indent: 1, format: 'currency' }, r => num(r, 'taxProvision'));
    const niRow = extractRow(periods, map, 'Net Income', 'net_income', { isBold: true, format: 'currency' }, calcNetIncome);
    const sharesBasicRow = extractRow(periods, map, 'Shares Outstanding (Basic)', 'shares_basic', { indent: 1, format: 'number' }, r => num(r, 'basicAverageShares'));
    const sharesRow = extractRow(periods, map, 'Shares Outstanding (Diluted)', 'shares_diluted', { indent: 1, format: 'number' }, r => num(r, 'dilutedAverageShares', 'basicAverageShares'));
    const trailingEpsInFin = typeof marketCtx.trailingEps === 'number' && Number.isFinite(marketCtx.trailingEps)
      ? marketCtx.trailingEps / fx
      : null;
    const epsBasicRow = extractRow(periods, map, 'EPS (Basic)', 'eps_basic', { indent: 1, format: 'currency' }, (r) => {
      const direct = num(r, 'basicEPS');
      if (direct !== null) return direct;
      const ni = calcNetIncome(r);
      const sh = num(r, 'basicAverageShares');
      return ni !== null && sh !== null && sh > 0 ? parseFloat((ni / sh).toFixed(2)) : null;
    });
    const epsRow: FinancialStatementRow = {
      name: 'EPS (Diluted)',
      key: 'eps_diluted',
      isBold: true,
      format: 'currency',
      values: Object.fromEntries(periods.map(p => {
        const r = map[p];
        const direct = num(r, 'dilutedEPS');
        if (direct !== null) return [p, parseFloat(direct.toFixed(2))];
        const ni = calcNetIncome(r);
        const sh = num(r, 'dilutedAverageShares', 'basicAverageShares');
        if (ni !== null && sh !== null && sh > 0) return [p, parseFloat((ni / sh).toFixed(2))];
        if (p === 'TTM' && trailingEpsInFin !== null) return [p, parseFloat(trailingEpsInFin.toFixed(2))];
        return [p, num(r, 'basicEPS')];
      })),
    };
    const ebitdaRow = extractRow(periods, map, 'EBITDA', 'ebitda', { isBold: true, format: 'currency' }, calcEbitda);
    const daIncRow = extractRow(periods, map, 'D&A For EBITDA', 'da', { indent: 1, format: 'currency' }, calcDa);
    const fcfIncRow = extractRow(periods, map, 'Free Cash Flow', 'fcf', { isBold: true, format: 'currency' }, calcFcf);
    const fcfPsIncRow: FinancialStatementRow = {
      name: 'Free Cash Flow Per Share',
      key: 'fcf_per_share',
      indent: 1,
      format: 'currency',
      values: Object.fromEntries(periods.map(p => {
        const f = fcfIncRow.values[p];
        const s = sharesRow.values[p];
        return [p, f !== null && s !== null && s > 0 ? parseFloat((f / s).toFixed(2)) : null];
      })),
    };
    const effTaxRow: FinancialStatementRow = {
      name: 'Effective Tax Rate',
      key: 'effective_tax_rate',
      indent: 1,
      format: 'percent',
      values: Object.fromEntries(periods.map(p => {
        const tx = taxRow.values[p];
        const ebt = ebtRow.values[p];
        return [p, tx !== null && ebt !== null && ebt > 0 ? parseFloat(((tx / ebt) * 100).toFixed(1)) : null];
      })),
    };

    const rows: FinancialStatementRow[] = [
      revRow,
      buildGrowthRow(periods, revRow.values, 'Revenue Growth (YoY)', 'revenue_growth'),
      corRow,
      gpRow,
      buildGrowthRow(periods, gpRow.values, 'Gross Profit Growth (YoY)', 'gross_profit_growth'),
      buildMarginRow(periods, gpRow.values, revRow.values, 'Gross Margin', 'gross_margin'),
      { name: 'Operating Expenses', key: 'op_exp_header', isHeader: true, values: {} },
      rndRow,
      sgaRow,
      opExpRow,
      opIncomeRow,
      buildGrowthRow(periods, opIncomeRow.values, 'Operating Income Growth (YoY)', 'ebit_growth'),
      buildMarginRow(periods, opIncomeRow.values, revRow.values, 'Operating Margin', 'oper_margin'),
      intRow,
      ebtRow,
      taxRow,
      niRow,
      buildGrowthRow(periods, niRow.values, 'Net Income Growth (YoY)', 'net_income_growth'),
      buildMarginRow(periods, niRow.values, revRow.values, 'Net Profit Margin', 'net_margin'),
      sharesBasicRow,
      sharesRow,
      buildGrowthRow(periods, sharesRow.values, 'Shares Change', 'shares_change'),
      epsBasicRow,
      epsRow,
      buildGrowthRow(periods, epsRow.values, 'EPS Growth (YoY)', 'eps_growth'),
      fcfIncRow,
      fcfPsIncRow,
      buildMarginRow(periods, fcfIncRow.values, revRow.values, 'Free Cash Flow Margin', 'fcf_margin'),
      ebitdaRow,
      buildMarginRow(periods, ebitdaRow.values, revRow.values, 'EBITDA Margin', 'ebitda_margin'),
      daIncRow,
      ebitStandaloneRow,
      buildMarginRow(periods, ebitStandaloneRow.values, revRow.values, 'EBIT Margin', 'ebit_margin'),
      effTaxRow,
    ];
    return { periods, periodEndDates: endDates, rows };
  };

  // Helper to build Balance Sheet
  const makeBalance = (periods: string[], endDates: Record<string, string>, map: Record<string, YahooTsRecord>): FinancialStatementTable => {
    const cashRow = extractRow(periods, map, 'Cash & Cash Equivalents', 'cash_equiv', { indent: 1, format: 'currency' }, r => num(r, 'cashAndCashEquivalents', 'cashEquivalents'));
    const stInvRow = extractRow(periods, map, 'Short-Term Investments', 'st_investments', { indent: 1, format: 'currency' }, r => num(r, 'otherShortTermInvestments'));
    const totalCashRow = extractRow(periods, map, 'Total Cash & Short-Term Investments', 'total_cash', { isBold: true, format: 'currency' }, r => num(r, 'cashCashEquivalentsAndShortTermInvestments', 'cashAndCashEquivalents', 'cashEquivalents'));
    const arRow = extractRow(periods, map, 'Accounts Receivable', 'accounts_receivable', { indent: 1, format: 'currency' }, r => num(r, 'accountsReceivable', 'receivables'));
    const invRow = extractRow(periods, map, 'Inventory', 'inventory', { indent: 1, format: 'currency' }, r => num(r, 'inventory'));
    const otherCurrAssetsRow = extractRow(periods, map, 'Other Current Assets', 'other_current_assets', { indent: 1, format: 'currency' }, r => num(r, 'otherCurrentAssets'));
    const currAssetsRow = extractRow(periods, map, 'Total Current Assets', 'current_assets', { isBold: true, format: 'currency' }, r => num(r, 'currentAssets'));
    const ppeRow = extractRow(periods, map, 'Property, Plant & Equipment (Net)', 'net_ppe', { indent: 1, format: 'currency' }, r => num(r, 'netPPE'));
    const ltInvRow = extractRow(periods, map, 'Long-Term Investments', 'lt_investments', { indent: 1, format: 'currency' }, r => num(r, 'investmentsAndAdvances', 'investmentinFinancialAssets'));
    const gwRow = extractRow(periods, map, 'Goodwill & Intangibles', 'goodwill_intangibles', { indent: 1, format: 'currency' }, r => num(r, 'goodwillAndOtherIntangibleAssets', 'goodwill'));
    const otherLtAssetsRow = extractRow(periods, map, 'Other Long-Term Assets', 'other_lt_assets', { indent: 1, format: 'currency' }, r => num(r, 'otherNonCurrentAssets'));
    const assetsRow = extractRow(periods, map, 'Total Assets', 'total_assets', { isBold: true, format: 'currency' }, r => num(r, 'totalAssets'));

    const apRow = extractRow(periods, map, 'Accounts Payable', 'accounts_payable', { indent: 1, format: 'currency' }, r => num(r, 'accountsPayable'));
    const stDebtRow = extractRow(periods, map, 'Short-Term / Current Debt', 'st_debt', { indent: 1, format: 'currency' }, r => num(r, 'currentDebt', 'currentDebtAndCapitalLeaseObligation'));
    const otherCurrLiabRow = extractRow(periods, map, 'Other Current Liabilities', 'other_current_liab', { indent: 1, format: 'currency' }, r => num(r, 'otherCurrentLiabilities'));
    const currLiabRow = extractRow(periods, map, 'Total Current Liabilities', 'current_liabilities', { isBold: true, format: 'currency' }, r => num(r, 'currentLiabilities'));
    const ltDebtRow = extractRow(periods, map, 'Long-Term Debt', 'lt_debt', { indent: 1, format: 'currency' }, r => num(r, 'longTermDebt', 'longTermDebtAndCapitalLeaseObligation'));
    const otherLtLiabRow = extractRow(periods, map, 'Other Long-Term Liabilities', 'other_lt_liab', { indent: 1, format: 'currency' }, r => num(r, 'otherNonCurrentLiabilities'));
    const totalDebtRow = extractRow(periods, map, 'Total Debt', 'total_debt', { isBold: true, format: 'currency' }, calcTotalDebt);
    const totalLiabRow = extractRow(periods, map, 'Total Liabilities', 'total_liabilities', { isBold: true, format: 'currency' }, r => num(r, 'totalLiabilitiesNetMinorityInterest'));
    const commonStockRow = extractRow(periods, map, 'Common Stock', 'common_stock', { indent: 1, format: 'currency' }, r => num(r, 'commonStock'));
    const retainedRow = extractRow(periods, map, 'Retained Earnings', 'retained_earnings', { indent: 1, format: 'currency' }, r => num(r, 'retainedEarnings'));
    const equityRow = extractRow(periods, map, 'Total Stockholders\' Equity', 'equity', { isBold: true, format: 'currency' }, r => num(r, 'stockholdersEquity', 'commonStockEquity'));
    const workingCapRow: FinancialStatementRow = {
      name: 'Working Capital',
      key: 'working_capital',
      indent: 1,
      format: 'currency',
      values: Object.fromEntries(periods.map(p => {
        const ca = currAssetsRow.values[p];
        const cl = currLiabRow.values[p];
        return [p, ca !== null && cl !== null ? ca - cl : null];
      })),
    };

    const netCashRow: FinancialStatementRow = {
      name: 'Net Cash / (Debt)',
      key: 'net_cash',
      isBold: true,
      format: 'currency',
      values: Object.fromEntries(
        periods.map(p => {
          const c = totalCashRow.values[p];
          const d = totalDebtRow.values[p];
          return [p, c !== null && d !== null ? c - d : null];
        })
      ),
    };

    const bvpsRow: FinancialStatementRow = {
      name: 'Book Value Per Share',
      key: 'bv_per_share',
      indent: 1,
      format: 'currency',
      values: Object.fromEntries(
        periods.map(p => {
          const eq = equityRow.values[p];
          const sh = num(map[p], 'ordinarySharesNumber', 'shareIssued', 'dilutedAverageShares');
          return [p, eq !== null && sh !== null && sh > 0 ? parseFloat((eq / sh).toFixed(2)) : null];
        })
      ),
    };

    const rows: FinancialStatementRow[] = [
      { name: 'Assets', key: 'assets_header', isHeader: true, values: {} },
      cashRow,
      stInvRow,
      totalCashRow,
      buildGrowthRow(periods, totalCashRow.values, 'Cash Growth', 'cash_growth'),
      arRow,
      invRow,
      otherCurrAssetsRow,
      currAssetsRow,
      ppeRow,
      ltInvRow,
      gwRow,
      otherLtAssetsRow,
      assetsRow,
      { name: 'Liabilities & Equity', key: 'liab_header', isHeader: true, values: {} },
      apRow,
      stDebtRow,
      otherCurrLiabRow,
      currLiabRow,
      ltDebtRow,
      otherLtLiabRow,
      totalDebtRow,
      totalLiabRow,
      commonStockRow,
      retainedRow,
      equityRow,
      netCashRow,
      workingCapRow,
      bvpsRow,
    ];
    return { periods, periodEndDates: endDates, rows };
  };

  // Helper to build Cash Flow Statement
  const makeCashFlow = (periods: string[], endDates: Record<string, string>, map: Record<string, YahooTsRecord>): FinancialStatementTable => {
    const niRow = extractRow(periods, map, 'Net Income', 'net_income', { isBold: true, format: 'currency' }, calcNetIncome);
    const daRow = extractRow(periods, map, 'Depreciation & Amortization', 'da', { indent: 1, format: 'currency' }, calcDa);
    const sbcRow = extractRow(periods, map, 'Stock-Based Compensation', 'sbc', { indent: 1, format: 'currency' }, r => num(r, 'stockBasedCompensation'));
    const wcRow = extractRow(periods, map, 'Change in Working Capital', 'working_capital', { indent: 1, format: 'currency' }, r => num(r, 'changeInWorkingCapital'));
    const ocfRow = extractRow(periods, map, 'Operating Cash Flow (OCF)', 'ocf', { isBold: true, format: 'currency' }, calcOcf);
    const capexRow = extractRow(periods, map, 'Capital Expenditures (CapEx)', 'capex', { indent: 1, format: 'currency' }, calcCapex);
    const fcfRow = extractRow(periods, map, 'Free Cash Flow (FCF)', 'fcf', { isBold: true, format: 'currency' }, calcFcf);
    const revRow = extractRow(periods, map, 'Revenue', 'rev_ref', { format: 'currency' }, calcRevenue);
    const divRow = extractRow(periods, map, 'Dividends Paid', 'dividends_paid', { indent: 1, format: 'currency' }, r => num(r, 'cashDividendsPaid', 'commonStockDividendPaid'));
    const buybackRow = extractRow(periods, map, 'Share Repurchases (Buybacks)', 'share_repurchases', { indent: 1, format: 'currency' }, r => num(r, 'repurchaseOfCapitalStock', 'commonStockPayments'));
    const acqRow = extractRow(periods, map, 'Cash Acquisitions', 'acquisitions', { indent: 1, format: 'currency' }, r => num(r, 'netBusinessPurchaseAndSale'));
    const invSecRow = extractRow(periods, map, 'Investment in Securities', 'investments', { indent: 1, format: 'currency' }, r => num(r, 'netInvestmentPurchaseAndSale'));
    const icfRow = extractRow(periods, map, 'Investing Cash Flow', 'icf', { isBold: true, format: 'currency' }, r => num(r, 'investingCashFlow', 'cashFlowFromContinuingInvestingActivities'));
    const debtIssuedRow = extractRow(periods, map, 'Long-Term Debt Issued', 'debt_issued', { indent: 1, format: 'currency' }, r => num(r, 'longTermDebtIssuance'));
    const debtRepaidRow = extractRow(periods, map, 'Long-Term Debt Repaid', 'debt_repaid', { indent: 1, format: 'currency' }, r => num(r, 'longTermDebtPayments'));
    const stockIssuedRow = extractRow(periods, map, 'Issuance of Common Stock', 'stock_issued', { indent: 1, format: 'currency' }, r => num(r, 'commonStockIssuance'));
    const fcfFinRow = extractRow(periods, map, 'Financing Cash Flow', 'cff', { isBold: true, format: 'currency' }, r => num(r, 'financingCashFlow', 'cashFlowFromContinuingFinancingActivities'));
    const netCashChangeRow = extractRow(periods, map, 'Net Change in Cash', 'net_cash_change', { isBold: true, format: 'currency' }, r => num(r, 'changesInCash'));

    const rows: FinancialStatementRow[] = [
      { name: 'Operating Activities', key: 'op_act_header', isHeader: true, values: {} },
      niRow,
      daRow,
      sbcRow,
      wcRow,
      ocfRow,
      buildGrowthRow(periods, ocfRow.values, 'Operating Cash Flow Growth', 'ocf_growth'),
      { name: 'Investing Activities', key: 'inv_header', isHeader: true, values: {} },
      capexRow,
      acqRow,
      invSecRow,
      icfRow,
      { name: 'Financing Activities', key: 'fin_header', isHeader: true, values: {} },
      debtIssuedRow,
      debtRepaidRow,
      stockIssuedRow,
      buybackRow,
      divRow,
      fcfFinRow,
      netCashChangeRow,
      fcfRow,
      buildGrowthRow(periods, fcfRow.values, 'Free Cash Flow Growth', 'fcf_growth'),
      buildMarginRow(periods, fcfRow.values, revRow.values, 'FCF Margin', 'fcf_margin'),
    ];
    return { periods, periodEndDates: endDates, rows };
  };

  // Helper to build Ratios from real historical statements + real historical closing prices + StockAnalysis ratios
  const makeRatios = (
    periods: string[],
    endDates: Record<string, string>,
    map: Record<string, YahooTsRecord>,
    saMap?: Record<string, Record<string, number | null>>,
    isQuarterlyMode: boolean = false,
    liveFirstPeriod: boolean = false
  ): FinancialStatementTable => {
    const fx = marketCtx.finToTradeFx && marketCtx.finToTradeFx > 0 ? marketCtx.finToTradeFx : 1;
    const priceInFin = marketCtx.currentPrice / fx;
    const mCapInFin = marketCtx.marketCap / fx;
    const histPrices = marketCtx.historicalPrices || [];
    const isLivePeriod = (p: string) => p === 'TTM' || (liveFirstPeriod && p === periods[0]);

    const saVal = (p: string, key: string): number | null => {
      const v = saMap?.[p]?.[key];
      return typeof v === 'number' && Number.isFinite(v) ? v : null;
    };

    const saPct = (p: string, key: string, decimals = 2): number | null => {
      const v = saVal(p, key);
      return v !== null ? parseFloat((v * 100).toFixed(decimals)) : null;
    };

    const findCloseInFinAtPeriod = (p: string): number | null => {
      if (isLivePeriod(p)) return priceInFin > 0 ? priceInFin : null;
      const saClose = saVal(p, 'lastCloseRatios');
      if (saClose !== null && saClose > 0) return saClose / fx;

      const endStr = endDates[p];
      const targetMs = endStr ? Date.parse(endStr) : NaN;
      if (!Number.isFinite(targetMs) || histPrices.length === 0) return null;

      let best: { dateMs: number; close: number } | null = null;
      let bestDiff = Infinity;
      for (const pt of histPrices) {
        const diff = Math.abs(pt.dateMs - targetMs);
        if (diff < bestDiff) {
          bestDiff = diff;
          best = pt;
        }
      }
      // Accept closest trading close within ±21 days of period end
      if (best && bestDiff <= 21 * 86400_000 && best.close > 0) {
        return best.close / fx;
      }
      return null;
    };

    // For quarterly mode, sum rolling 4 quarters for flow denominators (only when 4 consecutive quarters exist)
    const getAnnualizedFlow = (idx: number, getter: (r: YahooTsRecord | undefined) => number | null): number | null => {
      if (!isQuarterlyMode) return getter(map[periods[idx]]);
      if (idx + 3 >= periods.length) return null;
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        const v = getter(map[periods[idx + k]]);
        if (v === null) return null;
        sum += v;
      }
      return sum;
    };

    const revValues = Object.fromEntries(periods.map(p => [p, calcRevenue(map[p])]));
    const gpValues = Object.fromEntries(periods.map(p => [p, calcGrossProfit(map[p])]));
    const ebitValues = Object.fromEntries(periods.map(p => [p, calcEbit(map[p])]));
    const ebitdaValues = Object.fromEntries(periods.map(p => [p, calcEbitda(map[p])]));
    const niValues = Object.fromEntries(periods.map(p => [p, calcNetIncome(map[p])]));
    const fcfValues = Object.fromEntries(periods.map(p => [p, calcFcf(map[p])]));
    const ocfValues = Object.fromEntries(periods.map(p => [p, calcOcf(map[p])]));

    const histPriceByPeriod: Record<string, number | null> = {};
    const mCapByPeriod: Record<string, number | null> = {};
    const evByPeriod: Record<string, number | null> = {};

    for (let i = 0; i < periods.length; i++) {
      const p = periods[i];
      const px = findCloseInFinAtPeriod(p);
      histPriceByPeriod[p] = px;

      const saMcap = saVal(p, 'marketcap');
      let mc: number | null = null;
      if (isLivePeriod(p) && mCapInFin > 0) {
        mc = mCapInFin;
      } else if (saMcap !== null && saMcap > 0) {
        mc = saMcap / fx;
      } else if (px !== null && px > 0) {
        const sh = num(map[p], 'ordinarySharesNumber', 'shareIssued', 'dilutedAverageShares', 'basicAverageShares');
        if (sh !== null && sh > 0) mc = px * sh;
      }
      mCapByPeriod[p] = mc;

      const saEv = saVal(p, 'ev');
      const td = calcTotalDebt(map[p]);
      const tc = num(map[p], 'cashCashEquivalentsAndShortTermInvestments', 'cashAndCashEquivalents', 'cashEquivalents');
      if (mc !== null && mc > 0 && (td !== null || tc !== null)) {
        // Unified institutional formula across ALL periods (2017–2026, Q1–Q4, and TTM):
        // Enterprise Value = Market Cap + Total Debt - Cash & Short-Term Investments
        evByPeriod[p] = td !== null && tc !== null ? mc + td - tc : (td !== null ? mc + td : mc - tc!);
      } else if (saEv !== null && saEv > 0) {
        evByPeriod[p] = saEv / fx;
      } else if (mc !== null && mc > 0) {
        evByPeriod[p] = mc;
      } else {
        evByPeriod[p] = null;
      }
    }

    const mCapRow: FinancialStatementRow = {
      name: 'Market Capitalization',
      key: 'market_cap',
      format: 'currency',
      values: mCapByPeriod,
    };

    const evRow: FinancialStatementRow = {
      name: 'Enterprise Value',
      key: 'ev',
      format: 'currency',
      values: evByPeriod,
    };

    // Helper: for live 'TTM', always prefer exact formula from live statements/marketCap so every tab agrees 100%;
    // for historical periods, prefer StockAnalysis year-end snapshots when available.
    const preferLiveOrSa = (p: string, liveVal: number | null, saFallback: number | null, decimals = 2): number | null => {
      if (isLivePeriod(p)) {
        const v = liveVal ?? saFallback;
        return v !== null && Number.isFinite(v) ? parseFloat(v.toFixed(decimals)) : null;
      }
      const v = saFallback ?? liveVal;
      return v !== null && Number.isFinite(v) ? parseFloat(v.toFixed(decimals)) : null;
    };

    const calcDilutedEps = (r: YahooTsRecord | undefined): number | null => {
      const direct = num(r, 'dilutedEPS');
      if (direct !== null) return direct;
      const ni = calcNetIncome(r);
      const sh = num(r, 'dilutedAverageShares', 'basicAverageShares');
      if (ni !== null && sh !== null && sh > 0) return ni / sh;
      return num(r, 'basicEPS');
    };

    const peRow: FinancialStatementRow = {
      name: 'P/E Ratio',
      key: 'pe',
      format: 'number',
      values: Object.fromEntries(periods.map((p, idx) => {
        const sa = saVal(p, 'pe');
        const px = histPriceByPeriod[p];
        const eps = getAnnualizedFlow(idx, calcDilutedEps);
        const mc = mCapByPeriod[p];
        const ni = getAnnualizedFlow(idx, calcNetIncome);
        // Standard institutional P/E = Price / GAAP Diluted EPS (matches Statistics & FinanceCharts),
        // falling back to Market Cap / Net Income when Diluted EPS is unavailable.
        let live: number | null = px !== null && px > 0 && eps !== null && eps > 0 ? (px / eps) : null;
        if (live === null && mc !== null && mc > 0 && ni !== null && ni > 0) {
          live = mc / ni;
        }
        return [p, preferLiveOrSa(p, live, sa !== null && sa > 0 ? sa : null)];
      })),
    };

    const fwdPeRow: FinancialStatementRow = {
      name: 'Forward P/E',
      key: 'pe_forward',
      format: 'number',
      values: Object.fromEntries(periods.map(p => {
        const sa = saVal(p, 'peForward');
        if (isLivePeriod(p) && typeof marketCtx.forwardPe === 'number' && Number.isFinite(marketCtx.forwardPe) && marketCtx.forwardPe > 0) {
          return [p, parseFloat(marketCtx.forwardPe.toFixed(2))];
        }
        return [p, sa !== null && sa > 0 ? parseFloat(sa.toFixed(2)) : null];
      })),
    };

    const psRow: FinancialStatementRow = {
      name: 'P/S Ratio',
      key: 'ps',
      format: 'number',
      values: Object.fromEntries(periods.map((p, idx) => {
        const sa = saVal(p, 'ps');
        const mc = mCapByPeriod[p];
        const rev = getAnnualizedFlow(idx, calcRevenue);
        const live = mc !== null && mc > 0 && rev !== null && rev > 0 ? (mc / rev) : null;
        return [p, preferLiveOrSa(p, live, sa !== null && sa > 0 ? sa : null)];
      })),
    };

    const pbRow: FinancialStatementRow = {
      name: 'P/B Ratio',
      key: 'pb',
      format: 'number',
      values: Object.fromEntries(periods.map(p => {
        const sa = saVal(p, 'pb');
        const mc = mCapByPeriod[p];
        const eq = num(map[p], 'stockholdersEquity', 'commonStockEquity', 'totalEquityGrossMinorityInterest');
        const live = mc !== null && mc > 0 && eq !== null && eq > 0 ? (mc / eq) : null;
        return [p, preferLiveOrSa(p, live, sa !== null && sa > 0 ? sa : null)];
      })),
    };

    const ptbvRow: FinancialStatementRow = {
      name: 'P/TBV Ratio',
      key: 'ptbv',
      format: 'number',
      values: Object.fromEntries(periods.map(p => {
        const sa = saVal(p, 'ptbvRatio');
        const mc = mCapByPeriod[p];
        const tbv = num(map[p], 'tangibleBookValue');
        const live = mc !== null && mc > 0 && tbv !== null && tbv > 0 ? (mc / tbv) : null;
        return [p, preferLiveOrSa(p, live, sa !== null && sa > 0 ? sa : null)];
      })),
    };

    const pfcfRow: FinancialStatementRow = {
      name: 'P/FCF Ratio',
      key: 'pfcf',
      format: 'number',
      values: Object.fromEntries(periods.map((p, idx) => {
        const sa = saVal(p, 'pfcf');
        const mc = mCapByPeriod[p];
        const fcf = getAnnualizedFlow(idx, calcFcf);
        const live = mc !== null && mc > 0 && fcf !== null && fcf > 0 ? (mc / fcf) : null;
        return [p, preferLiveOrSa(p, live, sa !== null && sa > 0 ? sa : null)];
      })),
    };

    const pocfRow: FinancialStatementRow = {
      name: 'P/OCF Ratio',
      key: 'pocf',
      format: 'number',
      values: Object.fromEntries(periods.map((p, idx) => {
        const sa = saVal(p, 'pocf');
        const mc = mCapByPeriod[p];
        const ocf = getAnnualizedFlow(idx, calcOcf);
        const live = mc !== null && mc > 0 && ocf !== null && ocf > 0 ? (mc / ocf) : null;
        return [p, preferLiveOrSa(p, live, sa !== null && sa > 0 ? sa : null)];
      })),
    };

    const pegRow: FinancialStatementRow = {
      name: 'PEG Ratio',
      key: 'peg',
      format: 'number',
      values: Object.fromEntries(periods.map(p => {
        const sa = saVal(p, 'pegRatio');
        if (isLivePeriod(p) && typeof marketCtx.pegRatio === 'number' && Number.isFinite(marketCtx.pegRatio) && marketCtx.pegRatio > 0) {
          return [p, parseFloat(marketCtx.pegRatio.toFixed(2))];
        }
        return [p, sa !== null && sa > 0 ? parseFloat(sa.toFixed(2)) : null];
      })),
    };

    const evSalesRow: FinancialStatementRow = {
      name: 'EV/Sales Ratio',
      key: 'ev_sales',
      format: 'number',
      values: Object.fromEntries(periods.map((p, idx) => {
        const sa = saVal(p, 'evrevenue');
        const ev = evByPeriod[p];
        const rev = getAnnualizedFlow(idx, calcRevenue);
        const live = ev !== null && ev > 0 && rev !== null && rev > 0 ? (ev / rev) : null;
        const v = live ?? (sa !== null && sa > 0 ? sa : null);
        return [p, v !== null && Number.isFinite(v) ? parseFloat(v.toFixed(2)) : null];
      })),
    };

    const evEbitdaRow: FinancialStatementRow = {
      name: 'EV/EBITDA Ratio',
      key: 'ev_ebitda',
      format: 'number',
      values: Object.fromEntries(periods.map((p, idx) => {
        const sa = saVal(p, 'evebitda');
        const ev = evByPeriod[p];
        const eb = getAnnualizedFlow(idx, calcEbitda);
        const live = ev !== null && ev > 0 && eb !== null && eb > 0 ? (ev / eb) : null;
        const v = live ?? (sa !== null && sa > 0 ? sa : null);
        return [p, v !== null && Number.isFinite(v) ? parseFloat(v.toFixed(2)) : null];
      })),
    };

    const evEbitRow: FinancialStatementRow = {
      name: 'EV/EBIT Ratio',
      key: 'ev_ebit',
      format: 'number',
      values: Object.fromEntries(periods.map((p, idx) => {
        const sa = saVal(p, 'evebit');
        const ev = evByPeriod[p];
        const ebit = getAnnualizedFlow(idx, calcEbit);
        const live = ev !== null && ev > 0 && ebit !== null && ebit > 0 ? (ev / ebit) : null;
        const v = live ?? (sa !== null && sa > 0 ? sa : null);
        return [p, v !== null && Number.isFinite(v) ? parseFloat(v.toFixed(2)) : null];
      })),
    };

    const evFcfRow: FinancialStatementRow = {
      name: 'EV/FCF Ratio',
      key: 'ev_fcf',
      format: 'number',
      values: Object.fromEntries(periods.map((p, idx) => {
        const sa = saVal(p, 'evfcf');
        const ev = evByPeriod[p];
        const fcf = getAnnualizedFlow(idx, calcFcf);
        const live = ev !== null && ev > 0 && fcf !== null && fcf > 0 ? (ev / fcf) : null;
        const v = live ?? (sa !== null && sa > 0 ? sa : null);
        return [p, v !== null && Number.isFinite(v) ? parseFloat(v.toFixed(2)) : null];
      })),
    };

    // Pure statement-derived ratios ALWAYS compute directly from our Balance Sheet & Income Statement
    // across ALL periods (TTM, 2026, 2025, ...) so there are zero artificial jumps between TTM and FY years.
    const preferStmtOrSa = (liveVal: number | null, saFallback: number | null, decimals = 2): number | null => {
      const v = liveVal ?? saFallback;
      return v !== null && Number.isFinite(v) ? parseFloat(v.toFixed(decimals)) : null;
    };

    const debtEqRow: FinancialStatementRow = {
      name: 'Debt / Equity Ratio',
      key: 'debt_equity',
      format: 'number',
      values: Object.fromEntries(periods.map(p => {
        const sa = saVal(p, 'debtequity');
        const d = calcTotalDebt(map[p]);
        const eq = num(map[p], 'stockholdersEquity', 'commonStockEquity');
        const live = d !== null && eq !== null && eq > 0 ? (d / eq) : null;
        return [p, preferStmtOrSa(live, sa)];
      })),
    };

    const debtEbitdaRow: FinancialStatementRow = {
      name: 'Debt / EBITDA Ratio',
      key: 'debt_ebitda',
      format: 'number',
      values: Object.fromEntries(periods.map((p, idx) => {
        const sa = saVal(p, 'debtebitda');
        const d = calcTotalDebt(map[p]);
        const eb = getAnnualizedFlow(idx, calcEbitda);
        const live = d !== null && eb !== null && eb > 0 ? (d / eb) : null;
        return [p, preferStmtOrSa(live, sa)];
      })),
    };

    const debtFcfRow: FinancialStatementRow = {
      name: 'Debt / FCF Ratio',
      key: 'debt_fcf',
      format: 'number',
      values: Object.fromEntries(periods.map((p, idx) => {
        const sa = saVal(p, 'debtfcf');
        const d = calcTotalDebt(map[p]);
        const fcf = getAnnualizedFlow(idx, calcFcf);
        const live = d !== null && fcf !== null && fcf > 0 ? (d / fcf) : null;
        return [p, preferStmtOrSa(live, sa)];
      })),
    };

    const quickRatioRow: FinancialStatementRow = {
      name: 'Quick Ratio',
      key: 'quick_ratio',
      format: 'number',
      values: Object.fromEntries(periods.map(p => {
        const sa = saVal(p, 'quickRatio');
        const ca = num(map[p], 'currentAssets');
        const inv = num(map[p], 'inventory') ?? 0;
        const cl = num(map[p], 'currentLiabilities');
        const live = ca !== null && cl !== null && cl > 0 ? ((ca - inv) / cl) : null;
        return [p, preferStmtOrSa(live, sa)];
      })),
    };

    const currRatioRow: FinancialStatementRow = {
      name: 'Current Ratio',
      key: 'current_ratio',
      format: 'number',
      values: Object.fromEntries(periods.map(p => {
        const sa = saVal(p, 'currentratio');
        const ca = num(map[p], 'currentAssets');
        const cl = num(map[p], 'currentLiabilities');
        const live = ca !== null && cl !== null && cl > 0 ? (ca / cl) : null;
        return [p, preferStmtOrSa(live, sa)];
      })),
    };

    const assetTurnoverRow: FinancialStatementRow = {
      name: 'Asset Turnover',
      key: 'asset_turnover',
      format: 'number',
      values: Object.fromEntries(periods.map((p, idx) => {
        const sa = saVal(p, 'assetturnover');
        const rev = getAnnualizedFlow(idx, calcRevenue);
        const ta = num(map[p], 'totalAssets');
        const live = rev !== null && ta !== null && ta > 0 ? (rev / ta) : null;
        return [p, preferStmtOrSa(live, sa)];
      })),
    };

    const roeRow: FinancialStatementRow = {
      name: 'Return on Equity (ROE)',
      key: 'roe',
      format: 'percent',
      values: Object.fromEntries(periods.map((p, idx) => {
        const sa = saPct(p, 'roe', 2);
        const ni = getAnnualizedFlow(idx, calcNetIncome);
        const eq = num(map[p], 'stockholdersEquity', 'commonStockEquity');
        const live = ni !== null && eq !== null && eq > 0 ? ((ni / eq) * 100) : null;
        return [p, preferStmtOrSa(live, sa)];
      })),
    };

    const roaRow: FinancialStatementRow = {
      name: 'Return on Assets (ROA)',
      key: 'roa',
      format: 'percent',
      values: Object.fromEntries(periods.map((p, idx) => {
        const sa = saPct(p, 'roa', 2);
        const ni = getAnnualizedFlow(idx, calcNetIncome);
        const ta = num(map[p], 'totalAssets');
        const live = ni !== null && ta !== null && ta > 0 ? ((ni / ta) * 100) : null;
        return [p, preferStmtOrSa(live, sa)];
      })),
    };

    const roicRow: FinancialStatementRow = {
      name: 'Return on Invested Capital (ROIC)',
      key: 'roic',
      format: 'percent',
      values: Object.fromEntries(periods.map(p => [p, saPct(p, 'roic', 2)])),
    };

    const roceRow: FinancialStatementRow = {
      name: 'Return on Capital Employed (ROCE)',
      key: 'roce',
      format: 'percent',
      values: Object.fromEntries(periods.map((p, idx) => {
        const sa = saPct(p, 'roce', 2);
        if (sa !== null) return [p, sa];
        const ebit = getAnnualizedFlow(idx, calcEbit);
        const ta = num(map[p], 'totalAssets');
        const cl = num(map[p], 'currentLiabilities');
        const ce = ta !== null && cl !== null ? ta - cl : null;
        return [p, ebit !== null && ce !== null && ce > 0 ? parseFloat(((ebit / ce) * 100).toFixed(2)) : null];
      })),
    };

    const earningsYieldRow: FinancialStatementRow = {
      name: 'Earnings Yield',
      key: 'earnings_yield',
      format: 'percent',
      values: Object.fromEntries(periods.map(p => {
        const sa = saPct(p, 'earningsyield', 2);
        const pe = peRow.values[p];
        const live = pe !== null && pe > 0 ? parseFloat(((1 / pe) * 100).toFixed(2)) : null;
        return [p, preferLiveOrSa(p, live, sa)];
      })),
    };

    const fcfYieldRow: FinancialStatementRow = {
      name: 'FCF Yield',
      key: 'fcf_yield',
      format: 'percent',
      values: Object.fromEntries(periods.map((p, idx) => {
        const sa = saPct(p, 'fcfyield', 2);
        const fcf = getAnnualizedFlow(idx, calcFcf);
        const mc = mCapByPeriod[p];
        const live = fcf !== null && mc !== null && mc > 0 ? parseFloat(((fcf / mc) * 100).toFixed(2)) : null;
        return [p, preferLiveOrSa(p, live, sa)];
      })),
    };

    const divYieldRow: FinancialStatementRow = {
      name: 'Dividend Yield',
      key: 'dividend_yield',
      format: 'percent',
      values: Object.fromEntries(periods.map((p, idx) => {
        const sa = saPct(p, 'dividendyield', 2);
        if (isLivePeriod(p) && typeof marketCtx.dividendYield === 'number' && Number.isFinite(marketCtx.dividendYield) && marketCtx.dividendYield >= 0) {
          return [p, parseFloat(marketCtx.dividendYield.toFixed(2))];
        }
        const divPaid = getAnnualizedFlow(idx, r => num(r, 'cashDividendsPaid', 'commonStockDividendPaid'));
        const mc = mCapByPeriod[p];
        const live = divPaid !== null && mc !== null && mc > 0 ? parseFloat(((Math.abs(divPaid) / mc) * 100).toFixed(2)) : null;
        return [p, preferLiveOrSa(p, live, sa)];
      })),
    };

    const payoutRow: FinancialStatementRow = {
      name: 'Payout Ratio',
      key: 'payout_ratio',
      format: 'percent',
      values: Object.fromEntries(periods.map(p => [p, saPct(p, 'payoutratio', 2)])),
    };

    const buybackRow: FinancialStatementRow = {
      name: 'Buyback Yield',
      key: 'buyback_yield',
      format: 'percent',
      values: Object.fromEntries(periods.map((p, idx) => {
        const sa = saPct(p, 'buybackyield', 2);
        const buybacks = getAnnualizedFlow(idx, r => num(r, 'repurchaseOfCapitalStock', 'commonStockPayments'));
        const mc = mCapByPeriod[p];
        const live = buybacks !== null && mc !== null && mc > 0 ? parseFloat(((Math.abs(buybacks) / mc) * 100).toFixed(2)) : null;
        return [p, sa !== null ? sa : live];
      })),
    };

    const hasAnyValue = (row: FinancialStatementRow) =>
      Object.values(row.values).some(v => v !== null && v !== undefined);

    const rows: FinancialStatementRow[] = [
      { name: 'Valuation Multiples', key: 'val_header', isHeader: true, values: {} },
      mCapRow,
      evRow,
      peRow,
      ...(hasAnyValue(fwdPeRow) ? [fwdPeRow] : []),
      psRow,
      pbRow,
      ...(hasAnyValue(ptbvRow) ? [ptbvRow] : []),
      pfcfRow,
      pocfRow,
      ...(hasAnyValue(pegRow) ? [pegRow] : []),
      evSalesRow,
      evEbitdaRow,
      evEbitRow,
      evFcfRow,
      { name: 'Financial Health', key: 'health_header', isHeader: true, values: {} },
      debtEqRow,
      debtEbitdaRow,
      debtFcfRow,
      quickRatioRow,
      currRatioRow,
      assetTurnoverRow,
      roeRow,
      roaRow,
      ...(hasAnyValue(roicRow) ? [roicRow] : []),
      roceRow,
      { name: 'Profitability & Yields', key: 'prof_header', isHeader: true, values: {} },
      buildMarginRow(periods, gpValues, revValues, 'Gross Margin', 'gross_margin'),
      buildMarginRow(periods, ebitValues, revValues, 'Operating Margin', 'oper_margin'),
      buildMarginRow(periods, niValues, revValues, 'Net Profit Margin', 'net_margin'),
      buildMarginRow(periods, fcfValues, revValues, 'Free Cash Flow Margin', 'fcf_margin'),
      earningsYieldRow,
      fcfYieldRow,
      ...(hasAnyValue(divYieldRow) ? [divYieldRow] : []),
      ...(hasAnyValue(payoutRow) ? [payoutRow] : []),
      ...(hasAnyValue(buybackRow) ? [buybackRow] : []),
    ];

    return { periods, periodEndDates: endDates, rows };
  };

  // Helper to build KPIs from real statements
  const makeKpis = (periods: string[], endDates: Record<string, string>, map: Record<string, YahooTsRecord>): FinancialStatementTable => {
    const revPerShareRow: FinancialStatementRow = {
      name: 'Revenue Per Share',
      key: 'rev_per_share',
      format: 'currency',
      values: Object.fromEntries(periods.map(p => {
        const rev = calcRevenue(map[p]);
        const sh = num(map[p], 'dilutedAverageShares', 'basicAverageShares');
        return [p, rev !== null && sh !== null && sh > 0 ? parseFloat((rev / sh).toFixed(2)) : null];
      })),
    };

    const fcfPerShareRow: FinancialStatementRow = {
      name: 'Free Cash Flow Per Share',
      key: 'fcf_per_share',
      format: 'currency',
      values: Object.fromEntries(periods.map(p => {
        const fcf = calcFcf(map[p]);
        const sh = num(map[p], 'dilutedAverageShares', 'basicAverageShares');
        return [p, fcf !== null && sh !== null && sh > 0 ? parseFloat((fcf / sh).toFixed(2)) : null];
      })),
    };

    const capexRevRow: FinancialStatementRow = {
      name: 'CapEx % of Revenue',
      key: 'capex_pct_rev',
      format: 'percent',
      values: Object.fromEntries(periods.map(p => {
        const capex = calcCapex(map[p]);
        const rev = calcRevenue(map[p]);
        return [p, capex !== null && rev !== null && rev > 0 ? parseFloat(((Math.abs(capex) / rev) * 100).toFixed(1)) : null];
      })),
    };

    const rndRevRow: FinancialStatementRow = {
      name: 'R&D % of Revenue',
      key: 'rnd_pct_rev',
      format: 'percent',
      values: Object.fromEntries(periods.map(p => {
        const rnd = num(map[p], 'researchAndDevelopment');
        const rev = calcRevenue(map[p]);
        return [p, rnd !== null && rev !== null && rev > 0 ? parseFloat(((rnd / rev) * 100).toFixed(1)) : null];
      })),
    };

    const sbcRevRow: FinancialStatementRow = {
      name: 'SBC % of Revenue',
      key: 'sbc_pct_rev',
      format: 'percent',
      values: Object.fromEntries(periods.map(p => {
        const sbc = num(map[p], 'stockBasedCompensation');
        const rev = calcRevenue(map[p]);
        return [p, sbc !== null && rev !== null && rev > 0 ? parseFloat(((sbc / rev) * 100).toFixed(1)) : null];
      })),
    };

    const empCount = marketCtx.employees && marketCtx.employees > 0 ? marketCtx.employees : null;
    const revPerEmpRow: FinancialStatementRow = {
      name: 'Revenue Per Employee',
      key: 'rev_per_employee',
      format: 'currency',
      values: Object.fromEntries(periods.map(p => {
        const rev = calcRevenue(map[p]);
        return [p, rev !== null && empCount ? Math.round(rev / empCount) : null];
      })),
    };

    const rows: FinancialStatementRow[] = [
      { name: 'Per-Share Efficiency', key: 'per_share_header', isHeader: true, values: {} },
      revPerShareRow,
      fcfPerShareRow,
      { name: 'Capital & R&D Intensity', key: 'intensity_header', isHeader: true, values: {} },
      capexRevRow,
      rndRevRow,
      sbcRevRow,
      { name: 'Workforce Productivity', key: 'workforce_header', isHeader: true, values: {} },
      revPerEmpRow,
    ];

    return { periods, periodEndDates: endDates, rows };
  };

  // Ensure TTM record carries exact GAAP Diluted EPS & Diluted Shares:
  // 1) If TTM has the exact same period-end date as the latest FY, copy dilutedEPS/dilutedAverageShares from that FY.
  // 2) Otherwise sum the latest 4 quarterly dilutedEPS (or derive from TTM Net Income / latest quarterly dilutedAverageShares).
  if (annualPeriods[0] === 'TTM' && annualByPeriod['TTM']) {
    const ttmRec = { ...annualByPeriod['TTM'] };
    const latestFyKey = annualPeriods[1];
    const sameAsLatestFy = Boolean(latestFyKey && annualEndDates['TTM'] && annualEndDates['TTM'] === annualEndDates[latestFyKey]);
    if (sameAsLatestFy && annualByPeriod[latestFyKey]) {
      const fyRec = annualByPeriod[latestFyKey];
      if (num(ttmRec, 'dilutedEPS') === null && num(fyRec, 'dilutedEPS') !== null) {
        ttmRec.dilutedEPS = num(fyRec, 'dilutedEPS');
      }
      if (num(ttmRec, 'basicEPS') === null && num(fyRec, 'basicEPS') !== null) {
        ttmRec.basicEPS = num(fyRec, 'basicEPS');
      }
      if (num(ttmRec, 'dilutedAverageShares') === null && num(fyRec, 'dilutedAverageShares') !== null) {
        ttmRec.dilutedAverageShares = num(fyRec, 'dilutedAverageShares');
      }
      if (num(ttmRec, 'basicAverageShares') === null && num(fyRec, 'basicAverageShares') !== null) {
        ttmRec.basicAverageShares = num(fyRec, 'basicAverageShares');
      }
    } else if (quarterlySorted.length >= 4) {
      const q4 = quarterlySorted.slice(0, 4);
      const q4DilutedEps = q4.map(q => num(q, 'dilutedEPS'));
      if (num(ttmRec, 'dilutedEPS') === null && q4DilutedEps.every(v => v !== null)) {
        ttmRec.dilutedEPS = q4DilutedEps.reduce((acc: number, v) => acc + (v as number), 0);
      }
      const latestQShares = num(q4[0], 'dilutedAverageShares', 'basicAverageShares');
      if (num(ttmRec, 'dilutedAverageShares') === null && latestQShares !== null) {
        ttmRec.dilutedAverageShares = latestQShares;
      }
    }
    annualByPeriod['TTM'] = ttmRec;
  }

  // Strict allowlist of point-in-time Balance Sheet & share count keys that may be copied from
  // a quarterly balance-sheet snapshot onto a TTM flow record.
  // CRITICAL: NEVER spread a single-quarter record directly onto a TTM record — otherwise any
  // missing TTM flow key (such as dilutedEPS, dividends, or buybacks) gets silently filled with
  // a SINGLE-QUARTER value (e.g. causing 4x inflated P/E ratios like CPB 68.70x instead of 21.47x!).
  const BALANCE_SHEET_SNAPSHOT_KEYS = [
    'cashAndCashEquivalents', 'cashEquivalents', 'otherShortTermInvestments',
    'cashCashEquivalentsAndShortTermInvestments', 'accountsReceivable', 'receivables',
    'inventory', 'currentAssets', 'netPPE', 'goodwillAndOtherIntangibleAssets', 'goodwill',
    'totalAssets', 'accountsPayable', 'currentDebt', 'currentDebtAndCapitalLeaseObligation',
    'currentLiabilities', 'longTermDebt', 'longTermDebtAndCapitalLeaseObligation',
    'totalDebt', 'totalLiabilitiesNetMinorityInterest', 'commonStock', 'retainedEarnings',
    'stockholdersEquity', 'commonStockEquity', 'totalEquityGrossMinorityInterest',
    'workingCapital', 'tangibleBookValue', 'investedCapital', 'netDebt',
    'ordinarySharesNumber', 'shareIssued',
  ] as const;

  const mergeFlowWithBalanceSheet = (
    flowRec: YahooTsRecord | undefined,
    bsSnap: YahooTsRecord | undefined
  ): YahooTsRecord => {
    const out: YahooTsRecord = { ...(flowRec || { date: bsSnap?.date || '' }) };
    if (bsSnap) {
      for (const key of BALANCE_SHEET_SNAPSHOT_KEYS) {
        if ((out[key] === undefined || out[key] === null) && bsSnap[key] !== undefined && bsSnap[key] !== null) {
          out[key] = bsSnap[key];
        }
      }
    }
    return out;
  };

  // For Balance Sheet in annual view, Yahoo TTM doesn't have balance sheet items (balance sheet is a point-in-time snapshot).
  // So for Balance Sheet, if TTM record has no totalAssets, copy ONLY Balance Sheet snapshot keys into TTM column.
  const latestBsSnap = quarterlySorted.find(r => num(r, 'totalAssets') !== null) || annualSorted[0];
  const bsByPeriod: Record<string, YahooTsRecord> = { ...annualByPeriod };
  const bsEndDates: Record<string, string> = { ...annualEndDates };
  if (annualPeriods[0] === 'TTM' && latestBsSnap && num(bsByPeriod['TTM'], 'totalAssets') === null) {
    bsByPeriod['TTM'] = mergeFlowWithBalanceSheet(annualByPeriod['TTM'], latestBsSnap);
    bsEndDates['TTM'] = formatPeriodEnd(toDate(latestBsSnap.date)!);
  }

  const incomeStatement = makeIncome(annualPeriods, annualEndDates, annualByPeriod);
  const balanceSheet = makeBalance(annualPeriods, bsEndDates, bsByPeriod);
  const cashFlow = makeCashFlow(annualPeriods, annualEndDates, annualByPeriod);
  const ratios = makeRatios(annualPeriods, annualEndDates, bsByPeriod, marketCtx.stockAnalysisRatios?.annual, false);
  const kpis = makeKpis(annualPeriods, annualEndDates, annualByPeriod);

  const quarterlyIncomeStatement = makeIncome(quarterlyPeriods, quarterlyEndDates, quarterlyByPeriod);
  const quarterlyBalanceSheet = makeBalance(quarterlyPeriods, quarterlyEndDates, quarterlyByPeriod);
  const quarterlyCashFlow = makeCashFlow(quarterlyPeriods, quarterlyEndDates, quarterlyByPeriod);
  const quarterlyRatios = makeRatios(quarterlyPeriods, quarterlyEndDates, quarterlyByPeriod, marketCtx.stockAnalysisRatios?.quarterly, true);

  // --- Map Trailing (TTM rolling quarters) ---
  // Combine Yahoo/SEC explicit trailing records AND rolling 4-quarter sums from quarterlySorted
  // so Trailing (TTM) always shows multi-quarter rolling history (not just 1 column) with the newest
  // TTM column 100% synced with Annual TTM & Statistics!
  const rollingTtmFlowKeys = [
    'totalRevenue', 'operatingRevenue', 'costOfRevenue', 'reconciledCostOfRevenue',
    'grossProfit', 'researchAndDevelopment', 'sellingGeneralAndAdministration',
    'operatingExpense', 'operatingIncome', 'totalOperatingIncomeAsReported',
    'interestExpense', 'interestExpenseNonOperating', 'netInterestIncome',
    'pretaxIncome', 'taxProvision', 'netIncome', 'netIncomeCommonStockholders',
    'netIncomeContinuousOperations', 'depreciationAndAmortization',
    'depreciationAmortizationDepletion', 'reconciledDepreciation',
    'stockBasedCompensation', 'changeInWorkingCapital', 'operatingCashFlow',
    'cashFlowFromContinuingOperatingActivities', 'capitalExpenditure', 'purchaseOfPPE',
    'freeCashFlow', 'cashDividendsPaid', 'commonStockDividendPaid',
    'repurchaseOfCapitalStock', 'commonStockPayments', 'investingCashFlow',
    'cashFlowFromContinuingInvestingActivities', 'financingCashFlow',
    'cashFlowFromContinuingFinancingActivities', 'changesInCash', 'dilutedEPS', 'basicEPS',
  ];
  const qFlowOnly = quarterlySorted.filter(
    r => num(r, 'totalRevenue', 'operatingRevenue', 'netIncome', 'operatingCashFlow') !== null
  );
  const rollingTtmRecords: YahooTsRecord[] = [];
  for (let i = 0; i <= qFlowOnly.length - 4 && rollingTtmRecords.length < 10; i++) {
    const slice = qFlowOnly.slice(i, i + 4);
    const rec: YahooTsRecord = { date: slice[0].date };
    for (const fk of rollingTtmFlowKeys) {
      const vals = slice.map(q => q[fk]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      if (vals.length === 4) {
        rec[fk] = vals.reduce((a, b) => a + b, 0);
      }
    }
    const rOcf = calcOcf(rec);
    const rCapex = calcCapex(rec);
    if (rOcf !== null && rCapex !== null) {
      rec.freeCashFlow = rOcf - Math.abs(rCapex);
    }
    for (const sk of ['dilutedAverageShares', 'basicAverageShares', 'ordinarySharesNumber', 'shareIssued']) {
      const v = slice.map(q => q[sk]).find((x): x is number => typeof x === 'number' && Number.isFinite(x));
      if (v !== undefined) rec[sk] = v;
    }
    rollingTtmRecords.push(rec);
  }

  // Combine in priority order (Annual TTM -> Yahoo/SEC explicit trailing -> rolling 4Q sums)
  // deduplicating by quarter label first, then sort chronologically newest -> oldest!
  const trailingDedup = new Map<string, { rec: YahooTsRecord; dt: Date; qLbl: string; lbl: string }>();
  const addTrailingCandidate = (rec: YahooTsRecord | undefined) => {
    if (!rec) return;
    const dt = toDate(rec.date);
    if (!dt) return;
    const qLbl = getQuarterLabel(dt);
    const lbl = `TTM ${qLbl}`;
    if (!trailingDedup.has(lbl)) {
      trailingDedup.set(lbl, { rec, dt, qLbl, lbl });
    }
  };
  addTrailingCandidate(annualByPeriod['TTM']);
  for (const r of trailingSorted) addTrailingCandidate(r);
  for (const r of rollingTtmRecords) addTrailingCandidate(r);

  const sortedTrailingEntries = Array.from(trailingDedup.values())
    .sort((a, b) => b.dt.getTime() - a.dt.getTime())
    .slice(0, 10);

  const trailingPeriods: string[] = [];
  const trailingEndDates: Record<string, string> = {};
  const trailingByPeriod: Record<string, YahooTsRecord> = {};
  const trailingBsByPeriod: Record<string, YahooTsRecord> = {};
  const trailingSaByPeriod: Record<string, Record<string, number | null>> = {};
  for (const { rec, dt, qLbl, lbl } of sortedTrailingEntries) {
    trailingPeriods.push(lbl);
    trailingEndDates[lbl] = formatPeriodEnd(dt);
    trailingByPeriod[lbl] = rec;
    const matchingBs = quarterlyByPeriod[qLbl] || latestBsSnap;
    trailingBsByPeriod[lbl] = mergeFlowWithBalanceSheet(rec, matchingBs);
    if (marketCtx.stockAnalysisRatios?.quarterly?.[qLbl]) {
      trailingSaByPeriod[lbl] = marketCtx.stockAnalysisRatios.quarterly[qLbl];
    }
  }
  const trailingIncomeStatement = trailingPeriods.length > 0 ? makeIncome(trailingPeriods, trailingEndDates, trailingByPeriod) : incomeStatement;
  const trailingCashFlow = trailingPeriods.length > 0 ? makeCashFlow(trailingPeriods, trailingEndDates, trailingByPeriod) : cashFlow;
  const trailingRatios = trailingPeriods.length > 0 ? makeRatios(trailingPeriods, trailingEndDates, trailingBsByPeriod, trailingSaByPeriod, false, true) : ratios;

  const refRec = latestTtmRec || annualSorted[0];
  const bsRef = latestBsSnap || annualSorted[0];

  return {
    incomeStatement: scaleCurrencyTable(incomeStatement),
    balanceSheet: scaleCurrencyTable(balanceSheet),
    cashFlow: scaleCurrencyTable(cashFlow),
    ratios: scaleCurrencyTable(ratios),
    kpis: scaleCurrencyTable(kpis),
    quarterlyIncomeStatement: scaleCurrencyTable(quarterlyIncomeStatement),
    quarterlyBalanceSheet: scaleCurrencyTable(quarterlyBalanceSheet),
    quarterlyCashFlow: scaleCurrencyTable(quarterlyCashFlow),
    quarterlyRatios: scaleCurrencyTable(quarterlyRatios),
    trailingIncomeStatement: scaleCurrencyTable(trailingIncomeStatement),
    trailingCashFlow: scaleCurrencyTable(trailingCashFlow),
    trailingRatios: scaleCurrencyTable(trailingRatios),
    latestTtm: {
      revenue: scaleMoney(calcRevenue(refRec)),
      grossProfit: scaleMoney(calcGrossProfit(refRec)),
      operatingIncome: scaleMoney(calcEbit(refRec)),
      netIncome: scaleMoney(calcNetIncome(refRec)),
      operatingCashFlow: scaleMoney(calcOcf(refRec)),
      freeCashFlow: scaleMoney(calcFcf(refRec)),
      totalCash: scaleMoney(num(bsRef, 'cashCashEquivalentsAndShortTermInvestments', 'cashAndCashEquivalents', 'cashEquivalents')),
      totalDebt: scaleMoney(calcTotalDebt(bsRef)),
      totalAssets: scaleMoney(num(bsRef, 'totalAssets')),
      stockholdersEquity: scaleMoney(num(bsRef, 'stockholdersEquity', 'commonStockEquity')),
      sharesDiluted: num(refRec, 'dilutedAverageShares', 'basicAverageShares'),
      epsDiluted: scaleMoney(num(refRec, 'dilutedEPS', 'basicEPS'), 2),
    },
  };
}
