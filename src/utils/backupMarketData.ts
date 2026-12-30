/**
 * Global Multi-Provider Market Data & Resilient Failover Layer (Live-Verified)
 *
 * Covers ALL major global exchanges automatically:
 *  1. CNBC Harmony API (free, no key): real-time 1D/5D intraday + 2Y daily + 10Y weekly across 30+ countries (US, Europe, UK, Nordics, Asia, LatAm)
 *  2. NASDAQ Official Historical API (free, no key): official US exchange daily OHLCV (up to 10Y)
 *  3. TradingView Global Scanner (free, no key): live quotes + full TTM fundamental & balance-sheet snapshot across 100+ global exchanges (incl. Sofia BSE, Poland, India, Korea, Brazil, Europe)
 *  4. Twelve Data API (optional TWELVEDATA_API_KEY): intraday + global daily/weekly history
 *  5. EODHD Global API (optional EODHD_API_KEY — ready to activate with 1 env var): 70+ exchanges (incl. Sofia BSE), 20-30Y GAAP/IFRS annual & quarterly statements + OHLCV
 */

import type { YahooTsRecord } from './yahooStatementsParser.js';

export interface BackupChartResult {
  timestamps: number[];
  prices: number[];
  source: 'cnbc-backup' | 'nasdaq-backup' | 'twelvedata-backup' | 'eodhd-live';
}

export interface BackupQuoteResult {
  price: number;
  open: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  source: 'cnbc-backup' | 'nasdaq-backup' | 'eodhd-live';
}

export interface BackupStatementsResult {
  annual: YahooTsRecord[];
  quarterly: YahooTsRecord[];
  latestBalanceSheet: YahooTsRecord | null;
  latestTtm: YahooTsRecord | null;
  source: 'eodhd-live' | 'tradingview-global';
}

const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept: 'application/json,text/plain,*/*',
};

const CNBC_INDEX_MAP: Record<string, string> = {
  '^GSPC': '.SPX',
  '^SPX': '.SPX',
  '^NDX': '.NDX',
  '^IXIC': '.IXIC',
  '^DJI': '.DJI',
  '^RUT': '.RUT',
  '^VIX': '.VIX',
  '^GDAXI': '.GDAXI',
  '^FTSE': '.FTSE',
  '^FCHI': '.FCHI',
  '^N225': '.N225',
  '^HSI': '.HSI',
  '^STOXX50E': '.STOXX50E',
  '^AEX': '.AEX',
  '^SSMI': '.SSMI',
  '^IBEX': '.IBEX',
  '^BVSP': '.BVSP',
  '^BSESN': '.BSESN',
  '^NSEI': '.NSEI',
  '^KS11': '.KS11',
  '^TWII': '.TWII',
  '^AXJO': '.AXJO',
  '^GSPTSE': '.GSPTSE',
};

/**
 * Converts a Yahoo Finance / platform ticker to a CNBC Harmony symbol across 30+ global exchanges.
 */
export function toCnbcSymbol(rawTicker: string): string | null {
  const clean = (rawTicker || '').trim().toUpperCase();
  if (!clean) return null;
  if (CNBC_INDEX_MAP[clean]) return CNBC_INDEX_MAP[clean];
  if (clean.includes('=') || /-USD$|-EUR$/.test(clean) || clean.startsWith('^')) return null;

  if (clean.includes(':')) {
    const [ex, t] = clean.split(':');
    if (!t) return null;
    const exMap: Record<string, string> = {
      NASDAQ: '', NYSE: '', AMEX: '',
      ETR: '-DE', XETRA: '-DE', XETR: '-DE', FRA: '-DE',
      EPA: '-FR', PAR: '-FR',
      LON: '-GB', LSE: '-GB',
      AMS: '-NL',
      SWX: '-CH', SIX: '-CH',
      BIT: '-IT', MIL: '-IT',
      BME: '-ES',
      STO: '-SE',
      CPH: '-DK',
      OSL: '-NO',
      HEL: '-FI',
      EBR: '-BE',
      VIE: '-AT',
      LIS: '-PT',
      WSE: '-PL', GPW: '-PL',
      ATH: '-GR',
      ISE: '-IE',
      HKG: '-HK', HKEX: '-HK',
      TYO: '.T', TSE: '.T',
      NSE: '-IN', BSE_IN: '-IN',
      KRX: '-KR', KOSDAQ: '-KR',
      TWSE: '-TW', TPE: '-TW',
      SGX: '-SG',
      ASX: '-AU',
      NZX: '-NZ',
      TSX: '-CA',
      BVMF: '-BR',
      BMV: '-MX',
      TASE: '-IL',
      JSE: '-ZA',
    };
    if (!(ex in exMap)) return null;
    return `${t.replace(/-/g, '.')}${exMap[ex]}`;
  }

  const suffixMap: Array<[RegExp, string]> = [
    [/\.DE$/, '-DE'],
    [/\.F$/, '-DE'],
    [/\.PA$/, '-FR'],
    [/\.L$/, '-GB'],
    [/\.AS$/, '-NL'],
    [/\.SW$/, '-CH'],
    [/\.MI$/, '-IT'],
    [/\.MC$/, '-ES'],
    [/\.ST$/, '-SE'],
    [/\.CO$/, '-DK'],
    [/\.OL$/, '-NO'],
    [/\.HE$/, '-FI'],
    [/\.BR$/, '-BE'],
    [/\.VI$/, '-AT'],
    [/\.LS$/, '-PT'],
    [/\.WA$/, '-PL'],
    [/\.AT$/, '-GR'],
    [/\.IR$/, '-IE'],
    [/\.HK$/, '-HK'],
    [/\.T$/, '.T'],
    [/\.NS$/, '-IN'],
    [/\.BO$/, '-IN'],
    [/\.KS$/, '-KR'],
    [/\.KQ$/, '-KR'],
    [/\.TW$/, '-TW'],
    [/\.TWO$/, '-TW'],
    [/\.SI$/, '-SG'],
    [/\.AX$/, '-AU'],
    [/\.NZ$/, '-NZ'],
    [/\.TO$/, '-CA'],
    [/\.V$/, '-CA'],
    [/\.SA$/, '-BR'],
    [/\.MX$/, '-MX'],
    [/\.TA$/, '-IL'],
    [/\.JO$/, '-ZA'],
  ];
  for (const [re, cnbcSuf] of suffixMap) {
    if (re.test(clean)) {
      const base = clean.replace(re, '').replace(/-/g, '.');
      return `${base}${cnbcSuf}`;
    }
  }

  // Unsupported local exchange suffix (e.g. .SO Sofia BSE -> handled by TradingView / EODHD)
  if (/\.[A-Z]{1,4}$/.test(clean)) return null;

  // Plain US ticker (e.g. BRK-B -> BRK.B)
  return clean.replace(/-/g, '.');
}

/**
 * Converts a Yahoo Finance / platform ticker into an EODHD symbol (70+ global exchanges incl. Sofia BSE `.BSE`).
 */
export function toEodhdSymbol(rawTicker: string): string | null {
  const clean = (rawTicker || '').trim().toUpperCase();
  if (!clean || clean.includes('=') || clean.startsWith('^')) return null;

  if (clean.includes(':')) {
    const [ex, t] = clean.split(':');
    if (!t) return null;
    const map: Record<string, string> = {
      NASDAQ: 'US', NYSE: 'US', AMEX: 'US',
      ETR: 'XETRA', XETRA: 'XETRA', XETR: 'XETRA', FRA: 'F',
      EPA: 'PA', PAR: 'PA', LON: 'LSE', LSE: 'LSE',
      AMS: 'AS', SWX: 'SW', SIX: 'SW', BIT: 'MI', MIL: 'MI',
      BME: 'MC', STO: 'ST', CPH: 'CO', OSL: 'OL', HEL: 'HE',
      EBR: 'BR', VIE: 'VI', LIS: 'LS', WSE: 'WAR', GPW: 'WAR',
      BUL: 'BSE', BSE: 'BSE', SOF: 'BSE',
      TYO: 'TSE', TSE: 'TSE', HKG: 'HK', ASX: 'AU', TSX: 'TO',
      NSE: 'NSE', KRX: 'KO', TWSE: 'TW', SGX: 'SG', BVMF: 'SA',
    };
    const eodEx = map[ex];
    return eodEx ? `${t}.${eodEx}` : null;
  }

  const suffixMap: Array<[RegExp, string]> = [
    [/\.DE$/, '.XETRA'],
    [/\.L$/, '.LSE'],
    [/\.SO$/, '.BSE'], // Bulgarian Stock Exchange (Sofia)
    [/\.WA$/, '.WAR'],
    [/\.T$/, '.TSE'],
    [/\.AX$/, '.AU'],
    [/\.KS$/, '.KO'],
    [/\.KQ$/, '.KQ'],
    [/\.NS$/, '.NSE'],
  ];
  for (const [re, eodSuf] of suffixMap) {
    if (re.test(clean)) return clean.replace(re, eodSuf);
  }

  if (/\.[A-Z]{1,4}$/.test(clean)) return clean; // .PA, .AS, .SW, .MI, .MC, .ST, .CO, .OL, .HE, .BR, .VI, .HK, .TO, .SA, .TW, .SI already match EODHD!
  return `${clean}.US`;
}

function getRangeCutoffSec(range: string, nowSec: number): number {
  const r = (range || '1y').toLowerCase();
  const now = new Date(nowSec * 1000);
  switch (r) {
    case '1d':
      return nowSec - 2 * 86400;
    case '5d':
    case '7d':
    case '1w':
      return nowSec - 7 * 86400;
    case '1m':
    case '1mo':
      return nowSec - 32 * 86400;
    case '3m':
    case '3mo':
      return nowSec - 93 * 86400;
    case '6m':
    case '6mo':
      return nowSec - 185 * 86400;
    case 'ytd':
      return Math.floor(Date.UTC(now.getUTCFullYear(), 0, 1) / 1000);
    case '1y':
      return nowSec - 367 * 86400;
    case '2y':
      return nowSec - 733 * 86400;
    case '3y':
      return nowSec - 3 * 366 * 86400;
    case '5y':
      return nowSec - 5 * 366 * 86400;
    case '10y':
      return nowSec - 10 * 366 * 86400;
    case 'all':
    case 'max':
    default:
      return 0;
  }
}

/**
 * 1. CNBC Harmony Chart API (free, no key — 30+ countries, 1D..10Y).
 */
export async function fetchCnbcHistory(
  yahooTicker: string,
  range: string
): Promise<BackupChartResult | null> {
  const cnbcSym = toCnbcSymbol(yahooTicker);
  if (!cnbcSym) return null;

  const r = (range || '1y').toLowerCase();
  let endpoint = '1Y';
  if (r === '1d') endpoint = '1D';
  else if (r === '5d' || r === '7d' || r === '1w') endpoint = '5D';
  else if (r === '3y' || r === '5y' || r === '10y' || r === 'all' || r === 'max') endpoint = '5Y';
  else endpoint = '1Y';

  const url = `https://ts-api.cnbc.com/harmony/app/charts/${endpoint}.json?symbol=${encodeURIComponent(cnbcSym)}`;
  try {
    const res = await fetch(url, {
      headers: BROWSER_HEADERS,
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as any;
    const bars = json?.barData?.priceBars;
    if (!Array.isArray(bars) || bars.length < 2) return null;

    const isUk = cnbcSym.endsWith('-GB');
    const allPts: Array<{ ts: number; price: number }> = [];
    for (const b of bars) {
      const ms = Number(b?.tradeTimeinMills);
      const rawClose = parseFloat(b?.close);
      if (!Number.isFinite(ms) || ms <= 0 || !Number.isFinite(rawClose) || rawClose <= 0) continue;
      const price = isUk && rawClose > 500 ? rawClose / 100 : rawClose;
      allPts.push({ ts: Math.round(ms / 1000), price: parseFloat(price.toFixed(2)) });
    }
    if (allPts.length < 2) return null;

    allPts.sort((a, b) => a.ts - b.ts);
    const lastTs = allPts[allPts.length - 1].ts;
    const cutoff = getRangeCutoffSec(r, lastTs);
    let filtered = cutoff > 0 ? allPts.filter(p => p.ts >= cutoff) : allPts;
    if (filtered.length < 2) filtered = allPts;

    const maxPts = r === '1d' ? 160 : r === '5d' || r === '7d' || r === '1w' ? 220 : 600;
    const step = filtered.length > maxPts ? Math.ceil(filtered.length / maxPts) : 1;
    const timestamps: number[] = [];
    const prices: number[] = [];
    for (let i = 0; i < filtered.length; i += step) {
      timestamps.push(filtered[i].ts);
      prices.push(filtered[i].price);
    }
    const last = filtered[filtered.length - 1];
    if (timestamps[timestamps.length - 1] !== last.ts) {
      timestamps.push(last.ts);
      prices.push(last.price);
    }

    if (timestamps.length < 2) return null;
    return { timestamps, prices, source: 'cnbc-backup' };
  } catch {
    return null;
  }
}

/**
 * 2. NASDAQ Official Historical API (free, no key — US equities up to 10Y).
 */
export async function fetchNasdaqHistory(
  yahooTicker: string,
  range: string
): Promise<BackupChartResult | null> {
  const r = (range || '1y').toLowerCase();
  if (r === '1d' || r === '5d' || r === '7d' || r === '1w') return null;

  const clean = (yahooTicker || '').trim().toUpperCase();
  if (!clean || clean.includes('.') || clean.includes('=') || clean.startsWith('^') || clean.includes(':')) {
    return null;
  }
  const nqSym = clean.replace(/-/g, '.');

  const now = new Date();
  const cutoffSec = getRangeCutoffSec(r, Math.floor(now.getTime() / 1000));
  const fromDate = cutoffSec > 0
    ? new Date(cutoffSec * 1000)
    : new Date(now.getTime() - 10 * 365 * 86400_000);
  const fromIso = fromDate.toISOString().slice(0, 10);
  const toIso = now.toISOString().slice(0, 10);
  const limit = r === '1m' ? 35 : r === '3m' ? 80 : r === '6m' ? 150 : r === '1y' || r === 'ytd' ? 270 : 2600;

  const url = `https://api.nasdaq.com/api/quote/${encodeURIComponent(nqSym)}/historical?assetclass=stocks&fromdate=${fromIso}&todate=${toIso}&limit=${limit}`;
  try {
    const res = await fetch(url, {
      headers: BROWSER_HEADERS,
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as any;
    const rows = json?.data?.tradesTable?.rows;
    if (!Array.isArray(rows) || rows.length < 2) return null;

    const pts: Array<{ ts: number; price: number }> = [];
    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i];
      const dateStr = String(row?.date || '').trim();
      const parts = dateStr.split('/');
      if (parts.length !== 3) continue;
      const dtMs = Date.UTC(Number(parts[2]), Number(parts[0]) - 1, Number(parts[1]), 16, 0, 0);
      const closeNum = parseFloat(String(row?.close || '').replace(/[^0-9.-]/g, ''));
      if (!Number.isFinite(dtMs) || !Number.isFinite(closeNum) || closeNum <= 0) continue;
      pts.push({ ts: Math.round(dtMs / 1000), price: parseFloat(closeNum.toFixed(2)) });
    }
    if (pts.length < 2) return null;

    const isMultiYear = r === '3y' || r === '5y' || r === '10y' || r === 'all' || r === 'max';
    const step = isMultiYear ? 5 : 1;
    const timestamps: number[] = [];
    const prices: number[] = [];
    for (let i = 0; i < pts.length; i += step) {
      timestamps.push(pts[i].ts);
      prices.push(pts[i].price);
    }
    const last = pts[pts.length - 1];
    if (timestamps[timestamps.length - 1] !== last.ts) {
      timestamps.push(last.ts);
      prices.push(last.price);
    }

    return { timestamps, prices, source: 'nasdaq-backup' };
  } catch {
    return null;
  }
}

/**
 * 3. EODHD Global Historical OHLCV (auto-activates when EODHD_API_KEY is set — 70+ exchanges incl. Sofia BSE).
 */
export async function fetchEodhdHistory(
  yahooTicker: string,
  range: string
): Promise<BackupChartResult | null> {
  const apiKey = (process.env.EODHD_API_KEY || '').trim();
  if (!apiKey) return null;
  const r = (range || '1y').toLowerCase();
  if (r === '1d' || r === '5d' || r === '7d' || r === '1w') return null;

  const eodSym = toEodhdSymbol(yahooTicker);
  if (!eodSym) return null;

  const now = new Date();
  const cutoffSec = getRangeCutoffSec(r, Math.floor(now.getTime() / 1000));
  const fromIso = cutoffSec > 0
    ? new Date(cutoffSec * 1000).toISOString().slice(0, 10)
    : new Date(now.getTime() - 20 * 365 * 86400_000).toISOString().slice(0, 10);
  const period = (r === '3y' || r === '5y' || r === '10y' || r === 'all' || r === 'max') ? 'w' : 'd';

  const url = `https://eodhd.com/api/eod/${encodeURIComponent(eodSym)}?api_token=${encodeURIComponent(apiKey)}&fmt=json&from=${fromIso}&period=${period}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return null;
    const arr = (await res.json()) as any[];
    if (!Array.isArray(arr) || arr.length < 2) return null;

    const isUk = eodSym.endsWith('.LSE');
    const timestamps: number[] = [];
    const prices: number[] = [];
    for (const row of arr) {
      const dtMs = Date.parse(`${row?.date}T16:00:00Z`);
      const rawClose = Number(row?.close ?? row?.adjusted_close);
      if (!Number.isFinite(dtMs) || !Number.isFinite(rawClose) || rawClose <= 0) continue;
      const px = isUk && rawClose > 500 ? rawClose / 100 : rawClose;
      timestamps.push(Math.round(dtMs / 1000));
      prices.push(parseFloat(px.toFixed(2)));
    }
    if (timestamps.length < 2) return null;
    return { timestamps, prices, source: 'eodhd-live' };
  } catch {
    return null;
  }
}

const eodhdFundCache = new Map<string, { data: BackupStatementsResult; ts: number }>();

/**
 * 4. EODHD Global Financial Statements (auto-activates when EODHD_API_KEY is set — 70+ exchanges, 20-30Y GAAP/IFRS).
 */
export async function fetchEodhdStatements(
  yahooTicker: string
): Promise<BackupStatementsResult | null> {
  const apiKey = (process.env.EODHD_API_KEY || '').trim();
  if (!apiKey) return null;

  const eodSym = toEodhdSymbol(yahooTicker);
  if (!eodSym) return null;

  const cached = eodhdFundCache.get(eodSym);
  if (cached && Date.now() - cached.ts < 30 * 60_000) {
    return cached.data;
  }

  const url = `https://eodhd.com/api/fundamentals/${encodeURIComponent(eodSym)}?api_token=${encodeURIComponent(apiKey)}&fmt=json&filter=Financials,SharesStats`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const json = (await res.json()) as any;
    const fin = json?.Financials;
    if (!fin) return null;

    const toN = (v: any): number | null => {
      if (v === null || v === undefined || v === '') return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };

    const mergePeriodMap = (
      incMap: Record<string, any> | undefined,
      bsMap: Record<string, any> | undefined,
      cfMap: Record<string, any> | undefined,
      maxCount: number
    ): YahooTsRecord[] => {
      const dates = Array.from(
        new Set([
          ...Object.keys(incMap || {}),
          ...Object.keys(bsMap || {}),
          ...Object.keys(cfMap || {}),
        ])
      )
        .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d))
        .sort((a, b) => b.localeCompare(a))
        .slice(0, maxCount);

      const records: YahooTsRecord[] = [];
      for (const dt of dates) {
        const inc = incMap?.[dt] || {};
        const bs = bsMap?.[dt] || {};
        const cf = cfMap?.[dt] || {};

        const rev = toN(inc.totalRevenue);
        const cor = toN(inc.costOfRevenue);
        const gp = toN(inc.grossProfit) ?? (rev !== null && cor !== null ? rev - cor : null);
        const ebit = toN(inc.operatingIncome) ?? toN(inc.ebit);
        const da = toN(inc.depreciationAndAmortization) ?? toN(cf.depreciation);
        const ebitda = toN(inc.ebitda) ?? (ebit !== null && da !== null ? ebit + da : null);
        const ni = toN(inc.netIncome) ?? toN(inc.netIncomeApplicableToCommonShares);

        const ocf = toN(cf.totalCashFromOperatingActivities);
        const capexRaw = toN(cf.capitalExpenditures);
        const capex = capexRaw !== null ? -Math.abs(capexRaw) : null;
        const fcf = ocf !== null && capex !== null ? ocf + capex : toN(cf.freeCashFlow);

        const cash = toN(bs.cash) ?? toN(bs.cashAndEquivalents);
        const stInv = toN(bs.shortTermInvestments);
        const totalCash = toN(bs.cashAndShortTermInvestments) ?? (cash !== null && stInv !== null ? cash + stInv : cash);
        const stDebt = toN(bs.shortTermDebt) ?? toN(bs.shortLongTermDebt);
        const ltDebt = toN(bs.longTermDebt) ?? toN(bs.longTermDebtTotal);
        const totalDebt = toN(bs.shortLongTermDebtTotal) ?? (stDebt !== null || ltDebt !== null ? (stDebt ?? 0) + (ltDebt ?? 0) : null);

        if (rev === null && ni === null && ocf === null && toN(bs.totalAssets) === null) continue;

        records.push({
          date: `${dt}T00:00:00.000Z`,
          totalRevenue: rev,
          costOfRevenue: cor,
          grossProfit: gp,
          researchAndDevelopment: toN(inc.researchDevelopment),
          sellingGeneralAndAdministration: toN(inc.sellingGeneralAdministrative),
          operatingExpense: toN(inc.totalOperatingExpenses),
          operatingIncome: ebit,
          interestExpense: toN(inc.interestExpense),
          pretaxIncome: toN(inc.incomeBeforeTax),
          taxProvision: toN(inc.incomeTaxExpense),
          netIncome: ni,
          EBITDA: ebitda,
          depreciationAndAmortization: da,
          cashAndCashEquivalents: cash,
          otherShortTermInvestments: stInv,
          cashCashEquivalentsAndShortTermInvestments: totalCash,
          accountsReceivable: toN(bs.netReceivables),
          inventory: toN(bs.inventory),
          currentAssets: toN(bs.totalCurrentAssets),
          netPPE: toN(bs.propertyPlantAndEquipmentNet),
          goodwillAndOtherIntangibleAssets: toN(bs.goodWill),
          totalAssets: toN(bs.totalAssets),
          accountsPayable: toN(bs.accountsPayable),
          currentDebt: stDebt,
          currentLiabilities: toN(bs.totalCurrentLiabilities),
          longTermDebt: ltDebt,
          totalDebt,
          totalLiabilitiesNetMinorityInterest: toN(bs.totalLiab),
          retainedEarnings: toN(bs.retainedEarnings),
          stockholdersEquity: toN(bs.totalStockholderEquity),
          ordinarySharesNumber: toN(bs.commonStockSharesOutstanding) ?? toN(json?.SharesStats?.SharesOutstanding),
          dilutedAverageShares: toN(bs.commonStockSharesOutstanding) ?? toN(json?.SharesStats?.SharesOutstanding),
          operatingCashFlow: ocf,
          capitalExpenditure: capex,
          freeCashFlow: fcf,
          cashDividendsPaid: toN(cf.dividendsPaid) !== null ? -Math.abs(toN(cf.dividendsPaid)!) : null,
          repurchaseOfCapitalStock: toN(cf.salePurchaseOfStock),
          investingCashFlow: toN(cf.totalCashflowsFromInvestingActivities),
          financingCashFlow: toN(cf.totalCashFromFinancingActivities),
        });
      }
      return records;
    };

    const annual = mergePeriodMap(
      fin.Income_Statement?.yearly,
      fin.Balance_Sheet?.yearly,
      fin.Cash_Flow?.yearly,
      12
    );
    const quarterly = mergePeriodMap(
      fin.Income_Statement?.quarterly,
      fin.Balance_Sheet?.quarterly,
      fin.Cash_Flow?.quarterly,
      12
    );
    const latestBalanceSheet = quarterly.find(r => r.totalAssets != null) || annual[0] || null;

    // Build TTM from latest 4 quarters when available, else latest annual
    let latestTtm: YahooTsRecord | null = null;
    if (quarterly.length >= 4) {
      const q4 = quarterly.slice(0, 4);
      const sumKey = (k: string) => {
        const vals = q4.map(x => x[k]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
        return vals.length === 4 ? vals.reduce((a, b) => a + b, 0) : null;
      };
      const ocf = sumKey('operatingCashFlow');
      const capex = sumKey('capitalExpenditure');
      latestTtm = {
        date: q4[0].date,
        totalRevenue: sumKey('totalRevenue'),
        costOfRevenue: sumKey('costOfRevenue'),
        grossProfit: sumKey('grossProfit'),
        operatingIncome: sumKey('operatingIncome'),
        netIncome: sumKey('netIncome'),
        depreciationAndAmortization: sumKey('depreciationAndAmortization'),
        EBITDA: sumKey('EBITDA'),
        operatingCashFlow: ocf,
        capitalExpenditure: capex,
        freeCashFlow: ocf !== null && capex !== null ? ocf - Math.abs(capex) : sumKey('freeCashFlow'),
        cashDividendsPaid: sumKey('cashDividendsPaid'),
        dilutedAverageShares: q4[0].dilutedAverageShares ?? q4[0].ordinarySharesNumber ?? null,
      };
    } else if (annual.length > 0) {
      latestTtm = { ...annual[0] };
    }

    const result: BackupStatementsResult = {
      annual,
      quarterly,
      latestBalanceSheet,
      latestTtm,
      source: 'eodhd-live',
    };
    if (annual.length > 0 || quarterly.length > 0) {
      eodhdFundCache.set(eodSym, { data: result, ts: Date.now() });
      return result;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * 5. TradingView Regional/Global Scanner TTM Snapshot Fallback (free, no key — ~100+ global exchanges incl. Sofia BSE).
 * Routes to the stock's native country scanner endpoint first so all financials are returned in the exact local reporting currency
 * (EUR for XETR/BSESOF, DKK for OMXCOP, PLN for GPW, INR for NSE, KRW for KRX, JPY for TSE, etc.), with /global/scan fallback.
 */
export async function fetchTradingViewGlobalFundamentals(
  rawTicker: string
): Promise<BackupStatementsResult | null> {
  const clean = (rawTicker || '').trim().toUpperCase();
  if (!clean || clean.includes('=') || clean.startsWith('^')) return null;

  const candidates: string[] = [];
  let scannerEndpoint = 'global';

  const addBaseCandidates = (exchanges: string[], base: string) => {
    const variants = base.includes('-')
      ? [base.replace(/-/g, '_'), base.replace(/-/g, '.'), base]
      : [base];
    for (const ex of exchanges) {
      for (const v of variants) {
        candidates.push(`${ex}:${v}`);
      }
    }
  };

  if (clean.includes(':')) {
    const [ex, t] = clean.split(':');
    const exMap: Record<string, { tvEx: string[]; market: string }> = {
      ETR: { tvEx: ['XETR', 'FWB'], market: 'germany' },
      XETRA: { tvEx: ['XETR', 'FWB'], market: 'germany' },
      XETR: { tvEx: ['XETR', 'FWB'], market: 'germany' },
      FRA: { tvEx: ['FWB', 'XETR'], market: 'germany' },
      EPA: { tvEx: ['EURONEXT'], market: 'france' },
      PAR: { tvEx: ['EURONEXT'], market: 'france' },
      AMS: { tvEx: ['EURONEXT'], market: 'netherlands' },
      EBR: { tvEx: ['EURONEXT'], market: 'belgium' },
      LIS: { tvEx: ['EURONEXT'], market: 'portugal' },
      LON: { tvEx: ['LSE'], market: 'uk' },
      LSE: { tvEx: ['LSE'], market: 'uk' },
      SWX: { tvEx: ['SIX'], market: 'switzerland' },
      SIX: { tvEx: ['SIX'], market: 'switzerland' },
      BIT: { tvEx: ['MIL'], market: 'italy' },
      MIL: { tvEx: ['MIL'], market: 'italy' },
      BME: { tvEx: ['BME'], market: 'spain' },
      STO: { tvEx: ['OMXSTO'], market: 'sweden' },
      CPH: { tvEx: ['OMXCOP'], market: 'denmark' },
      OSL: { tvEx: ['OSL'], market: 'norway' },
      HEL: { tvEx: ['OMXHEX'], market: 'finland' },
      VIE: { tvEx: ['VIE'], market: 'austria' },
      WSE: { tvEx: ['GPW'], market: 'poland' },
      GPW: { tvEx: ['GPW'], market: 'poland' },
      BUL: { tvEx: ['BSESOF'], market: 'bulgaria' },
      SOF: { tvEx: ['BSESOF'], market: 'bulgaria' },
      BSESOF: { tvEx: ['BSESOF'], market: 'bulgaria' },
      TYO: { tvEx: ['TSE'], market: 'japan' },
      TSE: { tvEx: ['TSE'], market: 'japan' },
      HKG: { tvEx: ['HKEX'], market: 'hongkong' },
      HKEX: { tvEx: ['HKEX'], market: 'hongkong' },
      NASDAQ: { tvEx: ['NASDAQ'], market: 'america' },
      NYSE: { tvEx: ['NYSE'], market: 'america' },
      AMEX: { tvEx: ['AMEX'], market: 'america' },
    };
    const mapped = exMap[ex];
    if (mapped) {
      scannerEndpoint = mapped.market;
      addBaseCandidates(mapped.tvEx, t);
    } else {
      addBaseCandidates([ex], t);
    }
  } else if (clean.includes('.')) {
    const idx = clean.lastIndexOf('.');
    const base = clean.slice(0, idx);
    const suf = clean.slice(idx + 1);
    const sufMap: Record<string, { tvEx: string[]; market: string }> = {
      DE: { tvEx: ['XETR', 'FWB'], market: 'germany' },
      F: { tvEx: ['FWB', 'XETR'], market: 'germany' },
      PA: { tvEx: ['EURONEXT'], market: 'france' },
      AS: { tvEx: ['EURONEXT'], market: 'netherlands' },
      BR: { tvEx: ['EURONEXT'], market: 'belgium' },
      LS: { tvEx: ['EURONEXT'], market: 'portugal' },
      L: { tvEx: ['LSE'], market: 'uk' },
      SW: { tvEx: ['SIX'], market: 'switzerland' },
      MI: { tvEx: ['MIL'], market: 'italy' },
      MC: { tvEx: ['BME'], market: 'spain' },
      ST: { tvEx: ['OMXSTO'], market: 'sweden' },
      CO: { tvEx: ['OMXCOP'], market: 'denmark' },
      OL: { tvEx: ['OSL'], market: 'norway' },
      HE: { tvEx: ['OMXHEX'], market: 'finland' },
      VI: { tvEx: ['VIE'], market: 'austria' },
      WA: { tvEx: ['GPW'], market: 'poland' },
      SO: { tvEx: ['BSESOF'], market: 'bulgaria' }, // Bulgarian Stock Exchange (Sofia)
      T: { tvEx: ['TSE'], market: 'japan' },
      HK: { tvEx: ['HKEX'], market: 'hongkong' },
      AX: { tvEx: ['ASX'], market: 'australia' },
      TO: { tvEx: ['TSX'], market: 'canada' },
      NS: { tvEx: ['NSE'], market: 'india' },
      BO: { tvEx: ['BSE'], market: 'india' },
      KS: { tvEx: ['KRX'], market: 'korea' },
      KQ: { tvEx: ['KRX'], market: 'korea' },
      TW: { tvEx: ['TWSE'], market: 'taiwan' },
      SI: { tvEx: ['SGX'], market: 'singapore' },
      SA: { tvEx: ['BMFBOVESPA'], market: 'brazil' },
      MX: { tvEx: ['BMV'], market: 'mexico' },
      TA: { tvEx: ['TASE'], market: 'israel' },
      JO: { tvEx: ['JSE'], market: 'rsa' },
    };
    const mapped = sufMap[suf];
    if (mapped) {
      scannerEndpoint = mapped.market;
      addBaseCandidates(mapped.tvEx, base);
    }
  } else {
    scannerEndpoint = 'america';
    addBaseCandidates(['NASDAQ', 'NYSE', 'AMEX'], clean);
  }

  if (candidates.length === 0) return null;

  const columns = [
    'name',                              // 0
    'close',                             // 1
    'total_revenue_ttm',                 // 2
    'gross_profit_ttm',                  // 3
    'operating_income_ttm',              // 4
    'net_income_ttm',                    // 5
    'ebitda_ttm',                        // 6
    'free_cash_flow_ttm',                // 7
    'cash_f_operating_activities_ttm',   // 8
    'capital_expenditures_ttm',          // 9
    'total_assets_fq',                   // 10
    'total_liabilities_fq',              // 11
    'total_debt_fq',                     // 12
    'cash_n_short_term_invest_fq',       // 13
    'total_equity_fq',                   // 14
    'earnings_per_share_diluted_ttm',    // 15
    'total_shares_outstanding_fundamental', // 16
    'dividends_paid_ttm',                // 17
    'total_current_assets_fq',           // 18
    'total_current_liabilities_fq',      // 19
  ];

  const endpointsToTry = scannerEndpoint !== 'global' ? [scannerEndpoint, 'global'] : ['global'];
  for (const ep of endpointsToTry) {
    try {
      const res = await fetch(`https://scanner.tradingview.com/${ep}/scan`, {
        method: 'POST',
        headers: { ...BROWSER_HEADERS, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbols: { tickers: candidates },
          columns,
        }),
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as any;
      const d = json?.data?.[0]?.d;
      if (!Array.isArray(d)) continue;

      const num = (i: number): number | null =>
        typeof d[i] === 'number' && Number.isFinite(d[i]) ? d[i] : null;

      const rev = num(2);
      const gp = num(3);
      const ebit = num(4);
      const ni = num(5);
      const ebitda = num(6);
      const ocf = num(8);
      const capexRaw = num(9);
      const capex = capexRaw !== null ? -Math.abs(capexRaw) : null;
      const fcf = ocf !== null && capex !== null ? ocf + capex : num(7);
      const assets = num(10);
      const liab = num(11);
      const debt = num(12);
      const cash = num(13);
      const equity = num(14);
      const eps = num(15);
      const shares = num(16);
      const divPaid = num(17);

      if (rev === null && ni === null && assets === null && ocf === null) continue;

      const todayIso = `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;
      const ttmRec: YahooTsRecord = {
        date: todayIso,
        totalRevenue: rev,
        grossProfit: gp,
        costOfRevenue: rev !== null && gp !== null ? rev - gp : null,
        operatingIncome: ebit,
        netIncome: ni,
        EBITDA: ebitda,
        depreciationAndAmortization: ebitda !== null && ebit !== null ? Math.max(0, ebitda - ebit) : null,
        operatingCashFlow: ocf,
        capitalExpenditure: capex,
        freeCashFlow: fcf,
        dilutedEPS: eps,
        dilutedAverageShares: shares,
        ordinarySharesNumber: shares,
        cashDividendsPaid: divPaid !== null ? -Math.abs(divPaid) : null,
        totalAssets: assets,
        totalLiabilitiesNetMinorityInterest: liab,
        totalDebt: debt,
        cashCashEquivalentsAndShortTermInvestments: cash,
        stockholdersEquity: equity,
        currentAssets: num(18),
        currentLiabilities: num(19),
      };

      return {
        annual: [ttmRec],
        quarterly: [ttmRec],
        latestBalanceSheet: ttmRec,
        latestTtm: ttmRec,
        source: 'tradingview-global',
      };
    } catch {
      continue;
    }
  }
  return null;
}

export interface TradingViewTickerSnapshot {
  symbol: string;
  companyName: string;
  exchange: string;
  currency: string;
  close: number | null;
  changeAbs: number | null;
  changePctDecimal: number | null; // decimal ratio e.g. -0.0147
  low52: number | null;
  high52: number | null;
  marketCap: number | null;
  shares: number | null;
  peRatio: number | null;
  eps: number | null;
  beta: number | null;
  dividendYieldPct: number | null; // e.g. 2.5 means 2.50%
  dividendPerShare: number | null;
  revenue: number | null;
  ebitda: number | null;
  netIncome: number | null;
  fcf: number | null;
  cash: number | null;
  totalDebt: number | null;
  sector: string | null;
  industry: string | null;
  return1Y: number | null; // decimal ratio
  return3Y: number | null; // decimal ratio
  return5Y: number | null; // decimal ratio
}

/**
 * 5b. TradingView Full Ticker Snapshot (native local reporting currency) for Fair Value Suite `/api/ticker-lookup`
 * failover across ~100+ global exchanges including Sofia BSE (`BSESOF:`), Europe, Asia & LatAm.
 */
export async function fetchTradingViewTickerSnapshot(
  rawTicker: string
): Promise<TradingViewTickerSnapshot | null> {
  const clean = (rawTicker || '').trim().toUpperCase();
  if (!clean || clean.includes('=') || clean.startsWith('^')) return null;

  const candidates: string[] = [];
  let scannerEndpoint = 'global';
  const addBase = (exchanges: string[], base: string) => {
    const variants = base.includes('-')
      ? [base.replace(/-/g, '_'), base.replace(/-/g, '.'), base]
      : [base];
    for (const ex of exchanges) {
      for (const v of variants) candidates.push(`${ex}:${v}`);
    }
  };

  if (clean.includes(':')) {
    const [ex, t] = clean.split(':');
    const exMap: Record<string, { tvEx: string[]; market: string }> = {
      ETR: { tvEx: ['XETR', 'FWB'], market: 'germany' },
      XETRA: { tvEx: ['XETR', 'FWB'], market: 'germany' },
      XETR: { tvEx: ['XETR', 'FWB'], market: 'germany' },
      FRA: { tvEx: ['FWB', 'XETR'], market: 'germany' },
      EPA: { tvEx: ['EURONEXT'], market: 'france' },
      PAR: { tvEx: ['EURONEXT'], market: 'france' },
      AMS: { tvEx: ['EURONEXT'], market: 'netherlands' },
      EBR: { tvEx: ['EURONEXT'], market: 'belgium' },
      LIS: { tvEx: ['EURONEXT'], market: 'portugal' },
      LON: { tvEx: ['LSE'], market: 'uk' },
      LSE: { tvEx: ['LSE'], market: 'uk' },
      SWX: { tvEx: ['SIX'], market: 'switzerland' },
      SIX: { tvEx: ['SIX'], market: 'switzerland' },
      BIT: { tvEx: ['MIL'], market: 'italy' },
      MIL: { tvEx: ['MIL'], market: 'italy' },
      BME: { tvEx: ['BME'], market: 'spain' },
      STO: { tvEx: ['OMXSTO'], market: 'sweden' },
      CPH: { tvEx: ['OMXCOP'], market: 'denmark' },
      OSL: { tvEx: ['OSL'], market: 'norway' },
      HEL: { tvEx: ['OMXHEX'], market: 'finland' },
      VIE: { tvEx: ['VIE'], market: 'austria' },
      WSE: { tvEx: ['GPW'], market: 'poland' },
      GPW: { tvEx: ['GPW'], market: 'poland' },
      BUL: { tvEx: ['BSESOF'], market: 'bulgaria' },
      SOF: { tvEx: ['BSESOF'], market: 'bulgaria' },
      BSESOF: { tvEx: ['BSESOF'], market: 'bulgaria' },
      TYO: { tvEx: ['TSE'], market: 'japan' },
      TSE: { tvEx: ['TSE'], market: 'japan' },
      HKG: { tvEx: ['HKEX'], market: 'hongkong' },
      HKEX: { tvEx: ['HKEX'], market: 'hongkong' },
      NASDAQ: { tvEx: ['NASDAQ'], market: 'america' },
      NYSE: { tvEx: ['NYSE'], market: 'america' },
      AMEX: { tvEx: ['AMEX'], market: 'america' },
    };
    const mapped = exMap[ex];
    if (mapped) {
      scannerEndpoint = mapped.market;
      addBase(mapped.tvEx, t);
    } else {
      addBase([ex], t);
    }
  } else if (clean.includes('.')) {
    const idx = clean.lastIndexOf('.');
    const base = clean.slice(0, idx);
    const suf = clean.slice(idx + 1);
    const sufMap: Record<string, { tvEx: string[]; market: string }> = {
      DE: { tvEx: ['XETR', 'FWB'], market: 'germany' },
      F: { tvEx: ['FWB', 'XETR'], market: 'germany' },
      PA: { tvEx: ['EURONEXT'], market: 'france' },
      AS: { tvEx: ['EURONEXT'], market: 'netherlands' },
      BR: { tvEx: ['EURONEXT'], market: 'belgium' },
      LS: { tvEx: ['EURONEXT'], market: 'portugal' },
      L: { tvEx: ['LSE'], market: 'uk' },
      SW: { tvEx: ['SIX'], market: 'switzerland' },
      MI: { tvEx: ['MIL'], market: 'italy' },
      MC: { tvEx: ['BME'], market: 'spain' },
      ST: { tvEx: ['OMXSTO'], market: 'sweden' },
      CO: { tvEx: ['OMXCOP'], market: 'denmark' },
      OL: { tvEx: ['OSL'], market: 'norway' },
      HE: { tvEx: ['OMXHEX'], market: 'finland' },
      VI: { tvEx: ['VIE'], market: 'austria' },
      WA: { tvEx: ['GPW'], market: 'poland' },
      SO: { tvEx: ['BSESOF'], market: 'bulgaria' },
      T: { tvEx: ['TSE'], market: 'japan' },
      HK: { tvEx: ['HKEX'], market: 'hongkong' },
      AX: { tvEx: ['ASX'], market: 'australia' },
      TO: { tvEx: ['TSX'], market: 'canada' },
      NS: { tvEx: ['NSE'], market: 'india' },
      BO: { tvEx: ['BSE'], market: 'india' },
      KS: { tvEx: ['KRX'], market: 'korea' },
      KQ: { tvEx: ['KRX'], market: 'korea' },
      TW: { tvEx: ['TWSE'], market: 'taiwan' },
      SI: { tvEx: ['SGX'], market: 'singapore' },
      SA: { tvEx: ['BMFBOVESPA'], market: 'brazil' },
      MX: { tvEx: ['BMV'], market: 'mexico' },
      TA: { tvEx: ['TASE'], market: 'israel' },
      JO: { tvEx: ['JSE'], market: 'rsa' },
    };
    const mapped = sufMap[suf];
    if (mapped) {
      scannerEndpoint = mapped.market;
      addBase(mapped.tvEx, base);
    }
  } else {
    scannerEndpoint = 'america';
    addBase(['NASDAQ', 'NYSE', 'AMEX'], clean);
  }

  if (candidates.length === 0) return null;

  const columns = [
    'name',                              // 0
    'description',                       // 1
    'exchange',                          // 2
    'currency',                          // 3
    'close',                             // 4
    'change_abs',                        // 5
    'change',                            // 6 (in %)
    'price_52_week_low',                 // 7
    'price_52_week_high',                // 8
    'market_cap_basic',                  // 9
    'total_shares_outstanding_fundamental', // 10
    'price_earnings_ttm',                // 11
    'earnings_per_share_diluted_ttm',    // 12
    'beta_1_year',                       // 13
    'dividend_yield_recent',             // 14 (in %)
    'dps_common_stock_prim_issue_fy',    // 15
    'total_revenue_ttm',                 // 16
    'ebitda_ttm',                        // 17
    'net_income_ttm',                    // 18
    'free_cash_flow_ttm',                // 19
    'cash_f_operating_activities_ttm',   // 20
    'capital_expenditures_ttm',          // 21
    'cash_n_short_term_invest_fq',       // 22
    'total_debt_fq',                     // 23
    'sector',                            // 24
    'industry',                          // 25
    'Perf.Y',                            // 26 (in %)
    'Perf.3Y',                           // 27 (in %)
    'Perf.5Y',                           // 28 (in %)
  ];

  const endpointsToTry = scannerEndpoint !== 'global' ? [scannerEndpoint, 'global'] : ['global'];
  for (const ep of endpointsToTry) {
    try {
      const res = await fetch(`https://scanner.tradingview.com/${ep}/scan`, {
        method: 'POST',
        headers: { ...BROWSER_HEADERS, 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbols: { tickers: candidates }, columns }),
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as any;
      const row = json?.data?.[0];
      const d = row?.d;
      if (!Array.isArray(d)) continue;

      const num = (i: number): number | null =>
        typeof d[i] === 'number' && Number.isFinite(d[i]) ? d[i] : null;
      const str = (i: number): string | null =>
        typeof d[i] === 'string' && d[i].trim() ? d[i].trim() : null;

      const close = num(4);
      const mcap = num(9);
      if (close === null && mcap === null && num(16) === null) continue;

      const ocf = num(20);
      const capex = num(21);
      const fcf = ocf !== null && capex !== null ? ocf - Math.abs(capex) : num(19);
      const chgPct = num(6);
      const rawEx = str(2) || '';
      const normEx = rawEx === 'BSESOF' ? 'BSE Sofia' : rawEx;

      return {
        symbol: str(0) || clean,
        companyName: str(1) || str(0) || clean,
        exchange: normEx,
        currency: str(3) || 'USD',
        close,
        changeAbs: num(5),
        changePctDecimal: chgPct !== null ? chgPct / 100 : null,
        low52: num(7),
        high52: num(8),
        marketCap: mcap,
        shares: num(10) ?? (mcap !== null && close && close > 0 ? mcap / close : null),
        peRatio: num(11),
        eps: num(12),
        beta: num(13),
        dividendYieldPct: num(14),
        dividendPerShare: num(15),
        revenue: num(16),
        ebitda: num(17),
        netIncome: num(18),
        fcf,
        cash: num(22),
        totalDebt: num(23),
        sector: str(24),
        industry: str(25),
        return1Y: num(26) !== null ? num(26)! / 100 : null,
        return3Y: num(27) !== null ? num(27)! / 100 : null,
        return5Y: num(28) !== null ? num(28)! / 100 : null,
      };
    } catch {
      continue;
    }
  }
  return null;
}

// Twelve Data sliding-window rate guard (max 7 calls / 60s to respect free 8/min tier)
const tdCalls: number[] = [];
function allowTwelveDataCall(): boolean {
  const now = Date.now();
  while (tdCalls.length > 0 && now - tdCalls[0] >= 60_000) tdCalls.shift();
  if (tdCalls.length >= 7) return false;
  tdCalls.push(now);
  return true;
}

/**
 * 6. Twelve Data Historical OHLCV (when TWELVEDATA_API_KEY is configured).
 */
export async function fetchTwelveDataHistory(
  yahooTicker: string,
  range: string
): Promise<BackupChartResult | null> {
  const apiKey = (process.env.TWELVEDATA_API_KEY || '').trim();
  if (!apiKey || !allowTwelveDataCall()) return null;

  const clean = (yahooTicker || '').trim().toUpperCase();
  if (!clean || clean.startsWith('^') || clean.includes('=')) return null;

  const tdSym = clean
    .replace(/\.DE$/, ':XETR')
    .replace(/\.L$/, ':LSE')
    .replace(/\.PA$/, ':EPA')
    .replace(/\.SW$/, ':SIX')
    .replace(/\.AS$/, ':AMS')
    .replace(/\.MI$/, ':MIL')
    .replace(/\.MC$/, ':BME')
    .replace(/\.TO$/, ':TSX')
    .replace(/\.AX$/, ':ASX')
    .replace(/\.HK$/, ':HKEX')
    .replace(/\.T$/, ':TSE')
    .replace(/-/g, '.');
  const r = (range || '1y').toLowerCase();

  let interval = '1day';
  let outputsize = 260;
  switch (r) {
    case '1d': interval = '5min'; outputsize = 78; break;
    case '5d': case '7d': case '1w': interval = '15min'; outputsize = 130; break;
    case '1m': case '1mo': interval = '1day'; outputsize = 24; break;
    case '3m': case '3mo': interval = '1day'; outputsize = 66; break;
    case '6m': case '6mo': interval = '1day'; outputsize = 130; break;
    case 'ytd': case '1y': interval = '1day'; outputsize = 260; break;
    case '2y': interval = '1day'; outputsize = 520; break;
    case '3y': interval = '1week'; outputsize = 160; break;
    case '5y': interval = '1week'; outputsize = 265; break;
    case '10y': interval = '1week'; outputsize = 525; break;
    case 'all': case 'max': interval = '1week'; outputsize = 800; break;
  }

  try {
    const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(tdSym)}&interval=${interval}&outputsize=${outputsize}&order=asc&apikey=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return null;
    const json = (await res.json()) as any;
    if (!json || json.status === 'error' || !Array.isArray(json.values) || json.values.length < 2) {
      return null;
    }

    const ytdCutoffMs = r === 'ytd' ? Date.UTC(new Date().getUTCFullYear(), 0, 1) : 0;
    const timestamps: number[] = [];
    const prices: number[] = [];

    for (const v of json.values) {
      const dtStr = String(v?.datetime || '');
      const dtMs = Date.parse(dtStr.includes(' ') ? `${dtStr.replace(' ', 'T')}Z` : `${dtStr}T16:00:00Z`);
      const closeVal = parseFloat(v?.close);
      if (!Number.isFinite(dtMs) || !Number.isFinite(closeVal) || closeVal <= 0) continue;
      if (ytdCutoffMs && dtMs < ytdCutoffMs) continue;
      timestamps.push(Math.round(dtMs / 1000));
      prices.push(parseFloat(closeVal.toFixed(2)));
    }

    if (timestamps.length < 2) return null;
    return { timestamps, prices, source: 'twelvedata-backup' };
  } catch {
    return null;
  }
}

/**
 * Unified Global Multi-Provider Backup Chart Cascade:
 *   EODHD (if EODHD_API_KEY configured) -> CNBC Harmony (30+ countries, 1D..10Y) -> NASDAQ Official (US) -> Twelve Data (optional)
 */
export async function fetchBackupChartHistory(
  yahooTicker: string,
  range: string
): Promise<BackupChartResult | null> {
  const eod = await fetchEodhdHistory(yahooTicker, range).catch(() => null);
  if (eod && eod.timestamps.length >= 2) return eod;

  const cnbc = await fetchCnbcHistory(yahooTicker, range).catch(() => null);
  if (cnbc && cnbc.timestamps.length >= 2) return cnbc;

  const nasdaq = await fetchNasdaqHistory(yahooTicker, range).catch(() => null);
  if (nasdaq && nasdaq.timestamps.length >= 2) return nasdaq;

  const td = await fetchTwelveDataHistory(yahooTicker, range).catch(() => null);
  if (td && td.timestamps.length >= 2) return td;

  return null;
}

/**
 * Emergency latest quote backup (CNBC -> NASDAQ -> EODHD) when Yahoo, TradingView & Finnhub all fail.
 */
export async function fetchBackupLatestQuote(yahooTicker: string): Promise<BackupQuoteResult | null> {
  const cnbc = await fetchCnbcHistory(yahooTicker, '1d').catch(() => null);
  if (cnbc && cnbc.prices.length > 0) {
    return {
      price: cnbc.prices[cnbc.prices.length - 1],
      open: cnbc.prices[0] ?? null,
      high: Math.max(...cnbc.prices),
      low: Math.min(...cnbc.prices),
      volume: null,
      source: 'cnbc-backup',
    };
  }
  const nq = await fetchNasdaqHistory(yahooTicker, '1m').catch(() => null);
  if (nq && nq.prices.length > 0) {
    return {
      price: nq.prices[nq.prices.length - 1],
      open: null,
      high: null,
      low: null,
      volume: null,
      source: 'nasdaq-backup',
    };
  }
  const eod = await fetchEodhdHistory(yahooTicker, '1m').catch(() => null);
  if (eod && eod.prices.length > 0) {
    return {
      price: eod.prices[eod.prices.length - 1],
      open: null,
      high: null,
      low: null,
      volume: null,
      source: 'eodhd-live',
    };
  }
  return null;
}
