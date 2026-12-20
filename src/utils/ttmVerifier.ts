import { FinancialStatementTable } from '../types/stockAnalysis.js';
import { YahooTsRecord } from './yahooStatementsParser.js';

export interface TtmVerificationResult {
  status: 'verified' | 'sec_primary' | 'single_source' | 'warning';
  label: string;
  verifiedMetrics: string[];
  checkedMetrics: string[];
  sources: string[];
  asOfDate: string | null;
  bsAsOfDate: string | null;
  invariantsPassed: number;
  invariantsTotal: number;
  failedInvariants: string[];
  notes: string[];
}

function getFirstPeriodVal(tbl: FinancialStatementTable | undefined, key: string): number | null {
  if (!tbl || !Array.isArray(tbl.periods) || tbl.periods.length === 0) return null;
  const col = tbl.periods[0];
  const row = tbl.rows?.find(r => r.key === key);
  const v = row?.values?.[col];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function approxMatch(a: number | null | undefined, b: number | null | undefined, tolPct: number): boolean {
  if (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b)) return false;
  if (a === 0 && b === 0) return true;
  const denom = Math.max(Math.abs(a), Math.abs(b), 1);
  return (Math.abs(a - b) / denom) * 100 <= tolPct;
}

export function verifyTtmIntegrity(params: {
  incomeStatement?: FinancialStatementTable;
  balanceSheet?: FinancialStatementTable;
  cashFlow?: FinancialStatementTable;
  secLatestTtm?: YahooTsRecord | null;
  secLatestBs?: YahooTsRecord | null;
  secTtmUpgraded?: boolean;
  secBsUpgraded?: boolean;
  tvReference?: {
    totalRevenue?: number | null;
    netIncome?: number | null;
    freeCashFlow?: number | null;
  } | null;
  finnhubReference?: {
    epsTTM?: number | null;
    peTTM?: number | null;
    psTTM?: number | null;
    roeTTM?: number | null;
  } | null;
  marketCap?: number | null;
  finToTradeFx?: number;
}): TtmVerificationResult {
  const {
    incomeStatement,
    balanceSheet,
    cashFlow,
    secLatestTtm,
    secLatestBs,
    secTtmUpgraded = false,
    secBsUpgraded = false,
    tvReference,
    finnhubReference,
    marketCap,
    finToTradeFx = 1,
  } = params;

  const isTtmCol = incomeStatement?.periods?.[0] || null;
  const bsTtmCol = balanceSheet?.periods?.[0] || null;
  const asOfDate = isTtmCol ? (incomeStatement?.periodEndDates?.[isTtmCol] || null) : null;
  const bsAsOfDate = bsTtmCol ? (balanceSheet?.periodEndDates?.[bsTtmCol] || null) : null;

  const rev = getFirstPeriodVal(incomeStatement, 'revenue');
  const niIs = getFirstPeriodVal(incomeStatement, 'net_income');
  const niCf = getFirstPeriodVal(cashFlow, 'net_income');
  const ocf = getFirstPeriodVal(cashFlow, 'ocf');
  const capex = getFirstPeriodVal(cashFlow, 'capex');
  const fcf = getFirstPeriodVal(cashFlow, 'fcf');
  const assets = getFirstPeriodVal(balanceSheet, 'total_assets');
  const liab = getFirstPeriodVal(balanceSheet, 'total_liabilities');
  const equity = getFirstPeriodVal(balanceSheet, 'equity');

  // 1. Accounting Invariants (Sanity Checks)
  let invariantsPassed = 0;
  let invariantsTotal = 0;
  const failedInvariants: string[] = [];

  // Invariant A: TTM date >= Latest completed FY date
  if (incomeStatement && incomeStatement.periods?.[0] === 'TTM' && incomeStatement.periods?.[1]) {
    const ttmDateMs = Date.parse(incomeStatement.periodEndDates?.['TTM'] || '');
    const fyDateMs = Date.parse(incomeStatement.periodEndDates?.[incomeStatement.periods[1]] || '');
    if (Number.isFinite(ttmDateMs) && Number.isFinite(fyDateMs)) {
      invariantsTotal++;
      if (ttmDateMs >= fyDateMs - 10 * 86400_000) {
        invariantsPassed++;
      } else {
        failedInvariants.push('TTM датата е по-стара от последния годишен отчет');
      }
    }
  }

  // Invariant B: Net Income (Income Statement) === Net Income (Cash Flow)
  if (niIs !== null && niCf !== null) {
    invariantsTotal++;
    if (approxMatch(niIs, niCf, 0.5)) {
      invariantsPassed++;
    } else {
      failedInvariants.push('Разминаване в Net Income между Income Statement и Cash Flow');
    }
  }

  // Invariant C: FCF === OCF - |CapEx|
  if (ocf !== null && capex !== null && fcf !== null) {
    invariantsTotal++;
    const expectedFcf = ocf - Math.abs(capex);
    if (approxMatch(fcf, expectedFcf, 1.0)) {
      invariantsPassed++;
    } else {
      failedInvariants.push('FCF не съвпада с OCF − |CapEx|');
    }
  }

  // Invariant D: Balance Sheet Accounting Identity (Assets ≈ Liabilities + Equity)
  // Note: Minority/mezzanine equity can create small gaps; allow up to 6% before flagging corruption
  if (assets !== null && assets > 0 && liab !== null && equity !== null) {
    invariantsTotal++;
    const sum = liab + equity;
    if (approxMatch(assets, sum, 6.0)) {
      invariantsPassed++;
    } else {
      failedInvariants.push('Балансовото уравнение (Assets = Liabilities + Equity) има отклонение');
    }
  }

  // Invariant E: Currency scale sanity (MarketCap / Revenue should never be absurdly tiny like < 0.01x from unscaled TWD/JPY)
  if (marketCap != null && marketCap > 0 && rev != null && rev > 0) {
    invariantsTotal++;
    const ps = marketCap / rev;
    if (ps >= 0.02 && ps <= 10000) {
      invariantsPassed++;
    } else {
      failedInvariants.push('Необичайно съотношение Market Cap / Revenue (възможен валутен мащаб)');
    }
  }

  // 2. Cross-Source Independent Verification (Yahoo ↔ SEC EDGAR for US, and Yahoo ↔ TradingView fallback/global)
  const sources: string[] = ['Yahoo Finance'];
  const checkedMetrics: string[] = [];
  const verifiedMetrics: string[] = [];
  const notes: string[] = [];

  const hasSecTtm = Boolean(secLatestTtm && (secLatestTtm.totalRevenue != null || secLatestTtm.netIncome != null));
  const hasSecBs = Boolean(secLatestBs && secLatestBs.totalAssets != null);
  let secMatchedCount = 0;
  let secFcfMismatch = false;

  if (hasSecTtm || hasSecBs) {
    // SEC XBRL companyfacts extracted in secEdgarParser are always in USD (units.USD).
    // For US stocks and US-listed ADRs, our normalized statements are also in USD.
    const matchesSec = (ours: number, secVal: number, tolPct: number) =>
      approxMatch(ours, secVal, tolPct) ||
      (finToTradeFx > 0 && finToTradeFx !== 1 && approxMatch(ours, secVal * finToTradeFx, tolPct));

    if (secTtmUpgraded) {
      notes.push('TTM отчетите са обновени автоматично от по-новия официален SEC 10-Q/10-K.');
    }
    if (secBsUpgraded) {
      notes.push('Балансът (MRQ) е обновен автоматично от по-новия официален SEC 10-Q.');
    }

    if (secLatestTtm?.totalRevenue != null && rev != null) {
      checkedMetrics.push('Revenue');
      if (matchesSec(rev, secLatestTtm.totalRevenue, 2.0)) {
        verifiedMetrics.push('Revenue');
        secMatchedCount++;
      }
    }
    if (secLatestTtm?.netIncome != null && niIs != null) {
      checkedMetrics.push('Net Income');
      if (matchesSec(niIs, secLatestTtm.netIncome, 2.0)) {
        verifiedMetrics.push('Net Income');
        secMatchedCount++;
      }
    }
    if (secLatestTtm?.freeCashFlow != null && fcf != null) {
      checkedMetrics.push('FCF');
      if (matchesSec(fcf, secLatestTtm.freeCashFlow, 3.0)) {
        verifiedMetrics.push('FCF');
        secMatchedCount++;
      } else {
        secFcfMismatch = true;
      }
    }
    if (secLatestBs?.totalAssets != null && assets != null) {
      checkedMetrics.push('Total Assets');
      if (matchesSec(assets, secLatestBs.totalAssets, 1.5)) {
        verifiedMetrics.push('Total Assets');
        secMatchedCount++;
      }
    }

    if (secMatchedCount > 0 || secTtmUpgraded || secBsUpgraded) {
      sources.unshift('SEC EDGAR (10-Q/10-K)');
      if (secFcfMismatch && secMatchedCount > 0) {
        notes.push('FCF между SEC и Yahoo се различава леко заради класификацията на CapEx/придобивания.');
      }
    }
  }

  // Cross-check against TradingView for non-US stocks or foreign ADRs (20-F filers without US-GAAP 10-Q)
  const needsTvFallback = secMatchedCount < 2 && !secTtmUpgraded && !secBsUpgraded;
  let tvMatchedCount = 0;
  if (needsTvFallback && tvReference && (tvReference.totalRevenue != null || tvReference.netIncome != null || tvReference.freeCashFlow != null)) {
    const matchesTv = (ours: number, tvVal: number, tolPct: number) =>
      approxMatch(ours, tvVal, tolPct) ||
      (finToTradeFx > 0 && finToTradeFx !== 1 && approxMatch(ours, tvVal * finToTradeFx, tolPct));

    if (tvReference.totalRevenue != null && rev != null && !verifiedMetrics.includes('Revenue')) {
      if (!checkedMetrics.includes('Revenue')) checkedMetrics.push('Revenue');
      if (matchesTv(rev, tvReference.totalRevenue, 3.0)) {
        verifiedMetrics.push('Revenue');
        tvMatchedCount++;
      }
    }
    if (tvReference.netIncome != null && niIs != null && !verifiedMetrics.includes('Net Income')) {
      if (!checkedMetrics.includes('Net Income')) checkedMetrics.push('Net Income');
      if (matchesTv(niIs, tvReference.netIncome, 3.0)) {
        verifiedMetrics.push('Net Income');
        tvMatchedCount++;
      }
    }
    if (tvReference.freeCashFlow != null && fcf != null && !verifiedMetrics.includes('FCF')) {
      if (!checkedMetrics.includes('FCF')) checkedMetrics.push('FCF');
      if (matchesTv(fcf, tvReference.freeCashFlow, 4.0)) {
        verifiedMetrics.push('FCF');
        tvMatchedCount++;
      }
    }
    if (tvMatchedCount > 0) {
      sources.push('TradingView');
    }
  }

  // Independent 3rd/4th source check via Finnhub (US stocks EPS TTM / P/S / ROE sanity)
  let finnhubMatchedCount = 0;
  if (finnhubReference) {
    const epsDiluted = getFirstPeriodVal(incomeStatement, 'eps_diluted');
    if (
      typeof finnhubReference.epsTTM === 'number' &&
      Number.isFinite(finnhubReference.epsTTM) &&
      epsDiluted !== null
    ) {
      if (!checkedMetrics.includes('EPS (TTM)')) checkedMetrics.push('EPS (TTM)');
      if (approxMatch(epsDiluted, finnhubReference.epsTTM, 5.0)) {
        if (!verifiedMetrics.includes('EPS (TTM)')) verifiedMetrics.push('EPS (TTM)');
        finnhubMatchedCount++;
      }
    }
    if (
      typeof finnhubReference.psTTM === 'number' &&
      Number.isFinite(finnhubReference.psTTM) &&
      finnhubReference.psTTM > 0 &&
      marketCap != null &&
      marketCap > 0 &&
      rev != null &&
      rev > 0
    ) {
      const oursPs = marketCap / rev;
      if (!checkedMetrics.includes('P/S (TTM)')) checkedMetrics.push('P/S (TTM)');
      if (approxMatch(oursPs, finnhubReference.psTTM, 6.0)) {
        if (!verifiedMetrics.includes('P/S (TTM)')) verifiedMetrics.push('P/S (TTM)');
        finnhubMatchedCount++;
      }
    }
    if (finnhubMatchedCount > 0 && !sources.includes('Finnhub')) {
      sources.push('Finnhub');
    }
  }

  let status: TtmVerificationResult['status'] = 'single_source';
  let label = 'TTM · Yahoo Finance';
  const usedSec = secMatchedCount > 0 || secTtmUpgraded || secBsUpgraded;
  const usedTv = tvMatchedCount > 0;
  const usedFh = finnhubMatchedCount > 0;

  const sourceSummary = [
    usedSec ? 'SEC' : null,
    'Yahoo',
    usedTv ? 'TV' : null,
    usedFh ? 'Finnhub' : null,
  ].filter(Boolean).join(' + ');

  if (failedInvariants.length > 0) {
    status = 'warning';
    label = `TTM · ${invariantsPassed}/${invariantsTotal} проверки`;
  } else if (secTtmUpgraded || secBsUpgraded) {
    status = 'sec_primary';
    label = usedFh ? 'TTM Проверено (SEC 10-Q + Yahoo + Finnhub)' : 'TTM Проверено (SEC 10-Q + Yahoo)';
  } else if (verifiedMetrics.length >= 2) {
    status = 'verified';
    label = `TTM Проверено (${sourceSummary})`;
  } else if (verifiedMetrics.length === 1 && checkedMetrics.length === 1) {
    status = 'verified';
    label = `TTM Проверено (${sourceSummary})`;
  }

  return {
    status,
    label,
    verifiedMetrics,
    checkedMetrics,
    sources,
    asOfDate,
    bsAsOfDate,
    invariantsPassed,
    invariantsTotal,
    failedInvariants,
    notes,
  };
}
