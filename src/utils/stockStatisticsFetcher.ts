import { fetchSecStatements } from './secEdgarParser.js';

export interface StatisticRow {
  label: string;
  value: string;
  rawTitle?: string;
  calculated?: boolean;
  formulaHint?: string;
}

export interface StatisticSection {
  id: string;
  title: string;
  column: 1 | 2 | 3;
  description?: string;
  rows: StatisticRow[];
  actionTab?: 'financials-ratios' | 'financials-income' | 'financials-balance' | 'financials-cashflow' | 'forecast' | 'dividends';
}

export interface StockStatisticsResponse {
  ticker: string;
  companyName: string;
  currency: string;
  currencySymbol: string;
  price: number | null;
  source: 'stockanalysis' | 'yahoo-computed';
  sourceUrl: string | null;
  aaaYieldPct: number | null;
  sections: StatisticSection[];
  updatedAt: string;
}

const FRED_API_KEY = process.env.FRED_API_KEY || '3938201ae2a80f23c7e6985993840e4c';
let cachedAaaYield: { value: number; ts: number } | null = null;

async function fetchLiveAaaCorporateBondYield(): Promise<number | null> {
  const now = Date.now();
  if (cachedAaaYield && now - cachedAaaYield.ts < 6 * 60 * 60_000) {
    return cachedAaaYield.value;
  }
  try {
    const url = `https://api.stlouisfed.org/fred/series/observations?series_id=AAA&api_key=${FRED_API_KEY}&sort_order=desc&limit=5&file_type=json`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return cachedAaaYield?.value ?? null;
    const json = (await res.json()) as any;
    const obs: any[] = json?.observations || [];
    const valid = obs.find((o: any) => o?.value && o.value !== '.');
    const num = valid ? parseFloat(valid.value) : NaN;
    if (Number.isFinite(num) && num > 0) {
      cachedAaaYield = { value: num, ts: now };
      return num;
    }
  } catch {
    // fallback to cached if available
  }
  return cachedAaaYield?.value ?? null;
}

const decodeHtml = (s: string): string =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

const PREFIX_TO_SA_EXCH: Record<string, string> = {
  ETR: 'etr',
  FRA: 'fra',
  LON: 'lon',
  EPA: 'epa',
  SWX: 'swx',
  AMS: 'ams',
  BIT: 'bit',
  TYO: 'tyo',
  TSE: 'tyo',
  TSX: 'tsx',
  HKG: 'hkg',
  ASX: 'asx',
  STO: 'sto',
  CPH: 'cph',
  HEL: 'hel',
  OSL: 'osl',
  BME: 'bme',
  NSE: 'nse',
  KRX: 'krx',
  TPE: 'tpe',
  VIE: 'vie',
  EBR: 'ebr',
  WSE: 'wse',
  SGX: 'sgx',
  JSE: 'jse',
  BVMF: 'bvmf',
  BMFBOVESPA: 'bvmf',
};

const SUFFIX_TO_SA_EXCH: Record<string, string> = {
  DE: 'etr',
  F: 'fra',
  L: 'lon',
  PA: 'epa',
  SW: 'swx',
  AS: 'ams',
  MI: 'bit',
  T: 'tyo',
  TO: 'tsx',
  HK: 'hkg',
  AX: 'asx',
  ST: 'sto',
  CO: 'cph',
  HE: 'hel',
  OL: 'osl',
  MC: 'bme',
  NS: 'nse',
  KS: 'krx',
  TW: 'tpe',
  VI: 'vie',
  BR: 'ebr',
  WA: 'wse',
  SI: 'sgx',
  JO: 'jse',
  SA: 'bvmf',
};

const US_PREFIXES = new Set(['NASDAQ', 'NYSE', 'AMEX', 'NYSEARCA', 'NYSEAMERICAN', 'BATS', 'OTC', 'US']);

function toCurrencySymbol(currency: string): string {
  const c = (currency || 'USD').toUpperCase();
  if (c === 'USD') return '$';
  if (c === 'EUR') return '€';
  if (c === 'GBP' || c === 'GBX') return '£';
  if (c === 'JPY' || c === 'CNY') return '¥';
  if (c === 'CHF') return 'CHF ';
  if (c === 'CAD') return 'CA$';
  if (c === 'AUD') return 'A$';
  if (c === 'HKD') return 'HK$';
  if (c === 'INR') return '₹';
  if (c === 'SEK' || c === 'NOK' || c === 'DKK') return `${c} `;
  return `${c} `;
}

function buildStockAnalysisStatsUrls(rawTicker: string): { primaryUrl: string; altUrl?: string; yahooSymbol: string } {
  const clean = rawTicker.trim().toUpperCase();

  // Case 1: Exchange-prefixed like "ETR:SAP", "NYSE:BRK.B", "NASDAQ:NVDA"
  if (clean.includes(':')) {
    const [exch, sym] = clean.split(':');
    if (US_PREFIXES.has(exch)) {
      const saSym = sym.replace(/-/g, '.').toLowerCase();
      const yfSym = sym.replace(/\./g, '-');
      return {
        primaryUrl: `https://stockanalysis.com/stocks/${encodeURIComponent(saSym)}/statistics/`,
        yahooSymbol: yfSym,
      };
    }
    const saExch = PREFIX_TO_SA_EXCH[exch];
    if (saExch) {
      const yahooSuffixMap: Record<string, string> = {
        etr: '.DE', fra: '.F', lon: '.L', epa: '.PA', swx: '.SW', ams: '.AS',
        bit: '.MI', tyo: '.T', tsx: '.TO', hkg: '.HK', asx: '.AX', sto: '.ST',
        cph: '.CO', hel: '.HE', osl: '.OL', bme: '.MC', nse: '.NS', krx: '.KS',
        tpe: '.TW', vie: '.VI', ebr: '.BR', wse: '.WA', sgx: '.SI', jse: '.JO', bvmf: '.SA',
      };
      return {
        primaryUrl: `https://stockanalysis.com/quote/${saExch}/${encodeURIComponent(sym)}/statistics/`,
        yahooSymbol: `${sym}${yahooSuffixMap[saExch] || ''}`,
      };
    }
  }

  // Case 2: Yahoo suffix like "SAP.DE", "SHEL.L", "7203.T" (but NOT US class shares like "BRK.B", "BF.B")
  if (clean.includes('.')) {
    const dotIdx = clean.lastIndexOf('.');
    const base = clean.slice(0, dotIdx);
    const suffix = clean.slice(dotIdx + 1);
    const saExch = SUFFIX_TO_SA_EXCH[suffix];
    if (saExch && !(suffix === 'B' || suffix === 'A')) {
      return {
        primaryUrl: `https://stockanalysis.com/quote/${saExch}/${encodeURIComponent(base)}/statistics/`,
        yahooSymbol: clean,
      };
    }
    // US share class like BRK.B / BF.B
    return {
      primaryUrl: `https://stockanalysis.com/stocks/${encodeURIComponent(clean.toLowerCase())}/statistics/`,
      yahooSymbol: clean.replace(/\./g, '-'),
    };
  }

  // Case 3: US ticker with dash share class like "BRK-B", "BF-B" or plain "AAPL"
  const saSym = clean.replace(/-/g, '.').toLowerCase();
  return {
    primaryUrl: `https://stockanalysis.com/stocks/${encodeURIComponent(saSym)}/statistics/`,
    yahooSymbol: clean,
  };
}

const SECTION_META: Record<
  string,
  { id: string; column: 1 | 2 | 3; actionTab?: StatisticSection['actionTab'] }
> = {
  'Total Valuation': { id: 'total-valuation', column: 1 },
  'Important Dates': { id: 'important-dates', column: 1 },
  'Share Statistics': { id: 'share-statistics', column: 1 },
  'Valuation Ratios': { id: 'valuation-ratios', column: 1, actionTab: 'financials-ratios' },
  'Enterprise Valuation': { id: 'enterprise-valuation', column: 1 },
  'Financial Position': { id: 'financial-position', column: 1 },
  'Financial Efficiency': { id: 'financial-efficiency', column: 1 },
  'Taxes': { id: 'taxes', column: 1 },
  'Stock Price Statistics': { id: 'stock-price-statistics', column: 2 },
  'Short Selling Information': { id: 'short-selling', column: 2 },
  'Income Statement': { id: 'income-statement', column: 2, actionTab: 'financials-income' },
  'Balance Sheet': { id: 'balance-sheet', column: 2, actionTab: 'financials-balance' },
  'Cash Flow': { id: 'cash-flow', column: 2, actionTab: 'financials-cashflow' },
  'Margins': { id: 'margins', column: 2 },
  'Dividends & Yields': { id: 'dividends-yields', column: 3, actionTab: 'dividends' },
  'Analyst Forecast': { id: 'analyst-forecast', column: 3, actionTab: 'forecast' },
  'Fair Value': { id: 'fair-value', column: 3 },
  'Stock Splits': { id: 'stock-splits', column: 3 },
  'Scores': { id: 'scores', column: 3 },
};

function parseNumberStr(raw: string | undefined | null): number | null {
  if (!raw) return null;
  const s = raw.trim();
  if (!s || /^(n\/a|na|-|—|upgrade)$/i.test(s)) return null;
  const cleaned = s.replace(/[^0-9.\-+]/g, '');
  if (!cleaned) return null;
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
}

function fmtMoneyVal(val: number, ccySym: string): string {
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);
  return `${sign}${ccySym}${abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtUpsidePct(fv: number, price: number): string {
  const pct = ((fv - price) / price) * 100;
  return `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`;
}

function buildFairValueRows(params: {
  eps: number | null;
  bvps: number | null;
  epsGrowth3Y: number | null;
  divYieldPct: number | null;
  price: number | null;
  aaaYieldPct: number | null;
  ccySym: string;
}): StatisticRow[] {
  const { eps, bvps, epsGrowth3Y, divYieldPct, price, aaaYieldPct, ccySym } = params;
  const divY = divYieldPct !== null && divYieldPct > 0 ? divYieldPct : 0;

  // 1. Peter Lynch Fair Value = EPS * (EPS Growth 3Y% + Dividend Yield%)
  let lynchFv: number | null = null;
  if (eps !== null && eps > 0 && epsGrowth3Y !== null && epsGrowth3Y + divY > 0) {
    lynchFv = eps * (epsGrowth3Y + divY);
  }

  // 2. Benjamin Graham Number = sqrt(22.5 * EPS * BVPS)
  let grahamNum: number | null = null;
  if (eps !== null && eps > 0 && bvps !== null && bvps > 0) {
    grahamNum = Math.sqrt(22.5 * eps * bvps);
  }

  // 3. Benjamin Graham Revised Formula = (EPS * (8.5 + 2g) * 4.4) / Y_AAA
  let grahamFormula: number | null = null;
  if (
    eps !== null &&
    eps > 0 &&
    epsGrowth3Y !== null &&
    8.5 + 2 * epsGrowth3Y > 0 &&
    aaaYieldPct !== null &&
    aaaYieldPct > 0
  ) {
    grahamFormula = (eps * (8.5 + 2 * epsGrowth3Y) * 4.4) / aaaYieldPct;
  }

  const validPrice = price !== null && price > 0 ? price : null;

  return [
    {
      label: 'Lynch Fair Value',
      value: lynchFv !== null ? fmtMoneyVal(lynchFv, ccySym) : 'n/a',
      calculated: lynchFv !== null,
      formulaHint: 'EPS × (3Y EPS Growth % + Dividend Yield %)',
    },
    {
      label: 'Lynch Upside',
      value: lynchFv !== null && validPrice !== null ? fmtUpsidePct(lynchFv, validPrice) : 'n/a',
      calculated: lynchFv !== null && validPrice !== null,
    },
    {
      label: 'Graham Number',
      value: grahamNum !== null ? fmtMoneyVal(grahamNum, ccySym) : 'n/a',
      calculated: grahamNum !== null,
      formulaHint: '√(22.5 × EPS × Book Value Per Share)',
    },
    {
      label: 'Graham Upside',
      value: grahamNum !== null && validPrice !== null ? fmtUpsidePct(grahamNum, validPrice) : 'n/a',
      calculated: grahamNum !== null && validPrice !== null,
    },
    {
      label: 'Graham Formula Value',
      value: grahamFormula !== null ? fmtMoneyVal(grahamFormula, ccySym) : 'n/a',
      calculated: grahamFormula !== null,
      formulaHint: `EPS × (8.5 + 2g) × 4.4 / AAA Yield (${aaaYieldPct ? aaaYieldPct.toFixed(2) + '%' : 'FRED'})`,
    },
    {
      label: 'Graham Formula Upside',
      value: grahamFormula !== null && validPrice !== null ? fmtUpsidePct(grahamFormula, validPrice) : 'n/a',
      calculated: grahamFormula !== null && validPrice !== null,
    },
  ];
}

function parseStockAnalysisStatisticsHtml(html: string): {
  companyName: string;
  sections: StatisticSection[];
  detectedCurrencySymbol: string | null;
} {
  const mainMatch = html.match(/<main[\s\S]*?<\/main>/i);
  const main = mainMatch ? mainMatch[0] : html;

  const h1Match = main.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const companyName = h1Match
    ? decodeHtml(h1Match[1].replace(/<[^>]+>/g, '')).replace(/\s+Statistics$/i, '').trim()
    : '';

  const sections: StatisticSection[] = [];
  let detectedCurrencySymbol: string | null = null;

  const h2Rx = /<h2[^>]*>([\s\S]*?)<\/h2>([\s\S]*?)(?=<h2[^>]*>|<\/main>|$)/gi;
  let m: RegExpExecArray | null;
  while ((m = h2Rx.exec(main)) !== null) {
    const title = decodeHtml(m[1].replace(/<[^>]+>/g, '')).trim();
    const meta = SECTION_META[title];
    if (!meta) continue;

    const body = m[2];
    const tableIdx = body.search(/<table\b/i);
    let description: string | undefined;
    if (tableIdx > 0) {
      const preTable = body.slice(0, tableIdx);
      const pMatch = preTable.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
      if (pMatch) {
        const descText = decodeHtml(pMatch[1].replace(/<[^>]+>/g, '')).trim();
        if (descText && descText.length < 400) description = descText;
      }
    }

    const rows: StatisticRow[] = [];
    const trRx = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    let tr: RegExpExecArray | null;
    while ((tr = trRx.exec(body)) !== null) {
      const tdMatches = [...tr[1].matchAll(/<t[dh]([^>]*)>([\s\S]*?)<\/t[dh]>/gi)];
      if (tdMatches.length < 2) continue;
      const label = decodeHtml(tdMatches[0][2].replace(/<[^>]+>/g, '')).trim();
      const valAttrs = tdMatches[1][1] || '';
      const value = decodeHtml(tdMatches[1][2].replace(/<[^>]+>/g, '')).trim();
      const titleAttrMatch = valAttrs.match(/\btitle="([^"]+)"/i);
      const rawTitle =
        titleAttrMatch &&
        titleAttrMatch[1] &&
        titleAttrMatch[1] !== value &&
        !/^(n\/a|upgrade)$/i.test(titleAttrMatch[1])
          ? decodeHtml(titleAttrMatch[1])
          : undefined;

      if (!label) continue;
      if (!detectedCurrencySymbol && /^(Earnings Per Share|Price Target|Net Cash Per Share|FCF Per Share)/i.test(label)) {
        const symM = value.match(/^([€£¥₹$]|CHF |CA\$|A\$|HK\$)/);
        if (symM) detectedCurrencySymbol = symM[1];
      }
      rows.push({ label, value: value || 'n/a', rawTitle });
    }

    if (rows.length > 0) {
      sections.push({
        id: meta.id,
        title,
        column: meta.column,
        description,
        rows,
        actionTab: meta.actionTab,
      });
    }
  }

  return { companyName, sections, detectedCurrencySymbol };
}

function fmtCompact(num: number | null | undefined, prefix = ''): string {
  if (typeof num !== 'number' || !Number.isFinite(num)) return 'n/a';
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(num);
  if (abs >= 1e12) return `${sign}${prefix}${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}${prefix}${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}${prefix}${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}${prefix}${Math.round(abs).toLocaleString('en-US')}`;
  return `${sign}${prefix}${abs.toFixed(2)}`;
}

function fmtRatio(num: number | null | undefined): string {
  if (typeof num !== 'number' || !Number.isFinite(num)) return 'n/a';
  return num.toFixed(2);
}

function fmtPct(num: number | null | undefined, alreadyPercent = false, plusSign = false): string {
  if (typeof num !== 'number' || !Number.isFinite(num)) return 'n/a';
  const v = alreadyPercent ? num : num * 100;
  return `${plusSign && v > 0 ? '+' : ''}${v.toFixed(2)}%`;
}

function fmtDateShort(d: any): string {
  if (!d) return 'n/a';
  const dt = d instanceof Date ? d : typeof d === 'number' ? new Date(d > 1e11 ? d : d * 1000) : new Date(String(d));
  if (!Number.isFinite(dt.getTime())) return 'n/a';
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function computeWilderRsi14(closes: number[]): number | null {
  if (closes.length < 15) return null;
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= 14; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) avgGain += diff;
    else avgLoss += -diff;
  }
  avgGain /= 14;
  avgLoss /= 14;
  for (let i = 15; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * 13 + gain) / 14;
    avgLoss = (avgLoss * 13 + loss) / 14;
  }
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

async function buildYahooFallbackStatistics(
  yahooFinance: any,
  yfSym: string,
  aaaYieldPct: number | null
): Promise<StockStatisticsResponse | null> {
  const period1 = new Date(Date.now() - 45 * 86400_000);
  const isUsPlain = !yfSym.includes('.') && !yfSym.includes('=') && !yfSym.startsWith('^');
  const [quote, summary, chartRes, tsTrailing, secBundle] = await Promise.all([
    yahooFinance.quote(yfSym).catch(() => null),
    yahooFinance
      .quoteSummary(yfSym, {
        modules: [
          'price',
          'summaryDetail',
          'defaultKeyStatistics',
          'financialData',
          'calendarEvents',
          'assetProfile',
          'earningsTrend',
          'incomeStatementHistory',
          'balanceSheetHistory',
          'cashflowStatementHistory',
        ],
      })
      .catch(() => null),
    yahooFinance.chart(yfSym, { period1, interval: '1d' }).catch(() => null),
    yahooFinance
      .fundamentalsTimeSeries(yfSym, { period1: '2024-01-01', type: 'trailing', module: 'all' }, { validateResult: false })
      .catch(() => []),
    isUsPlain
      ? fetchSecStatements(yfSym).catch(() => ({ annual: [], quarterly: [], latestBalanceSheet: null, latestTtm: null }))
      : Promise.resolve({ annual: [], quarterly: [], latestBalanceSheet: null, latestTtm: null }),
  ]);

  if (!quote && !summary) return null;

  const toEpochMs = (d: any): number => {
    if (d == null) return 0;
    if (typeof d === 'number') return d < 1e12 ? d * 1000 : d;
    const t = new Date(d).getTime();
    return Number.isFinite(t) ? t : 0;
  };

  const pr = summary?.price || {};
  const sd = summary?.summaryDetail || {};
  const ks = summary?.defaultKeyStatistics || {};
  const fd = summary?.financialData || {};
  const cal = summary?.calendarEvents || {};
  const prof = summary?.assetProfile || {};
  const inc = summary?.incomeStatementHistory?.incomeStatementHistory?.[0] || {};
  const bal = summary?.balanceSheetHistory?.balanceSheetStatements?.[0] || {};
  const cf = summary?.cashflowStatementHistory?.cashflowStatements?.[0] || {};
  const yahooTrLatest = Array.isArray(tsTrailing) && tsTrailing.length > 0
    ? [...tsTrailing]
        .filter((r: any) => r?.totalRevenue != null || r?.netIncome != null || r?.operatingCashFlow != null)
        .sort((a: any, b: any) => toEpochMs(b?.date) - toEpochMs(a?.date))[0] || null
    : null;
  const secTtm = secBundle?.latestTtm || null;
  let trLatest: any = yahooTrLatest ? { ...yahooTrLatest } : null;
  if (secTtm) {
    const secMs = toEpochMs(secTtm.date);
    const yfMs = trLatest ? toEpochMs(trLatest.date) : 0;
    if (!trLatest || secMs > yfMs + 20 * 86400_000) {
      trLatest = { ...(trLatest || {}), ...secTtm };
    } else if (Math.abs(secMs - yfMs) <= 20 * 86400_000) {
      for (const [k, v] of Object.entries(secTtm)) {
        if (k !== 'date' && (trLatest[k] === undefined || trLatest[k] === null) && v !== null && v !== undefined) {
          trLatest[k] = v;
        }
      }
    }
  }

  const rawCcy = String(quote?.currency || pr?.currency || 'USD');
  const isPence = rawCcy === 'GBp' || rawCcy === 'GBX';
  const currency = isPence ? 'GBP' : rawCcy;
  const ccySym = toCurrencySymbol(currency);
  const pxDiv = isPence ? 100 : 1;

  const rawFinCcy = String(fd?.financialCurrency || currency);
  const finCurrency = rawFinCcy === 'GBp' || rawFinCcy === 'GBX' ? 'GBP' : rawFinCcy;
  let finToTradeFx = 1;
  if (finCurrency && currency && finCurrency !== currency) {
    try {
      const fxQ = await yahooFinance.quote(`${finCurrency}${currency}=X`).catch(() => null);
      if (typeof fxQ?.regularMarketPrice === 'number' && fxQ.regularMarketPrice > 0) {
        finToTradeFx = fxQ.regularMarketPrice;
      }
    } catch {}
  }
  const scaleFin = (v: number | null): number | null =>
    v !== null && Number.isFinite(v) ? v * finToTradeFx : null;
  const numOf = (obj: any, ...keys: string[]): number | null => {
    if (!obj) return null;
    for (const k of keys) {
      const v = obj[k];
      if (typeof v === 'number' && Number.isFinite(v)) return v;
    }
    return null;
  };

  const price = typeof quote?.regularMarketPrice === 'number' ? quote.regularMarketPrice / pxDiv : null;
  const marketCap = typeof quote?.marketCap === 'number' ? quote.marketCap : (typeof pr?.marketCap === 'number' ? pr.marketCap : null);
  const ev = typeof ks?.enterpriseValue === 'number' ? ks.enterpriseValue : null;
  const sharesOut = typeof ks?.sharesOutstanding === 'number' ? ks.sharesOutstanding : (typeof quote?.sharesOutstanding === 'number' ? quote.sharesOutstanding : null);
  const revenue = scaleFin(numOf(trLatest, 'totalRevenue', 'operatingRevenue') ?? (typeof fd?.totalRevenue === 'number' ? fd.totalRevenue : (typeof inc?.totalRevenue === 'number' ? inc.totalRevenue : null)));
  const grossProfit = scaleFin(numOf(trLatest, 'grossProfit') ?? (typeof fd?.grossProfits === 'number' ? fd.grossProfits : (typeof inc?.grossProfit === 'number' ? inc.grossProfit : null)));
  const opIncome = scaleFin(numOf(trLatest, 'operatingIncome', 'totalOperatingIncomeAsReported') ?? (typeof inc?.operatingIncome === 'number' ? inc.operatingIncome : (typeof fd?.operatingMargins === 'number' && typeof fd?.totalRevenue === 'number' ? fd.operatingMargins * fd.totalRevenue : null)));
  const pretaxIncome = scaleFin(numOf(trLatest, 'pretaxIncome') ?? (typeof inc?.incomeBeforeTax === 'number' ? inc.incomeBeforeTax : null));
  const incomeTax = scaleFin(numOf(trLatest, 'taxProvision') ?? (typeof inc?.incomeTaxExpense === 'number' ? inc.incomeTaxExpense : null));
  const netIncome = scaleFin(
    numOf(trLatest, 'netIncome', 'netIncomeCommonStockholders', 'netIncomeContinuousOperations', 'netIncomeFromContinuingOperations') ??
    (typeof ks?.netIncomeToCommon === 'number' ? ks.netIncomeToCommon : (typeof inc?.netIncome === 'number' ? inc.netIncome : null))
  );
  const ebitda = scaleFin(numOf(trLatest, 'EBITDA', 'normalizedEBITDA') ?? (typeof fd?.ebitda === 'number' ? fd.ebitda : null));
  const ebit = scaleFin(numOf(trLatest, 'EBIT') ?? (typeof inc?.ebit === 'number' ? inc.ebit : null)) ?? opIncome;
  const eps = typeof quote?.epsTrailingTwelveMonths === 'number' ? quote.epsTrailingTwelveMonths / pxDiv : (typeof ks?.trailingEps === 'number' ? ks.trailingEps / pxDiv : null);
  const cash = scaleFin(typeof fd?.totalCash === 'number' ? fd.totalCash : null);
  const debt = scaleFin(typeof fd?.totalDebt === 'number' ? fd.totalDebt : null);
  const netCash = cash !== null && debt !== null ? cash - debt : null;
  const bvps = scaleFin(typeof ks?.bookValue === 'number' ? ks.bookValue / pxDiv : null);
  const equity = scaleFin(typeof bal?.totalStockholderEquity === 'number' ? bal.totalStockholderEquity : null) ?? (bvps !== null && sharesOut !== null ? bvps * sharesOut : null);
  const ocfRaw = numOf(trLatest, 'operatingCashFlow', 'cashFlowFromContinuingOperatingActivities') ?? (typeof fd?.operatingCashflow === 'number' ? fd.operatingCashflow : (typeof cf?.totalCashFromOperatingActivities === 'number' ? cf.totalCashFromOperatingActivities : null));
  const capexRaw = numOf(trLatest, 'capitalExpenditure', 'purchaseOfPPE') ?? (typeof cf?.capitalExpenditures === 'number' ? cf.capitalExpenditures : null);
  const fcfRaw = (ocfRaw !== null && capexRaw !== null)
    ? (ocfRaw - Math.abs(capexRaw))
    : (numOf(trLatest, 'freeCashFlow') ?? (typeof fd?.freeCashflow === 'number' ? fd.freeCashflow : null));
  const ocf = scaleFin(ocfRaw);
  const capex = scaleFin(capexRaw);
  const fcf = scaleFin(fcfRaw);
  const depAmort = scaleFin(numOf(trLatest, 'depreciationAndAmortization', 'reconciledDepreciation') ?? (typeof cf?.depreciation === 'number' ? cf.depreciation : null));
  const netBorrowing = scaleFin(typeof cf?.netBorrowings === 'number' ? cf.netBorrowings : null);
  const workingCapital = scaleFin(
    typeof bal?.totalCurrentAssets === 'number' && typeof bal?.totalCurrentLiabilities === 'number'
      ? bal.totalCurrentAssets - bal.totalCurrentLiabilities
      : null
  );

  const chartQuotes = Array.isArray(chartRes?.quotes) ? chartRes.quotes : [];
  const closes = chartQuotes.map((q: any) => q?.close).filter((v: any): v is number => typeof v === 'number' && Number.isFinite(v));
  const volumes = chartQuotes.map((q: any) => q?.volume).filter((v: any): v is number => typeof v === 'number' && Number.isFinite(v));
  const rsi14 = computeWilderRsi14(closes);
  const avgVol20 = volumes.length >= 5 ? Math.round(volumes.slice(-20).reduce((a: number, b: number) => a + b, 0) / Math.min(20, volumes.length)) : null;

  const pe = typeof quote?.trailingPE === 'number' ? quote.trailingPE : (typeof sd?.trailingPE === 'number' ? sd.trailingPE : null);
  const trend0y = summary?.earningsTrend?.trend?.find((t: any) => t?.period === '0y');
  const fy0Eps = typeof trend0y?.earningsEstimate?.avg === 'number' && trend0y.earningsEstimate.avg > 0 ? trend0y.earningsEstimate.avg / pxDiv : null;
  const fwdPe = (fy0Eps && price && price > 0 ? price / fy0Eps : null) ?? (typeof quote?.forwardPE === 'number' ? quote.forwardPE : (typeof ks?.forwardPE === 'number' ? ks.forwardPE : null));
  const ps = typeof sd?.priceToSalesTrailing12Months === 'number' ? sd.priceToSalesTrailing12Months : (marketCap && revenue && revenue > 0 ? marketCap / revenue : null);
  const pb = typeof ks?.priceToBook === 'number' ? ks.priceToBook : (price && bvps && bvps > 0 ? price / bvps : null);
  const pFcf = marketCap && fcf && fcf > 0 ? marketCap / fcf : null;
  const pOcf = marketCap && ocf && ocf > 0 ? marketCap / ocf : null;
  const peg = typeof ks?.pegRatio === 'number' ? ks.pegRatio : null;

  const divRate = typeof sd?.dividendRate === 'number' ? sd.dividendRate / pxDiv : (typeof quote?.trailingAnnualDividendRate === 'number' ? quote.trailingAnnualDividendRate / pxDiv : null);
  const divYieldPct =
    typeof sd?.dividendYield === 'number' && sd.dividendYield > 0
      ? sd.dividendYield * 100
      : typeof quote?.trailingAnnualDividendYield === 'number' && quote.trailingAnnualDividendYield > 0
        ? quote.trailingAnnualDividendYield * 100
        : null;

  const trend5y = summary?.earningsTrend?.trend?.find((t: any) => t?.period === '+5y' || t?.period === '+1y');
  const epsGrowthPct = typeof trend5y?.growth === 'number' ? trend5y.growth * 100 : null;

  const targetPrice = typeof fd?.targetMeanPrice === 'number' ? fd.targetMeanPrice / pxDiv : null;
  const targetDiff = targetPrice && price && price > 0 ? ((targetPrice - price) / price) * 100 : null;
  const employees = typeof prof?.fullTimeEmployees === 'number' ? prof.fullTimeEmployees : null;

  const sections: StatisticSection[] = [
    {
      id: 'total-valuation',
      title: 'Total Valuation',
      column: 1,
      rows: [
        { label: 'Market Cap', value: fmtCompact(marketCap) },
        { label: 'Enterprise Value', value: fmtCompact(ev) },
      ],
    },
    {
      id: 'important-dates',
      title: 'Important Dates',
      column: 1,
      rows: [
        { label: 'Earnings Date', value: fmtDateShort(cal?.earnings?.earningsDate?.[0]) },
        { label: 'Ex-Dividend Date', value: fmtDateShort(cal?.exDividendDate || sd?.exDividendDate) },
      ],
    },
    {
      id: 'share-statistics',
      title: 'Share Statistics',
      column: 1,
      rows: [
        { label: 'Shares Outstanding', value: fmtCompact(sharesOut) },
        { label: 'Owned by Insiders (%)', value: fmtPct(ks?.heldPercentInsiders) },
        { label: 'Owned by Institutions (%)', value: fmtPct(ks?.heldPercentInstitutions) },
        { label: 'Float', value: fmtCompact(ks?.floatShares) },
      ],
    },
    {
      id: 'valuation-ratios',
      title: 'Valuation Ratios',
      column: 1,
      actionTab: 'financials-ratios',
      rows: [
        { label: 'PE Ratio', value: fmtRatio(pe) },
        { label: 'Forward PE', value: fmtRatio(fwdPe) },
        { label: 'PS Ratio', value: fmtRatio(ps) },
        { label: 'PB Ratio', value: fmtRatio(pb) },
        { label: 'P/FCF Ratio', value: fmtRatio(pFcf) },
        { label: 'P/OCF Ratio', value: fmtRatio(pOcf) },
        { label: 'PEG Ratio', value: fmtRatio(peg) },
      ],
    },
    {
      id: 'enterprise-valuation',
      title: 'Enterprise Valuation',
      column: 1,
      rows: [
        { label: 'EV / Earnings', value: ev && netIncome && netIncome > 0 ? fmtRatio(ev / netIncome) : 'n/a' },
        { label: 'EV / Sales', value: fmtRatio(ks?.enterpriseToRevenue ?? (ev && revenue && revenue > 0 ? ev / revenue : null)) },
        { label: 'EV / EBITDA', value: fmtRatio(ks?.enterpriseToEbitda ?? (ev && ebitda && ebitda > 0 ? ev / ebitda : null)) },
        { label: 'EV / EBIT', value: ev && ebit && ebit > 0 ? fmtRatio(ev / ebit) : 'n/a' },
        { label: 'EV / FCF', value: ev && fcf && fcf > 0 ? fmtRatio(ev / fcf) : 'n/a' },
      ],
    },
    {
      id: 'financial-position',
      title: 'Financial Position',
      column: 1,
      rows: [
        { label: 'Current Ratio', value: fmtRatio(fd?.currentRatio) },
        { label: 'Quick Ratio', value: fmtRatio(fd?.quickRatio) },
        { label: 'Debt / Equity', value: typeof fd?.debtToEquity === 'number' ? fmtRatio(fd.debtToEquity / 100) : (debt !== null && equity && equity > 0 ? fmtRatio(debt / equity) : 'n/a') },
        { label: 'Debt / EBITDA', value: debt !== null && ebitda && ebitda > 0 ? fmtRatio(debt / ebitda) : 'n/a' },
        { label: 'Debt / FCF', value: debt !== null && fcf && fcf > 0 ? fmtRatio(debt / fcf) : 'n/a' },
        { label: 'Interest Coverage', value: ebit && inc?.interestExpense && Math.abs(inc.interestExpense) > 0 ? fmtRatio(ebit / Math.abs(inc.interestExpense)) : 'n/a' },
      ],
    },
    {
      id: 'financial-efficiency',
      title: 'Financial Efficiency',
      column: 1,
      rows: [
        { label: 'Return on Equity (ROE)', value: fmtPct(fd?.returnOnEquity) },
        { label: 'Return on Assets (ROA)', value: fmtPct(fd?.returnOnAssets) },
        { label: 'Revenue Per Employee', value: revenue && employees && employees > 0 ? fmtCompact(revenue / employees, ccySym) : 'n/a' },
        { label: 'Profits Per Employee', value: netIncome && employees && employees > 0 ? fmtCompact(netIncome / employees, ccySym) : 'n/a' },
        { label: 'Employee Count', value: employees ? employees.toLocaleString('en-US') : 'n/a' },
        { label: 'Asset Turnover', value: revenue && bal?.totalAssets && bal.totalAssets > 0 ? fmtRatio(revenue / bal.totalAssets) : 'n/a' },
      ],
    },
    {
      id: 'taxes',
      title: 'Taxes',
      column: 1,
      rows: [
        { label: 'Income Tax', value: fmtCompact(incomeTax) },
        { label: 'Effective Tax Rate', value: incomeTax !== null && pretaxIncome && pretaxIncome > 0 ? fmtPct(incomeTax / pretaxIncome) : 'n/a' },
      ],
    },
    {
      id: 'stock-price-statistics',
      title: 'Stock Price Statistics',
      column: 2,
      rows: [
        { label: 'Beta (5Y)', value: fmtRatio(sd?.beta ?? ks?.beta) },
        { label: '52-Week Price Change', value: fmtPct(ks?.['52WeekChange'], false, true) },
        { label: '50-Day Moving Average', value: typeof sd?.fiftyDayAverage === 'number' ? (sd.fiftyDayAverage / pxDiv).toFixed(2) : 'n/a' },
        { label: '200-Day Moving Average', value: typeof sd?.twoHundredDayAverage === 'number' ? (sd.twoHundredDayAverage / pxDiv).toFixed(2) : 'n/a' },
        { label: 'Relative Strength Index (RSI)', value: fmtRatio(rsi14) },
        { label: 'Average Volume (20 Days)', value: avgVol20 ? avgVol20.toLocaleString('en-US') : 'n/a' },
      ],
    },
    {
      id: 'short-selling',
      title: 'Short Selling Information',
      column: 2,
      rows: [
        { label: 'Short Interest', value: fmtCompact(ks?.sharesShort) },
        { label: 'Short Previous Month', value: fmtCompact(ks?.sharesShortPriorMonth) },
        { label: 'Short % of Shares Out', value: fmtPct(ks?.sharesPercentSharesOut) },
        { label: 'Short % of Float', value: fmtPct(ks?.shortPercentOfFloat) },
        { label: 'Short Ratio (days to cover)', value: fmtRatio(ks?.shortRatio) },
      ],
    },
    {
      id: 'income-statement',
      title: 'Income Statement',
      column: 2,
      actionTab: 'financials-income',
      rows: [
        { label: 'Revenue', value: fmtCompact(revenue) },
        { label: 'Gross Profit', value: fmtCompact(grossProfit) },
        { label: 'Operating Income', value: fmtCompact(opIncome) },
        { label: 'Pretax Income', value: fmtCompact(pretaxIncome) },
        { label: 'Net Income', value: fmtCompact(netIncome) },
        { label: 'EBITDA', value: fmtCompact(ebitda) },
        { label: 'EBIT', value: fmtCompact(ebit) },
        { label: 'Earnings Per Share (EPS)', value: eps !== null ? fmtMoneyVal(eps, ccySym) : 'n/a' },
      ],
    },
    {
      id: 'balance-sheet',
      title: 'Balance Sheet',
      column: 2,
      actionTab: 'financials-balance',
      rows: [
        { label: 'Cash & Cash Equivalents', value: fmtCompact(cash) },
        { label: 'Total Debt', value: fmtCompact(debt) },
        { label: 'Net Cash', value: fmtCompact(netCash) },
        { label: 'Net Cash Per Share', value: netCash !== null && sharesOut && sharesOut > 0 ? fmtMoneyVal(netCash / sharesOut, ccySym) : 'n/a' },
        { label: 'Equity (Book Value)', value: fmtCompact(equity) },
        { label: 'Book Value Per Share', value: bvps !== null ? bvps.toFixed(2) : 'n/a' },
        { label: 'Working Capital', value: fmtCompact(workingCapital) },
      ],
    },
    {
      id: 'cash-flow',
      title: 'Cash Flow',
      column: 2,
      actionTab: 'financials-cashflow',
      rows: [
        { label: 'Operating Cash Flow', value: fmtCompact(ocf) },
        { label: 'Capital Expenditures', value: fmtCompact(capex) },
        { label: 'Depreciation & Amortization', value: fmtCompact(depAmort) },
        { label: 'Net Borrowing', value: fmtCompact(netBorrowing) },
        { label: 'Free Cash Flow', value: fmtCompact(fcf) },
        { label: 'FCF Per Share', value: fcf !== null && sharesOut && sharesOut > 0 ? fmtMoneyVal(fcf / sharesOut, ccySym) : 'n/a' },
      ],
    },
    {
      id: 'margins',
      title: 'Margins',
      column: 2,
      rows: [
        { label: 'Gross Margin', value: fmtPct(fd?.grossMargins) },
        { label: 'Operating Margin', value: fmtPct(fd?.operatingMargins) },
        { label: 'Pretax Margin', value: pretaxIncome !== null && revenue && revenue > 0 ? fmtPct(pretaxIncome / revenue) : 'n/a' },
        { label: 'Profit Margin', value: fmtPct(fd?.profitMargins) },
        { label: 'EBITDA Margin', value: fmtPct(fd?.ebitdaMargins) },
        { label: 'EBIT Margin', value: ebit !== null && revenue && revenue > 0 ? fmtPct(ebit / revenue) : 'n/a' },
        { label: 'FCF Margin', value: fcf !== null && revenue && revenue > 0 ? fmtPct(fcf / revenue) : 'n/a' },
      ],
    },
    {
      id: 'dividends-yields',
      title: 'Dividends & Yields',
      column: 3,
      actionTab: 'dividends',
      rows: [
        { label: 'Dividend Per Share', value: divRate !== null && divRate > 0 ? fmtMoneyVal(divRate, ccySym) : 'n/a' },
        { label: 'Dividend Yield', value: divYieldPct !== null ? `${divYieldPct.toFixed(2)}%` : 'n/a' },
        { label: 'Payout Ratio', value: fmtPct(sd?.payoutRatio) },
        { label: 'Earnings Yield', value: pe && pe > 0 ? `${(100 / pe).toFixed(2)}%` : 'n/a' },
        { label: 'FCF Yield', value: fcf !== null && marketCap && marketCap > 0 ? fmtPct(fcf / marketCap) : 'n/a' },
      ],
    },
    {
      id: 'analyst-forecast',
      title: 'Analyst Forecast',
      column: 3,
      actionTab: 'forecast',
      rows: [
        { label: 'Price Target', value: targetPrice !== null ? fmtMoneyVal(targetPrice, ccySym) : 'n/a' },
        { label: 'Price Target Difference', value: targetDiff !== null ? `${targetDiff >= 0 ? '+' : ''}${targetDiff.toFixed(2)}%` : 'n/a' },
        { label: 'Analyst Consensus', value: fd?.recommendationKey ? String(fd.recommendationKey).replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : 'n/a' },
        { label: 'Analyst Count', value: typeof fd?.numberOfAnalystOpinions === 'number' ? String(fd.numberOfAnalystOpinions) : 'n/a' },
        { label: 'EPS Growth Forecast (3Y)', value: epsGrowthPct !== null ? `${epsGrowthPct.toFixed(2)}%` : 'n/a' },
      ],
    },
    {
      id: 'fair-value',
      title: 'Fair Value',
      column: 3,
      rows: buildFairValueRows({
        eps,
        bvps,
        epsGrowth3Y: epsGrowthPct,
        divYieldPct,
        price,
        aaaYieldPct,
        ccySym,
      }),
    },
    {
      id: 'stock-splits',
      title: 'Stock Splits',
      column: 3,
      rows: [
        { label: 'Last Split Date', value: fmtDateShort(ks?.lastSplitDate) },
        { label: 'Split Ratio', value: ks?.lastSplitFactor ? String(ks.lastSplitFactor) : 'n/a' },
      ],
    },
  ];

  return {
    ticker: yfSym,
    companyName: String(quote?.longName || quote?.shortName || pr?.longName || yfSym),
    currency,
    currencySymbol: ccySym,
    price,
    source: 'yahoo-computed',
    sourceUrl: null,
    aaaYieldPct,
    sections,
    updatedAt: new Date().toISOString(),
  };
}

export async function fetchStockStatisticsData(
  rawTicker: string,
  yahooFinance: any
): Promise<StockStatisticsResponse> {
  const { primaryUrl, yahooSymbol } = buildStockAnalysisStatsUrls(rawTicker);
  const headers = {
    'User-Agent':
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Accept-Language': 'en-US,en;q=0.9',
  };

  const [saRes, yfQuote, aaaYieldPct] = await Promise.all([
    fetch(primaryUrl, { headers, signal: AbortSignal.timeout(8000) }).catch(() => null),
    yahooFinance.quote(yahooSymbol).catch(() => null),
    fetchLiveAaaCorporateBondYield(),
  ]);

  let finalSaHtml: string | null = null;
  let finalSaUrl: string | null = null;

  if (saRes && saRes.ok) {
    const html = await saRes.text();
    if (html.includes('Total Valuation') || html.includes('Valuation Ratios')) {
      finalSaHtml = html;
      finalSaUrl = primaryUrl;
    }
  }

  // If StockAnalysis returned 404 on a bare ticker, try Yahoo exchange mapping
  if (!finalSaHtml && yfQuote?.symbol && yfQuote.symbol.includes('.')) {
    const retry = buildStockAnalysisStatsUrls(yfQuote.symbol);
    if (retry.primaryUrl !== primaryUrl) {
      const retryRes = await fetch(retry.primaryUrl, { headers, signal: AbortSignal.timeout(7000) }).catch(() => null);
      if (retryRes && retryRes.ok) {
        const html = await retryRes.text();
        if (html.includes('Total Valuation') || html.includes('Valuation Ratios')) {
          finalSaHtml = html;
          finalSaUrl = retry.primaryUrl;
        }
      }
    }
  }

  if (finalSaHtml) {
    const parsed = parseStockAnalysisStatisticsHtml(finalSaHtml);
    if (parsed.sections.length >= 5) {
      const rawCcy = String(yfQuote?.currency || 'USD');
      const isPence = rawCcy === 'GBp' || rawCcy === 'GBX';
      const currency = isPence ? 'GBP' : rawCcy;
      const pxDiv = isPence ? 100 : 1;
      const price = typeof yfQuote?.regularMarketPrice === 'number' ? yfQuote.regularMarketPrice / pxDiv : null;
      const ccySym = parsed.detectedCurrencySymbol || toCurrencySymbol(currency);

      // Extract real live inputs from parsed StockAnalysis rows to compute Fair Value models (replacing "Upgrade" paywall)
      const findVal = (labelRx: RegExp): string | undefined => {
        for (const sec of parsed.sections) {
          const hit = sec.rows.find(r => labelRx.test(r.label));
          if (hit) return hit.value;
        }
        return undefined;
      };

      const eps = parseNumberStr(findVal(/^Earnings Per Share \(EPS\)$/i));
      const bvps = parseNumberStr(findVal(/^Book Value Per Share$/i));
      const epsGrowth3Y = parseNumberStr(findVal(/^EPS Growth Forecast \(3Y\)$/i));
      const divYieldPct = parseNumberStr(findVal(/^Dividend Yield$/i));
      // Derive fallback price from Price Target & Price Target Difference if Yahoo quote missed
      let resolvedPrice = price;
      if (resolvedPrice === null) {
        const pt = parseNumberStr(findVal(/^Price Target$/i));
        const ptDiff = parseNumberStr(findVal(/^Price Target Difference$/i));
        if (pt !== null && ptDiff !== null && 1 + ptDiff / 100 > 0) {
          resolvedPrice = pt / (1 + ptDiff / 100);
        }
      }

      const fairValueRows = buildFairValueRows({
        eps,
        bvps,
        epsGrowth3Y,
        divYieldPct,
        price: resolvedPrice,
        aaaYieldPct,
        ccySym,
      });

      const sections = parsed.sections.map(sec => {
        if (sec.id === 'fair-value') {
          const hasPaywall = sec.rows.some(r => /upgrade/i.test(r.value));
          if (hasPaywall) {
            return {
              ...sec,
              description: undefined,
              rows: fairValueRows,
            };
          }
        }
        return sec;
      });

      return {
        ticker: rawTicker.trim().toUpperCase(),
        companyName: parsed.companyName || String(yfQuote?.longName || yfQuote?.shortName || rawTicker),
        currency,
        currencySymbol: ccySym,
        price: resolvedPrice,
        source: 'stockanalysis',
        sourceUrl: finalSaUrl,
        aaaYieldPct,
        sections,
        updatedAt: new Date().toISOString(),
      };
    }
  }

  // Fallback: compute all 19 sections cleanly from live Yahoo Finance statements & quotes
  const fallback = await buildYahooFallbackStatistics(yahooFinance, yahooSymbol, aaaYieldPct);
  if (fallback) return fallback;

  throw new Error(`No live statistics available for ${rawTicker}`);
}

export interface StockAnalysisHistoricalRatios {
  annual: Record<string, Record<string, number | null>>;
  quarterly: Record<string, Record<string, number | null>>;
}

const saRatiosCache = new Map<string, { data: StockAnalysisHistoricalRatios; ts: number }>();

function quarterLabelFromIso(iso: string): string | null {
  const m = iso.match(/^(\d{4})-(\d{2})-/);
  if (!m) return null;
  const yr = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  const q = Math.floor((mo - 1) / 3) + 1;
  return `Q${q} ${yr}`;
}

function parseStockAnalysisRatiosHtml(
  html: string,
  isQuarterly: boolean
): Record<string, Record<string, number | null>> {
  const startIdx = html.indexOf('financialData:{');
  if (startIdx < 0) return {};

  // Extract balanced {...} object for financialData
  let depth = 0;
  let objStart = html.indexOf('{', startIdx);
  let objEnd = -1;
  for (let i = objStart; i < Math.min(html.length, objStart + 45000); i++) {
    const ch = html[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        objEnd = i + 1;
        break;
      }
    }
  }
  if (objEnd < 0) return {};
  const block = html.slice(objStart, objEnd);

  const parseStringArray = (key: string): string[] => {
    const rx = new RegExp(`(?:^|[,{])${key}:\\[([^\\]]*)\\]`);
    const m = block.match(rx);
    if (!m) return [];
    return [...m[1].matchAll(/"([^"]*)"/g)].map(x => x[1]);
  };

  const parseNumArray = (key: string): Array<number | null> => {
    const rx = new RegExp(`(?:^|[,{])${key}:\\[([^\\]]*)\\]`);
    const m = block.match(rx);
    if (!m) return [];
    return m[1].split(',').map(tok => {
      const s = tok.trim();
      if (!s || s === 'null' || s === 'void 0' || s === 'undefined') return null;
      const n = Number(s);
      return Number.isFinite(n) ? n : null;
    });
  };

  const datekeys = parseStringArray('datekey');
  const fiscalYears = parseStringArray('fiscalYear');
  if (datekeys.length === 0) return {};

  const numericKeys = [
    'marketcap',
    'ev',
    'lastCloseRatios',
    'pe',
    'peForward',
    'ps',
    'pb',
    'ptbvRatio',
    'pfcf',
    'pocf',
    'pegRatio',
    'evrevenue',
    'evebitda',
    'evebit',
    'evfcf',
    'debtequity',
    'debtebitda',
    'debtfcf',
    'quickRatio',
    'currentratio',
    'assetturnover',
    'roe',
    'roa',
    'roic',
    'roce',
    'earningsyield',
    'fcfyield',
    'dividendyield',
    'payoutratio',
    'buybackyield',
  ];

  const arrays: Record<string, Array<number | null>> = {};
  for (const k of numericKeys) {
    arrays[k] = parseNumArray(k);
  }

  const byPeriod: Record<string, Record<string, number | null>> = {};
  for (let i = 0; i < datekeys.length; i++) {
    const dk = datekeys[i];
    let periodKey: string | null = null;
    if (dk === 'TTM') {
      periodKey = 'TTM';
    } else if (isQuarterly) {
      periodKey = quarterLabelFromIso(dk);
    } else {
      periodKey = fiscalYears[i] || (dk.match(/^(\d{4})/)?.[1] ?? null);
    }
    if (!periodKey || byPeriod[periodKey]) continue;

    const rec: Record<string, number | null> = {};
    for (const k of numericKeys) {
      rec[k] = i < arrays[k].length ? arrays[k][i] : null;
    }
    byPeriod[periodKey] = rec;
  }

  return byPeriod;
}

export async function fetchStockAnalysisHistoricalRatios(
  rawTicker: string
): Promise<StockAnalysisHistoricalRatios | null> {
  const cleanKey = rawTicker.trim().toUpperCase();
  const cached = saRatiosCache.get(cleanKey);
  if (cached && Date.now() - cached.ts < 15 * 60_000) {
    return cached.data;
  }

  const { primaryUrl } = buildStockAnalysisStatsUrls(rawTicker);
  const annualUrl = primaryUrl.replace(/\/statistics\/$/, '/financials/ratios/');
  const quarterlyUrl = `${annualUrl}?p=quarterly`;

  const headers = {
    'User-Agent':
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Accept-Language': 'en-US,en;q=0.9',
  };

  try {
    const [annRes, qtrRes] = await Promise.all([
      fetch(annualUrl, { headers, signal: AbortSignal.timeout(5500) }).catch(() => null),
      fetch(quarterlyUrl, { headers, signal: AbortSignal.timeout(5500) }).catch(() => null),
    ]);

    const annual =
      annRes && annRes.ok ? parseStockAnalysisRatiosHtml(await annRes.text(), false) : {};
    const quarterly =
      qtrRes && qtrRes.ok ? parseStockAnalysisRatiosHtml(await qtrRes.text(), true) : {};

    if (Object.keys(annual).length === 0 && Object.keys(quarterly).length === 0) {
      return null;
    }

    const data: StockAnalysisHistoricalRatios = { annual, quarterly };
    saRatiosCache.set(cleanKey, { data, ts: Date.now() });
    return data;
  } catch {
    return null;
  }
}
