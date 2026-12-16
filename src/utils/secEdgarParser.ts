import { YahooTsRecord } from './yahooStatementsParser.js';

const SEC_HEADERS = {
  'User-Agent': 'RayVesCapital/1.0 (info@rayves.com)',
  'Accept': 'application/json',
};

let tickerToCikMap: Map<string, string> | null = null;
let tickerMapLoadedAt = 0;
const secFactsCache = new Map<string, { records: YahooTsRecord[]; latestBalanceSheet: YahooTsRecord | null; ts: number }>();

async function getCikForTicker(rawTicker: string): Promise<string | null> {
  const clean = rawTicker.trim().toUpperCase();
  const candidates = Array.from(new Set([
    clean,
    clean.replace(/\./g, '-'),
    clean.replace(/-/g, '.'),
  ]));

  // Refresh SEC ticker map at most once per 24 hours
  if (!tickerToCikMap || (Date.now() - tickerMapLoadedAt > 24 * 60 * 60 * 1000)) {
    try {
      const res = await fetch('https://www.sec.gov/files/company_tickers.json', {
        headers: SEC_HEADERS,
        signal: AbortSignal.timeout(4000),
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
      }
    } catch {
      // Ignore network error, return null if map not available
    }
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
 * Extracts the single most recent official SEC 10-Q / 10-K Balance Sheet snapshot.
 * Strictly requires every tag to share the EXACT same balance-sheet `end` date (never mixes dates).
 */
function extractLatestSecBalanceSheet(usGaap: Record<string, any>): YahooTsRecord | null {
  const assetsItems: SecFactItem[] = (usGaap['Assets']?.units?.['USD'] || []).filter(
    (x: SecFactItem) => (x.form === '10-Q' || x.form === '10-K' || x.form === '20-F' || x.form === '40-F') && typeof x.val === 'number' && x.end && !x.start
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

export async function fetchSecStatements(rawTicker: string): Promise<{ annual: YahooTsRecord[]; latestBalanceSheet: YahooTsRecord | null }> {
  const clean = rawTicker.trim().toUpperCase();
  const cached = secFactsCache.get(clean);
  if (cached && (Date.now() - cached.ts < 30 * 60 * 1000)) {
    return { annual: cached.records, latestBalanceSheet: cached.latestBalanceSheet };
  }

  try {
    const cik = await getCikForTicker(clean);
    if (!cik) return { annual: [], latestBalanceSheet: null };

    const [res, splits] = await Promise.all([
      fetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`, {
        headers: SEC_HEADERS,
        signal: AbortSignal.timeout(4500),
      }),
      fetchYahooSplits(clean),
    ]);
    if (!res.ok) return { annual: [], latestBalanceSheet: null };

    const facts = await res.json();
    const usGaap = {
      ...(facts?.facts?.['ifrs-full'] || {}),
      ...(facts?.facts?.['us-gaap'] || {}),
    };
    if (!usGaap || Object.keys(usGaap).length === 0) return { annual: [], latestBalanceSheet: null };
    const latestBalanceSheet = extractLatestSecBalanceSheet(usGaap);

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
    const capexMap = extractAnnualMap(usGaap, [
      'PaymentsToAcquirePropertyPlantAndEquipment',
      'PaymentsToAcquireProductiveAssets',
      'PaymentsForCapitalImprovements',
      'PaymentsToAcquireOtherPropertyPlantAndEquipment',
      'PaymentsToAcquireMachineryAndEquipment',
      'PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities',
    ], false);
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

    secFactsCache.set(clean, { records, latestBalanceSheet, ts: Date.now() });
    return { annual: records, latestBalanceSheet };
  } catch {
    return { annual: [], latestBalanceSheet: null };
  }
}

export async function fetchSecAnnualRecords(rawTicker: string): Promise<YahooTsRecord[]> {
  const { annual } = await fetchSecStatements(rawTicker);
  return annual;
}
