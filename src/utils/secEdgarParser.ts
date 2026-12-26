import { YahooTsRecord } from './yahooStatementsParser.js';

const SEC_HEADERS = {
  'User-Agent': 'RayVesCapital/1.0 (info@rayves.com)',
  'Accept': 'application/json',
};

let tickerToCikMap: Map<string, string> | null = null;
let tickerMapLoadedAt = 0;
let tickerMapInFlight: Promise<Map<string, string> | null> | null = null;
const secFactsCache = new Map<string, {
  records: YahooTsRecord[];
  quarterly: YahooTsRecord[];
  latestBalanceSheet: YahooTsRecord | null;
  latestTtm: YahooTsRecord | null;
  ts: number;
}>();

const SEC_CAPEX_TAGS = [
  'PaymentsToAcquirePropertyPlantAndEquipment',
  'PaymentsToAcquireProductiveAssets',
  'PaymentsToAcquirePropertyPlantAndEquipmentAndIntangibleAssets',
  'PaymentsToAcquireOtherProductiveAssets',
  'PaymentsForCapitalImprovements',
  'PaymentsToAcquireOtherPropertyPlantAndEquipment',
  'PaymentsToAcquireMachineryAndEquipment',
  'PaymentsForConstructingAndDevelopingPropertyPlantAndEquipment',
  'PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities',
];

async function getCikForTicker(rawTicker: string): Promise<string | null> {
  const clean = rawTicker.trim().toUpperCase();
  const candidates = Array.from(new Set([
    clean,
    clean.replace(/\./g, '-'),
    clean.replace(/-/g, '.'),
  ]));

  // Refresh SEC ticker map at most once per 24 hours (deduplicated across concurrent calls)
  if (!tickerToCikMap || (Date.now() - tickerMapLoadedAt > 24 * 60 * 60 * 1000)) {
    if (!tickerMapInFlight) {
      tickerMapInFlight = (async () => {
        try {
          const res = await fetch('https://www.sec.gov/files/company_tickers.json', {
            headers: SEC_HEADERS,
            signal: AbortSignal.timeout(6500),
          });
          if (res.ok) {
            const json = (await res.json()) as Record<string, { cik_str: number; ticker: string; title: string }>;
            const map = new Map<string, string>();
            for (const k of Object.keys(json)) {
              const entry = json[k];
              if (entry?.ticker && entry?.cik_str != null) {
                const padded = String(entry.cik_str).padStart(10, '0');
                map.set(entry.ticker.toUpperCase(), padded);
              }
            }
            tickerToCikMap = map;
            tickerMapLoadedAt = Date.now();
            return map;
          }
        } catch {
          // Ignore network error, return null if map not available
        } finally {
          tickerMapInFlight = null;
        }
        return tickerToCikMap;
      })();
    }
    await tickerMapInFlight;
  }

  if (!tickerToCikMap) return null;
  for (const c of candidates) {
    const found = tickerToCikMap.get(c);
    if (found) return found;
  }
  return null;
}

interface SecFactItem {
  start?: string;
  end?: string;
  val?: number;
  form?: string;
  fp?: string;
  filed?: string;
  frame?: string;
}

function daysBetween(startStr: string, endStr: string): number {
  const s = new Date(startStr).getTime();
  const e = new Date(endStr).getTime();
  if (isNaN(s) || isNaN(e)) return 0;
  return (e - s) / (1000 * 60 * 60 * 24);
}

/**
 * Extracts annual 10-K values keyed by fiscal end year (e.g. "2021") from a list of candidate US-GAAP tags.
 * Prefers the most recently filed 10-K value for each fiscal year-end.
 */
function extractAnnualMap(
  usGaap: Record<string, any>,
  tags: string[],
  isInstant: boolean,
  unit: 'USD' | 'USD/shares' | 'shares' = 'USD'
): Record<string, { val: number; end: string; filed: string }> {
  const byYear: Record<string, { val: number; end: string; filed: string; priority: number }> = {};

  for (let p = 0; p < tags.length; p++) {
    const tag = tags[p];
    const tagObj = usGaap[tag];
    const items: SecFactItem[] = tagObj?.units?.[unit] || [];
    if (!Array.isArray(items) || items.length === 0) continue;

    for (const item of items) {
      if ((item.form !== '10-K' && item.form !== '20-F' && item.form !== '40-F') || typeof item.val !== 'number' || !item.end) continue;
      if (!isInstant) {
        if (!item.start) continue;
        const d = daysBetween(item.start, item.end);
        // Must be a full annual period (~340 to 385 days)
        if (d < 340 || d > 385) continue;
      }

      const yr = item.end.slice(0, 4);
      const filed = item.filed || '';
      const existing = byYear[yr];
      // Higher-priority tag wins for any year it covers; lower-priority tags backfill missing years
      if (!existing || (existing.priority === p && filed > existing.filed)) {
        byYear[yr] = { val: item.val, end: item.end, filed, priority: p };
      }
    }
  }

  const out: Record<string, { val: number; end: string; filed: string }> = {};
  for (const [yr, data] of Object.entries(byYear)) {
    out[yr] = { val: data.val, end: data.end, filed: data.filed };
  }
  return out;
}

async function fetchYahooSplits(ticker: string): Promise<Array<{ dateMs: number; ratio: number }>> {
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=15y&interval=1mo&events=splits`,
      { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(3500) }
    );
    if (!res.ok) return [];
    const json = await res.json();
    const rawSplits = json?.chart?.result?.[0]?.events?.splits || {};
    return Object.values(rawSplits)
      .map((s: any) => {
        const num = Number(s?.numerator || 1);
        const den = Number(s?.denominator || 1);
        const dt = Number(s?.date || 0) * 1000;
        return { dateMs: dt, ratio: den > 0 ? num / den : 1 };
      })
      .filter(s => s.dateMs > 0 && s.ratio > 0 && s.ratio !== 1);
  } catch {
    return [];
  }
}

function getSplitFactorForFiling(filed: string | undefined, splits: Array<{ dateMs: number; ratio: number }>): number {
  if (!filed || splits.length === 0) return 1;
  const filedMs = new Date(filed).getTime();
  if (!Number.isFinite(filedMs)) return 1;
  let factor = 1;
  for (const sp of splits) {
    if (filedMs < sp.dateMs) {
      factor *= sp.ratio;
    }
  }
  return factor || 1;
}

/**
 * Extracts an official SEC 10-Q / 10-K Balance Sheet snapshot at a specific `targetEnd` date
 * (or the single most recent available Balance Sheet date when `targetEnd` is omitted).
 * Strictly requires every tag to share the EXACT same balance-sheet `end` date (never mixes dates).
 */
function extractSecBalanceSheetAtDate(usGaap: Record<string, any>, explicitEnd?: string): YahooTsRecord | null {
  const assetsItems: SecFactItem[] = (usGaap['Assets']?.units?.['USD'] || []).filter(
    (x: SecFactItem) =>
      (x.form === '10-Q' || x.form === '10-K' || x.form === '20-F' || x.form === '40-F') &&
      typeof x.val === 'number' &&
      x.end &&
      !x.start &&
      (!explicitEnd || Math.abs(new Date(x.end).getTime() - new Date(explicitEnd).getTime()) <= 5 * 86400_000)
  );
  if (assetsItems.length === 0) return null;
  assetsItems.sort((a, b) => (b.end || '').localeCompare(a.end || '') || (b.filed || '').localeCompare(a.filed || ''));
  const targetEnd = assetsItems[0].end!;

  const pickAtDate = (tags: string[], unit: 'USD' | 'shares' = 'USD'): number | null => {
    for (const tag of tags) {
      const items: SecFactItem[] = (usGaap[tag]?.units?.[unit] || []).filter(
        (x: SecFactItem) =>
          x.end === targetEnd &&
          !x.start &&
          (x.form === '10-Q' || x.form === '10-K' || x.form === '20-F' || x.form === '40-F') &&
          typeof x.val === 'number'
      );
      if (items.length > 0) {
        items.sort((a, b) => (b.filed || '').localeCompare(a.filed || ''));
        return items[0].val!;
      }
    }
    return null;
  };

  const totalAssets = assetsItems[0].val!;
  const totalLiabilities = pickAtDate(['Liabilities']);
  const stockholdersEquity = pickAtDate(['StockholdersEquity', 'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest']);
  if (totalAssets == null || (stockholdersEquity == null && totalLiabilities == null)) return null;

  const cash = pickAtDate(['CashAndCashEquivalentsAtCarryingValue', 'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents']);
  const stInv = pickAtDate([
    'MarketableSecuritiesCurrent',
    'ShortTermInvestments',
    'AvailableForSaleSecuritiesCurrent',
    'AvailableForSaleSecuritiesDebtSecuritiesCurrent',
    'DebtSecuritiesCurrent',
  ]);
  const combinedCash = pickAtDate(['CashCashEquivalentsAndShortTermInvestments']) ??
    (cash !== null && stInv !== null ? cash + stInv : cash);

  const stDebt = pickAtDate(['ShortTermBorrowings', 'LongTermDebtCurrent', 'DebtCurrent', 'CommercialPaper']);
  const ltDebt = pickAtDate(['LongTermDebtNoncurrent', 'LongTermDebt', 'LongTermDebtAndCapitalLeaseObligations']);
  const opLeaseCur = pickAtDate(['OperatingLeaseLiabilityCurrent']);
  const opLeaseNc = pickAtDate(['OperatingLeaseLiabilityNoncurrent']);
  const opLeaseTotal = pickAtDate(['OperatingLeaseLiability']) ??
    (opLeaseCur !== null || opLeaseNc !== null ? (opLeaseCur ?? 0) + (opLeaseNc ?? 0) : null);

  const baseDebt = stDebt !== null || ltDebt !== null ? (stDebt ?? 0) + (ltDebt ?? 0) : null;
  const totalDebt = baseDebt !== null
    ? baseDebt + (opLeaseTotal ?? 0)
    : opLeaseTotal;

  return {
    date: `${targetEnd}T00:00:00.000Z`,
    totalAssets,
    totalLiabilitiesNetMinorityInterest: totalLiabilities,
    stockholdersEquity,
    currentAssets: pickAtDate(['AssetsCurrent']),
    currentLiabilities: pickAtDate(['LiabilitiesCurrent']),
    cashAndCashEquivalents: cash,
    otherShortTermInvestments: stInv,
    cashCashEquivalentsAndShortTermInvestments: combinedCash,
    accountsReceivable: pickAtDate(['AccountsReceivableNetCurrent', 'ReceivablesNetCurrent']),
    inventory: pickAtDate(['InventoryNet']),
    netPPE: pickAtDate(['PropertyPlantAndEquipmentNet']),
    goodwillAndOtherIntangibleAssets: pickAtDate(['Goodwill']),
    accountsPayable: pickAtDate(['AccountsPayableCurrent']),
    retainedEarnings: pickAtDate(['RetainedEarningsAccumulatedDeficit']),
    currentDebt: stDebt,
    longTermDebt: ltDebt,
    totalDebt,
    ordinarySharesNumber: pickAtDate(['CommonStockSharesOutstanding', 'EntityCommonStockSharesOutstanding'], 'shares'),
  };
}

function extractLatestSecBalanceSheet(usGaap: Record<string, any>): YahooTsRecord | null {
  return extractSecBalanceSheetAtDate(usGaap);
}

/**
 * Extracts recent standalone quarterly (3-month) SEC 10-Q / 10-K flow + balance-sheet records.
 * Uses exact GAAP accounting:
 *   - Direct 3-month fact (75..105 days) when reported (Income Statement & Q1 Cash Flow)
 *   - YTD differencing (6M - 3M for Q2, 9M - 6M for Q3) for cumulative Cash Flow statements
 *   - Annual minus 9M YTD (10-K - 9M 10-Q) for Q4 standalone quarters
 */
function extractSecQuarters(
  usGaap: Record<string, any>,
  splits: Array<{ dateMs: number; ratio: number }>
): YahooTsRecord[] {
  const revTags = [
    'RevenueFromContractWithCustomerExcludingAssessedTax',
    'Revenues',
    'SalesRevenueNet',
    'RevenueFromContractWithCustomerIncludingAssessedTax',
    'SalesRevenueGoodsNet',
    'SalesRevenueServicesNet',
    'Revenue',
  ];
  const niTags = ['NetIncomeLoss', 'ProfitLoss', 'NetIncomeLossAvailableToCommonStockholdersBasic'];
  const ocfTags = ['NetCashProvidedByUsedInOperatingActivities', 'CashFlowsFromUsedInOperatingActivities'];

  // Collect candidate recent period end dates from 10-Q / 10-K revenue, net income, or OCF filings
  const endDateSet = new Set<string>();
  for (const tag of [...revTags, ...niTags, ...ocfTags]) {
    const items: SecFactItem[] = usGaap[tag]?.units?.['USD'] || [];
    for (const it of items) {
      if ((it.form === '10-Q' || it.form === '10-K' || it.form === '20-F' || it.form === '40-F') && it.start && it.end && typeof it.val === 'number') {
        if (it.end >= '2023-01-01') endDateSet.add(it.end);
      }
    }
  }

  // Deduplicate end dates within ±10 days (keep the newer exact end date)
  const sortedEnds = Array.from(endDateSet).sort((a, b) => b.localeCompare(a));
  const distinctEnds: string[] = [];
  for (const e of sortedEnds) {
    const eMs = new Date(e).getTime();
    if (!distinctEnds.some(existing => Math.abs(new Date(existing).getTime() - eMs) <= 10 * 86400_000)) {
      distinctEnds.push(e);
    }
    if (distinctEnds.length >= 8) break;
  }

  const computeStandaloneQuarter = (
    tags: string[],
    targetEndIso: string,
    unit: 'USD' | 'USD/shares' | 'shares' = 'USD'
  ): { val: number; filed?: string } | null => {
    const targetMs = new Date(targetEndIso).getTime();
    for (const tag of tags) {
      const items: SecFactItem[] = (usGaap[tag]?.units?.[unit] || []).filter(
        (x: SecFactItem) =>
          typeof x.val === 'number' &&
          Number.isFinite(x.val) &&
          x.start &&
          x.end &&
          (x.form === '10-Q' || x.form === '10-K' || x.form === '20-F' || x.form === '40-F')
      );
      if (items.length === 0) continue;

      const atEnd = items
        .filter(x => Math.abs(new Date(x.end!).getTime() - targetMs) <= 5 * 86400_000)
        .sort((a, b) => (b.filed || '').localeCompare(a.filed || ''));

      // 1) Direct standalone 3-month fact (75..105 days)
      const direct3m = atEnd.find(x => {
        const d = daysBetween(x.start!, x.end!);
        return d >= 75 && d <= 105;
      });
      if (direct3m) {
        if (unit === 'USD/shares') {
          const adj = direct3m.val! / getSplitFactorForFiling(direct3m.filed, splits);
          return { val: parseFloat(adj.toFixed(4)), filed: direct3m.filed };
        }
        return { val: direct3m.val!, filed: direct3m.filed };
      }

      // 2) For USD & EPS flow items: YTD differencing (Q2 = 6M - 3M, Q3 = 9M - 6M, Q4 = 10-K FY - 9M)
      if (unit === 'USD' || unit === 'USD/shares') {
        const ytdCurr = atEnd.find(x => {
          const d = daysBetween(x.start!, x.end!);
          return (x.form === '10-Q' && d >= 165 && d <= 295) ||
            ((x.form === '10-K' || x.form === '20-F' || x.form === '40-F') && d >= 340 && d <= 385);
        });
        if (ytdCurr) {
          const currDur = daysBetween(ytdCurr.start!, ytdCurr.end!);
          const currStartMs = new Date(ytdCurr.start!).getTime();
          const expectedPrevDur = currDur >= 340 ? 273 : currDur - 91;
          const prevCandidates = items
            .filter(x => {
              if (x.form !== '10-Q') return false;
              const sMs = new Date(x.start!).getTime();
              const d = daysBetween(x.start!, x.end!);
              return Math.abs(sMs - currStartMs) <= 15 * 86400_000 && Math.abs(d - expectedPrevDur) <= 22;
            })
            .sort((a, b) => (b.filed || '').localeCompare(a.filed || ''));
          if (prevCandidates.length > 0) {
            const currVal = unit === 'USD/shares'
              ? ytdCurr.val! / getSplitFactorForFiling(ytdCurr.filed, splits)
              : ytdCurr.val!;
            const prevVal = unit === 'USD/shares'
              ? prevCandidates[0].val! / getSplitFactorForFiling(prevCandidates[0].filed, splits)
              : prevCandidates[0].val!;
            const diff = currVal - prevVal;
            if (Number.isFinite(diff)) {
              return {
                val: unit === 'USD/shares' ? parseFloat(diff.toFixed(4)) : diff,
                filed: ytdCurr.filed,
              };
            }
          }
        }
      }
    }
    return null;
  };

  const out: YahooTsRecord[] = [];
  for (const endIso of distinctEnds) {
    const rev = computeStandaloneQuarter(revTags, endIso)?.val ?? null;
    const cor = computeStandaloneQuarter([
      'CostOfGoodsAndServicesSold',
      'CostOfRevenue',
      'CostOfGoodsSold',
      'CostOfServices',
      'CostOfSales',
    ], endIso)?.val ?? null;
    const gpDirect = computeStandaloneQuarter(['GrossProfit'], endIso)?.val ?? null;
    const gp = gpDirect ?? (rev !== null && cor !== null ? rev - cor : null);
    const rnd = computeStandaloneQuarter(['ResearchAndDevelopmentExpense'], endIso)?.val ?? null;
    const sga = computeStandaloneQuarter(['SellingGeneralAndAdministrativeExpense'], endIso)?.val ?? null;
    const ebit = computeStandaloneQuarter(['OperatingIncomeLoss', 'ProfitLossFromOperatingActivities'], endIso)?.val ?? null;
    const intExp = computeStandaloneQuarter(['InterestExpense', 'InterestExpenseDebt'], endIso)?.val ?? null;
    const ebt = computeStandaloneQuarter([
      'IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest',
      'IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments',
    ], endIso)?.val ?? null;
    const tax = computeStandaloneQuarter(['IncomeTaxExpenseBenefit'], endIso)?.val ?? null;
    const ni = computeStandaloneQuarter(niTags, endIso)?.val ?? null;
    const da = computeStandaloneQuarter([
      'DepreciationDepletionAndAmortization',
      'DepreciationAndAmortization',
      'Depreciation',
      'DepreciationAmortizationAndAccretionNet',
      'DepreciationAndAmortisationExpense',
    ], endIso)?.val ?? null;
    const sbc = computeStandaloneQuarter([
      'ShareBasedCompensation',
      'AllocatedShareBasedCompensationExpense',
    ], endIso)?.val ?? null;
    const ocf = computeStandaloneQuarter(ocfTags, endIso)?.val ?? null;
    const capexRaw = computeStandaloneQuarter(SEC_CAPEX_TAGS, endIso)?.val ?? null;
    const capex = capexRaw !== null ? -Math.abs(capexRaw) : null;
    const fcf = ocf !== null && capex !== null ? ocf + capex : null;
    const divRaw = computeStandaloneQuarter(['PaymentsOfDividendsCommonStock', 'PaymentsOfDividends'], endIso)?.val ?? null;
    const buybackRaw = computeStandaloneQuarter(['PaymentsForRepurchaseOfCommonStock'], endIso)?.val ?? null;
    const icf = computeStandaloneQuarter(['NetCashProvidedByUsedInInvestingActivities'], endIso)?.val ?? null;
    const cff = computeStandaloneQuarter(['NetCashProvidedByUsedInFinancingActivities'], endIso)?.val ?? null;
    const epsObj = computeStandaloneQuarter(['EarningsPerShareDiluted'], endIso, 'USD/shares');
    const sharesObj = computeStandaloneQuarter([
      'WeightedAverageNumberOfDilutedSharesOutstanding',
      'WeightedAverageNumberOfSharesOutstandingBasic',
    ], endIso, 'shares');
    const bs = extractSecBalanceSheetAtDate(usGaap, endIso);

    if (rev === null && ni === null && ocf === null && !bs) continue;

    out.push({
      ...(bs || {}),
      date: `${endIso}T00:00:00.000Z`,
      totalRevenue: rev,
      costOfRevenue: cor,
      grossProfit: gp,
      researchAndDevelopment: rnd,
      sellingGeneralAndAdministration: sga,
      operatingExpense: rnd !== null && sga !== null ? rnd + sga : null,
      operatingIncome: ebit,
      interestExpense: intExp,
      pretaxIncome: ebt,
      taxProvision: tax,
      netIncome: ni,
      dilutedEPS: epsObj != null ? epsObj.val : null,
      dilutedAverageShares: sharesObj != null
        ? Math.round(sharesObj.val * getSplitFactorForFiling(sharesObj.filed, splits))
        : null,
      depreciationAndAmortization: da,
      EBITDA: ebit !== null && da !== null ? ebit + da : null,
      stockBasedCompensation: sbc,
      operatingCashFlow: ocf,
      capitalExpenditure: capex,
      freeCashFlow: fcf,
      cashDividendsPaid: divRaw !== null ? -Math.abs(divRaw) : null,
      repurchaseOfCapitalStock: buybackRaw !== null ? -Math.abs(buybackRaw) : null,
      investingCashFlow: icf,
      financingCashFlow: cff,
    });
  }

  return out;
}

/**
 * Computes official SEC EDGAR TTM flow values using exact GAAP accounting:
 *   TTM = Latest 10-K (full FY) + Current 10-Q YTD − Prior-Year 10-Q YTD
 * If the most recent filing is a 10-K (no newer 10-Q yet), TTM = Latest 10-K.
 * Strictly locks all flow items to the same latest filing `end` date (±5 days).
 */
function extractLatestSecTtm(
  usGaap: Record<string, any>,
  splits: Array<{ dateMs: number; ratio: number }> = []
): YahooTsRecord | null {
  const computeFlowTtm = (
    tags: string[],
    targetEndIso?: string,
    unit: 'USD' | 'USD/shares' = 'USD'
  ): { val: number; end: string; form: '10-Q' | '10-K' } | null => {
    const normVal = (it: SecFactItem) =>
      unit === 'USD/shares' ? it.val! / getSplitFactorForFiling(it.filed, splits) : it.val!;
    for (const tag of tags) {
      const items: SecFactItem[] = (usGaap[tag]?.units?.[unit] || []).filter(
        (x: SecFactItem) => typeof x.val === 'number' && Number.isFinite(x.val) && x.start && x.end
      );
      if (items.length === 0) continue;

      const annuals = items
        .filter(x => {
          if (x.form !== '10-K' && x.form !== '20-F' && x.form !== '40-F') return false;
          const d = daysBetween(x.start!, x.end!);
          return d >= 340 && d <= 385;
        })
        .sort((a, b) => (b.end || '').localeCompare(a.end || '') || (b.filed || '').localeCompare(a.filed || ''));

      if (annuals.length === 0) continue;
      const latestFy = annuals[0];
      const fyStartMs = new Date(latestFy.start!).getTime();
      const fyEndMs = new Date(latestFy.end!).getTime();

      // Look for current-year 10-Q YTD starting right after latestFy.end
      const ytdCurrs = items
        .filter(x => {
          if (x.form !== '10-Q') return false;
          const sMs = new Date(x.start!).getTime();
          const eMs = new Date(x.end!).getTime();
          const dur = daysBetween(x.start!, x.end!);
          // Must start within ±15 days of fyEnd + 1d, end 60..310 days after fyEnd, and be a 3M/6M/9M YTD
          const startsAtNewFy = Math.abs(sMs - (fyEndMs + 86400_000)) <= 15 * 86400_000;
          const afterFy = eMs - fyEndMs >= 60 * 86400_000 && eMs - fyEndMs <= 310 * 86400_000;
          const validDur = dur >= 75 && dur <= 295;
          if (!startsAtNewFy || !afterFy || !validDur) return false;
          if (targetEndIso && Math.abs(eMs - new Date(targetEndIso).getTime()) > 5 * 86400_000) return false;
          return true;
        })
        .sort((a, b) => (b.end || '').localeCompare(a.end || '') || (b.filed || '').localeCompare(a.filed || ''));

      if (ytdCurrs.length > 0) {
        const ytdCurr = ytdCurrs[0];
        const currDur = daysBetween(ytdCurr.start!, ytdCurr.end!);
        // Find matching prior-year YTD (same length ±15d, starting at latestFy.start ±15d)
        const ytdPrevs = items
          .filter(x => {
            if (x.form !== '10-Q') return false;
            const sMs = new Date(x.start!).getTime();
            const dur = daysBetween(x.start!, x.end!);
            return Math.abs(sMs - fyStartMs) <= 15 * 86400_000 && Math.abs(dur - currDur) <= 15;
          })
          .sort((a, b) => (b.filed || '').localeCompare(a.filed || ''));

        if (ytdPrevs.length > 0) {
          const ytdPrev = ytdPrevs[0];
          const ttmVal = normVal(latestFy) + normVal(ytdCurr) - normVal(ytdPrev);
          if (Number.isFinite(ttmVal)) {
            return {
              val: unit === 'USD/shares' ? parseFloat(ttmVal.toFixed(4)) : ttmVal,
              end: ytdCurr.end!,
              form: '10-Q',
            };
          }
        }
      }

      // No newer 10-Q (or targetEnd matches latestFy.end) -> latest 10-K IS TTM
      if (!targetEndIso || Math.abs(fyEndMs - new Date(targetEndIso).getTime()) <= 5 * 86400_000) {
        const fyVal = normVal(latestFy);
        return {
          val: unit === 'USD/shares' ? parseFloat(fyVal.toFixed(4)) : fyVal,
          end: latestFy.end!,
          form: '10-K',
        };
      }
    }
    return null;
  };

  const niAnchor = computeFlowTtm(['NetIncomeLoss', 'ProfitLoss', 'NetIncomeLossAvailableToCommonStockholdersBasic']);
  const revAnchor = computeFlowTtm([
    'RevenueFromContractWithCustomerExcludingAssessedTax',
    'Revenues',
    'SalesRevenueNet',
    'RevenueFromContractWithCustomerIncludingAssessedTax',
    'SalesRevenueGoodsNet',
    'SalesRevenueServicesNet',
    'Revenue',
  ]);
  const anchor = niAnchor || revAnchor;
  if (!anchor) return null;

  // Prefer the newer of niAnchor / revAnchor if both exist, then lock all metrics to that date
  const targetEnd = (niAnchor && revAnchor && revAnchor.end > niAnchor.end) ? revAnchor.end : anchor.end;

  const rev = computeFlowTtm([
    'RevenueFromContractWithCustomerExcludingAssessedTax',
    'Revenues',
    'SalesRevenueNet',
    'RevenueFromContractWithCustomerIncludingAssessedTax',
    'SalesRevenueGoodsNet',
    'SalesRevenueServicesNet',
    'Revenue',
  ], targetEnd)?.val ?? null;
  const cor = computeFlowTtm([
    'CostOfGoodsAndServicesSold',
    'CostOfRevenue',
    'CostOfGoodsSold',
    'CostOfServices',
    'CostOfSales',
  ], targetEnd)?.val ?? null;
  const gpDirect = computeFlowTtm(['GrossProfit'], targetEnd)?.val ?? null;
  const gp = gpDirect ?? (rev !== null && cor !== null ? rev - cor : null);
  const rnd = computeFlowTtm(['ResearchAndDevelopmentExpense'], targetEnd)?.val ?? null;
  const sga = computeFlowTtm(['SellingGeneralAndAdministrativeExpense'], targetEnd)?.val ?? null;
  const ebit = computeFlowTtm(['OperatingIncomeLoss', 'ProfitLossFromOperatingActivities'], targetEnd)?.val ?? null;
  const intExp = computeFlowTtm(['InterestExpense', 'InterestExpenseDebt'], targetEnd)?.val ?? null;
  const ebt = computeFlowTtm([
    'IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest',
    'IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments',
  ], targetEnd)?.val ?? null;
  const tax = computeFlowTtm(['IncomeTaxExpenseBenefit'], targetEnd)?.val ?? null;
  const ni = computeFlowTtm(['NetIncomeLoss', 'ProfitLoss', 'NetIncomeLossAvailableToCommonStockholdersBasic'], targetEnd)?.val ?? null;
  const da = computeFlowTtm([
    'DepreciationDepletionAndAmortization',
    'DepreciationAndAmortization',
    'Depreciation',
    'DepreciationAmortizationAndAccretionNet',
    'DepreciationAndAmortisationExpense',
  ], targetEnd)?.val ?? null;
  const sbc = computeFlowTtm([
    'ShareBasedCompensation',
    'AllocatedShareBasedCompensationExpense',
  ], targetEnd)?.val ?? null;
  const ocf = computeFlowTtm([
    'NetCashProvidedByUsedInOperatingActivities',
    'CashFlowsFromUsedInOperatingActivities',
  ], targetEnd)?.val ?? null;
  const capexRaw = computeFlowTtm(SEC_CAPEX_TAGS, targetEnd)?.val ?? null;
  const capex = capexRaw !== null ? -Math.abs(capexRaw) : null;
  const fcf = ocf !== null && capex !== null ? ocf + capex : null;
  const divRaw = computeFlowTtm(['PaymentsOfDividendsCommonStock', 'PaymentsOfDividends'], targetEnd)?.val ?? null;
  const buybackRaw = computeFlowTtm(['PaymentsForRepurchaseOfCommonStock'], targetEnd)?.val ?? null;
  const dilutedEps = computeFlowTtm(['EarningsPerShareDiluted'], targetEnd, 'USD/shares')?.val ?? null;
  const basicEps = computeFlowTtm(['EarningsPerShareBasic'], targetEnd, 'USD/shares')?.val ?? null;

  if (rev === null && ni === null && ocf === null) return null;

  return {
    date: `${targetEnd}T00:00:00.000Z`,
    totalRevenue: rev,
    costOfRevenue: cor,
    grossProfit: gp,
    researchAndDevelopment: rnd,
    sellingGeneralAndAdministration: sga,
    operatingExpense: rnd !== null && sga !== null ? rnd + sga : null,
    operatingIncome: ebit,
    interestExpense: intExp,
    pretaxIncome: ebt,
    taxProvision: tax,
    netIncome: ni,
    dilutedEPS: dilutedEps,
    basicEPS: basicEps,
    depreciationAndAmortization: da,
    EBITDA: ebit !== null && da !== null ? ebit + da : null,
    stockBasedCompensation: sbc,
    operatingCashFlow: ocf,
    capitalExpenditure: capex,
    freeCashFlow: fcf,
    cashDividendsPaid: divRaw !== null ? -Math.abs(divRaw) : null,
    repurchaseOfCapitalStock: buybackRaw !== null ? -Math.abs(buybackRaw) : null,
  };
}

export async function fetchSecStatements(rawTicker: string): Promise<{
  annual: YahooTsRecord[];
  quarterly: YahooTsRecord[];
  latestBalanceSheet: YahooTsRecord | null;
  latestTtm: YahooTsRecord | null;
}> {
  const clean = rawTicker.trim().toUpperCase();
  const cached = secFactsCache.get(clean);
  if (cached && (Date.now() - cached.ts < 30 * 60 * 1000)) {
    return {
      annual: cached.records,
      quarterly: cached.quarterly,
      latestBalanceSheet: cached.latestBalanceSheet,
      latestTtm: cached.latestTtm,
    };
  }

  try {
    const cik = await getCikForTicker(clean);
    if (!cik) return { annual: [], quarterly: [], latestBalanceSheet: null, latestTtm: null };

    const [res, splits] = await Promise.all([
      fetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`, {
        headers: SEC_HEADERS,
        signal: AbortSignal.timeout(8000),
      }),
      fetchYahooSplits(clean),
    ]);
    if (!res.ok) return { annual: [], quarterly: [], latestBalanceSheet: null, latestTtm: null };

    const facts = await res.json();
    const usGaap = {
      ...(facts?.facts?.['ifrs-full'] || {}),
      ...(facts?.facts?.['us-gaap'] || {}),
    };
    if (!usGaap || Object.keys(usGaap).length === 0) return { annual: [], quarterly: [], latestBalanceSheet: null, latestTtm: null };
    const latestBalanceSheet = extractLatestSecBalanceSheet(usGaap);
    const latestTtm = extractLatestSecTtm(usGaap, splits);
    const quarterly = extractSecQuarters(usGaap, splits);

    const revMap = extractAnnualMap(usGaap, [
      'RevenueFromContractWithCustomerExcludingAssessedTax',
      'Revenues',
      'SalesRevenueNet',
      'RevenueFromContractWithCustomerIncludingAssessedTax',
      'SalesRevenueGoodsNet',
      'SalesRevenueServicesNet',
      'Revenue',
    ], false);

    const corMap = extractAnnualMap(usGaap, [
      'CostOfGoodsAndServicesSold',
      'CostOfRevenue',
      'CostOfGoodsSold',
      'CostOfServices',
      'CostOfSales',
    ], false);

    const gpMap = extractAnnualMap(usGaap, ['GrossProfit'], false);
    const rndMap = extractAnnualMap(usGaap, ['ResearchAndDevelopmentExpense'], false);
    const sgaMap = extractAnnualMap(usGaap, ['SellingGeneralAndAdministrativeExpense'], false);
    const ebitMap = extractAnnualMap(usGaap, ['OperatingIncomeLoss', 'ProfitLossFromOperatingActivities'], false);
    const intMap = extractAnnualMap(usGaap, ['InterestExpense', 'InterestExpenseDebt'], false);
    const ebtMap = extractAnnualMap(usGaap, [
      'IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest',
      'IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments',
    ], false);
    const taxMap = extractAnnualMap(usGaap, ['IncomeTaxExpenseBenefit'], false);
    const niMap = extractAnnualMap(usGaap, ['NetIncomeLoss', 'ProfitLoss', 'NetIncomeLossAvailableToCommonStockholdersBasic'], false);
    const epsMap = extractAnnualMap(usGaap, ['EarningsPerShareDiluted'], false, 'USD/shares');
    const sharesMap = extractAnnualMap(usGaap, [
      'WeightedAverageNumberOfDilutedSharesOutstanding',
      'WeightedAverageNumberOfSharesOutstandingBasic',
    ], false, 'shares');

    // Balance Sheet (Instant)
    const cashMap = extractAnnualMap(usGaap, ['CashAndCashEquivalentsAtCarryingValue'], true);
    const stInvMap = extractAnnualMap(usGaap, ['MarketableSecuritiesCurrent', 'ShortTermInvestments', 'AvailableForSaleSecuritiesCurrent'], true);
    const arMap = extractAnnualMap(usGaap, ['AccountsReceivableNetCurrent', 'ReceivablesNetCurrent'], true);
    const invMap = extractAnnualMap(usGaap, ['InventoryNet'], true);
    const currAssetsMap = extractAnnualMap(usGaap, ['AssetsCurrent'], true);
    const ppeMap = extractAnnualMap(usGaap, ['PropertyPlantAndEquipmentNet'], true);
    const gwMap = extractAnnualMap(usGaap, ['Goodwill'], true);
    const assetsMap = extractAnnualMap(usGaap, ['Assets'], true);
    const apMap = extractAnnualMap(usGaap, ['AccountsPayableCurrent'], true);
    const stDebtMap = extractAnnualMap(usGaap, ['ShortTermBorrowings', 'LongTermDebtCurrent', 'DebtCurrent'], true);
    const currLiabMap = extractAnnualMap(usGaap, ['LiabilitiesCurrent'], true);
    const ltDebtMap = extractAnnualMap(usGaap, ['LongTermDebtNoncurrent', 'LongTermDebt', 'LongTermDebtAndCapitalLeaseObligations'], true);
    const liabMap = extractAnnualMap(usGaap, ['Liabilities'], true);
    const retainedMap = extractAnnualMap(usGaap, ['RetainedEarningsAccumulatedDeficit'], true);
    const equityMap = extractAnnualMap(usGaap, ['StockholdersEquity'], true);

    // Cash Flow (Flow)
    const daMap = extractAnnualMap(usGaap, [
      'DepreciationDepletionAndAmortization',
      'DepreciationAndAmortization',
      'Depreciation',
      'DepreciationAmortizationAndAccretionNet',
      'DepreciationAndAmortisationExpense',
    ], false);
    const sbcMap = extractAnnualMap(usGaap, [
      'ShareBasedCompensation',
      'AllocatedShareBasedCompensationExpense',
      'AdjustmentsToAdditionalPaidInCapitalSharebasedCompensationRequisiteServicePeriodRecognitionValue',
    ], false);
    const wcMap = extractAnnualMap(usGaap, [
      'IncreaseDecreaseInOperatingCapital',
      'IncreaseDecreaseInOperatingAssetsAndLiabilities',
    ], false);
    const ocfMap = extractAnnualMap(usGaap, [
      'NetCashProvidedByUsedInOperatingActivities',
      'CashFlowsFromUsedInOperatingActivities',
    ], false);
    const capexMap = extractAnnualMap(usGaap, SEC_CAPEX_TAGS, false);
    const divMap = extractAnnualMap(usGaap, ['PaymentsOfDividendsCommonStock', 'PaymentsOfDividends'], false);
    const buybackMap = extractAnnualMap(usGaap, ['PaymentsForRepurchaseOfCommonStock'], false);
    const icfMap = extractAnnualMap(usGaap, ['NetCashProvidedByUsedInInvestingActivities'], false);
    const cffMap = extractAnnualMap(usGaap, ['NetCashProvidedByUsedInFinancingActivities'], false);
    const netCashChangeMap = extractAnnualMap(usGaap, [
      'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalentsPeriodIncreaseDecreaseIncludingExchangeRateEffect',
      'CashAndCashEquivalentsPeriodIncreaseDecrease',
      'CashPeriodIncreaseDecrease',
    ], false);

    // Collect all fiscal years present in Income/CF/BS
    const allYears = Array.from(new Set([
      ...Object.keys(revMap),
      ...Object.keys(niMap),
      ...Object.keys(ocfMap),
      ...Object.keys(assetsMap),
    ]))
      .filter(y => Number(y) >= 2016)
      .sort((a, b) => Number(b) - Number(a))
      .slice(0, 12);

    const records: YahooTsRecord[] = [];
    for (const yr of allYears) {
      const endDate = revMap[yr]?.end || niMap[yr]?.end || ocfMap[yr]?.end || assetsMap[yr]?.end;
      if (!endDate) continue;

      const rev = revMap[yr]?.val ?? null;
      const cor = corMap[yr]?.val ?? null;
      const gp = gpMap[yr]?.val ?? (rev !== null && cor !== null ? rev - cor : null);
      const rnd = rndMap[yr]?.val ?? null;
      const sga = sgaMap[yr]?.val ?? null;
      const opExp = rnd !== null && sga !== null ? rnd + sga : null;
      const ebit = ebitMap[yr]?.val ?? null;
      const da = daMap[yr]?.val ?? null;
      const ebitda = ebit !== null && da !== null ? ebit + da : null;

      const cash = cashMap[yr]?.val ?? null;
      const stInv = stInvMap[yr]?.val ?? null;
      const totalCash = cash !== null && stInv !== null ? cash + stInv : cash;
      const stDebt = stDebtMap[yr]?.val ?? null;
      const ltDebt = ltDebtMap[yr]?.val ?? null;
      const totalDebt = stDebt !== null && ltDebt !== null ? stDebt + ltDebt : (ltDebt ?? stDebt);

      const ocf = ocfMap[yr]?.val ?? null;
      const capexRaw = capexMap[yr]?.val ?? null;
      const capex = capexRaw !== null ? -Math.abs(capexRaw) : null;
      const fcf = ocf !== null && capex !== null ? ocf + capex : null;
      const wcRaw = wcMap[yr]?.val ?? null;
      const changeInWc = wcRaw !== null ? -wcRaw : null;
      const icf = icfMap[yr]?.val ?? null;
      const cff = cffMap[yr]?.val ?? null;
      const netCashChange = netCashChangeMap[yr]?.val ?? (
        ocf !== null && icf !== null && cff !== null ? ocf + icf + cff : null
      );

      const divRaw = divMap[yr]?.val ?? null;
      const buybackRaw = buybackMap[yr]?.val ?? null;

      records.push({
        date: `${endDate}T00:00:00.000Z`,
        totalRevenue: rev,
        costOfRevenue: cor,
        grossProfit: gp,
        researchAndDevelopment: rnd,
        sellingGeneralAndAdministration: sga,
        operatingExpense: opExp,
        operatingIncome: ebit,
        interestExpense: intMap[yr]?.val ?? null,
        pretaxIncome: ebtMap[yr]?.val ?? null,
        taxProvision: taxMap[yr]?.val ?? null,
        netIncome: niMap[yr]?.val ?? null,
        dilutedEPS: epsMap[yr]?.val != null
          ? parseFloat((epsMap[yr].val / getSplitFactorForFiling(epsMap[yr].filed, splits)).toFixed(4))
          : null,
        dilutedAverageShares: sharesMap[yr]?.val != null
          ? Math.round(sharesMap[yr].val * getSplitFactorForFiling(sharesMap[yr].filed, splits))
          : null,
        EBITDA: ebitda,
        cashAndCashEquivalents: cash,
        otherShortTermInvestments: stInv,
        cashCashEquivalentsAndShortTermInvestments: totalCash,
        accountsReceivable: arMap[yr]?.val ?? null,
        inventory: invMap[yr]?.val ?? null,
        currentAssets: currAssetsMap[yr]?.val ?? null,
        netPPE: ppeMap[yr]?.val ?? null,
        goodwillAndOtherIntangibleAssets: gwMap[yr]?.val ?? null,
        totalAssets: assetsMap[yr]?.val ?? null,
        accountsPayable: apMap[yr]?.val ?? null,
        currentDebt: stDebt,
        currentLiabilities: currLiabMap[yr]?.val ?? null,
        longTermDebt: ltDebt,
        totalDebt,
        totalLiabilitiesNetMinorityInterest: liabMap[yr]?.val ?? null,
        retainedEarnings: retainedMap[yr]?.val ?? null,
        stockholdersEquity: equityMap[yr]?.val ?? null,
        depreciationAndAmortization: da,
        stockBasedCompensation: sbcMap[yr]?.val ?? null,
        changeInWorkingCapital: changeInWc,
        operatingCashFlow: ocf,
        capitalExpenditure: capex,
        freeCashFlow: fcf,
        cashDividendsPaid: divRaw !== null ? -Math.abs(divRaw) : null,
        repurchaseOfCapitalStock: buybackRaw !== null ? -Math.abs(buybackRaw) : null,
        investingCashFlow: icf,
        financingCashFlow: cff,
        changesInCash: netCashChange,
      });
    }

    secFactsCache.set(clean, { records, quarterly, latestBalanceSheet, latestTtm, ts: Date.now() });
    return { annual: records, quarterly, latestBalanceSheet, latestTtm };
  } catch {
    return { annual: [], quarterly: [], latestBalanceSheet: null, latestTtm: null };
  }
}

export async function fetchSecAnnualRecords(rawTicker: string): Promise<YahooTsRecord[]> {
  const { annual } = await fetchSecStatements(rawTicker);
  return annual;
}
