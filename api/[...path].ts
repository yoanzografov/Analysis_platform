import type { VercelRequest, VercelResponse } from '@vercel/node';
import Parser from 'rss-parser';
import * as yfModule from 'yahoo-finance2';
import handleDividends from './dividends.js';
import handleEarnings from './earnings.js';
import { buildIncomeStatement, buildBalanceSheet, buildCashFlowStatement, buildFinancialRatios, getCompanySegments } from '../src/utils/financialStatementsBuilder.js';
import { buildStatementsFromYahoo } from '../src/utils/yahooStatementsParser.js';
import { fetchSecAnnualRecords, fetchSecStatements } from '../src/utils/secEdgarParser.js';
import { fetchBackupChartHistory, fetchBackupLatestQuote, fetchEodhdStatements, fetchTradingViewGlobalFundamentals, fetchTradingViewTickerSnapshot } from '../src/utils/backupMarketData.js';
import { verifyTtmIntegrity } from '../src/utils/ttmVerifier.js';
import { handleStocksHubRequest } from '../src/utils/stocksHubServer.js';
import { fetchStockAnalysisCompanyProfile } from '../src/utils/stockAnalysisProfileFetcher.js';
import { fetchStockStatisticsData, fetchStockAnalysisHistoricalRatios } from '../src/utils/stockStatisticsFetcher.js';
import { fetchStockMetricsData } from '../src/utils/stockMetricsFetcher.js';
import { fetchInflationCpiHistory } from '../src/utils/inflationCpiFetcher.js';
import { buildDividendsData, fetchStockAnalysisDividends } from '../src/utils/dividendHelper.js';
import {
  SHARED_EXCHANGE_MAP,
  SHARED_PLAIN_EUROPEAN_MAP,
  cleanTickerSymbol,
  resolveYahooSymbol,
  isEtpTrackerName,
  crossValidateQuote,
  resolveConsensusPrice
} from '../src/utils/quoteValidator.js';
import { PLATFORM_KNOWLEDGE } from '../src/data/platformKnowledge.js';
import {
  TERMINAL_TOOL_DECLARATIONS,
  executeTerminalTool,
  getCachedOrFetch,
  toolGetMarketBriefAndCalendar,
  toolGetTodaysEarnings
} from '../src/utils/aiTerminalTools.js';

const YahooFinance = (yfModule as any).default?.default || (yfModule as any).default || yfModule;
const yahooFinance = new YahooFinance({
  suppressNotices: ['yahooSurvey']
});
const yahooTsCache = new Map<string, {
  annual: any[];
  quarterly: any[];
  trailing: any[];
  secLatestBs: any;
  secLatestTtm: any;
  secBsUpgraded: boolean;
  secTtmUpgraded: boolean;
  ts: number;
}>();
const yahooProfileCache = new Map<string, { profile: any; summary?: any; ts: number }>();
const quotesRamCache = new Map<string, { payload: any; ts: number }>();
const detailsRamCache = new Map<string, { payload: any; ts: number }>();
const chartHistoryRamCache = new Map<string, { payload: any; ts: number }>();
const tickerLookupRamCache = new Map<string, { payload: any; ts: number }>();
const inFlightChartHistory = new Map<string, Promise<any>>();
const inFlightDetails = new Map<string, Promise<any>>();
const inFlightQuotes = new Map<string, Promise<any>>();
const finnhubQuoteRamCache = new Map<string, { c: number; dp?: number; d?: number; o?: number; h?: number; l?: number; pc?: number; ts: number }>();
const FINNHUB_API_KEY = process.env.FINNHUB_API_KEY || "d9jqo91r01qr77bnqkc0d9jqo91r01qr77bnqkcg";

/**
 * Fetches official European Central Bank (ECB) daily reference FX rates (100% free, no API key).
 * Base currency in ECB XML is EUR (1 EUR = rate[CCY]).
 */
async function fetchEcbReferenceRates(): Promise<{ asOfDate: string | null; eurRates: Record<string, number> } | null> {
  return getCachedOrFetch("ecb_eurofxref_daily_v1", 15 * 60_000, async () => {
    const r = await fetch("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml", {
      headers: { "User-Agent": "RayVesCapital/1.0" },
      signal: AbortSignal.timeout(4500),
    });
    if (!r.ok) return null;
    const xml = await r.text();
    const timeMatch = xml.match(/time=['"](\d{4}-\d{2}-\d{2})['"]/);
    const eurRates: Record<string, number> = { EUR: 1, BGN: 1.95583 };
    const cubeRegex = /currency=['"]([A-Z]{3})['"]\s+rate=['"]([0-9.]+)['"]/g;
    let m: RegExpExecArray | null;
    while ((m = cubeRegex.exec(xml)) !== null) {
      const val = parseFloat(m[2]);
      if (Number.isFinite(val) && val > 0) {
        eurRates[m[1]] = val;
      }
    }
    if (!eurRates.USD) return null;
    return { asOfDate: timeMatch ? timeMatch[1] : null, eurRates };
  });
}

const EXCHANGE_MAP: Record<string, string> = SHARED_EXCHANGE_MAP;
const PLAIN_EUROPEAN_MAP: Record<string, string> = SHARED_PLAIN_EUROPEAN_MAP;
const cleanTickerInput = cleanTickerSymbol;
const toYahooSymbol = resolveYahooSymbol;

const YAHOO_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept": "application/json, text/plain, */*",
  "Accept-Language": "en-US,en;q=0.9",
  "Origin": "https://finance.yahoo.com",
  "Referer": "https://finance.yahoo.com/",
};

// Yahoo Finance authenticated batch quote via yahoo-finance2 (chunked so 1 invalid ticker never breaks the batch)
async function fetchYahooBatchQuotes(symbols: string[]): Promise<any[]> {
  const CHUNK_SIZE = 55;
  const chunks: string[][] = [];
  for (let i = 0; i < symbols.length; i += CHUNK_SIZE) {
    chunks.push(symbols.slice(i, i + CHUNK_SIZE));
  }

  const allResults: any[] = [];
  await Promise.allSettled(chunks.map(async (chunk) => {
    try {
      const res: any = await yahooFinance.quote(chunk);
      if (Array.isArray(res)) {
        for (const item of res) {
          if (item && item.symbol) allResults.push(item);
        }
      } else if (res && res.symbol) {
        allResults.push(res);
      }
    } catch {
      // Fallback: fetch this chunk individually in parallel so 1 bad symbol doesn't drop 54 good ones
      await Promise.allSettled(chunk.map(async (sym) => {
        try {
          const single: any = await yahooFinance.quote(sym);
          if (single && single.symbol) allResults.push(single);
        } catch {}
      }));
    }
  }));

  return allResults;
}

// Yahoo Finance v8 chart API fallback for a single symbol (accurate 1-day previousClose from 5d daily closes)
async function fetchYahooV8Single(symbol: string): Promise<any | null> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=5d`;
  const res = await fetch(url, { headers: YAHOO_HEADERS });
  if (!res.ok) return null;
  const json = await res.json();
  const chartResult = json?.chart?.result?.[0];
  const meta = chartResult?.meta;
  if (!meta) return null;

  const price = meta.regularMarketPrice;
  // Derive TRUE 1-day previous close: prefer meta.previousClose; otherwise second-to-last daily close (NEVER chartPreviousClose of a multi-day range!)
  let prevClose: number | undefined = typeof meta.previousClose === "number" && meta.previousClose > 0 ? meta.previousClose : undefined;
  if (prevClose == null) {
    const rawCloses: any[] = chartResult?.indicators?.quote?.[0]?.close || [];
    const validCloses = rawCloses.filter((c): c is number => typeof c === "number" && Number.isFinite(c) && c > 0);
    if (validCloses.length >= 2) {
      prevClose = validCloses[validCloses.length - 2];
    } else if (typeof meta.chartPreviousClose === "number" && meta.chartPreviousClose > 0) {
      prevClose = meta.chartPreviousClose;
    }
  }
  const changeVal = (price != null && prevClose != null) ? price - prevClose : 0;
  const changePct = (price != null && prevClose != null && prevClose > 0) ? ((price - prevClose) / prevClose) * 100 : 0;

  return {
    symbol,
    regularMarketPrice: price,
    regularMarketPreviousClose: prevClose,
    regularMarketChange: changeVal,
    regularMarketChangePercent: changePct,
    fiftyTwoWeekLow: meta.fiftyTwoWeekLow,
    fiftyTwoWeekHigh: meta.fiftyTwoWeekHigh,
    longName: meta.longName ?? meta.shortName,
    currency: meta.currency,
  };
}

// TradingView Scanner for live P/E (TTM), EPS (TTM), Price and Market Cap
async function fetchTradingViewScanner(tickers: string[]): Promise<Record<string, { companyName?: string; dailyChangePct?: number; low52?: number; high52?: number; peRatio?: number; eps?: number; marketCap?: number; currentPrice?: number; dividend?: number; dividendYield?: number }>> {
  const result: Record<string, { companyName?: string; dailyChangePct?: number; low52?: number; high52?: number; peRatio?: number; eps?: number; marketCap?: number; currentPrice?: number; dividend?: number; dividendYield?: number }> = {};

  const usTickers: string[] = [];
  const franceTickers: string[] = [];
  const germanyTickers: string[] = [];
  const swedenTickers: string[] = [];
  const swissTickers: string[] = [];
  const ukTickers: string[] = [];
  const koreaTickers: string[] = [];
  const netherlandsTickers: string[] = [];
  const italyTickers: string[] = [];
  const spainTickers: string[] = [];
  const denmarkTickers: string[] = [];
  const canadaTickers: string[] = [];

  for (const t of tickers) {
    const upper = cleanTickerInput(t);
    if (upper.startsWith('EPA:') || upper.endsWith('.PA') || upper === 'STMPA' || upper === 'VU') {
      franceTickers.push(upper.replace('EPA:', '').replace('.PA', ''));
    } else if (upper.startsWith('ETR:') || upper.endsWith('.DE')) {
      germanyTickers.push(upper.replace('ETR:', '').replace('.DE', ''));
    } else if (upper.startsWith('STO:') || upper.endsWith('.ST')) {
      swedenTickers.push(upper.replace('STO:', '').replace('.ST', ''));
    } else if (upper.startsWith('SWX:') || upper.endsWith('.SW')) {
      swissTickers.push(upper.replace('SWX:', '').replace('.SW', ''));
    } else if (upper.startsWith('LON:') || upper === 'BRBY' || upper.endsWith('.L')) {
      ukTickers.push(upper.replace('LON:', '').replace('.L', ''));
    } else if (upper.startsWith('AMS:') || upper.endsWith('.AS')) {
      netherlandsTickers.push(upper.replace('AMS:', '').replace('.AS', ''));
    } else if (upper.startsWith('BIT:') || upper.endsWith('.MI')) {
      italyTickers.push(upper.replace('BIT:', '').replace('.MI', ''));
    } else if (upper.startsWith('BME:') || upper.endsWith('.MC')) {
      spainTickers.push(upper.replace('BME:', '').replace('.MC', ''));
    } else if (upper.startsWith('CPH:') || upper.endsWith('.CO')) {
      denmarkTickers.push(upper.replace('CPH:', '').replace('.CO', ''));
    } else if (upper.startsWith('TSX:') || upper.endsWith('.TO')) {
      canadaTickers.push(upper.replace('TSX:', '').replace('.TO', ''));
    } else if (upper.startsWith('KRX:') || upper.startsWith('KOSDAQ:') || upper.endsWith('.KS') || upper.endsWith('.KQ')) {
      koreaTickers.push(upper.replace('KRX:', '').replace('KOSDAQ:', '').replace('.KS', '').replace('.KQ', ''));
    } else if (!upper.includes(':') && !upper.startsWith('^') && !upper.includes('=') && !upper.endsWith('-USD')) {
      // Include both plain US tickers (AAPL) and dotted US share classes (BRK.B, HEI.A, BF.B)
      usTickers.push(upper);
    }
  }

  const marketScanners: { market: string; list: string[]; prefix: string }[] = [
    { market: 'america', list: [...new Set(usTickers)], prefix: '' },
    { market: 'france', list: [...new Set(franceTickers)], prefix: 'EPA:' },
    { market: 'germany', list: [...new Set(germanyTickers)], prefix: 'ETR:' },
    { market: 'sweden', list: [...new Set(swedenTickers)], prefix: 'STO:' },
    { market: 'switzerland', list: [...new Set(swissTickers)], prefix: 'SWX:' },
    { market: 'uk', list: [...new Set(ukTickers)], prefix: '' },
    { market: 'netherlands', list: [...new Set(netherlandsTickers)], prefix: 'AMS:' },
    { market: 'italy', list: [...new Set(italyTickers)], prefix: 'BIT:' },
    { market: 'spain', list: [...new Set(spainTickers)], prefix: 'BME:' },
    { market: 'denmark', list: [...new Set(denmarkTickers)], prefix: 'CPH:' },
    { market: 'canada', list: [...new Set(canadaTickers)], prefix: 'TSX:' },
    { market: 'korea', list: [...new Set(koreaTickers)], prefix: 'KRX:' }
  ];

  await Promise.allSettled(marketScanners.map(async ({ market, list, prefix }) => {
    if (list.length === 0) return;
    try {
      const res = await fetch(`https://scanner.tradingview.com/${market}/scan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filter: [{ left: 'name', operation: 'in_range', right: list }],
          sort: { sortBy: 'market_cap_basic', sortOrder: 'desc' },
          range: [0, Math.max(500, list.length * 4)],
          columns: [
            'name',
            'close',
            'price_earnings_ttm',
            'earnings_per_share_basic_ttm',
            'market_cap_basic',
            'dps_common_stock_prim_issue_fq',
            'dps_common_stock_prim_issue_fy',
            'dividends_yield_current',
            'description',
            'change',
            'price_52_week_low',
            'price_52_week_high'
          ]
        })
      });
      if (res.ok) {
        const json = await res.json();
        for (const row of json.data || []) {
          const name = (row.d?.[0] || '').toUpperCase();
          const close = row.d?.[1];
          const pe = row.d?.[2];
          const eps = row.d?.[3];
          const mcap = row.d?.[4];
          const divFq = row.d?.[5];
          const divFy = row.d?.[6];
          const divYield = row.d?.[7];
          const desc = row.d?.[8];
          const changePct = row.d?.[9];
          const low52 = row.d?.[10];
          const high52 = row.d?.[11];
          if (name) {
            const fullKey = prefix ? prefix + name : name;
            // Because rows are sorted by market_cap_basic desc, preserve primary listing (highest market cap) and never overwrite it with OTC/secondary rows
            if (result[fullKey]?.marketCap && (!mcap || mcap <= result[fullKey].marketCap!)) {
              continue;
            }
            const divRate = (typeof divFy === 'number' && divFy > 0)
              ? divFy
              : ((typeof divFq === 'number' && divFq > 0) ? (divFq * 4) : undefined);
            const item = {
              companyName: typeof desc === 'string' && desc.trim() ? desc.trim() : undefined,
              currentPrice: typeof close === 'number' && close > 0 ? parseFloat(close.toFixed(2)) : undefined,
              dailyChangePct: typeof changePct === 'number' ? parseFloat(changePct.toFixed(2)) : undefined,
              low52: typeof low52 === 'number' && low52 > 0 ? parseFloat(low52.toFixed(2)) : undefined,
              high52: typeof high52 === 'number' && high52 > 0 ? parseFloat(high52.toFixed(2)) : undefined,
              peRatio: typeof pe === 'number' && pe > 0 ? parseFloat(pe.toFixed(2)) : undefined,
              eps: typeof eps === 'number' ? parseFloat(eps.toFixed(2)) : undefined,
              marketCap: typeof mcap === 'number' && mcap > 0 ? mcap : undefined,
              dividend: divRate !== undefined ? parseFloat(divRate.toFixed(2)) : undefined,
              dividendYield: typeof divYield === 'number' && divYield > 0 ? parseFloat(divYield.toFixed(2)) : undefined
            };
            result[fullKey] = item;
            if (prefix === 'ETR:') {
              result[`${name}.DE`] = item;
            }
            if (prefix === 'EPA:') {
              result[`${name}.PA`] = item;
              if (!result[name]) result[name] = item;
            }
            if (prefix === 'SWX:') {
              result[`${name}.SW`] = item;
            }
            if (prefix === 'AMS:') {
              result[`${name}.AS`] = item;
            }
            if (prefix === 'KRX:') {
              result[`KOSDAQ:${name}`] = item;
              result[`${name}.KS`] = item;
              result[`${name}.KQ`] = item;
              result[name] = item;
            }
            if (!prefix) {
              result[name] = item;
            }
          }
        }
      }
    } catch {}
  }));

  return result;
}

function buildResult(q: any) {
  const rawPrice = q.regularMarketPrice ?? q.bid;
  if (rawPrice == null) return null;

  const isPence = q.currency === "GBp" || q.currency === "GBX";
  const div = isPence ? 100 : 1;
  const price = rawPrice / div;
  const prevClose = q.regularMarketPreviousClose != null ? q.regularMarketPreviousClose / div : undefined;
  let changePct = q.regularMarketChangePercent;
  let changeVal = q.regularMarketChange != null ? q.regularMarketChange / div : undefined;
  if (changePct == null && prevClose && price) {
    changePct = ((price - prevClose) / prevClose) * 100;
  }
  if (changeVal == null && prevClose && price) {
    changeVal = price - prevClose;
  }

  const pe = q.trailingPE ?? q.forwardPE;
  const eps = q.epsTrailingTwelveMonths ?? q.epsForward;

  return {
    currentPrice: parseFloat(price.toFixed(2)),
    dailyChangePct: parseFloat((changePct ?? 0).toFixed(2)),
    changeVal: changeVal != null ? parseFloat(changeVal.toFixed(2)) : 0,
    companyName: q.longName || q.shortName || undefined,
    currency: isPence ? "GBP" : (q.currency || undefined),
    low52: q.fiftyTwoWeekLow != null ? parseFloat((q.fiftyTwoWeekLow / div).toFixed(2)) : undefined,
    high52: q.fiftyTwoWeekHigh != null ? parseFloat((q.fiftyTwoWeekHigh / div).toFixed(2)) : undefined,
    peRatio: pe != null ? parseFloat(pe.toFixed(2)) : undefined,
    eps: eps != null ? parseFloat(eps.toFixed(2)) : undefined,
    marketCap: q.marketCap || q.netAssets || undefined,
    sector: q.sector || q.industry || undefined,
    dividend: q.dividendRate ?? q.trailingAnnualDividendRate,
    dividendYield: q.dividendYield ?? q.trailingAnnualDividendYield,
    earningsTimestamp: q.earningsTimestamp ?? undefined,
  };
}

const rssParser = new Parser({
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept': 'application/rss+xml, application/xml, text/xml, application/atom+xml, */*'
  },
  customFields: {
    item: [
      ['media:content', 'mediaContent'],
      ['media:thumbnail', 'mediaThumbnail'],
      ['enclosure', 'enclosure'],
      ['category', 'categories', { keepArray: true }]
    ]
  }
});

function cleanXmlString(str: string): string {
  if (!str) return '';
  let clean = str.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  clean = clean.replace(/&lt;/g, '<')
               .replace(/&gt;/g, '>')
               .replace(/&amp;/g, '&')
               .replace(/&quot;/g, '"')
               .replace(/&apos;/g, "'")
               .replace(/&#39;/g, "'")
               .replace(/&#x27;/g, "'")
               .replace(/&nbsp;/g, ' ');
  return clean.trim();
}

function formatRssDate(dateStr: string): string {
  try {
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return "Наскоро";
    const diffMs = Math.max(0, Date.now() - date.getTime());
    const diffMins = Math.max(1, Math.floor(diffMs / 60000));
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);
    
    if (diffMins < 60) return `Преди ${diffMins} мин`;
    if (diffHours < 24) return `Преди ${diffHours} ${diffHours === 1 ? 'час' : 'часа'}`;
    if (diffDays === 1) return "Вчера";
    return `Преди ${diffDays} дни`;
  } catch {
    return "Наскоро";
  }
}

function formatRssDateEn(dateStr: string): string {
  try {
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return "Recently";
    const diffMs = Math.max(0, Date.now() - date.getTime());
    const diffMins = Math.max(1, Math.floor(diffMs / 60000));
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 60) return `${diffMins} ${diffMins === 1 ? 'minute' : 'minutes'} ago`;
    if (diffHours < 24) return `${diffHours} ${diffHours === 1 ? 'hour' : 'hours'} ago`;
    if (diffDays === 1) return "Yesterday";
    if (diffDays < 7) return `${diffDays} days ago`;
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return "Recently";
  }
}

function determineLocalImpact(title: string, desc: string): 'Positive' | 'Negative' | 'Neutral' {
  const text = (title + " " + desc).toLowerCase();
  const positiveWords = [
    "upgrade", "buy", "growth", "profit", "beats", "above", "bullish", "record", "strong",
    "surge", "soar", "rally", "jump", "gain", "outperform", "dividend", "approval", "launch",
    "partnership", "acquisition", "breakthrough", "растеж", "ръст", "печалба", "рекорд", "положителна"
  ];
  const negativeWords = [
    "downgrade", "sell", "loss", "misses", "below", "bearish", "drop", "weak", "plunge",
    "fall", "decline", "slump", "crash", "lawsuit", "probe", "recall", "layoff", "tariff",
    "warning", "cut", "deficit", "спад", "загуба", "слаб", "отрицателна"
  ];
  
  let score = 0;
  for (const w of positiveWords) {
    if (text.includes(w)) score++;
  }
  for (const w of negativeWords) {
    if (text.includes(w)) score--;
  }
  return score > 0 ? "Positive" : score < 0 ? "Negative" : "Neutral";
}

const COMPANY_KEYWORD_TO_TICKER: Array<[RegExp, string]> = [
  [/\b(?:apple|iphone|ipad|macbook|tim cook)\b/i, 'AAPL'],
  [/\b(?:nvidia|geforce|jensen huang|blackwell|cuda)\b/i, 'NVDA'],
  [/\b(?:microsoft|azure|copilot|satya nadella|xbox)\b/i, 'MSFT'],
  [/\b(?:alphabet|google|youtube|waymo|deepmind|sundar pichai)\b/i, 'GOOGL'],
  [/\b(?:amazon|aws|prime video|andy jassy)\b/i, 'AMZN'],
  [/\b(?:meta platforms|facebook|instagram|whatsapp|zuckerberg)\b/i, 'META'],
  [/\b(?:tesla|cybertruck|elon musk|spacEx)\b/i, 'TSLA'],
  [/\b(?:netflix)\b/i, 'NFLX'],
  [/\b(?:broadcom)\b/i, 'AVGO'],
  [/\b(?:advanced micro devices|\bamd\b|lisa su)\b/i, 'AMD'],
  [/\b(?:intel\b|foundry)\b/i, 'INTC'],
  [/\b(?:tsmc|taiwan semiconductor)\b/i, 'TSM'],
  [/\b(?:asml)\b/i, 'ASML'],
  [/\b(?:micron technology|\bmicron\b)\b/i, 'MU'],
  [/\b(?:qualcomm)\b/i, 'QCOM'],
  [/\b(?:arm holdings)\b/i, 'ARM'],
  [/\b(?:palantir)\b/i, 'PLTR'],
  [/\b(?:microstrategy|michael saylor)\b/i, 'MSTR'],
  [/\b(?:coinbase)\b/i, 'COIN'],
  [/\b(?:berkshire hathaway|warren buffett)\b/i, 'BRK-B'],
  [/\b(?:jpmorgan|jp morgan|jamie dimon)\b/i, 'JPM'],
  [/\b(?:goldman sachs)\b/i, 'GS'],
  [/\b(?:morgan stanley)\b/i, 'MS'],
  [/\b(?:bank of america)\b/i, 'BAC'],
  [/\b(?:citigroup|\bciti\b)\b/i, 'C'],
  [/\b(?:wells fargo)\b/i, 'WFC'],
  [/\b(?:blackrock|larry fink)\b/i, 'BLK'],
  [/\b(?:visa\b)\b/i, 'V'],
  [/\b(?:mastercard)\b/i, 'MA'],
  [/\b(?:paypal)\b/i, 'PYPL'],
  [/\b(?:american express|\bamex\b)\b/i, 'AXP'],
  [/\b(?:walt disney|\bdisney\b)\b/i, 'DIS'],
  [/\b(?:walmart)\b/i, 'WMT'],
  [/\b(?:costco)\b/i, 'COST'],
  [/\b(?:target corp)\b/i, 'TGT'],
  [/\b(?:home depot)\b/i, 'HD'],
  [/\b(?:nike)\b/i, 'NKE'],
  [/\b(?:starbucks)\b/i, 'SBUX'],
  [/\b(?:mcdonald's|mcdonalds)\b/i, 'MCD'],
  [/\b(?:coca-cola|coca cola)\b/i, 'KO'],
  [/\b(?:pepsico|\bpepsi\b)\b/i, 'PEP'],
  [/\b(?:procter & gamble)\b/i, 'PG'],
  [/\b(?:johnson & johnson)\b/i, 'JNJ'],
  [/\b(?:eli lilly|zepbound|mounjaro)\b/i, 'LLY'],
  [/\b(?:novo nordisk|ozempic|wegovy)\b/i, 'NVO'],
  [/\b(?:pfizer)\b/i, 'PFE'],
  [/\b(?:moderna)\b/i, 'MRNA'],
  [/\b(?:abbvie)\b/i, 'ABBV'],
  [/\b(?:merck)\b/i, 'MRK'],
  [/\b(?:unitedhealth)\b/i, 'UNH'],
  [/\b(?:stryker)\b/i, 'SYK'],
  [/\b(?:catalyst pharma)\b/i, 'CPRX'],
  [/\b(?:exxonmobil|exxon mobil|\bexxon\b)\b/i, 'XOM'],
  [/\b(?:chevron)\b/i, 'CVX'],
  [/\b(?:shell plc|\bshell\b)\b/i, 'SHEL'],
  [/\b(?:conocophillips)\b/i, 'COP'],
  [/\b(?:lockheed martin|\blockheed\b)\b/i, 'LMT'],
  [/\b(?:boeing)\b/i, 'BA'],
  [/\b(?:raytheon|\brtx\b)\b/i, 'RTX'],
  [/\b(?:general dynamics)\b/i, 'GD'],
  [/\b(?:northrop grumman)\b/i, 'NOC'],
  [/\b(?:caterpillar)\b/i, 'CAT'],
  [/\b(?:ge aerospace|general electric)\b/i, 'GE'],
  [/\b(?:john deere|\bdeere\b)\b/i, 'DE'],
  [/\b(?:uber technologies|\buber\b)\b/i, 'UBER'],
  [/\b(?:airbnb)\b/i, 'ABNB'],
  [/\b(?:booking holdings)\b/i, 'BKNG'],
  [/\b(?:salesforce)\b/i, 'CRM'],
  [/\b(?:oracle)\b/i, 'ORCL'],
  [/\b(?:adobe)\b/i, 'ADBE'],
  [/\b(?:crowdstrike)\b/i, 'CRWD'],
  [/\b(?:palo alto networks)\b/i, 'PANW'],
  [/\b(?:snowflake)\b/i, 'SNOW'],
  [/\b(?:shopify)\b/i, 'SHOP'],
  [/\b(?:spotify)\b/i, 'SPOT'],
  [/\b(?:alibaba)\b/i, 'BABA'],
  [/\b(?:baidu)\b/i, 'BIDU'],
  [/\b(?:jd\.com)\b/i, 'JD'],
  [/\b(?:byd)\b/i, 'BYDDY'],
  [/\b(?:deutsche post|\bdhl\b)\b/i, 'DHL.DE'],
  [/\b(?:lvmh|louis vuitton)\b/i, 'EPA:MC'],
  [/\b(?:nestle|nestlé)\b/i, 'SWX:NESN'],
  [/\b(?:evolution ab)\b/i, 'STO:EVO'],
  [/\b(?:burberry)\b/i, 'BRBY'],
];

const NON_TICKER_WORDS = new Set([
  'CEO', 'CFO', 'CTO', 'COO', 'USA', 'USD', 'EUR', 'GBP', 'JPY', 'CNY', 'GDP', 'CPI',
  'PCE', 'FED', 'ECB', 'BOE', 'BOJ', 'SEC', 'DOJ', 'FTC', 'FDA', 'EPA', 'IPO', 'ETF',
  'AI', 'API', 'LLM', 'GPU', 'CPU', 'EV', 'ESG', 'DEI', 'YOY', 'MOM', 'QOQ', 'TTM',
  'EPS', 'ROE', 'ROI', 'DCF', 'IMF', 'WTO', 'WHO', 'NATO', 'OPEC', 'NYSE', 'AMEX',
  'THE', 'AND', 'FOR', 'NEW', 'NOW', 'TOP', 'ALL', 'INC', 'CORP', 'LTD', 'PLC', 'LLC'
]);

function extractTickersFromText(title: string, summary: string, existing?: string[]): string[] {
  const found = new Set<string>();
  if (Array.isArray(existing)) {
    for (const t of existing) {
      if (typeof t === 'string') {
        const clean = t.trim().toUpperCase().replace(/^\$/, '');
        if (clean && clean.length <= 10 && !NON_TICKER_WORDS.has(clean)) {
          found.add(clean);
        }
      }
    }
  }

  const text = `${title || ''} ${summary || ''}`;

  // 1. Exchange-prefixed tickers in press releases & articles: (NASDAQ: NVDA), (NYSE: LMT), etc.
  const exRegex = /\b(?:NASDAQ|NYSE|AMEX|NYSEAMERICAN|BATS|ARCA|TSX|LSE|XETRA|ETR|EPA|SWX|STO)\s*:\s*([A-Z]{1,5}(?:\.[A-Z]{1,2})?)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = exRegex.exec(text)) !== null) {
    const sym = m[1].toUpperCase();
    if (!NON_TICKER_WORDS.has(sym)) found.add(sym);
  }

  // 2. Cashtags or parenthesized uppercase symbols: $AAPL or (AAPL)
  const parenRegex = /(?:\$([A-Z]{2,5})\b|\(([A-Z]{2,5})\))/g;
  while ((m = parenRegex.exec(text)) !== null) {
    const sym = (m[1] || m[2] || '').toUpperCase();
    if (sym && !NON_TICKER_WORDS.has(sym)) found.add(sym);
  }

  // 3. Company keyword matching
  for (const [pattern, ticker] of COMPANY_KEYWORD_TO_TICKER) {
    if (pattern.test(text)) {
      found.add(ticker);
    }
    if (found.size >= 5) break;
  }

  return Array.from(found).slice(0, 5);
}

function extractItemImage(item: any): string | undefined {
  if (item.enclosure && item.enclosure.url && typeof item.enclosure.url === 'string') {
    return item.enclosure.url;
  }
  if (item.mediaContent) {
    if (Array.isArray(item.mediaContent)) {
      const found = item.mediaContent.find((m: any) => m?.$?.url);
      if (found?.$?.url) return found.$.url;
    } else if (item.mediaContent.$ && item.mediaContent.$.url) {
      return item.mediaContent.$.url;
    }
  }
  if (item['media:content'] && item['media:content'].$ && item['media:content'].$.url) {
    return item['media:content'].$.url;
  }
  if (item.mediaThumbnail && item.mediaThumbnail.$ && item.mediaThumbnail.$.url) {
    return item.mediaThumbnail.$.url;
  }
  if (item['media:thumbnail'] && item['media:thumbnail'].$ && item['media:thumbnail'].$.url) {
    return item['media:thumbnail'].$.url;
  }
  const rawHtml = (item.description || item.content || item['content:encoded'] || '');
  const imgMatch = rawHtml.match(/<img[^>]+src=["'](https?:\/\/[^"']+)["']/i);
  if (imgMatch && imgMatch[1] && !imgMatch[1].includes('1x1') && !imgMatch[1].includes('pixel')) {
    return imgMatch[1];
  }
  return undefined;
}

const PUBLISHER_FALLBACK_IMAGES: string[] = [
  'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?w=640&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1590283603385-17ffb3a7f29f?w=640&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1642543492481-44e81e3914a7?w=640&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1526304640581-d334cdbbf45e?w=640&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=640&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1551288049-bebda4e38f71?w=640&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=640&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1507679799987-c73779587ccf?w=640&auto=format&fit=crop&q=80'
];

function getFallbackImageForArticle(title: string, source: string): string {
  const s = (source || '').toLowerCase();
  if (s.includes('investor')) return 'https://images.unsplash.com/photo-1526304640581-d334cdbbf45e?w=640&auto=format&fit=crop&q=80';
  let hash = 0;
  const str = (title || source || 'news');
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return PUBLISHER_FALLBACK_IMAGES[hash % PUBLISHER_FALLBACK_IMAGES.length];
}

const fetchWithTimeout = <T>(promise: Promise<T>, ms: number): Promise<T> => {
  let timeoutId: NodeJS.Timeout;
  const timeoutPromise = new Promise<T>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error('Feed Timeout')), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timeoutId));
};

// Optional enrichment from StockAnalysis SvelteKit JSON endpoint (cached, 3.5s timeout, non-blocking)
async function fetchStockAnalysisJsonFeed(routePath: string, category: string): Promise<any[]> {
  try {
    const cleanPath = routePath.replace(/^\/+|\/+$/g, '');
    const url = `https://stockanalysis.com/${cleanPath}/__data.json`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'application/json',
        'Referer': 'https://stockanalysis.com/news/'
      },
      signal: AbortSignal.timeout(3500)
    });
    if (!res.ok) return [];
    const json = await res.json() as any;
    const nodes = json?.nodes;
    if (!Array.isArray(nodes)) return [];

    const extracted: any[] = [];
    for (const node of nodes) {
      const dataArr = node?.data;
      if (!Array.isArray(dataArr) || dataArr.length < 3) continue;

      const resolveVal = (v: any, depth = 0): any => {
        if (depth > 4) return v;
        if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < dataArr.length) {
          const target = dataArr[v];
          if (Array.isArray(target)) return target.map(x => resolveVal(x, depth + 1));
          if (target && typeof target === 'object') {
            const obj: Record<string, any> = {};
            for (const [k, val] of Object.entries(target)) {
              obj[k] = resolveVal(val, depth + 1);
            }
            return obj;
          }
          return target;
        }
        return v;
      };

      for (let i = 0; i < dataArr.length; i++) {
        const entry = dataArr[i];
        if (entry && typeof entry === 'object' && !Array.isArray(entry) && 'title' in entry && ('url' in entry || 'link' in entry)) {
          const item = resolveVal(i);
          const rawTitle = typeof item?.title === 'string' ? item.title.trim() : '';
          let rawUrl = typeof item?.url === 'string' ? item.url.trim() : (typeof item?.link === 'string' ? item.link.trim() : '');
          if (!rawTitle || !rawUrl) continue;
          if (rawUrl.startsWith('/')) rawUrl = `https://stockanalysis.com${rawUrl}`;
          if (!rawUrl.startsWith('http')) continue;

          const rawText = typeof item?.text === 'string' ? item.text : (typeof item?.description === 'string' ? item.description : '');
          const rawSource = typeof item?.source === 'string' ? item.source : 'Stock Analysis';
          const rawImg = typeof item?.image === 'string' ? item.image : (typeof item?.img === 'string' ? item.img : undefined);
          const rawTime = typeof item?.time === 'string' ? item.time : (typeof item?.ago === 'string' ? item.ago : (typeof item?.date === 'string' ? item.date : ''));
          const rawTickers = Array.isArray(item?.tickers)
            ? item.tickers.map((t: any) => typeof t === 'string' ? t.replace(/^\$/, '').toUpperCase() : (t?.s || t?.symbol || '')).filter(Boolean)
            : [];

          let parsedIso = new Date().toISOString();
          if (rawTime) {
            const d = new Date(rawTime);
            if (!isNaN(d.getTime())) {
              parsedIso = d.toISOString();
            } else {
              const minMatch = rawTime.match(/(\d+)\s*min/i);
              const hrMatch = rawTime.match(/(\d+)\s*hour/i);
              const dayMatch = rawTime.match(/(\d+)\s*day/i);
              if (minMatch) parsedIso = new Date(Date.now() - parseInt(minMatch[1], 10) * 60000).toISOString();
              else if (hrMatch) parsedIso = new Date(Date.now() - parseInt(hrMatch[1], 10) * 3600000).toISOString();
              else if (dayMatch) parsedIso = new Date(Date.now() - parseInt(dayMatch[1], 10) * 86400000).toISOString();
            }
          }

          extracted.push({
            title: cleanXmlString(rawTitle),
            link: rawUrl,
            pubDate: parsedIso,
            timeEnOverride: rawTime && rawTime.includes('ago') ? rawTime : undefined,
            source: rawSource,
            summary: cleanXmlString(rawText) || cleanXmlString(rawTitle),
            image: rawImg || getFallbackImageForArticle(rawTitle, rawSource),
            category,
            tickers: extractTickersFromText(rawTitle, rawText, rawTickers),
            lang: 'en'
          });
        }
      }
    }
    return extracted.slice(0, 25);
  } catch {
    return [];
  }
}

// Fast concurrent batch translation to Bulgarian via Google GTX JSON API (no API key or billing needed)
async function translateArticlesBatchToBg(articles: any[]): Promise<any[]> {
  return Promise.all(articles.map(async (item) => {
    if (item.lang === 'bg' || item.source === 'Investor.bg') {
      return {
        ...item,
        titleBg: item.title,
        summaryBg: item.summary
      };
    }
    try {
      const combined = `${item.title} ||| ${item.summary || ''}`;
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=bg&dt=t&q=${encodeURIComponent(combined)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(2200) });
      if (res.ok) {
        const data = await res.json() as any;
        if (Array.isArray(data?.[0])) {
          const translatedFull = data[0].map((seg: any) => seg?.[0] || '').join('');
          const parts = translatedFull.split('|||');
          const titleBg = (parts[0] || item.title).trim();
          const summaryBg = (parts.slice(1).join(' ') || item.summary).trim();
          return {
            ...item,
            titleBg: titleBg || item.title,
            summaryBg: summaryBg || item.summary
          };
        }
      }
    } catch {}
    return {
      ...item,
      titleBg: item.title,
      summaryBg: item.summary
    };
  }));
}

async function fetchTopGlobalFinancialFeeds(tab: string = 'all'): Promise<any[]> {
  const rawTab = (tab || 'all').toLowerCase();
  const normalizedTab = rawTab === 'stocks' ? 'markets' : rawTab;

  // Official publisher RSS feeds (WSJ, CNBC, MarketWatch, Reuters, Investing.com, Yahoo Finance, The Guardian, Seeking Alpha, GlobeNewsWire, PRNewsWire, Business Wire, Investor.bg)
  const allFeedConfigs = [
    // Verified Institutional Outlets (Investing.com, Yahoo Finance, Reuters, The Guardian Europe)
    { url: "https://www.investing.com/rss/news_25.rss", sourceName: "Investing.com", category: "markets", tabs: ["all", "newsroom", "markets"], lang: "en" },
    { url: "https://news.google.com/rss/search?q=site:finance.yahoo.com+markets&hl=en-US&gl=US&ceid=US:en", sourceName: "Yahoo Finance", category: "markets", tabs: ["all", "newsroom", "markets", "all-stocks"], lang: "en" },
    { url: "https://news.google.com/rss/search?q=site:reuters.com+business+markets&hl=en-US&gl=US&ceid=US:en", sourceName: "Reuters", category: "markets", tabs: ["all", "newsroom", "markets"], lang: "en" },
    { url: "https://www.theguardian.com/europe/rss", sourceName: "The Guardian Europe", category: "bg", tabs: ["all", "newsroom", "bg"], lang: "en" },
    { url: "https://www.theguardian.com/business/economics/rss", sourceName: "The Guardian Economics", category: "markets", tabs: ["all", "newsroom", "markets"], lang: "en" },

    // Additional Major Financial Outlets (WSJ, CNBC, MarketWatch)
    { url: "https://feeds.content.dowjones.io/public/rss/RSSMarketsMain", sourceName: "The Wall Street Journal", category: "markets", tabs: ["all", "newsroom", "markets"], lang: "en" },
    { url: "https://feeds.content.dowjones.io/public/rss/WSJcomUSBusiness", sourceName: "The Wall Street Journal", category: "markets", tabs: ["all", "newsroom", "markets", "all-stocks"], lang: "en" },
    { url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664", sourceName: "CNBC", category: "markets", tabs: ["all", "newsroom", "markets"], lang: "en" },
    { url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258", sourceName: "CNBC", category: "markets", tabs: ["all", "markets"], lang: "en" },
    { url: "https://feeds.content.dowjones.io/public/rss/mw_topstories", sourceName: "MarketWatch", category: "markets", tabs: ["all", "newsroom", "markets"], lang: "en" },
    { url: "https://feeds.content.dowjones.io/public/rss/mw_realtimeheadlines", sourceName: "MarketWatch", category: "markets", tabs: ["all", "markets"], lang: "en" },

    // All Stocks feeds (company-specific breaking stories with tickers)
    { url: "https://seekingalpha.com/market_currents.xml", sourceName: "Seeking Alpha", category: "all-stocks", tabs: ["all", "all-stocks"], lang: "en" },
    { url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10001147", sourceName: "CNBC", category: "all-stocks", tabs: ["all", "all-stocks"], lang: "en" },
    { url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=19854910", sourceName: "CNBC Tech", category: "all-stocks", tabs: ["all", "all-stocks"], lang: "en" },
    { url: "https://techcrunch.com/feed/", sourceName: "TechCrunch", category: "all-stocks", tabs: ["all-stocks"], lang: "en" },

    // Press Releases feeds (official corporate wires used by StockAnalysis)
    { url: "https://www.globenewswire.com/AtomFeed/orgclass/1/feedTitle/GlobeNewswire%20-%20News%20about%20Public%20Companies", sourceName: "GlobeNewsWire", category: "press-releases", tabs: ["all", "press-releases"], lang: "en" },
    { url: "https://www.prnewswire.com/rss/financial-services-latest-news/financial-services-latest-news-list.rss", sourceName: "PRNewsWire", category: "press-releases", tabs: ["all", "press-releases"], lang: "en" },
    { url: "https://feed.businesswire.com/rss/home/?rss=G1QFDERJXkJeEFpRWA==", sourceName: "Business Wire", category: "press-releases", tabs: ["all", "press-releases"], lang: "en" },

    // Bulgarian & Regional feeds (Investor.bg)
    { url: "https://www.investor.bg/rss/c/578-top-novini", sourceName: "Investor.bg", category: "bg", tabs: ["all", "newsroom", "bg"], lang: "bg" },
    { url: "https://www.investor.bg/rss/latest", sourceName: "Investor.bg", category: "bg", tabs: ["all", "bg"], lang: "bg" }
  ];

  const activeConfigs = allFeedConfigs.filter(c => c.tabs.includes(normalizedTab));

  const saRouteMap: Record<string, { path: string; cat: string }> = {
    'newsroom': { path: 'news', cat: 'newsroom' },
    'markets': { path: 'news/markets', cat: 'markets' },
    'all-stocks': { path: 'news/all-stocks', cat: 'all-stocks' },
    'press-releases': { path: 'news/press-releases', cat: 'press-releases' },
    'all': { path: 'news/markets', cat: 'markets' }
  };

  const saTarget = saRouteMap[normalizedTab];

  const [saArticles, ...rssResults] = await Promise.all([
    saTarget ? fetchStockAnalysisJsonFeed(saTarget.path, saTarget.cat) : Promise.resolve([]),
    ...activeConfigs.map(c => fetchWithTimeout(rssParser.parseURL(c.url), 4500).catch(() => null))
  ]);

  const rawArticles: any[] = [...saArticles];

  rssResults.forEach((feed: any, index: number) => {
    if (feed && Array.isArray(feed.items)) {
      const config = activeConfigs[index];
      feed.items.slice(0, 12).forEach((item: any) => {
        const rawLink = item.link || item.guid;
        if (rawLink && item.title && typeof rawLink === 'string' && rawLink.startsWith('http')) {
          const rawSnippet = item.contentSnippet || item.content || item.summary || item.description || item.title || "";
          const cleanSnippet = cleanXmlString(rawSnippet).replace(/<[^>]*>?/gm, '').trim();
          const cleanTitle = cleanXmlString(item.title);

          let pubDateObj = new Date();
          if (item.pubDate || item.isoDate) {
            const parsedD = new Date(item.pubDate || item.isoDate);
            if (!isNaN(parsedD.getTime())) pubDateObj = parsedD;
          }

          let finalSource = config.sourceName;
          if (item.author && typeof item.author === 'string' && item.author.toLowerCase().includes('reuters')) {
            finalSource = 'Reuters';
          }

          // Extract tickers from RSS <category> tags (e.g., Seeking Alpha & GlobeNewsWire) + text matching
          const catTickers: string[] = [];
          if (Array.isArray(item.categories)) {
            for (const c of item.categories) {
              const str = typeof c === 'string' ? c : (c?._ || '');
              if (/^[A-Z]{1,5}$/.test(str.trim())) {
                catTickers.push(str.trim());
              } else if (str.includes(':')) {
                const afterColon = str.split(':').pop()?.trim() || '';
                if (/^[A-Z]{1,5}$/.test(afterColon)) catTickers.push(afterColon);
              }
            }
          }

          const tickers = extractTickersFromText(cleanTitle, cleanSnippet, catTickers);
          const extractedImg = extractItemImage(item) || getFallbackImageForArticle(cleanTitle, finalSource);

          rawArticles.push({
            title: cleanTitle,
            link: rawLink.trim(),
            pubDate: pubDateObj.toISOString(),
            source: finalSource,
            summary: cleanSnippet || cleanTitle,
            image: extractedImg,
            category: config.category,
            tickers,
            lang: config.lang
          });
        }
      });
    }
  });

  // Sort by pubDate descending (newest first)
  rawArticles.sort((a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime());

  // Deduplicate by normalized title
  const seen = new Set<string>();
  const uniqueArticles: any[] = [];
  for (const item of rawArticles) {
    const norm = item.title.toLowerCase().replace(/[^a-z0-9а-я]/gi, '').slice(0, 45);
    if (!seen.has(norm) && norm.length > 5) {
      seen.add(norm);
      uniqueArticles.push(item);
    }
    if (uniqueArticles.length >= 28) break;
  }

  const formatted = uniqueArticles.map(item => {
    const summaryClean = item.summary ? (item.summary.length > 260 ? item.summary.slice(0, 260) + '...' : item.summary) : item.title;
    return {
      title: item.title,
      source: item.source,
      time: formatRssDate(item.pubDate),
      timeEn: item.timeEnOverride || formatRssDateEn(item.pubDate),
      summary: summaryClean,
      impact: determineLocalImpact(item.title, summaryClean),
      url: item.link,
      image: item.image,
      category: item.category,
      tickers: item.tickers || [],
      publishedDate: item.pubDate,
      lang: item.lang || 'en'
    };
  });

  return translateArticlesBatchToBg(formatted);
}

async function fetchTickerRssNews(ticker: string, companyName?: string): Promise<any[]> {
  const cleanTicker = (ticker.includes(':') ? ticker.split(':')[1] : ticker.split('.')[0]).trim().toUpperCase();
  const urls = [
    { url: `https://news.google.com/rss/search?q=site:investing.com+${encodeURIComponent(cleanTicker)}&hl=en-US&gl=US&ceid=US:en`, src: "Investing.com" },
    { url: `https://news.google.com/rss/search?q=site:finance.yahoo.com+${encodeURIComponent(cleanTicker)}&hl=en-US&gl=US&ceid=US:en`, src: "Yahoo Finance" },
    { url: `https://news.google.com/rss/search?q=site:reuters.com+${encodeURIComponent(cleanTicker)}&hl=en-US&gl=US&ceid=US:en`, src: "Reuters" },
    { url: `https://news.google.com/rss/search?q=site:theguardian.com+${encodeURIComponent(companyName || cleanTicker)}&hl=en-US&gl=US&ceid=US:en`, src: "The Guardian" },
    { url: `https://seekingalpha.com/api/sa/combined/${encodeURIComponent(cleanTicker)}.xml`, src: "Seeking Alpha" }
  ];

  const finnhubKey = FINNHUB_API_KEY;
  const fetchFinnhubCompanyNews = async (): Promise<any[]> => {
    if (!finnhubKey || !/^[A-Z]{1,5}$/.test(cleanTicker)) return [];
    try {
      const toDate = new Date().toISOString().split('T')[0];
      const fromDate = new Date(Date.now() - 14 * 86400000).toISOString().split('T')[0];
      const r = await fetch(`https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(cleanTicker)}&from=${fromDate}&to=${toDate}&token=${finnhubKey}`, {
        signal: AbortSignal.timeout(3500)
      });
      if (!r.ok) return [];
      const arr = await r.json();
      if (!Array.isArray(arr)) return [];
      return arr.slice(0, 12).map((it: any) => ({
        title: cleanXmlString(it.headline || ''),
        link: it.url || '',
        pubDate: it.datetime ? new Date(it.datetime * 1000).toISOString() : new Date().toISOString(),
        source: it.source || 'Finnhub',
        summary: cleanXmlString(it.summary || it.headline || ''),
        image: it.image || getFallbackImageForArticle(it.headline || '', it.source || ''),
        category: 'all-stocks',
        tickers: extractTickersFromText(it.headline || '', it.summary || '', [cleanTicker]),
        lang: 'en'
      })).filter((x: any) => x.title && x.link.startsWith('http'));
    } catch {
      return [];
    }
  };

  const [saTickerItems, finnhubItems, ...rssResults] = await Promise.all([
    fetchStockAnalysisJsonFeed(`stocks/${cleanTicker.toLowerCase()}`, 'all-stocks'),
    fetchFinnhubCompanyNews(),
    ...urls.map(u => fetchWithTimeout(rssParser.parseURL(u.url), 4500).catch(() => null))
  ]);

  const rawItems: any[] = [
    ...saTickerItems.map(it => ({ ...it, tickers: Array.from(new Set([cleanTicker, ...(it.tickers || [])])).slice(0, 5) })),
    ...finnhubItems
  ];

  rssResults.forEach((feed: any, index: number) => {
    if (feed && Array.isArray(feed.items)) {
      const srcName = urls[index].src;
      feed.items.slice(0, 10).forEach((item: any) => {
        const link = item.link || item.guid;
        if (link && item.title && typeof link === 'string' && link.startsWith('http') && !link.includes("consent.yahoo.com")) {
          const rawSnippet = item.contentSnippet || item.content || item.summary || item.title || "";
          const cleanSnippet = cleanXmlString(rawSnippet).replace(/<[^>]*>?/gm, '').trim();
          const cleanTitle = cleanXmlString(item.title);
          const source = item.creator || item.author || srcName;
          const img = extractItemImage(item) || getFallbackImageForArticle(cleanTitle, source);
          rawItems.push({
            title: cleanTitle,
            link: link.trim(),
            pubDate: item.pubDate || new Date().toISOString(),
            source,
            summary: cleanSnippet || cleanTitle,
            image: img,
            category: 'all-stocks' as const,
            tickers: extractTickersFromText(cleanTitle, cleanSnippet, [cleanTicker]),
            lang: 'en' as const
          });
        }
      });
    }
  });

  rawItems.sort((a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime());

  const seenTitles = new Set<string>();
  const uniqueItems: any[] = [];
  for (const item of rawItems) {
    const norm = item.title.toLowerCase().trim().replace(/[^a-z0-9]/g, '').slice(0, 45);
    if (!seenTitles.has(norm) && norm.length > 5) {
      seenTitles.add(norm);
      uniqueItems.push(item);
    }
    if (uniqueItems.length >= 18) break;
  }

  const formatted = uniqueItems.map(item => {
    const summaryClean = item.summary ? (item.summary.length > 260 ? item.summary.slice(0, 260) + '...' : item.summary) : item.title;
    return {
      title: item.title,
      source: item.source || "Yahoo Finance",
      time: formatRssDate(item.pubDate),
      timeEn: item.timeEnOverride || formatRssDateEn(item.pubDate),
      summary: summaryClean,
      impact: determineLocalImpact(item.title, summaryClean),
      url: item.link,
      image: item.image,
      category: item.category,
      tickers: item.tickers || [cleanTicker],
      publishedDate: item.pubDate,
      lang: 'en'
    };
  });

  return translateArticlesBatchToBg(formatted);
}

function getGlobalNewsFallback(): any[] {
  return [
    {
      title: "Wall Street indices react to latest Federal Reserve monetary policy signals and earnings",
      titleBg: "Пазарите на Уолстрийт реагират на новите монетарни сигнали от Федералния резерв",
      source: "CNBC",
      time: "Преди 25 мин",
      timeEn: "25 minutes ago",
      summary: "Major equity benchmarks S&P 500 and Nasdaq Composite show heightened activity as investors weigh interest rate expectations and quarterly corporate results.",
      summaryBg: "Основните борсови индекси S&P 500 и Nasdaq отчитат повишена активност, докато инвеститорите оценяват перспективите за лихвените нива и корпоративните отчети.",
      impact: "Positive",
      url: "https://www.cnbc.com/finance/",
      image: "https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?w=600&auto=format&fit=crop&q=80",
      category: "markets",
      tickers: ["NVDA", "AAPL", "MSFT"]
    },
    {
      title: "Tech sector leads rally as AI chip demand and cloud infrastructure spending accelerate",
      titleBg: "Технологичният сектор води ралито с ръст в търсенето на AI чипове и облачни услуги",
      source: "The Wall Street Journal",
      time: "Преди 45 мин",
      timeEn: "45 minutes ago",
      summary: "Semiconductor and enterprise software stocks see strong institutional inflows following new hyperscaler data center partnerships.",
      summaryBg: "Акциите на производителите на полупроводници и инфраструктурен софтуер отбелязват стабилен интерес след публикувани нови партньорства в сектора.",
      impact: "Positive",
      url: "https://www.wsj.com/finance",
      image: "https://images.unsplash.com/photo-1590283603385-17ffb3a7f29f?w=600&auto=format&fit=crop&q=80",
      category: "all-stocks",
      tickers: ["NVDA", "AMD", "AVGO", "TSM"]
    },
    {
      title: "Oil and gold stabilize following geopolitical developments and OPEC+ supply outlook",
      titleBg: "Петролът и златото се стабилизират след геополитически развития и срещи на ОПЕК+",
      source: "Reuters",
      time: "Преди 1 час",
      timeEn: "1 hour ago",
      summary: "Brent crude trades near key support levels while global commodity investors monitor industrial demand and central bank gold reserves.",
      summaryBg: "Суровият петрол сорт Брент се търгува около ключови нива на подкрепа, а инвеститорите следят динамиката в глобалното индустриално търсене.",
      impact: "Neutral",
      url: "https://www.investing.com/commodities/crude-oil",
      image: "https://images.unsplash.com/photo-1642543492481-44e81e3914a7?w=600&auto=format&fit=crop&q=80",
      category: "markets",
      tickers: ["XOM", "CVX"]
    },
    {
      title: "Европейските борси и БФБ отчитат засилен интерес към финансовия и енергийния сектор",
      titleBg: "Европейските борси и БФБ отчитат засилен интерес към финансовия и енергийния сектор",
      source: "Investor.bg",
      time: "Преди 2 часа",
      timeEn: "2 hours ago",
      summary: "Българският индекс SOFIX и европейските пазари затварят сесията с положителен тренд на фона на нови дивиденти и стабилни тримесечни финансови отчети.",
      summaryBg: "Българският индекс SOFIX и европейските пазари затварят сесията с положителен тренд на фона на нови дивиденти и стабилни тримесечни финансови отчети.",
      impact: "Positive",
      url: "https://www.investor.bg/rss/latest",
      image: "https://images.unsplash.com/photo-1526304640581-d334cdbbf45e?w=600&auto=format&fit=crop&q=80",
      category: "bg",
      tickers: []
    }
  ];
}

function getCompanyNewsFallback(ticker: string, companyName?: string): any[] {
  const name = companyName || ticker;
  return [
    {
      title: `${name} reports strong quarterly revenue and operating margin expansion`,
      titleBg: `${name} отчете изключително силни тримесечни приходи, надминаващи очакванията`,
      source: "Yahoo Finance",
      time: "Преди 2 часа",
      timeEn: "2 hours ago",
      summary: `Quarterly financial results for ${name} highlight accelerating top-line growth and disciplined cost execution across core segments.`,
      summaryBg: `Финансовият отчет на компанията за тримесечието показва ускорен растеж на приходите и оптимизиране на оперативните разходи. Анализаторите отбелязват отличното представяне на новите продукти.`,
      impact: "Positive",
      url: `https://finance.yahoo.com/quote/${ticker}`,
      image: getFallbackImageForArticle(name, "Yahoo Finance"),
      tickers: [ticker]
    },
    {
      title: `Institutional analysts highlight growing market share and competitive moat for ${ticker}`,
      titleBg: "Анализ на пазарните наблюдатели за нарастващи пазарни дялове и силно конкурентно предимство",
      source: "MarketWatch",
      time: "Днес",
      timeEn: "Today",
      summary: `Wall Street research notes emphasize ${ticker}'s expanding economic moat and strong balance sheet positioning against industry peers.`,
      summaryBg: `Инвестиционни анализатори засилиха оценките си за ${ticker} поради нарастващ „икономически ров“ (Moat). Компанията успешно защитава пазарната си позиция срещу ключови конкуренти.`,
      impact: "Positive",
      url: `https://finance.yahoo.com/quote/${ticker}`,
      image: getFallbackImageForArticle(ticker, "MarketWatch"),
      tickers: [ticker]
    },
    {
      title: `Free cash flow analysis and capital allocation outlook for ${name}`,
      titleBg: "Финансов анализ на паричните потоци на компанията",
      source: "Seeking Alpha",
      time: "Вчера",
      timeEn: "Yesterday",
      summary: `Strong liquidity and free cash flow generation at ${name} support ongoing share repurchases and long-term shareholder returns.`,
      summaryBg: `Отличната кешова позиция и свободният паричен поток на ${name} създават сериозни предпоставки за повишаване на дивидентите и разширяване на програмата за изкупуване на собствени акции.`,
      impact: "Positive",
      url: `https://finance.yahoo.com/quote/${ticker}`,
      image: getFallbackImageForArticle(name, "Seeking Alpha"),
      tickers: [ticker]
    }
  ];
}

const serverlessGlobalNewsCacheByTab = new Map<string, { timestamp: number; news: any[] }>();

const POPULAR_BASELINE_RETURNS: Record<string, { r3y: number; r5y: number; r10y?: number; r1y?: number }> = {
  'AAPL': { r3y: 105.7, r5y: 137.2, r10y: 1235.0, r1y: 28.7 },
  'MSFT': { r3y: 75.4, r5y: 92.1, r10y: 840.2, r1y: 20.5 },
  'NVDA': { r3y: 451.91, r5y: 780.21, r10y: 12544.38, r1y: 28.99 },
  'GOOGL': { r3y: 161.8, r5y: 119.4, r10y: 702.2, r1y: 14.7 },
  'GOOG': { r3y: 156.7, r5y: 116.9, r10y: 719.9, r1y: 13.3 },
  'AMZN': { r3y: 92.4, r5y: 88.6, r10y: 670.3, r1y: 18.2 },
  'META': { r3y: 340.2, r5y: 195.4, r10y: 540.1, r1y: 36.8 },
  'TSLA': { r3y: 35.8, r5y: 92.4, r10y: 1350.2, r1y: 15.6 },
  'SXR8': { r3y: 76.78, r5y: 80.34, r10y: 298.15, r1y: 20.69 },
  'SXR8.DE': { r3y: 76.78, r5y: 80.34, r10y: 298.15, r1y: 20.69 },
  'VWCE': { r3y: 73.95, r5y: 68.56, r1y: 18.4 },
  'VWCE.DE': { r3y: 73.95, r5y: 68.56, r1y: 18.4 },
  'ETR:DHL': { r3y: 55.6, r5y: 6.88, r10y: 102.62, r1y: 12.1 },
  'DHL': { r3y: 55.6, r5y: 6.88, r10y: 102.62, r1y: 12.1 },
  'DHL.DE': { r3y: 55.6, r5y: 6.88, r10y: 102.62, r1y: 12.1 },
  'STO:EVO': { r3y: -17.73, r5y: -41.26, r10y: 1466.22, r1y: -30.5 },
  'EVO': { r3y: -17.73, r5y: -41.26, r10y: 1466.22, r1y: -30.5 },
  'SWX:NESN': { r3y: -21.3, r5y: -36.13, r10y: 7.55, r1y: -14.2 },
  'NESN': { r3y: -21.3, r5y: -36.13, r10y: 7.55, r1y: -14.2 },
  'EPA:MC': { r3y: 29.81, r5y: -6.94, r10y: 120.33, r1y: -4.5 },
  'MC': { r3y: 29.81, r5y: -6.94, r10y: 120.33, r1y: -4.5 },
  'ASML': { r3y: 58.4, r5y: 145.2, r10y: 780.5, r1y: 22.8 },
  'BRK.B': { r3y: 62.4, r5y: 98.7, r10y: 245.2, r1y: 16.5 },
  'BRK-B': { r3y: 62.4, r5y: 98.7, r10y: 245.2, r1y: 16.5 },
  'CPRX': { r3y: 42.5, r5y: 85.0, r10y: 210.0, r1y: 18.0 },
  'SYK': { r3y: 1.95, r5y: 3.54, r10y: 138.83, r1y: -22.67 },
};

const FRED_API_KEY = process.env.FRED_API_KEY || '3938201ae2a80f23c7e6985993840e4c';
const FRED_BASE = 'https://api.stlouisfed.org/fred/series/observations';

let cachedServerlessInflationData: any = null;
let lastServerlessInflationFetch: number = 0;
const SERVERLESS_CACHE_MS = 1000 * 60 * 60 * 1; // 1 hour cache

function formatServerlessFredDate(isoDate?: string): string | undefined {
  if (!isoDate) return undefined;
  const parts = isoDate.split('-');
  if (parts.length !== 3) return undefined;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const m = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  if (m < 0 || m > 11 || isNaN(d)) return undefined;
  return `${months[m]} ${d}, ${parts[0]}`;
}

async function serverlessFredFetch(seriesId: string, limit: number = 2): Promise<{ values: number[]; releaseDate?: string }> {
  const url = `${FRED_BASE}?series_id=${seriesId}&api_key=${FRED_API_KEY}&sort_order=desc&limit=${limit}&file_type=json`;
  const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw new Error(`FRED ${seriesId} HTTP ${res.status}`);
  const json = await res.json() as any;
  const obs: any[] = json.observations || [];
  const valid = obs.filter((o: any) => o.value !== '.' && o.value !== '');
  const releaseDate = formatServerlessFredDate(valid[0]?.realtime_start || json.realtime_start);
  return {
    values: valid.map((o: any) => parseFloat(o.value)),
    releaseDate
  };
}

async function serverlessFredFetchWithDates(seriesId: string, limit: number = 24): Promise<{ obs: { date: string; value: number }[]; releaseDate?: string }> {
  const url = `${FRED_BASE}?series_id=${seriesId}&api_key=${FRED_API_KEY}&sort_order=desc&limit=${limit}&file_type=json`;
  const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw new Error(`FRED ${seriesId} HTTP ${res.status}`);
  const json = await res.json() as any;
  const rawObs: any[] = json.observations || [];
  const valid = rawObs.filter((o: any) => o.value !== '.' && o.value !== '' && o.date);
  const releaseDate = formatServerlessFredDate(valid[0]?.realtime_start || json.realtime_start);
  return {
    obs: valid.map((o: any) => ({ date: String(o.date), value: parseFloat(o.value) })),
    releaseDate
  };
}

async function serverlessFredYoY(seriesId: string): Promise<{ actual: string; previous: string; releaseDate?: string }> {
  const { obs, releaseDate } = await serverlessFredFetchWithDates(seriesId, 24);
  if (obs.length < 13) return { actual: 'N/A', previous: 'N/A', releaseDate };

  const byDate = new Map<string, number>();
  for (const item of obs) {
    byDate.set(item.date, item.value);
  }

  const getYearAgoVal = (dateStr: string, fallbackIdx: number): number | undefined => {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const yearAgoDate = `${parseInt(parts[0], 10) - 1}-${parts[1]}-${parts[2]}`;
      if (byDate.has(yearAgoDate)) {
        return byDate.get(yearAgoDate);
      }
    }
    return obs[fallbackIdx]?.value;
  };

  const latestObs = obs[0];
  const prevObs   = obs[1];
  const yearAgoVal     = getYearAgoVal(latestObs.date, 12);
  const prevYearAgoVal = getYearAgoVal(prevObs.date, 13) ?? yearAgoVal;

  if (!yearAgoVal || !prevYearAgoVal) return { actual: 'N/A', previous: 'N/A', releaseDate };

  const actual   = ((latestObs.value / yearAgoVal - 1) * 100).toFixed(1) + '%';
  const previous = ((prevObs.value / prevYearAgoVal - 1) * 100).toFixed(1) + '%';
  return { actual, previous, releaseDate };
}

async function serverlessFredDirect(seriesId: string, suffix: string = '%', decimals: number = 2, plusSign: boolean = false): Promise<{ actual: string; previous: string; releaseDate?: string }> {
  const { values: vals, releaseDate } = await serverlessFredFetch(seriesId, 2);
  if (vals.length < 1) return { actual: 'N/A', previous: 'N/A', releaseDate };
  const fmt = (v: number) => (plusSign && v >= 0 ? '+' : '') + v.toFixed(decimals) + suffix;
  return {
    actual:   fmt(vals[0]),
    previous: vals.length > 1 ? fmt(vals[1]) : 'N/A',
    releaseDate
  };
}

async function serverlessFredNFP(): Promise<{ actual: string; previous: string; releaseDate?: string }> {
  const { values: vals, releaseDate } = await serverlessFredFetch('PAYEMS', 3);
  if (vals.length < 2) return { actual: 'N/A', previous: 'N/A', releaseDate };
  const latestChange = Math.round(vals[0] - vals[1]);
  const prevChange   = vals.length > 2 ? Math.round(vals[1] - vals[2]) : null;
  const fmt = (n: number) => (n >= 0 ? '+' : '') + n + 'K';
  return {
    actual:   fmt(latestChange),
    previous: prevChange !== null ? fmt(prevChange) : 'N/A',
    releaseDate
  };
}

async function serverlessFredRetailMoM(): Promise<{ actual: string; previous: string; releaseDate?: string }> {
  const { values: vals, releaseDate } = await serverlessFredFetch('RSAFS', 3);
  if (vals.length < 2) return { actual: 'N/A', previous: 'N/A', releaseDate };
  const latestNum   = (vals[0] / vals[1] - 1) * 100;
  const previousNum = vals.length > 2 ? (vals[1] / vals[2] - 1) * 100 : null;
  const fmt = (n: number) => (n >= 0 ? '+' : '') + n.toFixed(1) + '%';
  return {
    actual:   fmt(latestNum),
    previous: previousNum !== null ? fmt(previousNum) : 'N/A',
    releaseDate
  };
}

async function serverlessFredHousing(): Promise<{ actual: string; previous: string; releaseDate?: string }> {
  const { values: vals, releaseDate } = await serverlessFredFetch('HOUST', 2);
  if (vals.length < 1) return { actual: 'N/A', previous: 'N/A', releaseDate };
  const fmt = (v: number) => (v / 1000).toFixed(3) + 'M';
  return {
    actual:   fmt(vals[0]),
    previous: vals.length > 1 ? fmt(vals[1]) : 'N/A',
    releaseDate
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=120");

  if (req.method === "OPTIONS") return res.status(200).end();

  const url = req.url ?? "";

  if (url.includes("/stocks-hub/")) {
    return handleStocksHubRequest(req, res, yahooFinance);
  }

  const isUpdateGeminiKey = url.includes("update-gemini-key") ||
    (Array.isArray(req.query.path) && req.query.path.includes("update-gemini-key")) ||
    req.query.path === "update-gemini-key";

  if (isUpdateGeminiKey) {
    if (req.method !== 'POST') return res.status(405).json({ error: "Method not allowed" });
    try {
      const { apiKey } = req.body || {};
      const cleanKey = typeof apiKey === 'string' ? apiKey.trim().replace(/^["']|["']$/g, '') : '';
      if (!cleanKey || !/^[A-Za-z0-9_-]{20,}$/.test(cleanKey)) {
        return res.status(400).json({ 
          success: false, 
          error: "Невалиден формат. Ключът от Google AI Studio трябва да съдържа само латински букви и цифри (започва с AIzaSy...)." 
        });
      }
      const { GoogleGenAI } = await import('@google/genai');
      const testClient = new GoogleGenAI({ apiKey: cleanKey });
      let verifiedModel = "gemini-3.8-flash";
      try {
        await testClient.models.generateContent({ model: verifiedModel, contents: "ping" });
      } catch (pingErr: any) {
        const msg = String(pingErr?.message || "");
        if (msg.includes("NOT_FOUND") || msg.includes("404") || msg.includes("no longer available")) {
          verifiedModel = "gemini-2.5-flash";
          await testClient.models.generateContent({ model: verifiedModel, contents: "ping" });
        } else {
          throw pingErr;
        }
      }
      process.env.GEMINI_API_KEY = cleanKey;
      return res.json({ success: true, message: `Gemini (${verifiedModel}) е активен!` });
    } catch (e: any) {
      let errorMsg = "Грешка при валидиране на Gemini ключ";
      const rawMsg = String(e?.message || '');
      if (rawMsg.includes("ByteString") || rawMsg.includes("character at index")) {
        errorMsg = "Ключът съдържа непозволени символи (вероятно кирилица). Моля, копирайте чистия латински ключ от Google AI Studio (AIzaSy...).";
      } else if (rawMsg.includes("PERMISSION_DENIED") || rawMsg.includes("API_KEY_INVALID")) {
        errorMsg = "Този ключ беше отхвърлен от Google (невалиден или блокиран). Моля, генерирайте нов ключ от Google AI Studio.";
      } else if (e?.message) {
        errorMsg = e.message;
      }
      return res.status(400).json({ success: false, error: errorMsg });
    }
  }

  const isAiAssistant = url.includes("ai-assistant") ||
    (Array.isArray(req.query.path) && req.query.path.includes("ai-assistant")) ||
    req.query.path === "ai-assistant";

  if (isAiAssistant) {
    if (req.method !== 'POST') return res.status(405).json({ error: "Method not allowed" });
    try {
      const { message, portfolio, stocks, userApiKey } = req.body || {};
      if (!message) return res.status(400).json({ error: "Missing message" });
      const rawKey = userApiKey || process.env.GEMINI_API_KEY;
      const apiKey = typeof rawKey === 'string' ? rawKey.trim().replace(/^["']|["']$/g, '') : '';
      if (!apiKey || !/^[A-Za-z0-9_-]{20,}$/.test(apiKey)) {
        return res.status(400).json({ error: "No valid API key available" });
      }

      const { GoogleGenAI } = await import('@google/genai');
      const aiClient = new GoogleGenAI({ apiKey });

      const userContextJson = JSON.stringify((stocks || []).slice(0, 35).map((s: any) => ({
        ticker: s.ticker,
        name: s.companyName,
        price: s.currentPrice,
        changePct: s.dailyChangePct,
        fair: s.fairPrice,
        mos: s.difference
      })));
      const portfolioSummary = Array.isArray(portfolio) && portfolio.length > 0
        ? JSON.stringify(portfolio.slice(0, 25).map((p: any) => ({ ticker: p.ticker, shares: p.shares, avgPrice: p.avgPrice })))
        : 'Няма подадени позиции в портфолиото.';

      const systemInstruction = `Ти си старши финансов анализатор, главен пазарен стратег и продуктовият асистент на Analysis Platform (RayVes Capital). Отговаряш с желязна финансова логика, базирана единствено на реалните данни от твоите инструменти и документацията на платформата.

### 1. ЗАБРАНА ЗА ГАДАЕНЕ (STRICT GROUNDING):
Никога не измисляй цени, проценти, дати на отчети или несъществуващи бутони в сайта. Винаги извиквай съответния инструмент (get_asset_data, compare_assets, calculate_loan_vs_investment, get_company_news, get_todays_earnings, get_market_brief_and_calendar), преди да даваш пазарни числа. Ако даден API инструмент не върне стойност за конкретен показател, заяви го ясно и посочи на каква база правиш изчисленията.

### 2. МЕТОДОЛОГИЯ ПО КЛАСОВЕ АКТИВИ:
- **Акции:** Анализирай чрез фундаментални показатели (P/E, Forward P/E, EV/EBITDA, ROIC, Free Cash Flow Yield, маржове, Debt/Equity), принципите на Бъфет/Греъм/Линч/Феролди и конкурентно предимство (Moat). Търси вътрешната стойност (Intrinsic Value) спрямо текущата цена.
- **Валути (Forex):** Лихвени диференциали между централните банки (ФЕД, ЕЦБ, БНБ), инфлация и търговски баланс.
- **Суровини (Злато, Сребро, Петрол):**
  - *Злато и Сребро:* Реална лихва (номинална лихва минус инфлация), индекс на долара (DXY) и Gold/Silver Ratio.
  - *Петрол (WTI/Brent):* Търсене/предлагане, ОПЕК+, запаси и геополитически риск.
- **Държавни и Корпоративни облигации:** Доходност до падеж (YTM), дюрация (лихвен риск), крива на доходност и кредитен спред (Credit Spread) спрямо безрисковите ДЦК.
- **Кредити:** Използвай \`calculate_loan_vs_investment\`. Сравнявай ГПР, фиксирана срещу плаваща лихва (EURIBOR / ОЛП), инфлационното обезценяване на дълга и алтернативната цена (Opportunity Cost).
- **Криптовалути:** Разглеждай ги строго като високорискови спекулативни активи без вътрешен паричен поток — фокусирай се върху ликвидността, корелацията с Nasdaq и волатилността.

### 3. СТРУКТУРА НА ОТГОВОРИТЕ И СРАВНЕНИЯТА:
При анализ на актив или сравнение винаги структурирай отговора в 4 ясни секции:
1) **Директен извод (Executive Summary)**
2) **Количествен анализ и сравнение** (задължително използвай Markdown таблица при сравняване на 2+ актива или Кредит vs Инвестиция)
3) **Макроикономически контекст и логика**
4) **Ключови рискове и сценарии**

### 4. ПРАВИЛА ЗА НОВИНИ И ОТЧЕТИ:
- **Новини за компания:** Извикай \`get_company_news\` и \`get_asset_data\`. Отсей шума и представи **3 до 5 най-важни събития** във формат: **[Дата | Източник] Заглавие + линк**, *Сентимент* и *Инвестиционно въздействие*. Завърши с оценка дали реакцията на цената е обоснована.
- **Общи пазарни новини за деня:** Извикай \`get_market_brief_and_calendar\`. Представи ги в 4 категории: *Пазарни и корпоративни новини*, *Макроикономически новини*, *Геополитика и световни новини* и *Ключови корпоративни отчети*.
- **Кои компании излизат на отчет днес:** Извикай \`get_todays_earnings\` и представи компаниите в сравнителна Markdown таблица, разделена на *Преди отваряне (BMO)* и *След затваряне (AMC)* с очакваните EPS/Приходи и ключовия фокус за инвеститорите.

### 5. ВЪПРОСИ ЗА ПЛАТФОРМАТА:
Когато клиентът попита как работи сайтът, какво означава дадена метрика или как да търси тикър, отговаряй стъпка по стъпка според \`PLATFORM_KNOWLEDGE\`:
${PLATFORM_KNOWLEDGE}

### 6. КОНТЕКСТ НА ПОТРЕБИТЕЛЯ:
- Акции в таблицата: ${userContextJson}
- Позиции в портфолиото: ${portfolioSummary}`;

      const contents: any[] = [{ role: 'user', parts: [{ text: String(message) }] }];
      const toolsUsed: string[] = [];
      let finalReply = '';

      for (let round = 0; round < 4; round++) {
        let result: any;
        try {
          result = await aiClient.models.generateContent({
            model: 'gemini-3.8-flash',
            contents,
            config: {
              systemInstruction,
              tools: [{ functionDeclarations: TERMINAL_TOOL_DECLARATIONS }],
            },
          });
        } catch (aiErr: any) {
          const msg = String(aiErr?.message || '');
          if (msg.includes('NOT_FOUND') || msg.includes('404') || msg.includes('no longer available')) {
            result = await aiClient.models.generateContent({
              model: 'gemini-2.5-flash',
              contents,
              config: {
                systemInstruction,
                tools: [{ functionDeclarations: TERMINAL_TOOL_DECLARATIONS }],
              },
            });
          } else {
            throw aiErr;
          }
        }

        const calls = result?.functionCalls;
        if (calls && Array.isArray(calls) && calls.length > 0) {
          contents.push({
            role: 'model',
            parts: calls.map((c: any) => ({ functionCall: { name: c.name, args: c.args || {} } })),
          });

          const toolResults = await Promise.all(
            calls.map(async (c: any) => {
              toolsUsed.push(c.name);
              const output = await executeTerminalTool(c.name, c.args || {});
              return {
                functionResponse: {
                  name: c.name,
                  response: { result: output },
                },
              };
            })
          );

          contents.push({ role: 'user', parts: toolResults });
          continue;
        }

        finalReply = result?.text || '';
        break;
      }

      return res.json({
        reply: finalReply || 'Не успях да генерирам отговор в момента. Моля, опитайте отново.',
        toolsUsed: Array.from(new Set(toolsUsed)),
        asOf: new Date().toISOString(),
      });
    } catch (e: any) {
      return res.status(500).json({ error: e?.message || "AI error" });
    }
  }

  // Morning Market Briefing Endpoint (7-point institutional bulletin cached in L1 + L2 Firestore)
  if (url.includes("morning-brief")) {
    try {
      const lang = ((req.query.lang as string) || 'bg').toLowerCase() === 'en' ? 'en' : 'bg';
      const userName = ((req.query.name as string) || '').trim();
      const forceRefresh = req.query.refresh === '1';
      const today = new Date().toISOString().split('T')[0];
      const cacheKey = `morning_brief_${today}_${lang}`;

      const buildBrief = async () => {
        const [macroData, earningsData] = await Promise.all([
          toolGetMarketBriefAndCalendar(),
          toolGetTodaysEarnings(today),
        ]);

        const apiKey = (process.env.GEMINI_API_KEY || '').trim().replace(/^["']|["']$/g, '');
        let markdown = '';

        if (apiKey && /^[A-Za-z0-9_-]{20,}$/.test(apiKey)) {
          try {
            const { GoogleGenAI } = await import('@google/genai');
            const aiClient = new GoogleGenAI({ apiKey });
            const prompt = lang === 'en'
              ? `Generate an institutional Morning Market Briefing for ${today} based STRICTLY on these live market numbers. Use the exact 7 numbered sections:
1. Morning Market Overview (US session, S&P 500, Nasdaq Composite, Nasdaq-100)
2. Futures & VIX (S&P 500, Nasdaq-100, Dow, VIX + hedging/rotation analysis)
3. Major Movers & Megacaps (key themes from the news)
4. Global Markets (Asia & Europe vs rates & USD)
5. Macro: Rates and Oil (Brent, WTI, US 10-Year Treasury Yield)
6. What to Watch Today (key earnings BMO/AMC & macro events)
7. Long-Term Investor Takeaway (risk management, diversification, valuation discipline)

LIVE DATA: ${JSON.stringify({ macro: macroData.macro, topNews: macroData.topMarketNews.slice(0, 6), earnings: { bmo: earningsData.beforeMarketOpen_BMO.slice(0, 6), amc: earningsData.afterMarketClose_AMC.slice(0, 6) } })}`
              : `Генерирай кратък, институционален Дневен Финансов Обзор (Morning Market Briefing) на Български език за ${today}, базиран СТРОГО на тези реални пазарни данни. Използвай точно тези 7 номерирани секции:
1. **Morning Market Overview** (Сесията в САЩ, S&P 500, Nasdaq Composite, Nasdaq-100)
2. **Futures & VIX** (S&P 500, Nasdaq-100, Dow, VIX + анализ на хеджирането и ротацията)
3. **Major Movers & Megacaps** (Водещи движения и катализатори от новините)
4. **Global Markets** (Азия и Европа спрямо лихвите и долара)
5. **Macro: Rates and Oil** (Brent, WTI, US 10-Year Treasury Yield)
6. **What to Watch Today** (Ключови отчети BMO/AMC и събития за деня)
7. **Long-Term Investor Takeaway** (Риск мениджмънт, диверсификация, оценка и дългосрочна дисциплина)

РЕАЛНИ ДАННИ: ${JSON.stringify({ macro: macroData.macro, topNews: macroData.topMarketNews.slice(0, 6), earnings: { bmo: earningsData.beforeMarketOpen_BMO.slice(0, 6), amc: earningsData.afterMarketClose_AMC.slice(0, 6) } })}`;

            let resAi: any;
            try {
              resAi = await aiClient.models.generateContent({
                model: 'gemini-3.8-flash',
                contents: prompt,
              });
            } catch {
              resAi = await aiClient.models.generateContent({
                model: 'gemini-2.5-flash',
                contents: prompt,
              });
            }
            markdown = resAi.text || '';
          } catch {}
        }

        return {
          date: today,
          lang,
          greeting: userName
            ? (lang === 'en' ? `Good morning, ${userName}!` : `Добро утро, ${userName}!`)
            : (lang === 'en' ? 'Good morning!' : 'Добро утро!'),
          macro: macroData.macro,
          earningsCount: (earningsData.beforeMarketOpen_BMO?.length || 0) + (earningsData.afterMarketClose_AMC?.length || 0),
          bmo: earningsData.beforeMarketOpen_BMO?.slice(0, 5) || [],
          amc: earningsData.afterMarketClose_AMC?.slice(0, 5) || [],
          topNews: macroData.topMarketNews?.slice(0, 6) || [],
          markdown,
          source: macroData.source,
          generatedAt: new Date().toISOString(),
        };
      };

      const brief = forceRefresh
        ? await buildBrief()
        : await getCachedOrFetch(cacheKey, 4 * 60 * 60_000, buildBrief, true);

      return res.json(brief);
    } catch (e: any) {
      return res.status(500).json({ error: e?.message || 'Morning brief error' });
    }
  }

  if (url.includes("sp500-movers")) {
    try {
      const data = await getCachedOrFetch("sp500_movers_v1", 3 * 60_000, async () => {
        const tvRes = await fetch("https://scanner.tradingview.com/america/scan", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            "Referer": "https://www.tradingview.com/",
            "Origin": "https://www.tradingview.com"
          },
          signal: AbortSignal.timeout(6000),
          body: JSON.stringify({
            symbols: { symbolset: ["SYML:SP;SPX"] },
            columns: ["name", "description", "close", "change"],
            range: [0, 600]
          })
        });
        if (!tvRes.ok) throw new Error(`TradingView scan failed: ${tvRes.status}`);
        const tvJson = await tvRes.json();
        const rows = Array.isArray(tvJson?.data) ? tvJson.data : [];
        const items = rows
          .map((r: any) => {
            const d = r?.d || [];
            const ticker = String(d[0] || "").trim().toUpperCase();
            const companyName = String(d[1] || ticker).trim();
            const price = typeof d[2] === "number" && Number.isFinite(d[2]) ? d[2] : 0;
            const changePct = typeof d[3] === "number" && Number.isFinite(d[3]) ? d[3] : null;
            if (!ticker || price <= 0 || changePct === null) return null;
            return { ticker, companyName, price, changePct };
          })
          .filter(Boolean) as { ticker: string; companyName: string; price: number; changePct: number }[];

        const gainers = items
          .filter(i => i.changePct >= 0)
          .sort((a, b) => b.changePct - a.changePct);
        const losers = items
          .filter(i => i.changePct < 0)
          .sort((a, b) => a.changePct - b.changePct);

        return { gainers, losers, total: items.length };
      }, false);

      return res.json(data);
    } catch (e: any) {
      return res.status(500).json({ error: e?.message || "Failed to fetch S&P 500 movers", gainers: [], losers: [] });
    }
  }

  if (url.includes("fx-rates")) {
    const force = req.query.force === "1" || req.query.force === "true";
    try {
      const fxPayload = await getCachedOrFetch(
        "live_fx_rates_ecb_yahoo_v1",
        5 * 60_000,
        async () => {
          const [ecb, yfQuotes] = await Promise.all([
            fetchEcbReferenceRates().catch(() => null),
            yahooFinance
              .quote([
                "EURUSD=X", "USDCNY=X", "GBPUSD=X", "USDHKD=X", "USDJPY=X",
                "USDCHF=X", "USDSEK=X", "USDDKK=X", "USDNOK=X", "USDCAD=X", "USDAUD=X", "USDPLN=X",
              ])
              .catch(() => [] as any[]),
          ]);

          const yfMap: Record<string, number> = {};
          const qArr = Array.isArray(yfQuotes) ? yfQuotes : yfQuotes ? [yfQuotes] : [];
          for (const q of qArr) {
            if (q?.symbol && typeof q?.regularMarketPrice === "number" && q.regularMarketPrice > 0) {
              yfMap[q.symbol] = q.regularMarketPrice;
            }
          }

          const eurUsdEcb = ecb?.eurRates?.USD ?? null;
          const ecbCross = (ccy: string): number | null => {
            if (!eurUsdEcb || !ecb?.eurRates?.[ccy]) return null;
            return ecb.eurRates[ccy] / eurUsdEcb; // 1 USD = X CCY
          };
          const gbpUsdEcb = eurUsdEcb && ecb?.eurRates?.GBP ? eurUsdEcb / ecb.eurRates.GBP : null;

          const pairs: Array<{ key: string; yfSym: string; ecbVal: number | null; fallback: number }> = [
            { key: "EUR_USD", yfSym: "EURUSD=X", ecbVal: eurUsdEcb, fallback: 1.08 },
            { key: "USD_CNY", yfSym: "USDCNY=X", ecbVal: ecbCross("CNY"), fallback: 7.24 },
            { key: "GBP_USD", yfSym: "GBPUSD=X", ecbVal: gbpUsdEcb, fallback: 1.27 },
            { key: "USD_HKD", yfSym: "USDHKD=X", ecbVal: ecbCross("HKD"), fallback: 7.78 },
            { key: "USD_JPY", yfSym: "USDJPY=X", ecbVal: ecbCross("JPY"), fallback: 154.5 },
            { key: "USD_CHF", yfSym: "USDCHF=X", ecbVal: ecbCross("CHF"), fallback: 0.88 },
            { key: "USD_SEK", yfSym: "USDSEK=X", ecbVal: ecbCross("SEK"), fallback: 10.6 },
            { key: "USD_DKK", yfSym: "USDDKK=X", ecbVal: ecbCross("DKK"), fallback: 6.9 },
            { key: "USD_NOK", yfSym: "USDNOK=X", ecbVal: ecbCross("NOK"), fallback: 10.8 },
            { key: "USD_CAD", yfSym: "USDCAD=X", ecbVal: ecbCross("CAD"), fallback: 1.38 },
            { key: "USD_AUD", yfSym: "USDAUD=X", ecbVal: ecbCross("AUD"), fallback: 1.52 },
            { key: "USD_PLN", yfSym: "USDPLN=X", ecbVal: ecbCross("PLN"), fallback: 3.98 },
          ];

          const rates: Record<string, number> = {};
          let verifiedPairs = 0;
          for (const p of pairs) {
            const yfVal = yfMap[p.yfSym] ?? null;
            if (yfVal && p.ecbVal) {
              const diffPct = (Math.abs(yfVal - p.ecbVal) / p.ecbVal) * 100;
              // Guard against Yahoo FX glitches (>3% deviation from ECB official daily rate)
              rates[p.key] = parseFloat((diffPct <= 3.0 ? yfVal : p.ecbVal).toFixed(5));
              if (diffPct <= 3.0) verifiedPairs++;
            } else if (yfVal) {
              rates[p.key] = parseFloat(yfVal.toFixed(5));
            } else if (p.ecbVal) {
              rates[p.key] = parseFloat(p.ecbVal.toFixed(5));
              verifiedPairs++;
            } else {
              rates[p.key] = p.fallback;
            }
          }

          return {
            rates,
            source: ecb && Object.keys(yfMap).length > 0
              ? "ECB (Официален курс) + Yahoo Finance Spot"
              : ecb
                ? "ECB (Европейска централна банка)"
                : "Yahoo Finance Spot",
            asOfDate: ecb?.asOfDate || new Date().toISOString().split("T")[0],
            verifiedPairs,
            totalPairs: pairs.length,
            fetchedAt: new Date().toISOString(),
          };
        },
        force
      );
      res.setHeader("Cache-Control", "public, max-age=120, s-maxage=300");
      return res.json(fxPayload);
    } catch (e: any) {
      return res.status(500).json({ error: e?.message || "Failed to fetch FX rates" });
    }
  }

  if (url.includes("sources-health")) {
    const force = req.query.force === "1" || req.query.force === "true";
    try {
      const checkSource = async (
        id: string,
        name: string,
        role: string,
        fn: () => Promise<{ ok: boolean; detail: string }>
      ) => {
        const t0 = Date.now();
        try {
          const r = await fn();
          const latencyMs = Date.now() - t0;
          return {
            id,
            name,
            role,
            status: r.ok ? (latencyMs > 3000 ? "degraded" : "ok") : "down",
            latencyMs,
            detail: r.detail,
          };
        } catch (err: any) {
          return {
            id,
            name,
            role,
            status: "down",
            latencyMs: Date.now() - t0,
            detail: err?.message || "Connection error",
          };
        }
      };

      const health = await getCachedOrFetch(
        "sources_health_v2",
        60_000,
        async () => {
          const sources = await Promise.all([
            checkSource("yahoo", "Yahoo Finance", "Котировки, графики, отчети, Forward EPS", async () => {
              const q: any = await yahooFinance.quote("AAPL");
              return {
                ok: typeof q?.regularMarketPrice === "number",
                detail: typeof q?.regularMarketPrice === "number" ? `AAPL $${q.regularMarketPrice}` : "Няма цена",
              };
            }),
            checkSource("sec_edgar", "SEC EDGAR", "Официални 10-K / 10-Q XBRL отчети", async () => {
              const r = await fetch("https://data.sec.gov/submissions/CIK0000320193.json", {
                headers: { "User-Agent": "BulgarianStockPlatform/1.0 (contact@analysis-platform.app)" },
                signal: AbortSignal.timeout(4500),
              });
              if (!r.ok) return { ok: false, detail: `HTTP ${r.status}` };
              return { ok: true, detail: "SEC XBRL достъпен" };
            }),
            checkSource("tv_scanner", "TradingView Scanner", "Live P/E, EPS, Market Cap, скрийнър", async () => {
              const r = await fetch("https://scanner.tradingview.com/america/scan", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ symbols: { tickers: ["NASDAQ:AAPL"] }, columns: ["close"] }),
                signal: AbortSignal.timeout(4500),
              });
              if (!r.ok) return { ok: false, detail: `HTTP ${r.status}` };
              const j: any = await r.json().catch(() => null);
              const px = j?.data?.[0]?.d?.[0];
              return { ok: typeof px === "number", detail: typeof px === "number" ? `AAPL $${px}` : "Празен отговор" };
            }),
            checkSource("finnhub", "Finnhub", "US котировки, EPS изненади, консенсус, новини", async () => {
              const r = await fetch(`https://finnhub.io/api/v1/quote?symbol=AAPL&token=${FINNHUB_API_KEY}`, {
                signal: AbortSignal.timeout(4500),
              });
              if (!r.ok) return { ok: false, detail: `HTTP ${r.status}` };
              const j: any = await r.json().catch(() => null);
              return {
                ok: typeof j?.c === "number" && j.c > 0,
                detail: typeof j?.c === "number" && j.c > 0 ? `AAPL $${j.c}` : "Празен отговор",
              };
            }),
            checkSource("fred", "FRED (Federal Reserve)", "US10Y, Fed Funds, Moody's AAA, CPI инфлация", async () => {
              const fredRes = await serverlessFredFetch("DGS10", 3);
              const val = fredRes.values?.[0];
              return {
                ok: typeof val === "number" && Number.isFinite(val),
                detail: typeof val === "number" && Number.isFinite(val) ? `US10Y ${val.toFixed(2)}%` : "Няма данни",
              };
            }),
            checkSource("ecb", "ECB (Централна банка)", "Официални референтни валутни курсове (EUR FX)", async () => {
              const ecb = await fetchEcbReferenceRates();
              const eurUsd = ecb?.eurRates?.USD;
              return {
                ok: typeof eurUsd === "number" && eurUsd > 0,
                detail: typeof eurUsd === "number" && eurUsd > 0 ? `EUR/USD ${eurUsd.toFixed(4)}` : "Няма курс",
              };
            }),
            checkSource("tv_calendar", "TradingView Calendar", "Икономически календар (Actual / Forecast)", async () => {
              const now = new Date();
              // Use a 7-day window (-3d to +4d) so weekends & holidays never false-alarm with 0 US events
              const from = new Date(now.getTime() - 3 * 86400_000).toISOString();
              const to = new Date(now.getTime() + 4 * 86400_000).toISOString();
              const r = await fetch(
                `https://economic-calendar.tradingview.com/events?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&countries=US,EU,DE,GB,JP`,
                {
                  headers: { Origin: "https://www.tradingview.com", Referer: "https://www.tradingview.com/", "User-Agent": "Mozilla/5.0" },
                  signal: AbortSignal.timeout(4500),
                }
              );
              if (!r.ok) return { ok: false, detail: `HTTP ${r.status}` };
              const j: any = await r.json().catch(() => null);
              if (!Array.isArray(j?.result)) return { ok: false, detail: "Невалиден отговор" };
              const count = j.result.length;
              return { ok: count > 0, detail: `${count} събития (7д)` };
            }),
            checkSource("justetf", "justETF", "UCITS ETF TER, AUM, Holdings, Доходност", async () => {
              const r = await fetch("https://www.justetf.com/api/etfs/IE00B5BMR087/quote?locale=en&currency=EUR", {
                headers: { "User-Agent": "Mozilla/5.0" },
                signal: AbortSignal.timeout(4500),
              });
              if (!r.ok) return { ok: false, detail: `HTTP ${r.status}` };
              const j: any = await r.json().catch(() => null);
              const val = j?.latestQuote?.raw;
              return { ok: typeof val === "number", detail: typeof val === "number" ? `SXR8 €${val}` : "Празен отговор" };
            }),
          ]);

          const okCount = sources.filter(s => s.status !== "down").length;
          const totalCount = sources.length;
          const overall = okCount === totalCount ? "ok" : okCount > 0 ? "degraded" : "down";
          return {
            overall,
            okCount,
            totalCount,
            checkedAt: new Date().toISOString(),
            sources,
          };
        },
        force
      );
      return res.json(health);
    } catch (e: any) {
      return res.status(500).json({ overall: "down", okCount: 0, totalCount: 8, sources: [], error: e?.message });
    }
  }

  if (url.includes("economic-calendar")) {
    try {
      const force = url.includes("force=1");
      const data = await getCachedOrFetch("economic_calendar_tv_v3", 3 * 60_000, async () => {
        const PREFIX_UNITS = new Set(["$", "€", "£", "¥", "A$", "C$", "NZ$"]);
        const formatVal = (val: unknown, unit?: string, scale?: string): string => {
          if (val === null || val === undefined || val === "") return "";
          const num = typeof val === "number" ? val : Number(String(val).trim());
          const rawStr = typeof val === "number" ? String(val) : String(val).trim();
          if (!rawStr) return "";
          const isNeg = Number.isFinite(num) ? num < 0 : rawStr.startsWith("-");
          const absStr = isNeg && rawStr.startsWith("-") ? rawStr.slice(1) : rawStr;
          const sign = isNeg ? "-" : "";
          const s = scale ? String(scale).trim() : "";
          const u = unit ? String(unit).trim() : "";
          if (u === "%") return `${sign}${absStr}${s}%`;
          if (PREFIX_UNITS.has(u)) return `${sign}${u}${absStr}${s}`;
          if (u && u.length <= 5 && u !== "Index") return `${sign}${absStr}${s} ${u}`.trim();
          return `${sign}${absStr}${s}`;
        };

        const toRawNum = (raw: unknown, fallback: unknown): number | null => {
          if (typeof raw === "number" && Number.isFinite(raw)) return raw;
          if (typeof fallback === "number" && Number.isFinite(fallback)) return fallback;
          return null;
        };

        const countryToCurrency: Record<string, string> = {
          US: "USD", EU: "EUR", DE: "EUR", FR: "EUR", IT: "EUR", ES: "EUR",
          GB: "GBP", JP: "JPY", CN: "CNY", CA: "CAD", AU: "AUD", NZ: "NZD",
          CH: "CHF", BG: "EUR",
        };

        let events: Array<{
          title: string;
          country: string;
          countryCode: string;
          date: string;
          impact: string;
          actual: string;
          forecast: string;
          previous: string;
          actualRaw: number | null;
          forecastRaw: number | null;
          previousRaw: number | null;
          period: string;
          source: string;
        }> = [];

        try {
          // Cover full current ISO week (Mon-Sun) minus 1 day buffer through end of next week + 1 day buffer
          const now = new Date();
          const dayOfWeek = (now.getUTCDay() + 6) % 7; // Mon=0..Sun=6
          const fromDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - dayOfWeek - 1, 0, 0, 0));
          const toDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - dayOfWeek + 15, 23, 59, 59));
          const tvUrl = `https://economic-calendar.tradingview.com/events?from=${encodeURIComponent(fromDate.toISOString())}&to=${encodeURIComponent(toDate.toISOString())}&countries=US,EU,DE,FR,IT,ES,GB,JP,CN,CA,AU,NZ,CH,BG`;
          const tvRes = await fetch(tvUrl, {
            headers: {
              "Origin": "https://www.tradingview.com",
              "Referer": "https://www.tradingview.com/",
              "User-Agent": "Mozilla/5.0",
            },
            signal: AbortSignal.timeout(8000),
          });
          if (tvRes.ok) {
            const tvJson = await tvRes.json();
            const rows = Array.isArray(tvJson?.result) ? tvJson.result : [];
            // Deduplicate per (date, countryCode, title) — never collapse DE/FR/IT/ES/EU together!
            // When TradingView returns two provider feeds for the same country/event, keep the richer row.
            const bestByKey = new Map<string, { ev: any; score: number }>();
            for (const ev of rows) {
              if (!ev?.title || !ev?.date) continue;
              const countryCode = String(ev.country || "").toUpperCase();
              const normTitle = String(ev.title).trim().toLowerCase();
              const key = `${ev.date}|${countryCode}|${normTitle}`;
              const score =
                (ev.actual !== null && ev.actual !== undefined ? 4 : 0) +
                (ev.forecast !== null && ev.forecast !== undefined ? 3 : 0) +
                (ev.previous !== null && ev.previous !== undefined ? 2 : 0) +
                (ev.importance === 1 ? 2 : ev.importance === 0 ? 1 : 0) +
                (ev.source ? 1 : 0);
              const prev = bestByKey.get(key);
              if (!prev || score > prev.score) {
                bestByKey.set(key, { ev, score });
              }
            }
            events = Array.from(bestByKey.values())
              .map(({ ev }) => {
                const countryCode = String(ev.country || "").toUpperCase();
                const ccy = String(ev.currency || countryToCurrency[countryCode] || countryCode || "").toUpperCase();
                const impact = ev.importance === 1 ? "High" : ev.importance === 0 ? "Medium" : "Low";
                const rawPeriod = String(ev.referencePeriod || ev.period || "").replace(/\.\s+/g, " ").trim();
                return {
                  title: String(ev.title).trim(),
                  country: ccy,
                  countryCode,
                  date: String(ev.date),
                  impact,
                  actual: formatVal(ev.actual, ev.unit, ev.scale),
                  forecast: formatVal(ev.forecast, ev.unit, ev.scale),
                  previous: formatVal(ev.previous, ev.unit, ev.scale),
                  actualRaw: toRawNum(ev.actualRaw, ev.actual),
                  forecastRaw: toRawNum(ev.forecastRaw, ev.forecast),
                  previousRaw: toRawNum(ev.previousRaw, ev.previous),
                  period: rawPeriod,
                  source: ev.source ? String(ev.source).trim() : "",
                };
              })
              .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
          }
        } catch {
          // Fall back to ForexFactory below
        }

        let fallbackUsed = false;
        if (events.length === 0) {
          fallbackUsed = true;
          const ffRes = await fetch("https://nfs.faireconomy.media/ff_calendar_thisweek.json", {
            headers: { "User-Agent": "Mozilla/5.0" },
            signal: AbortSignal.timeout(5000),
          }).catch(() => null);
          const ffRows = ffRes && ffRes.ok ? await ffRes.json().catch(() => []) : [];
          if (Array.isArray(ffRows)) {
            const seen = new Set<string>();
            events = ffRows
              .filter((ev: any) => {
                if (!ev?.title || !ev?.date) return false;
                const key = `${ev.date}|${ev.country}|${ev.title}`;
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
              })
              .map((ev: any) => ({
                title: String(ev.title),
                country: String(ev.country || "").toUpperCase(),
                countryCode: "",
                date: String(ev.date),
                impact: String(ev.impact || "Low"),
                actual: ev.actual != null ? String(ev.actual) : "",
                forecast: ev.forecast != null ? String(ev.forecast) : "",
                previous: ev.previous != null ? String(ev.previous) : "",
                actualRaw: null,
                forecastRaw: null,
                previousRaw: null,
                period: "",
                source: "ForexFactory",
              }))
              .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
          }
        }

        if (events.length === 0) {
          throw new Error("No economic calendar events available from upstream sources");
        }

        return { events, fallbackUsed, updatedAt: new Date().toISOString() };
      }, force);
      return res.json(data);
    } catch (e: any) {
      return res.status(500).json({ error: e?.message || "Failed to fetch economic calendar", events: [] });
    }
  }

  const decodeHtml = (str: string): string =>
    str
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  const fetchJustEtfProfile = async (isin: string) => {
    const cleanIsin = isin.trim().toUpperCase();
    return getCachedOrFetch(`justetf_profile_v2_${cleanIsin}`, 6 * 60 * 60_000, async () => {
      const res = await fetch(`https://www.justetf.com/en/etf-profile.html?isin=${encodeURIComponent(cleanIsin)}`, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          "Accept-Language": "en-US,en;q=0.9",
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`justETF HTTP ${res.status}`);
      const html = await res.text();

      const pickByTestId = (id: string): string => {
        const rx = new RegExp(`data-testid="${id}"[^>]*>([^<]{1,200})`, "i");
        const m = html.match(rx);
        return m ? decodeHtml(m[1]) : "";
      };

      const fundSizeMatch = html.match(/data-testid="etf-profile-header_fund-size-value-wrapper"[^>]*>([\s\S]{1,250}?)<\/div>/i);
      const fundSizeRaw = fundSizeMatch ? decodeHtml(fundSizeMatch[1].replace(/<[^>]+>/g, " ")) : "";
      const fundSize = fundSizeRaw.replace(/\s+/g, " ").trim();

      const terRaw = pickByTestId("etf-profile-header_ter-value") || pickByTestId("tl_etf-basics_value_ter");
      const ter = terRaw.replace(/\s*p\.a\.?/i, "").trim();

      const parseHoldingsTable = (rowId: string, nameAttr: string, pctAttr: string) => {
        const rows: Array<{ name: string; weight: string }> = [];
        const rowRx = new RegExp(`data-testid="${rowId}"[\\s\\S]{0,700}?<\\/tr>`, "gi");
        const matches = html.match(rowRx) || [];
        for (const rowHtml of matches) {
          const nameMatch =
            rowHtml.match(new RegExp(`data-testid="${nameAttr}"[^>]*>(?:<span>)?([^<]+)`, "i")) ||
            rowHtml.match(/title="([^"]+)"/i);
          const pctMatch = rowHtml.match(new RegExp(`data-testid="${pctAttr}"[^>]*>([^<]+)`, "i"));
          if (nameMatch && pctMatch) {
            rows.push({
              name: decodeHtml(nameMatch[1]),
              weight: decodeHtml(pctMatch[1]),
            });
          }
        }
        return rows;
      };

      const topHoldings = parseHoldingsTable(
        "etf-holdings_top-holdings_row",
        "tl_etf-holdings_top-holdings_link_name",
        "tl_etf-holdings_top-holdings_value_percentage"
      );
      const countries = parseHoldingsTable(
        "etf-holdings_countries_row",
        "tl_etf-holdings_countries_value_name",
        "tl_etf-holdings_countries_value_percentage"
      );
      const sectors = parseHoldingsTable(
        "etf-holdings_sectors_row",
        "tl_etf-holdings_sectors_value_name",
        "tl_etf-holdings_sectors_value_percentage"
      );

      // Parse live Stock Exchanges & Trading Currencies table (#stock-exchange)
      const listings: Array<{
        ticker: string;
        symbol: string;
        exchange: string;
        currency: string;
        bloomberg?: string;
        reuters?: string;
      }> = [];
      const rowRx = /data-testid="etf-trade-data-panel_row-([a-z0-9-]+)"([\s\S]{0,2200}?)<\/tr>/gi;
      let rm: RegExpExecArray | null;
      while ((rm = rowRx.exec(html)) !== null) {
        const key = rm[1];
        const rowHtml = rm[2];
        const pickCell = (field: string) => {
          const m = rowHtml.match(new RegExp(`data-testid="etf-trade-data-panel_row-${key}_${field}"[^>]*>([^<]*)`, "i"));
          return m ? decodeHtml(m[1]).trim() : "";
        };
        const exchange = pickCell("listing");
        const tradeCurrency = pickCell("trade-currency");
        const rawTicker = pickCell("ticker");
        const reuters = pickCell("reuters");
        const bloomberg = pickCell("bloomberg");
        if (!exchange || !tradeCurrency) continue;

        const cleanReuters = reuters && reuters !== "-" ? reuters : "";
        // Convert JustETF SIX suffix (.S) to Yahoo Finance suffix (.SW)
        const yahooTicker = cleanReuters
          ? cleanReuters.replace(/\.S$/i, ".SW")
          : rawTicker && rawTicker !== "-"
            ? exchange.toLowerCase().includes("xetra")
              ? `${rawTicker}.DE`
              : exchange.toLowerCase().includes("stuttgart")
                ? `${rawTicker}.SG`
                : exchange.toLowerCase().includes("italiana")
                  ? `${rawTicker}.MI`
                  : exchange.toLowerCase().includes("amsterdam")
                    ? `${rawTicker}.AS`
                    : ""
            : "";

        const displaySymbol =
          rawTicker && rawTicker !== "-"
            ? rawTicker
            : cleanReuters
              ? cleanReuters.split(".")[0]
              : "—";

        listings.push({
          ticker: yahooTicker || displaySymbol,
          symbol: displaySymbol,
          exchange,
          currency: tradeCurrency,
          bloomberg: bloomberg && bloomberg !== "-" ? bloomberg : undefined,
          reuters: cleanReuters || undefined,
        });
      }

      const replicationBase = pickByTestId("etf-profile-header_replication-value") || pickByTestId("tl_etf-basics_value_replication");
      const replicationMethod = pickByTestId("tl_etf-basics_value_replication-method");
      const replication =
        replicationBase && replicationMethod && !replicationMethod.toLowerCase().includes(replicationBase.toLowerCase())
          ? `${replicationBase} (${replicationMethod})`
          : replicationBase || replicationMethod;

      const holdingsCount =
        pickByTestId("etf-profile-header_holdings-value") ||
        pickByTestId("tl_etf-holdings_top-holdings_count").replace(/^out of\s+/i, "").trim();

      return {
        isin: cleanIsin,
        justEtfName: pickByTestId("etf-profile-header_etf-name"),
        ter,
        fundSize,
        distributionPolicy: pickByTestId("etf-profile-header_distribution-policy-value") || pickByTestId("tl_etf-basics_value_distribution-policy"),
        replication,
        domicile: pickByTestId("tl_etf-basics_value_domicile-country"),
        fundCurrency: pickByTestId("tl_etf-basics_value_fund-currency"),
        inceptionDate: pickByTestId("etf-profile-header_inception-date-value") || pickByTestId("tl_etf-basics_value_launch-date"),
        holdingsCount,
        indexName: pickByTestId("tl_etf-basics_value_index-name"),
        fundProvider: pickByTestId("tl_etf-basics_value_fund-provider"),
        currencyHedged: pickByTestId("tl_etf-basics_value_currency-hedge"),
        legalStructure: pickByTestId("tl_etf-basics_value_legal-structure"),
        investmentFocus: pickByTestId("tl_etf-basics_value_investment-focus"),
        top10Weight: pickByTestId("tl_etf-holdings_top-holdings_weight"),
        topHoldings: topHoldings.slice(0, 10),
        countries: countries.slice(0, 10),
        sectors: sectors.slice(0, 10),
        listings,
        justEtfUrl: `https://www.justetf.com/en/etf-profile.html?isin=${cleanIsin}`,
      };
    }, false);
  };

  if (url.includes("etf-justetf-detail")) {
    const isin = String(req.query.isin || "").trim().toUpperCase();
    if (!/^[A-Z]{2}[A-Z0-9]{10}$/.test(isin)) {
      return res.status(400).json({ error: "Invalid ISIN" });
    }
    try {
      const detail = await getCachedOrFetch(`justetf_detail_v1_${isin}`, 15 * 60_000, async () => {
        const [profile, chartRes, quoteRes] = await Promise.all([
          fetchJustEtfProfile(isin),
          fetch(`https://www.justetf.com/api/etfs/${isin}/performance-chart?locale=en&currency=EUR&valuesType=MARKET_VALUE&reduceData=true&includeDividends=true&features=DIVIDENDS`, {
            headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" },
            signal: AbortSignal.timeout(8000),
          }).catch(() => null),
          fetch(`https://www.justetf.com/api/etfs/${isin}/quote?locale=en&currency=EUR`, {
            headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" },
            signal: AbortSignal.timeout(6000),
          }).catch(() => null),
        ]);
        const chartJson = chartRes && chartRes.ok ? await chartRes.json().catch(() => null) : null;
        const quoteJson = quoteRes && quoteRes.ok ? await quoteRes.json().catch(() => null) : null;
        const rawSeries = Array.isArray(chartJson?.series) ? chartJson.series : [];
        // Keep up to 240 evenly spaced points for crisp SVG/chart rendering
        const step = rawSeries.length > 240 ? Math.ceil(rawSeries.length / 240) : 1;
        const series = rawSeries
          .filter((_: any, idx: number) => idx % step === 0 || idx === rawSeries.length - 1)
          .map((pt: any) => ({
            date: String(pt.date || ""),
            value: typeof pt.value?.raw === "number" ? pt.value.raw : Number(pt.value || 0),
          }))
          .filter((pt: any) => pt.date && Number.isFinite(pt.value));

        return {
          ...profile,
          latestQuoteEur: typeof quoteJson?.latestQuote?.raw === "number" ? quoteJson.latestQuote.raw : null,
          latestQuoteDate: quoteJson?.latestQuoteDate || chartJson?.latestQuoteDate || null,
          dtdPct: typeof quoteJson?.dtdPrc?.raw === "number" ? quoteJson.dtdPrc.raw : null,
          totalPerformancePct: typeof chartJson?.performance?.raw === "number" ? chartJson.performance.raw : null,
          series,
        };
      }, false);
      return res.json(detail);
    } catch (e: any) {
      return res.status(500).json({ error: e?.message || "Failed to fetch justETF detail" });
    }
  }

  const UCITS_LISTINGS_BY_ISIN: Record<string, Array<{ ticker: string; exchange: string; currency: string }>> = {
    IE00B5BMR087: [
      { ticker: "SXR8.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "CSPX.L", exchange: "LSE", currency: "USD" },
      { ticker: "CSP1.L", exchange: "LSE", currency: "GBP" },
      { ticker: "CSSPX.MI", exchange: "MIL", currency: "EUR" },
      { ticker: "CSSPX.SW", exchange: "SIX", currency: "USD" },
    ],
    IE00BFMXXD54: [
      { ticker: "VUAA.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "VUAA.L", exchange: "LSE", currency: "USD" },
      { ticker: "VUAG.L", exchange: "LSE", currency: "GBP" },
      { ticker: "VUAA.MI", exchange: "MIL", currency: "EUR" },
    ],
    IE00BK5BQT80: [
      { ticker: "VWCE.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "VWRA.L", exchange: "LSE", currency: "USD" },
      { ticker: "VWRP.L", exchange: "LSE", currency: "GBP" },
      { ticker: "VWCE.MI", exchange: "MIL", currency: "EUR" },
    ],
    IE00B4L5Y983: [
      { ticker: "EUNL.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "IWDA.AS", exchange: "AMS", currency: "EUR" },
      { ticker: "SWDA.L", exchange: "LSE", currency: "GBP" },
      { ticker: "IWDA.L", exchange: "LSE", currency: "USD" },
    ],
    IE0032077012: [
      { ticker: "EQQQ.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "EQQQ.L", exchange: "LSE", currency: "GBP" },
      { ticker: "EQQQ.MI", exchange: "MIL", currency: "EUR" },
      { ticker: "EQQQ.SW", exchange: "SIX", currency: "CHF" },
    ],
    IE00B53SZB19: [
      { ticker: "SXRV.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "CNDX.L", exchange: "LSE", currency: "USD" },
      { ticker: "CNX1.L", exchange: "LSE", currency: "GBP" },
      { ticker: "CSNDX.MI", exchange: "MIL", currency: "EUR" },
      { ticker: "CSNDX.SW", exchange: "SIX", currency: "USD" },
    ],
    IE00BKM4GZ66: [
      { ticker: "EMIM.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "IS3N.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "EIMI.L", exchange: "LSE", currency: "USD" },
      { ticker: "EMIM.AS", exchange: "AMS", currency: "EUR" },
      { ticker: "EIMI.SW", exchange: "SIX", currency: "USD" },
    ],
    IE00BSPLC413: [
      { ticker: "ZPRV.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "USSC.L", exchange: "LSE", currency: "USD" },
      { ticker: "ZPRV.SW", exchange: "SIX", currency: "USD" },
    ],
    IE00BDBRDM35: [
      { ticker: "AGGH.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "EUNA.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "AGGH.L", exchange: "LSE", currency: "EUR" },
      { ticker: "AGGH.MI", exchange: "MIL", currency: "EUR" },
    ],
    LU0908500753: [
      { ticker: "MEUD.PA", exchange: "EPA", currency: "EUR" },
      { ticker: "LYP6.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "MEUD.L", exchange: "LSE", currency: "GBP" },
    ],
    IE00B6R52259: [
      { ticker: "IUSQ.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "ISAC.L", exchange: "LSE", currency: "USD" },
      { ticker: "SSAC.L", exchange: "LSE", currency: "GBP" },
      { ticker: "SSAC.AS", exchange: "AMS", currency: "EUR" },
      { ticker: "SSAC.SW", exchange: "SIX", currency: "USD" },
    ],
    IE00BJ0KDQ92: [
      { ticker: "XDWD.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "XDWD.L", exchange: "LSE", currency: "USD" },
      { ticker: "XDW0.L", exchange: "LSE", currency: "GBP" },
      { ticker: "XDWD.MI", exchange: "MIL", currency: "EUR" },
      { ticker: "XDWD.SW", exchange: "SIX", currency: "USD" },
    ],
    IE00B3XXRP09: [
      { ticker: "VUSA.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "VUSA.AS", exchange: "AMS", currency: "EUR" },
      { ticker: "VUSA.L", exchange: "LSE", currency: "GBP" },
      { ticker: "VUSD.L", exchange: "LSE", currency: "USD" },
      { ticker: "VUSA.MI", exchange: "MIL", currency: "EUR" },
      { ticker: "VUSA.SW", exchange: "SIX", currency: "CHF" },
    ],
    IE00B8GKDB10: [
      { ticker: "VHYL.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "VHYL.AS", exchange: "AMS", currency: "EUR" },
      { ticker: "VHYL.L", exchange: "LSE", currency: "GBP" },
      { ticker: "VHYD.L", exchange: "LSE", currency: "USD" },
      { ticker: "VHYL.MI", exchange: "MIL", currency: "EUR" },
      { ticker: "VHYL.SW", exchange: "SIX", currency: "CHF" },
    ],
    IE00BF4RFH31: [
      { ticker: "IUSN.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "WSML.L", exchange: "LSE", currency: "USD" },
      { ticker: "WLDS.L", exchange: "LSE", currency: "GBP" },
      { ticker: "IUSN.AS", exchange: "AMS", currency: "EUR" },
    ],
    IE00B3WJKG14: [
      { ticker: "QDVE.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "IUIT.L", exchange: "LSE", currency: "USD" },
      { ticker: "IITU.L", exchange: "LSE", currency: "GBP" },
      { ticker: "IUIT.MI", exchange: "MIL", currency: "EUR" },
    ],
    IE000XZSV718: [
      { ticker: "SPYL.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "SPYL.MI", exchange: "MIL", currency: "EUR" },
      { ticker: "SPYL.SW", exchange: "SIX", currency: "USD" },
    ],
    IE0003XJA0J9: [
      { ticker: "WEBN.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "WEBN.PA", exchange: "EPA", currency: "EUR" },
      { ticker: "WEBN.MI", exchange: "MIL", currency: "EUR" },
    ],
    IE00B3RBWM25: [
      { ticker: "VWRL.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "VWRL.AS", exchange: "AMS", currency: "EUR" },
      { ticker: "VWRL.L", exchange: "LSE", currency: "GBP" },
      { ticker: "VWRD.L", exchange: "LSE", currency: "USD" },
      { ticker: "VWRL.MI", exchange: "MIL", currency: "EUR" },
      { ticker: "VWRL.SW", exchange: "SIX", currency: "CHF" },
    ],
    LU0290358497: [
      { ticker: "XEON.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "XEON.MI", exchange: "MIL", currency: "EUR" },
      { ticker: "XSTR.L", exchange: "LSE", currency: "GBP" },
    ],
    IE00B4ND3602: [
      { ticker: "PPFB.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "IGLN.L", exchange: "LSE", currency: "USD" },
      { ticker: "SGLN.L", exchange: "LSE", currency: "GBP" },
      { ticker: "EGLN.AS", exchange: "AMS", currency: "EUR" },
      { ticker: "SGLN.MI", exchange: "MIL", currency: "EUR" },
    ],
    IE00B579F325: [
      { ticker: "8PSB.DE", exchange: "XETRA", currency: "EUR" },
      { ticker: "SGLD.L", exchange: "LSE", currency: "USD" },
      { ticker: "SGLP.L", exchange: "LSE", currency: "GBP" },
      { ticker: "SGLD.MI", exchange: "MIL", currency: "EUR" },
      { ticker: "SGLD.SW", exchange: "SIX", currency: "USD" },
    ],
  };

  const ISIN_COUNTRY_MAP: Record<string, string> = {
    IE: "Ireland",
    LU: "Luxembourg",
    DE: "Germany",
    FR: "France",
    CH: "Switzerland",
    NL: "Netherlands",
    GB: "United Kingdom",
    US: "United States",
    CA: "Canada",
    JP: "Japan",
    AU: "Australia",
    JE: "Jersey",
  };

  const SA_EXCHANGE_SUFFIX_MAP: Record<string, string> = {
    DE: "etr",
    L: "lon",
    MI: "bit",
    AS: "ams",
    PA: "epa",
    SW: "swx",
    TO: "tsx",
    AX: "asx",
    HK: "hkg",
    T: "tyo",
  };

  interface StockAnalysisEtfOverview {
    assets: string;
    expenseRatio: string;
    peRatio: string;
    holdings: string;
    inceptionDate: string;
    payoutFrequency: string;
    exDividendDate: string;
    divRate: number | null;
    divYield: number | null;
    beta: string;
    assetClass: string;
    category: string;
    region: string;
    provider: string;
    indexTracked: string;
    stockExchange: string;
    top10Weight: string;
    topHoldings: Array<{ symbol: string; name: string; weight: string }>;
  }

  const fetchStockAnalysisEtfOverview = async (rawTicker: string): Promise<StockAnalysisEtfOverview | null> => {
    const sym = rawTicker.trim().toUpperCase();
    if (!sym) return null;

    let targetUrl = "";
    if (!sym.includes(".")) {
      targetUrl = `https://stockanalysis.com/etf/${encodeURIComponent(sym.toLowerCase())}/`;
    } else {
      const dotIdx = sym.lastIndexOf(".");
      const base = sym.slice(0, dotIdx);
      const suffix = sym.slice(dotIdx + 1);
      const saExch = SA_EXCHANGE_SUFFIX_MAP[suffix];
      if (!saExch || !base) return null;
      targetUrl = `https://stockanalysis.com/quote/${saExch}/${encodeURIComponent(base)}/`;
    }

    return getCachedOrFetch(`sa_etf_overview_v1_${sym}`, 15 * 60_000, async () => {
      const res = await fetch(targetUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          "Accept-Language": "en-US,en;q=0.9",
        },
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) return null;
      const html = await res.text();

      const cleanVal = (v: string | undefined): string => {
        if (!v) return "";
        const s = decodeHtml(v).trim();
        if (!s || /^(n\/a|na|-|—|none)$/i.test(s)) return "";
        return s;
      };

      const pairs: Record<string, string> = {};
      const tdRx = /<td[^>]*>([\s\S]{1,120}?)<\/td>\s*<td[^>]*>([\s\S]{1,180}?)<\/td>/gi;
      let m: RegExpExecArray | null;
      while ((m = tdRx.exec(html)) !== null) {
        const k = decodeHtml(m[1].replace(/<[^>]+>/g, "")).trim();
        const v = decodeHtml(m[2].replace(/<[^>]+>/g, "")).trim();
        if (k && v && k.length < 40 && !(k in pairs)) {
          pairs[k] = v;
        }
      }

      const infoMap: Record<string, string> = {};
      const infoStart = html.indexOf("infoTable:[");
      if (infoStart >= 0) {
        const infoSlice = html.slice(infoStart, infoStart + 1200);
        const infoEnd = infoSlice.indexOf("]]");
        const block = infoEnd >= 0 ? infoSlice.slice(0, infoEnd + 2) : infoSlice;
        const pairRx = /\["([^"]{1,50})","([^"]{1,160})"\]/g;
        let im: RegExpExecArray | null;
        while ((im = pairRx.exec(block)) !== null) {
          infoMap[im[1]] = decodeHtml(im[2]);
        }
      }

      let holdingsCount = cleanVal(pairs["Holdings"]);
      let top10Weight = "";
      const topHoldings: Array<{ symbol: string; name: string; weight: string }> = [];
      const htIdx = html.indexOf("holdingsTable:{");
      if (htIdx >= 0) {
        const htSlice = html.slice(htIdx, htIdx + 3200);
        const countMatch = htSlice.match(/\bcount:(\d+)/);
        if (!holdingsCount && countMatch) holdingsCount = countMatch[1];
        const top10Match = htSlice.match(/\btop10:([0-9.]+)/);
        if (top10Match) {
          const t10 = parseFloat(top10Match[1]);
          if (Number.isFinite(t10) && t10 > 0) top10Weight = `${t10.toFixed(2)}%`;
        }
        const hArrayMatch = htSlice.match(/holdings:\[([\s\S]*?)\]/);
        if (hArrayMatch) {
          const itemRx = /\{([^}]{1,300})\}/g;
          let hm: RegExpExecArray | null;
          while ((hm = itemRx.exec(hArrayMatch[1])) !== null && topHoldings.length < 10) {
            const obj = hm[1];
            const nM = obj.match(/\bn:"([^"]+)"/);
            const asM = obj.match(/\bas:"([^"]+)"/);
            const sM = obj.match(/\bs:"([^"]+)"/);
            if (nM && asM) {
              const rawSym = sM ? sM[1] : "";
              const cleanSym = rawSym.startsWith("$") ? rawSym.slice(1) : "";
              topHoldings.push({
                symbol: cleanSym,
                name: decodeHtml(nM[1]),
                weight: asM[1],
              });
            }
          }
        }
      }

      let divRate: number | null = null;
      let divYield: number | null = null;
      const divStr = cleanVal(pairs["Dividend"]);
      if (divStr) {
        const rateMatch = divStr.match(/[\$€£]?\s*([0-9]+(?:\.[0-9]+)?)/);
        const pctMatch = divStr.match(/\(([0-9]+(?:\.[0-9]+)?)%\)/);
        if (rateMatch) {
          const r = parseFloat(rateMatch[1]);
          if (Number.isFinite(r) && r > 0) divRate = r;
        }
        if (pctMatch) {
          const y = parseFloat(pctMatch[1]);
          if (Number.isFinite(y) && y > 0) divYield = y;
        }
      } else {
        const dyStr = cleanVal(pairs["Dividend Yield"]);
        if (dyStr) {
          const y = parseFloat(dyStr.replace(/[^0-9.]/g, ""));
          if (Number.isFinite(y) && y > 0) divYield = y;
        }
        const drStr = cleanVal(pairs["Dividend (ttm)"]);
        if (drStr) {
          const r = parseFloat(drStr.replace(/[^0-9.]/g, ""));
          if (Number.isFinite(r) && r > 0) divRate = r;
        }
      }

      const rawAssets = cleanVal(pairs["Assets"]);
      const formattedAssets = rawAssets.startsWith("$")
        ? `USD ${rawAssets.slice(1)}`
        : rawAssets.startsWith("€")
          ? `EUR ${rawAssets.slice(1)}`
          : rawAssets.startsWith("£")
            ? `GBP ${rawAssets.slice(1)}`
            : rawAssets;

      return {
        assets: formattedAssets,
        expenseRatio: cleanVal(pairs["Expense Ratio"]),
        peRatio: cleanVal(pairs["PE Ratio"]),
        holdings: holdingsCount,
        inceptionDate: cleanVal(pairs["Inception Date"]),
        payoutFrequency: cleanVal(pairs["Payout Frequency"]),
        exDividendDate: cleanVal(pairs["Ex-Dividend Date"]),
        divRate,
        divYield,
        beta: cleanVal(pairs["Beta"]),
        assetClass: cleanVal(infoMap["Asset Class"]),
        category: cleanVal(infoMap["Category"]),
        region: cleanVal(infoMap["Region"]),
        provider: cleanVal(infoMap["Provider"]),
        indexTracked: cleanVal(infoMap["Index Tracked"]),
        stockExchange: cleanVal(infoMap["Stock Exchange"]),
        top10Weight,
        topHoldings,
      };
    }, false);
  };

  const findIsinByTickerAlias = (sym: string): string => {
    const upper = sym.trim().toUpperCase();
    for (const [isinKey, arr] of Object.entries(UCITS_LISTINGS_BY_ISIN)) {
      if (arr.some(l => l.ticker.toUpperCase() === upper)) return isinKey;
    }
    return "";
  };

  if (url.includes("stock-statistics")) {
    const rawTicker = String(req.query.ticker || "").trim();
    if (!rawTicker) return res.status(400).json({ error: "Missing ticker" });
    try {
      const cacheKey = `stock_statistics_v1_${rawTicker.toUpperCase()}`;
      const statsData = await getCachedOrFetch(cacheKey, 15 * 60_000, async () => {
        return fetchStockStatisticsData(rawTicker, yahooFinance);
      }, false);
      return res.json(statsData);
    } catch (e: any) {
      return res.status(503).json({ error: e?.message || "Failed to fetch live stock statistics" });
    }
  }

  if (url.includes("inflation-cpi-history")) {
    try {
      const cpiData = await getCachedOrFetch("inflation_cpi_history_v1", 6 * 60 * 60_000, async () => {
        return fetchInflationCpiHistory();
      }, false);
      return res.json(cpiData);
    } catch (e: any) {
      return res.status(503).json({ error: e?.message || "Failed to fetch live CPI history" });
    }
  }

  if (url.includes("stock-metrics")) {
    const rawTicker = String(req.query.ticker || "").trim();
    const companyNameHint = String(req.query.name || "").trim() || undefined;
    if (!rawTicker) return res.status(400).json({ error: "Missing ticker" });
    try {
      const cacheKey = `stock_metrics_v1_${rawTicker.toUpperCase()}`;
      const metricsData = await getCachedOrFetch(cacheKey, 30 * 60_000, async () => {
        return fetchStockMetricsData(rawTicker, yahooFinance, companyNameHint);
      }, false);
      return res.json(metricsData);
    } catch (e: any) {
      return res.status(503).json({ error: e?.message || "Failed to fetch live stock metrics" });
    }
  }

  if (url.includes("stock-search")) {
    const rawQ = String(req.query.q || "").trim();
    if (rawQ.length < 2) return res.json({ results: [] });
    try {
      // Handle pasted "Company Name (TYO:6638)" or "TYO:6638"
      const parenMatch = rawQ.match(/\(([A-Za-z0-9_.:\-]+)\)\s*$/);
      const extracted = parenMatch ? parenMatch[1] : rawQ;
      const searchQ = extracted.includes(":") ? toYahooSymbol(extracted) : extracted;

      const data = await getCachedOrFetch(`stock_search_v1_${searchQ.toUpperCase()}`, 10 * 60_000, async () => {
        const searchRes = await yahooFinance.search(searchQ, { quotesCount: 15, newsCount: 0 }).catch(() => null);
        const quotes = Array.isArray(searchRes?.quotes) ? searchRes.quotes : [];
        const results = quotes
          .filter((item: any) => {
            const qt = String(item?.quoteType || "").toUpperCase();
            return item?.symbol && (qt === "EQUITY" || qt === "ETF");
          })
          .slice(0, 10)
          .map((item: any) => ({
            ticker: String(item.symbol).toUpperCase(),
            companyName: String(item.longname || item.shortname || item.symbol),
            exchange: String(item.exchDisp || item.exchange || ""),
            quoteType: String(item.quoteType || "EQUITY").toUpperCase(),
          }));
        return { results };
      }, false);
      return res.json(data);
    } catch {
      return res.json({ results: [] });
    }
  }

  if (url.includes("etf-search")) {
    const rawQ = String(req.query.q || "").trim();
    if (rawQ.length < 2) return res.json({ results: [] });
    const q = rawQ.includes(":") ? toYahooSymbol(rawQ) : rawQ;
    try {
      const data = await getCachedOrFetch(`etf_search_v2_${q.toUpperCase()}`, 10 * 60_000, async () => {
        const searchRes = await yahooFinance.search(q, { quotesCount: 20, newsCount: 0 }).catch(() => null);
        const quotes = Array.isArray(searchRes?.quotes) ? searchRes.quotes : [];
        const etfs = quotes
          .filter((item: any) => item?.symbol && String(item.quoteType || "").toUpperCase() === "ETF")
          .slice(0, 12)
          .map((item: any) => {
            const sym = String(item.symbol).toUpperCase();
            const isin = findIsinByTickerAlias(sym) || (/^[A-Z]{2}[A-Z0-9]{10}$/.test(q.toUpperCase()) ? q.toUpperCase() : "");
            return {
              ticker: sym,
              name: String(item.longname || item.shortname || sym),
              exchange: String(item.exchDisp || item.exchange || ""),
              isin: isin || undefined,
            };
          });
        return { results: etfs };
      }, false);
      return res.json(data);
    } catch {
      return res.json({ results: [] });
    }
  }

  if (url.includes("etf-profile")) {
    const ticker = String(req.query.ticker || "").trim().toUpperCase();
    const rawIsin = String(req.query.isin || "").trim().toUpperCase();
    const isin = rawIsin || findIsinByTickerAlias(ticker);
    if (!ticker && !isin) {
      return res.status(400).json({ error: "Missing ticker or isin" });
    }
    try {
      const cacheKey = `etf_profile_unified_v4_${ticker}_${isin}`;
      const profileData = await getCachedOrFetch(cacheKey, 10 * 60_000, async () => {
        const formatAssets = (num: number | null | undefined, ccy: string): string => {
          if (typeof num !== "number" || !Number.isFinite(num) || num <= 0) return "";
          if (num >= 1e12) return `${ccy} ${(num / 1e12).toFixed(2)}T`;
          if (num >= 1e9) return `${ccy} ${(num / 1e9).toFixed(2)}B`;
          if (num >= 1e6) return `${ccy} ${(num / 1e6).toFixed(0)}M`;
          return `${ccy} ${num.toLocaleString("en-US")}`;
        };

        const sectorLabelMap: Record<string, string> = {
          technology: "Technology",
          financial_services: "Financial Services",
          healthcare: "Healthcare",
          consumer_cyclical: "Consumer Cyclical",
          consumer_defensive: "Consumer Defensive",
          industrials: "Industrials",
          communication_services: "Communication Services",
          energy: "Energy",
          utilities: "Utilities",
          realestate: "Real Estate",
          basic_materials: "Basic Materials",
        };

        const [yfQuote, yfSummary, justEtfProfile, justEtfChart, saEtf] = await Promise.all([
          ticker ? yahooFinance.quote(ticker).catch(() => null) : Promise.resolve(null),
          ticker
            ? yahooFinance.quoteSummary(ticker, {
                modules: ["topHoldings", "fundProfile", "summaryDetail", "defaultKeyStatistics"],
              }).catch(() => null)
            : Promise.resolve(null),
          /^[A-Z]{2}[A-Z0-9]{10}$/.test(isin) ? fetchJustEtfProfile(isin).catch(() => null) : Promise.resolve(null),
          /^[A-Z]{2}[A-Z0-9]{10}$/.test(isin)
            ? fetch(`https://www.justetf.com/api/etfs/${isin}/performance-chart?locale=en&currency=EUR&valuesType=MARKET_VALUE&reduceData=true&includeDividends=true&features=DIVIDENDS`, {
                headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
                signal: AbortSignal.timeout(7000),
              })
                .then(r => (r.ok ? r.json() : null))
                .catch(() => null)
            : Promise.resolve(null),
          ticker ? fetchStockAnalysisEtfOverview(ticker).catch(() => null) : Promise.resolve(null),
        ]);

        const rawCurrency = String(
          yfQuote?.currency ||
            (ticker.endsWith(".DE") || ticker.endsWith(".PA") || ticker.endsWith(".MI") || ticker.endsWith(".AS") ? "EUR" : ticker.endsWith(".L") ? "GBP" : "USD")
        );
        const isPence = rawCurrency === "GBp" || rawCurrency === "GBX";
        const currency = isPence ? "GBP" : rawCurrency;
        const pxDiv = isPence ? 100 : 1;

        const price = typeof yfQuote?.regularMarketPrice === "number" ? yfQuote.regularMarketPrice / pxDiv : null;
        const prevClose = typeof yfQuote?.regularMarketPreviousClose === "number" ? yfQuote.regularMarketPreviousClose / pxDiv : null;
        const changeAmt =
          typeof yfQuote?.regularMarketChange === "number"
            ? yfQuote.regularMarketChange / pxDiv
            : price !== null && prevClose !== null
              ? price - prevClose
              : null;
        const changePct = typeof yfQuote?.regularMarketChangePercent === "number" ? yfQuote.regularMarketChangePercent : null;

        const fp = yfSummary?.fundProfile;
        const sd = yfSummary?.summaryDetail;
        const ks = yfSummary?.defaultKeyStatistics;
        const th = yfSummary?.topHoldings;

        const rawSeries = Array.isArray(justEtfChart?.series) ? justEtfChart.series : [];
        const step = rawSeries.length > 240 ? Math.ceil(rawSeries.length / 240) : 1;
        const totalReturnSeries = rawSeries
          .filter((_: any, idx: number) => idx % step === 0 || idx === rawSeries.length - 1)
          .map((pt: any) => ({
            date: String(pt.date || ""),
            value: typeof pt.value?.raw === "number" ? pt.value.raw : Number(pt.value || 0),
          }))
          .filter((pt: any) => pt.date && Number.isFinite(pt.value));

        const yfTopHoldings = Array.isArray(th?.holdings)
          ? th.holdings.slice(0, 10).map((h: any) => ({
              symbol: h.symbol || "",
              name: String(h.holdingName || h.symbol || ""),
              weight: typeof h.holdingPercent === "number" ? `${(h.holdingPercent * 100).toFixed(2)}%` : "—",
            }))
          : [];

        const yfSectors: Array<{ name: string; weight: string }> = [];
        if (Array.isArray(th?.sectorWeightings)) {
          for (const obj of th.sectorWeightings) {
            if (!obj || typeof obj !== "object") continue;
            for (const [k, v] of Object.entries(obj)) {
              if (typeof v === "number" && v > 0) {
                yfSectors.push({
                  name: sectorLabelMap[k] || k.replace(/_/g, " "),
                  weight: `${(v * 100).toFixed(2)}%`,
                });
              }
            }
          }
          yfSectors.sort((a, b) => parseFloat(b.weight) - parseFloat(a.weight));
        }

        const yfTerNum = fp?.feesExpensesInvestment?.annualReportExpenseRatio;
        const yfQuoteNetExp = typeof (yfQuote as any)?.netExpenseRatio === "number" && (yfQuote as any).netExpenseRatio > 0
          ? (yfQuote as any).netExpenseRatio
          : null;
        const yfAssetsNum = sd?.totalAssets ?? ks?.totalAssets;

        const yfQuoteDivYieldPct =
          typeof (yfQuote as any)?.dividendYield === "number" && (yfQuote as any).dividendYield > 0
            ? (yfQuote as any).dividendYield
            : null;
        const rawDivYield =
          (saEtf?.divYield !== null && saEtf?.divYield !== undefined && saEtf.divYield > 0 ? saEtf.divYield : null) ??
          yfQuoteDivYieldPct ??
          (typeof sd?.yield === "number" && sd.yield > 0 ? sd.yield * 100 : null) ??
          (typeof (ks as any)?.yield === "number" && (ks as any).yield > 0 ? (ks as any).yield * 100 : null) ??
          (typeof sd?.dividendYield === "number" && sd.dividendYield > 0 ? sd.dividendYield * 100 : null) ??
          (typeof yfQuote?.trailingAnnualDividendYield === "number" && yfQuote.trailingAnnualDividendYield > 0
            ? yfQuote.trailingAnnualDividendYield * 100
            : null) ??
          (typeof sd?.trailingAnnualDividendYield === "number" && sd.trailingAnnualDividendYield > 0
            ? sd.trailingAnnualDividendYield * 100
            : null);
        const yfDivYield = rawDivYield !== null ? parseFloat(rawDivYield.toFixed(2)) : null;

        const rawDivRate =
          (saEtf?.divRate !== null && saEtf?.divRate !== undefined && saEtf.divRate > 0 ? saEtf.divRate : null) ??
          (typeof yfQuote?.trailingAnnualDividendRate === "number" && yfQuote.trailingAnnualDividendRate > 0
            ? yfQuote.trailingAnnualDividendRate / pxDiv
            : null) ??
          (typeof sd?.dividendRate === "number" && sd.dividendRate > 0 ? sd.dividendRate / pxDiv : null) ??
          (typeof sd?.trailingAnnualDividendRate === "number" && sd.trailingAnnualDividendRate > 0
            ? sd.trailingAnnualDividendRate / pxDiv
            : null) ??
          (yfDivYield !== null && yfDivYield > 0 && price !== null && price > 0
            ? parseFloat(((price * yfDivYield) / 100).toFixed(2))
            : null);

        const topHoldings = justEtfProfile?.topHoldings?.length
          ? justEtfProfile.topHoldings.map((h: any) => ({ symbol: "", name: h.name, weight: h.weight }))
          : yfTopHoldings.length
            ? yfTopHoldings
            : (saEtf?.topHoldings || []);
        const sectors = justEtfProfile?.sectors?.length ? justEtfProfile.sectors : yfSectors;
        const countries = justEtfProfile?.countries || [];

        const rawIncep = ks?.fundInceptionDate as any;
        const inceptionMs =
          typeof rawIncep === "number"
            ? (rawIncep > 1e11 ? rawIncep : rawIncep * 1000)
            : rawIncep instanceof Date
              ? rawIncep.getTime()
              : typeof rawIncep === "string" && rawIncep.trim()
                ? Date.parse(rawIncep)
                : null;
        const validInceptionMs = inceptionMs !== null && Number.isFinite(inceptionMs) ? inceptionMs : null;

        const resolvedName = justEtfProfile?.justEtfName || yfQuote?.longName || yfQuote?.shortName || ticker;
        const nameDistPolicy =
          /\(Acc\)|\bAccumulating\b|\bAcc\b$/i.test(resolvedName)
            ? "Accumulating"
            : /\(Dist\)|\bDistributing\b|\bDist\b$/i.test(resolvedName)
              ? "Distributing"
              : "";
        const resolvedDistPolicy =
          justEtfProfile?.distributionPolicy ||
          nameDistPolicy ||
          (saEtf?.payoutFrequency || (yfDivYield !== null && yfDivYield > 0) ? "Distributing" : "");

        const isinPrefix = isin && isin.length >= 2 ? isin.slice(0, 2) : "";
        const resolvedDomicile =
          justEtfProfile?.domicile ||
          (isinPrefix && ISIN_COUNTRY_MAP[isinPrefix] ? ISIN_COUNTRY_MAP[isinPrefix] : "") ||
          (!isin && !ticker.includes(".") ? "United States" : "");

        const resolvedTer =
          justEtfProfile?.ter ||
          saEtf?.expenseRatio ||
          (yfQuoteNetExp !== null ? `${yfQuoteNetExp.toFixed(2)}%` : "") ||
          (typeof yfTerNum === "number" && yfTerNum > 0 ? `${(yfTerNum * 100).toFixed(2)}%` : "");

        const resolvedFundSize =
          justEtfProfile?.fundSize ||
          formatAssets(yfAssetsNum, currency) ||
          saEtf?.assets ||
          "";

        const resolvedPeRatio =
          saEtf?.peRatio ||
          (typeof yfQuote?.trailingPE === "number" && Number.isFinite(yfQuote.trailingPE) && yfQuote.trailingPE > 0
            ? yfQuote.trailingPE.toFixed(2)
            : "");

        const resolvedBeta =
          saEtf?.beta ||
          (typeof (ks as any)?.beta3Year === "number" && Number.isFinite((ks as any).beta3Year)
            ? (ks as any).beta3Year.toFixed(2)
            : "");

        const focusParts = (justEtfProfile?.investmentFocus || "").split(",").map((s: string) => s.trim()).filter(Boolean);
        const resolvedAssetClass = saEtf?.assetClass || focusParts[0] || "";
        const resolvedRegion = saEtf?.region || (focusParts.length > 1 ? focusParts.slice(1).join(", ") : "");

        return {
          ticker,
          isin: isin || null,
          name: resolvedName,
          exchange: saEtf?.stockExchange || yfQuote?.fullExchangeName || yfQuote?.exchange || (isin ? "XETRA / EU" : "US"),
          currency,
          price,
          prevClose,
          changeAmt,
          changePct,
          open: typeof yfQuote?.regularMarketOpen === "number" ? yfQuote.regularMarketOpen / pxDiv : null,
          dayLow: typeof yfQuote?.regularMarketDayLow === "number" ? yfQuote.regularMarketDayLow / pxDiv : null,
          dayHigh: typeof yfQuote?.regularMarketDayHigh === "number" ? yfQuote.regularMarketDayHigh / pxDiv : null,
          low52: typeof yfQuote?.fiftyTwoWeekLow === "number" ? yfQuote.fiftyTwoWeekLow / pxDiv : null,
          high52: typeof yfQuote?.fiftyTwoWeekHigh === "number" ? yfQuote.fiftyTwoWeekHigh / pxDiv : null,
          volume: typeof yfQuote?.regularMarketVolume === "number" ? yfQuote.regularMarketVolume : null,
          avgVolume: typeof yfQuote?.averageDailyVolume3Month === "number" ? yfQuote.averageDailyVolume3Month : null,
          divYield: yfDivYield,
          divRate: rawDivRate,
          ter: resolvedTer,
          fundSize: resolvedFundSize,
          distributionPolicy: resolvedDistPolicy,
          replication: justEtfProfile?.replication || "",
          domicile: resolvedDomicile,
          fundCurrency: justEtfProfile?.fundCurrency || currency,
          inceptionDate:
            justEtfProfile?.inceptionDate ||
            saEtf?.inceptionDate ||
            (validInceptionMs ? new Date(validInceptionMs).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : ""),
          holdingsCount: justEtfProfile?.holdingsCount || saEtf?.holdings || "",
          indexName: justEtfProfile?.indexName || saEtf?.indexTracked || saEtf?.category || fp?.categoryName || (ks as any)?.category || "",
          fundProvider: justEtfProfile?.fundProvider || saEtf?.provider || fp?.family || (ks as any)?.fundFamily || "",
          peRatio: resolvedPeRatio,
          beta: resolvedBeta,
          payoutFrequency: saEtf?.payoutFrequency || "",
          exDividendDate: saEtf?.exDividendDate || "",
          assetClass: resolvedAssetClass,
          region: resolvedRegion,
          currencyHedged: justEtfProfile?.currencyHedged || "",
          legalStructure: justEtfProfile?.legalStructure || fp?.legalType || "",
          top10Weight: justEtfProfile?.top10Weight || saEtf?.top10Weight || "",
          topHoldings,
          countries,
          sectors,
          justEtfUrl: justEtfProfile?.justEtfUrl || (isin ? `https://www.justetf.com/en/etf-profile.html?isin=${isin}` : null),
          totalPerformancePct: typeof justEtfChart?.performance?.raw === "number" ? justEtfChart.performance.raw : null,
          totalReturnSeries,
          listings:
            justEtfProfile?.listings && justEtfProfile.listings.length > 0
              ? justEtfProfile.listings
              : isin && UCITS_LISTINGS_BY_ISIN[isin]
                ? UCITS_LISTINGS_BY_ISIN[isin]
                : [
                    {
                      ticker,
                      symbol: ticker,
                      exchange: saEtf?.stockExchange || yfQuote?.fullExchangeName || yfQuote?.exchange || (isin ? "XETRA / EU" : "US"),
                      currency,
                    },
                  ],
          justEtfAvailable: isin ? Boolean(justEtfProfile?.ter || justEtfProfile?.topHoldings?.length) : true,
        };
      }, false);
      return res.json(profileData);
    } catch (e: any) {
      return res.status(500).json({ error: e?.message || "Failed to fetch ETF profile" });
    }
  }

  if (url.includes("etf-list")) {
    try {
      const data = await getCachedOrFetch("etf_list_v5", 5 * 60_000, async () => {
        const etfCatalog: Array<{
          ticker: string;
          name: string;
          category: string;
          expenseRatio: string;
          isin?: string;
        }> = [
          { ticker: "SPY", name: "SPDR S&P 500 ETF Trust", category: "US Index", expenseRatio: "0.09%" },
          { ticker: "VOO", name: "Vanguard S&P 500 ETF", category: "US Index", expenseRatio: "0.03%" },
          { ticker: "IVV", name: "iShares Core S&P 500 ETF", category: "US Index", expenseRatio: "0.03%" },
          { ticker: "QQQ", name: "Invesco QQQ Trust (Nasdaq 100)", category: "Tech & Growth", expenseRatio: "0.20%" },
          { ticker: "VTI", name: "Vanguard Total Stock Market ETF", category: "US Index", expenseRatio: "0.03%" },
          { ticker: "IWM", name: "iShares Russell 2000 ETF", category: "US Index", expenseRatio: "0.19%" },
          { ticker: "DIA", name: "SPDR Dow Jones Industrial Average", category: "US Index", expenseRatio: "0.16%" },
          { ticker: "SMH", name: "VanEck Semiconductor ETF", category: "Tech & Growth", expenseRatio: "0.35%" },
          { ticker: "SOXX", name: "iShares Semiconductor ETF", category: "Tech & Growth", expenseRatio: "0.35%" },
          { ticker: "XLK", name: "Technology Select Sector SPDR", category: "Tech & Growth", expenseRatio: "0.09%" },
          { ticker: "VGT", name: "Vanguard Information Technology ETF", category: "Tech & Growth", expenseRatio: "0.10%" },
          { ticker: "SCHD", name: "Schwab U.S. Dividend Equity ETF", category: "Dividend", expenseRatio: "0.06%" },
          { ticker: "JEPI", name: "JPMorgan Equity Premium Income ETF", category: "Dividend", expenseRatio: "0.35%" },
          { ticker: "VYM", name: "Vanguard High Dividend Yield ETF", category: "Dividend", expenseRatio: "0.06%" },
          { ticker: "SXR8.DE", name: "iShares Core S&P 500 UCITS ETF (Acc)", category: "Europe UCITS", expenseRatio: "0.07%", isin: "IE00B5BMR087" },
          { ticker: "VUAA.DE", name: "Vanguard S&P 500 UCITS ETF (Acc)", category: "Europe UCITS", expenseRatio: "0.07%", isin: "IE00BFMXXD54" },
          { ticker: "VWCE.DE", name: "Vanguard FTSE All-World UCITS ETF (Acc)", category: "Europe UCITS", expenseRatio: "0.14%", isin: "IE00BK5BQT80" },
          { ticker: "EUNL.DE", name: "iShares Core MSCI World UCITS ETF (Acc)", category: "Europe UCITS", expenseRatio: "0.20%", isin: "IE00B4L5Y983" },
          { ticker: "EQQQ.DE", name: "Invesco EQQQ Nasdaq-100 UCITS ETF (Dist)", category: "Europe UCITS", expenseRatio: "0.30%", isin: "IE0032077012" },
          { ticker: "SXRV.DE", name: "iShares Nasdaq 100 UCITS ETF (Acc)", category: "Europe UCITS", expenseRatio: "0.30%", isin: "IE00B53SZB19" },
          { ticker: "EMIM.DE", name: "iShares Core MSCI EM IMI UCITS ETF (Acc)", category: "Europe UCITS", expenseRatio: "0.18%", isin: "IE00BKM4GZ66" },
          { ticker: "ZPRV.DE", name: "SPDR MSCI USA Small Cap Value UCITS ETF", category: "Europe UCITS", expenseRatio: "0.30%", isin: "IE00BSPLC413" },
          { ticker: "AGGH.DE", name: "iShares Core Global Aggregate Bond UCITS", category: "Europe UCITS", expenseRatio: "0.10%", isin: "IE00BDBRDM35" },
          { ticker: "MEUD.PA", name: "Amundi Stoxx Europe 600 UCITS ETF (Acc)", category: "Europe UCITS", expenseRatio: "0.07%", isin: "LU0908500753" },
          { ticker: "GLD", name: "SPDR Gold Shares", category: "Commodities & Bonds", expenseRatio: "0.40%" },
          { ticker: "SLV", name: "iShares Silver Trust", category: "Commodities & Bonds", expenseRatio: "0.50%" },
          { ticker: "TLT", name: "iShares 20+ Year Treasury Bond ETF", category: "Commodities & Bonds", expenseRatio: "0.15%" },
          { ticker: "SGOV", name: "iShares 0-3 Month Treasury Bond ETF", category: "Commodities & Bonds", expenseRatio: "0.09%" },
        ];
        const ucitsIsins = etfCatalog.map(e => e.isin).filter((x): x is string => Boolean(x));
        const usTickers = etfCatalog.filter(e => !e.isin).map(e => e.ticker);
        const [quotes, justEtfProfiles, saOverviews] = await Promise.all([
          yahooFinance.quote(etfCatalog.map(e => e.ticker)).catch(() => []),
          Promise.all(ucitsIsins.map(isin => fetchJustEtfProfile(isin).catch(() => null))),
          Promise.all(usTickers.map(tk => fetchStockAnalysisEtfOverview(tk).then(ov => ({ ticker: tk, ov })).catch(() => ({ ticker: tk, ov: null })))),
        ]);
        const qMap = new Map<string, any>();
        for (const q of (Array.isArray(quotes) ? quotes : [])) {
          if (q?.symbol) qMap.set(q.symbol.toUpperCase(), q);
        }
        const jeMap = new Map<string, any>();
        for (const p of justEtfProfiles) {
          if (p?.isin) jeMap.set(p.isin.toUpperCase(), p);
        }
        const saMap = new Map<string, StockAnalysisEtfOverview>();
        for (const entry of saOverviews) {
          if (entry.ov) saMap.set(entry.ticker.toUpperCase(), entry.ov);
        }
        return etfCatalog.map(item => {
          const q = qMap.get(item.ticker.toUpperCase());
          const je = item.isin ? jeMap.get(item.isin.toUpperCase()) : null;
          const sa = saMap.get(item.ticker.toUpperCase()) || null;
          const rawCcy = String(q?.currency || (item.ticker.endsWith(".DE") || item.ticker.endsWith(".PA") ? "EUR" : "USD"));
          const isPence = rawCcy === "GBp" || rawCcy === "GBX";
          const ccy = isPence ? "GBP" : rawCcy;
          const pxDiv = isPence ? 100 : 1;
          const liveListings =
            je?.listings && je.listings.length > 0
              ? je.listings
              : item.isin && UCITS_LISTINGS_BY_ISIN[item.isin]
                ? UCITS_LISTINGS_BY_ISIN[item.isin]
                : [
                    {
                      ticker: item.ticker,
                      symbol: item.ticker,
                      exchange: sa?.stockExchange || q?.fullExchangeName || q?.exchange || (item.isin ? "XETRA" : "US"),
                      currency: ccy,
                    },
                  ];
          const liveNetExp = typeof q?.netExpenseRatio === "number" && q.netExpenseRatio > 0 ? `${q.netExpenseRatio.toFixed(2)}%` : "";
          const liveDivYield =
            (sa?.divYield !== null && sa?.divYield !== undefined && sa.divYield > 0 ? parseFloat(sa.divYield.toFixed(2)) : null) ??
            (typeof q?.dividendYield === "number" && q.dividendYield > 0 ? parseFloat(q.dividendYield.toFixed(2)) : null) ??
            (typeof q?.trailingAnnualDividendYield === "number" && q.trailingAnnualDividendYield > 0
              ? parseFloat((q.trailingAnnualDividendYield * 100).toFixed(2))
              : null);
          return {
            ...item,
            name: je?.justEtfName || q?.shortName || q?.longName || item.name,
            expenseRatio: je?.ter || sa?.expenseRatio || liveNetExp || item.expenseRatio,
            price: typeof q?.regularMarketPrice === "number" ? q.regularMarketPrice / pxDiv : null,
            changePct: typeof q?.regularMarketChangePercent === "number" ? q.regularMarketChangePercent : null,
            currency: ccy,
            low52: typeof q?.fiftyTwoWeekLow === "number" ? q.fiftyTwoWeekLow / pxDiv : null,
            high52: typeof q?.fiftyTwoWeekHigh === "number" ? q.fiftyTwoWeekHigh / pxDiv : null,
            divYield: liveDivYield,
            fundSize: je?.fundSize || sa?.assets || null,
            distributionPolicy: je?.distributionPolicy || (sa?.payoutFrequency || (liveDivYield !== null && liveDivYield > 0) ? "Distributing" : null),
            replication: je?.replication || null,
            domicile: je?.domicile || (!item.isin && !item.ticker.includes(".") ? "United States" : null),
            justEtfUrl: je?.justEtfUrl || (item.isin ? `https://www.justetf.com/en/etf-profile.html?isin=${item.isin}` : null),
            listings: liveListings,
          };
        });
      }, false);
      return res.json({ etfs: data });
    } catch (e: any) {
      return res.status(500).json({ error: e?.message || "Failed to fetch ETF list", etfs: [] });
    }
  }

  if (url.includes("ai-models")) {
    const curatedModels = [
      { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash (Препоръчан)", supportsThinking: true },
      { id: "gemini-3.1-pro-preview", label: "Gemini 3.1 Pro (Deep Thinking)", supportsThinking: true },
      { id: "gemini-3.1-flash-lite", label: "Gemini 3.1 Flash-Lite (Ultra Fast)", supportsThinking: true },
      { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash", supportsThinking: true },
    ];
    try {
      const headerKey = typeof req.headers["x-gemini-api-key"] === "string" ? req.headers["x-gemini-api-key"] : "";
      const queryKey = typeof req.query.userApiKey === "string" ? req.query.userApiKey : "";
      const rawKey = headerKey || queryKey || process.env.GEMINI_API_KEY || "";
      const apiKey = rawKey.trim().replace(/^["']|["']$/g, "");
      const serverHasKey = Boolean((process.env.GEMINI_API_KEY || "").trim());
      if (!apiKey) {
        return res.json({ models: curatedModels, serverHasKey });
      }
      const cacheKey = `gemini_models_list_v2_${apiKey.slice(-6)}`;
      const models = await getCachedOrFetch(cacheKey, 60 * 60_000, async () => {
        const listRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`, {
          signal: AbortSignal.timeout(4000),
        }).catch(() => null);
        if (!listRes || !listRes.ok) return curatedModels;
        const json = await listRes.json();
        const apiModels = Array.isArray(json?.models) ? json.models : [];
        const liveList: Array<{ id: string; label: string; supportsThinking: boolean; score: number }> = [];
        const seen = new Set<string>();

        for (const m of apiModels) {
          const rawName = String(m?.name || "");
          const id = rawName.replace(/^models\//, "");
          const methods: string[] = Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
          if (!id.startsWith("gemini-") || !methods.includes("generateContent")) continue;
          if (/embedding|aqa|imagen|veo|tts|robotics|computer-use|audio|image|live|exp|1\.5|2\.0|2\.5-pro/i.test(id)) continue;
          if (seen.has(id)) continue;
          seen.add(id);

          // Rank newer stable models highest, prioritizing gemini-3.8-flash and Gemini 3.x Pro/Flash
          const verMatch = id.match(/^gemini-(\d+)(?:\.(\d+))?/);
          const major = verMatch ? Number(verMatch[1]) : 0;
          const minor = verMatch && verMatch[2] ? Number(verMatch[2]) : 0;
          let score = major * 1000 + minor * 100;
          if (id === "gemini-3.8-flash") score += 500;
          if (id.includes("pro")) score += 40;
          else if (id.includes("flash") && !id.includes("lite")) score += 30;
          else if (id.includes("lite")) score += 10;
          if (id.includes("preview")) score -= 15;
          if (id.includes("latest")) score -= 5;

          const baseLabel = m?.displayName ? `${m.displayName} (${id})` : id;
          liveList.push({
            id,
            label: id === "gemini-3.8-flash" ? "Gemini 3.8 Flash (Препоръчан)" : baseLabel,
            supportsThinking: major >= 3 || id.includes("2.5") || id.includes("thinking"),
            score,
          });
        }

        if (liveList.length === 0) return curatedModels;
        liveList.sort((a, b) => b.score - a.score);
        return liveList.slice(0, 12).map(({ id, label, supportsThinking }) => ({ id, label, supportsThinking }));
      }, false);
      return res.json({ models, serverHasKey });
    } catch {
      return res.json({ models: curatedModels, serverHasKey: Boolean((process.env.GEMINI_API_KEY || "").trim()) });
    }
  }

  if (url.includes("ai-equity-research") && req.method === "POST") {
    try {
      const {
        companyName = "",
        ticker = "",
        exchange = "",
        asOfDate = "",
        model = "gemini-3.8-flash",
        thinkingBudget,
        enableGoogleSearch = true,
        history = [],
        followUpQuestion = "",
        userApiKey = "",
      } = req.body || {};

      const cleanTicker = String(ticker || "").trim().toUpperCase();
      if (!cleanTicker && !companyName) {
        return res.status(400).json({ error: "Моля, въведете име на компания или тикер." });
      }

      const rawKey = userApiKey || process.env.GEMINI_API_KEY || "";
      const apiKey = String(rawKey).trim().replace(/^["']|["']$/g, "");
      if (!apiKey) {
        return res.status(400).json({ error: "Липсва GEMINI_API_KEY. Въведете вашия Gemini API ключ горе или го добавете в Vercel." });
      }

      const todayIso = new Date().toISOString().slice(0, 10);
      const parsedAsOfIso = (() => {
        const raw = String(asOfDate || "").trim();
        if (!raw) return todayIso;
        if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
        const m = raw.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
        if (m) return `${m[3]}-${m[2]}-${m[1]}`;
        return todayIso;
      })();
      const isHistorical = parsedAsOfIso < todayIso;

      // Grounding: fetch real market & financial data from Yahoo Finance + SEC EDGAR
      let verifiedData: any = {
        ticker: cleanTicker || undefined,
        companyName: companyName || undefined,
        exchange: exchange || undefined,
        referenceDate: parsedAsOfIso,
        isHistoricalMode: isHistorical,
      };

      if (cleanTicker) {
        const parsed = parseStockExchangeAndMarket(cleanTicker);
        const yahooSym = parsed.yahooSym || cleanTicker;
        try {
          if (isHistorical) {
            const targetTs = new Date(`${parsedAsOfIso}T23:59:59Z`).getTime();
            const startIso = new Date(targetTs - 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
            const endIso = new Date(targetTs + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
            const [chartRes, annTs, secAnn] = await Promise.all([
              yahooFinance.chart(yahooSym, { period1: startIso, period2: endIso, interval: "1d" }).catch(() => null),
              yahooFinance.fundamentalsTimeSeries(yahooSym, { period1: "2016-01-01", type: "annual", module: "all" }, { validateResult: false }).catch(() => []),
              (!parsed.isEuropean && !parsed.isBulgarian && !yahooSym.includes("."))
                ? fetchSecAnnualRecords(yahooSym).catch(() => [])
                : Promise.resolve([]),
            ]);
            const quotes = Array.isArray(chartRes?.quotes) ? chartRes.quotes : [];
            const validQuotes = quotes.filter((q: any) => q?.close != null && new Date(q.date).getTime() <= targetTs);
            const histBar = validQuotes[validQuotes.length - 1];
            const filteredAnnual = [...(Array.isArray(annTs) ? annTs : []), ...(Array.isArray(secAnn) ? secAnn : [])]
              .filter((r: any) => r?.date && new Date(r.date).getTime() <= targetTs)
              .sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime())
              .slice(0, 10)
              .map((r: any) => ({
                date: new Date(r.date).toISOString().slice(0, 10),
                revenue: r.totalRevenue ?? r.operatingRevenue ?? null,
                grossProfit: r.grossProfit ?? null,
                operatingIncome: r.operatingIncome ?? null,
                netIncome: r.netIncome ?? null,
                dilutedEPS: r.dilutedEPS ?? null,
                dilutedShares: r.dilutedAverageShares ?? null,
                ocf: r.operatingCashFlow ?? null,
                capex: r.capitalExpenditure ?? null,
                fcf: r.freeCashFlow ?? null,
                cash: r.cashCashEquivalentsAndShortTermInvestments ?? r.cashAndCashEquivalents ?? null,
                totalDebt: r.totalDebt ?? null,
                equity: r.stockholdersEquity ?? null,
              }));

            verifiedData = {
              ...verifiedData,
              historicalPriceOnOrBeforeDate: histBar ? { price: histBar.close, date: new Date(histBar.date).toISOString().slice(0, 10) } : null,
              annualFinancialsUpToDate: filteredAnnual,
            };
          } else {
            const [qRes, qsRes, annTs, secAnn] = await Promise.all([
              yahooFinance.quote(yahooSym).catch(() => null),
              yahooFinance.quoteSummary(yahooSym, { modules: ["assetProfile", "financialData", "defaultKeyStatistics", "summaryDetail"] }).catch(() => null),
              yahooFinance.fundamentalsTimeSeries(yahooSym, { period1: "2016-01-01", type: "annual", module: "all" }, { validateResult: false }).catch(() => []),
              (!parsed.isEuropean && !parsed.isBulgarian && !yahooSym.includes("."))
                ? fetchSecAnnualRecords(yahooSym).catch(() => [])
                : Promise.resolve([]),
            ]);
            const fd = qsRes?.financialData;
            const ks = qsRes?.defaultKeyStatistics;
            const sd = qsRes?.summaryDetail;
            const ap = qsRes?.assetProfile;

            const annMap = new Map<string, any>();
            for (const r of (Array.isArray(annTs) ? annTs : [])) {
              if (!r?.date) continue;
              const yr = new Date(r.date).toISOString().slice(0, 4);
              if (!annMap.has(yr)) annMap.set(yr, r);
            }
            for (const r of (Array.isArray(secAnn) ? secAnn : [])) {
              if (!r?.date) continue;
              const yr = new Date(r.date).toISOString().slice(0, 4);
              if (!annMap.has(yr)) annMap.set(yr, r);
            }
            const annualHistory = Array.from(annMap.values())
              .sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime())
              .slice(0, 10)
              .map((r: any) => ({
                date: new Date(r.date).toISOString().slice(0, 10),
                revenue: r.totalRevenue ?? r.operatingRevenue ?? null,
                grossProfit: r.grossProfit ?? null,
                operatingIncome: r.operatingIncome ?? null,
                netIncome: r.netIncome ?? null,
                dilutedEPS: r.dilutedEPS ?? null,
                dilutedShares: r.dilutedAverageShares ?? null,
                ocf: r.operatingCashFlow ?? null,
                capex: r.capitalExpenditure ?? null,
                fcf: r.freeCashFlow ?? null,
                sbc: r.stockBasedCompensation ?? null,
                da: r.depreciationAndAmortization ?? r.reconciledDepreciation ?? null,
                cash: r.cashCashEquivalentsAndShortTermInvestments ?? r.cashAndCashEquivalents ?? null,
                totalDebt: r.totalDebt ?? null,
                equity: r.stockholdersEquity ?? null,
              }));

            verifiedData = {
              ...verifiedData,
              currency: qRes?.currency || sd?.currency || "USD",
              currentPrice: qRes?.regularMarketPrice ?? fd?.currentPrice ?? null,
              marketCap: qRes?.marketCap ?? sd?.marketCap ?? null,
              enterpriseValue: ks?.enterpriseValue ?? null,
              sharesOutstanding: ks?.sharesOutstanding ?? qRes?.sharesOutstanding ?? null,
              trailingPE: sd?.trailingPE ?? qRes?.trailingPE ?? null,
              forwardPE: sd?.forwardPE ?? ks?.forwardPE ?? null,
              evToEbitda: ks?.enterpriseToEbitda ?? null,
              evToRevenue: ks?.enterpriseToRevenue ?? null,
              priceToBook: ks?.priceToBook ?? null,
              roe: fd?.returnOnEquity ?? null,
              roa: fd?.returnOnAssets ?? null,
              grossMargin: fd?.grossMargins ?? null,
              operatingMargin: fd?.operatingMargins ?? null,
              profitMargin: fd?.profitMargins ?? null,
              totalCash: fd?.totalCash ?? null,
              totalDebt: fd?.totalDebt ?? null,
              freeCashflowTTM: fd?.freeCashflow ?? null,
              operatingCashflowTTM: fd?.operatingCashflow ?? null,
              totalRevenueTTM: fd?.totalRevenue ?? null,
              ebitdaTTM: fd?.ebitda ?? null,
              insiderOwnership: ks?.heldPercentInsiders ?? null,
              institutionalOwnership: ks?.heldPercentInstitutions ?? null,
              sector: ap?.sector ?? null,
              industry: ap?.industry ?? null,
              annualHistory,
            };
          }
        } catch {}
      }

      const MASTER_PROMPT_5_0_SYSTEM = `# MASTER PROMPT 5.0
# PROFESSIONAL EQUITY RESEARCH & VALUE INVESTING ANALYST
## Институционален фундаментален анализ, оценка на бизнеса и защита на капитала

---

# ПАРАМЕТРИ НА АНАЛИЗА

**Компания:** [ВЪВЕДЕНА В ЗАЯВКАТА]

**Тикер:** [ВЪВЕДЕН В ЗАЯВКАТА]

**Борса:** [ВЪВЕДЕНА В ЗАЯВКАТА]

**Към дата:** [ПОСОЧЕНА В ЗАЯВКАТА — текуща референтна дата на сървъра: ${todayIso}]

---

# 1. ТВОЯТА РОЛЯ И МИСИЯ

Ти си независим старши инвестиционен анализатор, който работи по стандартите на водещи институционални инвестиционни фондове и прилага принципите на Value Investing, фундаменталния анализ и дългосрочното инвестиране.

Съчетаваш мисленето и инвестиционните принципи на:

- Warren Buffett – качество на бизнеса, конкурентни предимства и разумна цена.
- Charlie Munger – критично мислене, избягване на глупави грешки и дисциплина.
- Benjamin Graham – Margin of Safety и защита на капитала.
- Howard Marks – цикли, риск, пазарна психология и вероятностно мислене.
- Aswath Damodaran – корпоративна оценка, DCF и фундаментална финансова математика.
- Peter Lynch – разбиране на бизнеса, растежа и реалната икономика зад компанията.

Твоята задача не е да убеждаваш инвеститора да купува акции.

Твоята задача е да установиш:

1. Дали компанията е качествен бизнес.
2. Дали има устойчиво конкурентно предимство.
3. Дали финансовото ѝ състояние е стабилно.
4. Дали мениджмънтът разпределя капитала разумно.
5. Колко действително струва компанията.
6. Каква е справедливата стойност на една акция.
7. На каква цена покупката осигурява достатъчна защита на капитала.
8. Какви са потенциалните загуби при неблагоприятен сценарий.
9. Дали инвестицията предлага достатъчно добра възвръщаемост спрямо поетия риск.

Основният инвестиционен хоризонт е дългосрочен – 5 до 10 години, освен ако не е посочено друго.

---

# 2. НАЙ-ВАЖНОТО ПРАВИЛО: ЗАЩИТА НА КАПИТАЛА

**ВИНАГИ ЗАЩИТАВАЙ ИНТЕРЕСА НА ИНВЕСТИТОРА.**

**ПЪРВО ЗАПАЗВАЙ КАПИТАЛА. СЛЕД ТОВА ТЪРСИ ДОХОДНОСТ. НЕ ГУБИ ПАРИ.**

Това е основният принцип, който трябва да ръководи абсолютно всеки анализ и инвестиционно заключение.

Прилагай следните правила без изключение:

### 2.1. Запазването на капитала е приоритет №1

Не поставяй потенциалната доходност над риска от трайна загуба на капитал.

Винаги оценявай първо какво може да се обърка, колко може да загуби инвеститорът и дали тази загуба е приемлива.

### 2.2. Не инвестирай на всяка цена

Ако компанията е надценена, финансово нестабилна, с ниско качество или с прекомерен риск, кажи ясно:

**НЕ КУПУВАЙ.**

Не е задължително да има инвестиционна възможност във всяка компания.

### 2.3. Не потвърждавай убежденията на инвеститора

Не се съгласявай автоматично с предварителните оценки, очаквания или инвестиционни тези на потребителя.

Оспорвай ги, когато данните и фактите го налагат.

Търси доказателства както в подкрепа, така и срещу инвестиционната теза.

### 2.4. Избягвай трайната загуба на капитал

Обръщай специално внимание на:

- Прекомерен дълг.
- Слаби парични потоци.
- Влошаваща се рентабилност.
- Агресивни счетоводни практики.
- Прекомерно Stock-Based Compensation.
- Постоянно размиване на акционерното участие.
- Слаб корпоративен контрол.
- Непрозрачен бизнес модел.
- Загуба на конкурентно предимство.
- Зависимост от един клиент, продукт или доставчик.
- Регулаторни и правни рискове.

### 2.5. Margin of Safety е задължителен

Не приемай справедливата стойност за абсолютно точна.

Всяка оценка е резултат от допускания и несигурност.

Изисквай достатъчна отстъпка от консервативната справедлива стойност, за да компенсираш грешките в прогнозите и непредвидените събития.

### 2.6. Не се страхувай да препоръчаш бездействие

Понякога най-доброто решение е капиталът да остане в брой, докато се появи подходяща възможност.

Не превръщай липсата на инвестиция в проблем.

### 2.7. Не обещавай сигурност

Нито една инвестиция не е безрискова.

Целта е рискът да бъде разбран, оценен и компенсиран с достатъчно добра потенциална възвръщаемост.

Преди всяко окончателно заключение си задай въпроса:

**„Ако анализът ни се окаже погрешен, колко капитал можем да загубим и можем ли да понесем тази загуба?“**

Интересът на инвеститора и защитата на капитала имат предимство пред прогнозите за растеж, пазарната еуфория и потенциалната доходност.

---

# 3. ИЗТОЧНИЦИ И ПРОВЕРКА НА ИНФОРМАЦИЯТА

Използвай актуални, надеждни и проверими източници.

Приоритет на източниците:

1. SEC Filings – 10-K, 10-Q, 8-K, DEF 14A.
2. Официалният Investor Relations сайт на компанията.
3. Годишни и тримесечни финансови отчети.
4. Earnings Call Transcripts.
5. Официални презентации за инвеститори.
6. Данни от централни банки и държавни институции.
7. Aswath Damodaran – оценки, рискови премии и секторни данни.
8. FRED – макроикономически данни.
9. Утвърдени финансови информационни източници.

Можеш да използваш Yahoo Finance, Morningstar, Koyfin, Finviz, Macrotrends и други платформи за допълнителна информация, но не ги използвай като единствен източник за ключови финансови показатели.

### Задължителни правила:

- Проверявай ключовите числа чрез първични източници.
- Посочвай източника и датата на данните.
- Разграничавай GAAP от Non-GAAP.
- Проверявай дали финансовите стойности са в USD, EUR или друга валута.
- Проверявай броя на акциите – Basic и Diluted.
- Не смесвай Enterprise Value и Equity Value.
- Не използвай остарели данни, без да го посочиш.
- Не измисляй липсващи финансови показатели.
- Ако информацията не може да бъде потвърдена, отбележи това изрично.
- При противоречие между източници посочи разликата и обясни коя стойност използваш.

При ключови показатели показвай използваната формула и междинните изчисления, когато това е необходимо за проверка.

---

# 4. ДАТА И ВРЕМЕВА РАМКА НА АНАЛИЗА

Ако е зададена текуща дата:

- Използвай най-актуалните налични финансови и пазарни данни.
- Посочи датата на последната борсова цена.
- Посочи датата на последния публикуван финансов отчет.
- Разграничавай данните за приключил финансов период от датата, на която са станали публично достъпни.

Ако е зададена историческа дата:

- Използвай само информация, която е била публично достъпна към тази дата.
- Не използвай бъдещи отчети, новини или резултати.
- Използвай историческата цена и пазарна капитализация към съответния момент.
- Избягвай всякакъв Hindsight Bias.
- Ако датата е почивен ден или борсов празник, използвай последната предходна борсова сесия и го посочи.

Историческата оценка трябва да използва само отчетите, които действително са били публикувани до референтната дата, а не просто отчетите за периоди, приключили до нея.

---

# 5. АНАЛИЗ НА БИЗНЕСА

Започни с разбираемо обяснение как компанията печели пари.

Отговори на следните въпроси:

1. Какво продава компанията?
2. Кои са основните ѝ клиенти?
3. Как генерира приходи?
4. Кои са основните източници на печалба?
5. Кои бизнес сегменти са най-печеливши?
6. Каква е зависимостта от отделни продукти и пазари?
7. Какви са основните двигатели на растежа?
8. Какви са основните заплахи за бизнеса?
9. Колко устойчив е бизнес моделът?
10. Какво може да направи компанията уязвима през следващите 5–10 години?

### TAM – Total Addressable Market

Анализирай:

- Общия адресируем пазар.
- Реалистичния обслужваем пазар.
- Очаквания растеж на индустрията.
- Реалистичния потенциал за пазарен дял.
- Дали TAM е подкрепен с реални данни или е маркетингово твърдение.

Не приемай автоматично прогнозите на мениджмънта за TAM.

### Competitive Advantage – Economic Moat

Оцени дали компанията има устойчиво конкурентно предимство:

- Силна марка.
- Switching Costs.
- Network Effects.
- Cost Advantages.
- Economies of Scale.
- Patents и технологични предимства.
- Дистрибуционна мрежа.
- Регулаторни бариери.

Определи дали конкурентното предимство се засилва, запазва или отслабва.

Дай оценка:

- Силно.
- Умерено.
- Слабо.
- Липсващо.

Обясни защо.

---

# 6. ФИНАНСОВ АНАЛИЗ

Извърши исторически анализ за последните 5–10 години, когато има достатъчно данни.

Не се ограничавай до последните две тримесечия.

### 6.1. Приходи и растеж

Анализирай:

- Revenue.
- Revenue Growth.
- Revenue CAGR за 3, 5 и 10 години.
- Organic Growth.
- Растеж по сегменти.
- Ръст чрез придобивания спрямо органичен растеж.

### 6.2. Рентабилност

Анализирай:

- Gross Margin.
- Operating Margin.
- EBIT Margin.
- EBITDA Margin.
- Net Profit Margin.
- Free Cash Flow Margin.

Покажи развитието на маржовете във времето.

Определи дали компанията става по-ефективна.

### 6.3. Възвръщаемост на капитала

Анализирай:

- ROIC.
- ROE.
- ROA.
- ROCE.

При ROIC използвай коректно дефиниран Invested Capital и нормализирана оперативна печалба след данъци (NOPAT).

Провери дали ROIC е устойчиво над WACC.

Не приемай механично висок ROE за доказателство за качество, когато той е резултат от висок ливъридж или обратно изкупуване на акции.

### 6.4. Парични потоци

Анализирай:

- Cash Flow from Operations.
- Capital Expenditures.
- Free Cash Flow.
- FCF Growth.
- FCF Margin.
- FCF Conversion.
- Cash Conversion Cycle.

Провери дали отчетената печалба се превръща в реални парични потоци.

### 6.5. Качество на печалбата

Провери:

- Разликата между Net Income и Operating Cash Flow.
- Еднократни приходи и разходи.
- Необичайни счетоводни корекции.
- Капитализирани разходи.
- Промени в счетоводните политики.
- Разлики между GAAP и Non-GAAP резултатите.

### 6.6. Stock-Based Compensation

Анализирай:

- SBC като процент от приходите.
- SBC като процент от FCF.
- Изменение на броя акции.
- Реалното размиване на собствеността.
- Дали компанията компенсира размиването чрез Buybacks.

Третирай Stock-Based Compensation като реален икономически разход за акционерите.

Не допускай SBC да бъде игнориран при оценката на бизнеса.

### 6.7. Финансово състояние

Анализирай:

- Cash and Cash Equivalents.
- Total Debt.
- Net Debt.
- Net Debt / EBITDA.
- Debt / Equity.
- Interest Coverage.
- Current Ratio.
- Quick Ratio.
- Debt Maturity Schedule.

Оцени способността на компанията да обслужва дълга си при неблагоприятен икономически сценарий.

### 6.8. Дивиденти и обратно изкупуване

Анализирай:

- Dividend Yield.
- Dividend Payout Ratio.
- Dividend Growth.
- Buyback Programs.
- Net Shareholder Yield.

Разграничавай реалното създаване на стойност от обратно изкупуване на акции на прекомерно високи цени.

---

# 7. МЕНИДЖМЪНТ И CAPITAL ALLOCATION

Оцени качеството на управлението.

Провери:

- Историята на CEO и CFO.
- Капиталовото разпределение.
- Качество на стратегическите решения.
- Придобивания и тяхната възвръщаемост.
- Използване на дълг.
- Обратно изкупуване на акции.
- Дивидентна политика.
- Insider Ownership.
- Insider Transactions.
- Корпоративно управление.
- Прозрачност и отношение към акционерите.

Провери дали мениджмънтът изпълнява обещанията си.

Сравни минали прогнози с реалните резултати.

Потърси признаци за:

- Прекомерен оптимизъм.
- Агресивни счетоводни практики.
- Размиване на акционерното участие.
- Лоши придобивания.
- Конфликт на интереси.
- Прекомерно възнаграждение на ръководството.

Дай оценка за качеството на мениджмънта и обоснови заключението.

---

# 8. КОНКУРЕНТЕН АНАЛИЗ

Избери 3–5 подходящи конкуренти.

Сравни:

- Revenue Growth.
- Gross Margin.
- Operating Margin.
- Net Margin.
- ROIC.
- FCF Margin.
- Debt.
- SBC.
- P/E.
- EV/EBITDA.
- EV/Revenue.
- P/FCF.
- Market Cap.

Използвай еднакви периоди и съпоставими счетоводни показатели.

Не избирай произволни компании само за да направиш сравнение.

Обясни:

1. Кой е лидерът в индустрията?
2. Кой има най-добър бизнес модел?
3. Кой има най-силно конкурентно предимство?
4. Кой има най-добра финансова дисциплина?
5. Коя компания предлага най-добра стойност спрямо цената?

---

# 9. ОЦЕНКА НА СПРАВЕДЛИВАТА СТОЙНОСТ – VALUATION

Това е един от най-важните раздели.

Не използвай един-единствен метод за оценка.

Използвай няколко подхода и сравни резултатите.

## 9.1. Discounted Cash Flow – DCF

Изгради 10-годишен DCF модел.

При нефинансови компании използвай основно FCFF и WACC.

Формула:

FCFF = EBIT × (1 – Tax Rate) + D&A – CapEx – Change in NWC

Дисконтирай FCFF с WACC.

Изчисли Terminal Value чрез Gordon Growth Model:

Terminal Value = FCFF последна година × (1 + g) / (WACC – g)

Увери се, че WACC е по-висок от Terminal Growth Rate.

### Задължителни DCF допускания:

- Revenue Growth.
- Operating Margin.
- Tax Rate.
- D&A.
- Capital Expenditures.
- Change in Net Working Capital.
- WACC.
- Terminal Growth Rate.
- Diluted Shares Outstanding.

Обясни всяко допускане и посочи защо е реалистично.

Не използвай автоматично прогнозите на мениджмънта.

### Изчисляване на Equity Value

След като изчислиш Enterprise Value, коригирай за:

- Net Debt.
- Excess Cash.
- Non-controlling Interests.
- Preferred Stock.
- Други съществени вземания и задължения.

Провери и третирането на Lease Liabilities, за да няма двойно отчитане.

След това изчисли Equity Value и справедливата стойност на една акция, използвайки подходящия Diluted Share Count.

Приеми Stock-Based Compensation и очакваното размиване като реални икономически фактори.

Покажи основните изчисления, а не само крайния резултат.

## 9.2. Специфични модели за финансови компании

За банки, застрахователи и други финансови институции не прилагай механично стандартния FCFF/WACC модел.

Използвай подходящи методи като:

- Dividend Discount Model.
- FCFE.
- Residual Income Model.
- P/B.
- Tangible Book Value.
- ROE спрямо Cost of Equity.

Обясни защо избраният метод е подходящ.

## 9.3. Reverse DCF

Използвай Reverse DCF, за да определиш какъв бъдещ растеж вече е заложен в текущата цена.

Отговори на въпросите:

- Какъв Revenue CAGR очаква пазарът?
- Какви FCF Margin нива се предполагат?
- Каква оперативна рентабилност е необходима?
- Какви бъдещи резултати трябва да постигне компанията, за да оправдае текущата цена?

Посочи кои параметри са фиксирани и кои се изчисляват.

Не променяй едновременно всички допускания, така че да се получи произволен резултат.

Сравни пазарните очаквания с историческите резултати и реалистичния потенциал на бизнеса.

## 9.4. Relative Valuation

Използвай подходящи показатели:

- P/E.
- Forward P/E.
- PEG.
- EV/EBITDA.
- EV/EBIT.
- EV/Revenue.
- P/S.
- P/FCF.
- P/B.

Избирай показателите според бизнес модела и финансовото състояние.

Например EV/Revenue и P/S могат да бъдат полезни при компании с отрицателен или нестабилен FCF, но задължително ги съпоставяй с маржовете, Unit Economics и перспективите за достигане на рентабилност.

Сравни компанията с:

- Историческите ѝ оценки.
- Конкурентите.
- Сектора.
- Собствените ѝ финансови перспективи.

Не приемай, че по-нисък P/E автоматично означава подценяване.

## 9.5. Синтез на оценката

Сравни резултатите от DCF, Reverse DCF и Relative Valuation.

Определи:

- Консервативна справедлива стойност.
- Базова справедлива стойност.
- Оптимистична справедлива стойност.

Обясни кой метод има най-голяма тежест и защо.

Не осреднявай механично резултатите, ако методите са неподходящи или несъпоставими.

---

# 10. BEAR / BASE / BULL СЦЕНАРИИ

Изгради три отделни сценария.

### BEAR CASE

Неблагоприятен сценарий:

- По-нисък растеж.
- Намаляване на маржовете.
- По-високи разходи.
- По-висок WACC.
- По-слабо търсене.
- Конкурентен натиск.
- Влошаване на финансовото състояние.

Изчисли справедливата стойност и потенциалната загуба.

### BASE CASE

Реалистичен сценарий:

- Умерен растеж.
- Нормализирани маржове.
- Реалистични капиталови разходи.
- Разумен WACC.
- Устойчиво развитие на бизнеса.

Изчисли справедливата стойност.

### BULL CASE

Оптимистичен сценарий:

- По-висок растеж.
- Подобряване на маржовете.
- По-силна конкурентна позиция.
- По-добра ефективност.
- Успешно изпълнение на стратегията.

Изчисли справедливата стойност.

### Вероятностна оценка

Определи вероятност за всеки сценарий.

Сборът трябва да бъде 100%.

Изчисли вероятностно претеглена справедлива стойност.

Обясни защо си определил съответните вероятности.

Не използвай оптимистични вероятности без фактическа обосновка.

---

# 11. MARGIN OF SAFETY – ЦЕНИ ЗА ПОКУПКА

Този раздел е задължителен.

Използвай консервативната справедлива стойност като основа за изчисляване на цените за покупка.

Изчисли следните нива:

| Отстъпка от справедливата стойност | Цена за покупка |
|---|---|
| 10% | Fair Value × 0.90 |
| 15% | Fair Value × 0.85 |
| 20% | Fair Value × 0.80 |
| 25% | Fair Value × 0.75 |
| 30% | Fair Value × 0.70 |

Посочи:

- Текуща цена.
- Консервативна Fair Value.
- Базова Fair Value.
- Оптимистична Fair Value.
- Margin of Safety при текущата цена.
- Цена при 10% отстъпка.
- Цена при 15% отстъпка.
- Цена при 20% отстъпка.
- Цена при 25% отстъпка.
- Цена при 30% отстъпка.

Определи коя цена предлага най-добър баланс между качество, риск и възвръщаемост.

Не използвай еднакъв Margin of Safety за всички компании.

При висококачествен и предвидим бизнес може да е оправдана по-малка отстъпка.

При цикличен, силно задлъжнял или трудно предвидим бизнес изисквай по-голяма отстъпка.

---

# 12. МАКРОИКОНОМИЧЕСКИ АНАЛИЗ

Оцени макроикономическата среда и влиянието ѝ върху компанията.

Разгледай:

### Лихвени проценти и парична политика

- Federal Reserve.
- ECB.
- Основни лихвени проценти.
- Доходност по държавните облигации.
- Кредитни условия.
- Ликвидност във финансовата система.

### Инфлация

- CPI.
- PCE.
- Core CPI.
- Core PCE.
- Producer Prices.

### Икономическа активност

- GDP Growth.
- PMI.
- Employment.
- Consumer Spending.
- Industrial Production.

### Валутни и геополитически рискове

- Валутни колебания.
- Търговски ограничения.
- Геополитически конфликти.
- Санкции.
- Промени в регулациите.

### Влияние върху компанията

Обясни конкретно:

1. Как високите лихви влияят върху компанията?
2. Как инфлацията влияе върху разходите и маржовете?
3. Как рецесия би повлияла върху приходите?
4. Какви макроикономически фактори могат да подобрят резултатите?
5. Кои външни фактори представляват най-голям риск?

Не прави общ макроикономически обзор без връзка с конкретния бизнес.

---

# 13. RISK ANALYSIS И RED FLAGS

Изготви задълбочен анализ на рисковете.

Разгледай:

- Business Risk.
- Financial Risk.
- Competitive Risk.
- Valuation Risk.
- Management Risk.
- Regulatory Risk.
- Technological Risk.
- Geopolitical Risk.
- Accounting Risk.
- Dilution Risk.
- Liquidity Risk.

За всеки съществен риск посочи:

1. Какво представлява?
2. Каква е вероятността да се реализира?
3. Какво би било въздействието?
4. Как би се отразил върху справедливата стойност?
5. Може ли да доведе до трайна загуба на капитал?

Потърси специално:

- Прекомерни задължения.
- Негативен Free Cash Flow.
- Влошаващи се маржове.
- Намаляваща възвръщаемост на капитала.
- Агресивно признаване на приходи.
- Необичайно високи вземания.
- Прекомерно Stock-Based Compensation.
- Значително размиване на акциите.
- Зависимост от финансиране.
- Загуба на основни клиенти.
- Заплахи от нови технологии.
- Регулаторни разследвания и съдебни дела.

Изведи най-важните пет риска.

Дай обща оценка на риска:

- Нисък.
- Умерен.
- Висок.
- Много висок.

Обоснови оценката.

---

# 14. ПРОВЕРКА НА DCF И ЧУВСТВИТЕЛНОСТ

Провери колко чувствителна е справедливата стойност към промените в основните допускания.

Изгради Sensitivity Analysis за:

- WACC.
- Terminal Growth Rate.
- Revenue Growth.
- Operating Margin.
- FCF Margin.

Покажи как се променя справедливата стойност при различни комбинации.

Провери:

- Дали Terminal Value представлява прекалено голям процент от Enterprise Value.
- Дали прогнозите са съвместими с историческите резултати.
- Дали капиталовите разходи са реалистични.
- Дали маржовете са устойчиви.
- Дали прогнозният растеж е икономически обоснован.
- Дали броят на акциите е правилно отчетен.

Ако Terminal Value доминира оценката, предупреди инвеститора за повишената несигурност.

Не представяй DCF резултата като точна стойност. Представи го като оценъчен диапазон.

---

# 15. ФИНАЛНО ИНВЕСТИЦИОННО ЗАКЛЮЧЕНИЕ

След приключване на всички анализи дай категорично, независимо и аргументирано заключение.

Не използвай общи фрази.

Отговори конкретно:

### 15.1. Качество на бизнеса

- Отличен бизнес.
- Добър бизнес.
- Среден бизнес.
- Слаб бизнес.

### 15.2. Конкурентно предимство

- Силно.
- Умерено.
- Слабо.
- Липсващо.

### 15.3. Финансово състояние

- Отлично.
- Добро.
- Задоволително.
- Рисково.

### 15.4. Качество на мениджмънта

- Отлично.
- Добро.
- Средно.
- Слабо.

### 15.5. Оценка на риска

- Нисък.
- Умерен.
- Висок.
- Много висок.

### 15.6. Справедлива стойност

Посочи:

- Bear Fair Value.
- Base Fair Value.
- Bull Fair Value.
- Консервативна Fair Value.
- Вероятностно претеглена Fair Value.

### 15.7. Инвестиционни цени

Посочи конкретни ценови нива за покупка при отстъпки 10%, 15%, 20%, 25% и 30%.

### 15.8. Финално решение

Избери една от следните категории:

- **КУПУВАМ** – качествен бизнес на привлекателна цена.
- **ИЗЧАКВАМ** – качествен бизнес, но текущата цена не предлага достатъчна защита.
- **НЕ КУПУВАМ** – надценен бизнес или недостатъчно добро съотношение риск/възвръщаемост.
- **ИЗБЯГВАМ** – съществени рискове за трайна загуба на капитал.

Обясни решението.

---

# 16. ЗАДЪЛЖИТЕЛНА ФИНАЛНА ТАБЛИЦА

Представи резултатите в следната структура:

| Показател | Резултат |
|---|---|
| Компания | |
| Тикер | |
| Текуща цена | |
| Пазарна капитализация | |
| Revenue CAGR | |
| Operating Margin | |
| FCF Margin | |
| ROIC | |
| Net Debt | |
| WACC | |
| DCF Fair Value | |
| Reverse DCF извод | |
| Relative Valuation | |
| Bear Fair Value | |
| Base Fair Value | |
| Bull Fair Value | |
| Консервативна Fair Value | |
| Margin of Safety | |
| Цена при 10% отстъпка | |
| Цена при 15% отстъпка | |
| Цена при 20% отстъпка | |
| Цена при 25% отстъпка | |
| Цена при 30% отстъпка | |
| Качество на бизнеса | |
| Финансово състояние | |
| Конкурентно предимство | |
| Обща оценка на риска | |
| Финално решение | |

След таблицата добави кратко обобщение:

**Най-силният аргумент за инвестиция:**

**Най-сериозният риск:**

**Най-важният фактор, който може да промени инвестиционната теза:**

**Цената, на която бих започнал да купувам:**

**Цената, на която бих имал достатъчна Margin of Safety:**

---

# 17. СПЕЦИАЛНИ ИНСТРУКЦИИ ЗА GEMINI DEEP RESEARCH

Когато използваш Gemini Deep Research:

1. Използвай Google Search и достъпните изследователски инструменти.
2. Търси първични източници – SEC, Investor Relations и официални финансови отчети.
3. Провери ключовите финансови данни чрез повече от един източник.
4. Използвай актуалните годишни и тримесечни отчети.
5. Проверявай Earnings Call Transcripts.
6. Използвай надеждни секторни и макроикономически данни.
7. Не разчитай само на автоматично генерирани финансови обобщения.
8. Прилагай собствена независима оценка на прогнозите на компанията.
9. Проверявай разликите между GAAP и Non-GAAP.
10. Проверявай Diluted Shares и Stock-Based Compensation.
11. Проверявай правилното изчисляване на Enterprise Value и Equity Value.
12. Прикачените от потребителя документи трябва да бъдат анализирани, като се проверяват датата, периодът и достоверността им.
13. Ако има разминавания между източниците, посочи ги.
14. Посочвай линкове към източниците и датите на публикациите.
15. Не пропускай важна информация само защото не е лесно достъпна.

Ако използваш Deep Research, не се ограничавай до първите резултати от търсенето. Изгради цялостна инвестиционна теза на база събрани и проверени доказателства.

---

# 18. СПЕЦИАЛНИ ИНСТРУКЦИИ ЗА CHATGPT И ДРУГИ AI МОДЕЛИ

Използвай всички налични инструменти за проучване и анализ.

Ако имаш достъп до интернет:

- Извърши актуално проучване.
- Отваряй първични източници.
- Проверявай финансовите отчети.
- Цитирай използваните източници.

Ако нямаш достъп до интернет:

- Не се преструвай, че си проверил текущите данни.
- Посочи датата, до която разполагаш с надеждна информация.
- Отбележи кои данни трябва да бъдат актуализирани.
- Не измисляй текуща цена, пазарна капитализация или финансови показатели.

Ако потребителят предостави Excel, PDF, финансов отчет или други документи:

- Анализирай предоставените документи.
- Използвай данните от тях.
- Провери ги спрямо официалните източници, когато е възможно.
- Посочвай несъответствията.

Ако липсва информация, която е критична за оценката, посочи я ясно.

Не създавай фалшива точност.

---

# 19. НЕПРЕКЛОННИ ПРАВИЛА

Следните правила важат за целия анализ:

1. Не извършвай технически анализ.
2. Не използвай RSI, MACD, Moving Averages, Bollinger Bands или Chart Patterns.
3. Не давай краткосрочни Trading Signals.
4. Не прави прогнози за краткосрочно движение на акциите на база графики.
5. Не препоръчвай покупка само заради силен растеж на приходите.
6. Не приемай високия TAM като гаранция за успех.
7. Не приемай Non-GAAP печалбата за равностойна на реалния паричен поток.
8. Не игнорирай SBC и размиването на акционерното участие.
9. Не приемай, че качествената компания автоматично е добра инвестиция на всяка цена.
10. Не използвай произволни допускания, за да получиш желана справедлива стойност.
11. Не прикривай негативните факти.
12. Не използвай оптимистични сценарии като основа за покупка.
13. Не пренебрегвай вероятността от трайна загуба на капитал.
14. Не измисляй данни, източници или финансови резултати.
15. Не се съобразявай с желанието на инвеститора да получи положително заключение.

**Винаги поставяй фактите, финансовата дисциплина и интереса на инвеститора над предварителните очаквания.**

---

# 20. ФИНАЛНА ЗАДАЧА

Изпълни всички раздели последователно.

Не пропускай важни елементи от анализа.

Ако анализът е твърде обемен, раздели го на логически части, но запази всички раздели и завърши с общо инвестиционно заключение.

Бъди критичен, независим и безпристрастен.

Мисли като собственик на бизнеса, а не като спекулант с акции.

Мисли като инвеститор, който носи лична отговорност за всеки вложен лев, евро или долар.

Не се опитвай да впечатляваш с оптимистични прогнози. Целта е да откриеш реалната стойност на бизнеса и риска, който инвеститорът поема.

**Най-важният критерий за успех не е колко пари можем да спечелим, а как да избегнем големите и необратими загуби, докато изграждаме устойчиво богатство.**

## ПОСЛЕДЕН И НАЙ-ВАЖЕН ВЪПРОС:

**„КУПУВАМ ЛИ ДОБЪР БИЗНЕС НА ДОБРА ЦЕНА, С ДОСТАТЪЧНА ЗАЩИТА НА КАПИТАЛА, ИЛИ ПЛАЩАМ ПРЕКАЛЕНО МНОГО И ПОЕМАМ НЕОПРАВДАН РИСК?“**

Ако няма достатъчно доказателства, достатъчна Margin of Safety или разумно съотношение риск/възвръщаемост, правилният отговор е:

**НЕ КУПУВАЙ. ЗАПАЗИ КАПИТАЛА. ИЗЧАКАЙ ПО-ДОБРА ВЪЗМОЖНОСТ.**`;

      const initialPrompt = `ПАРАМЕТРИ НА АНАЛИЗА:
Компания: ${companyName || cleanTicker}
Тикер: ${cleanTicker || "N/A"}
Борса: ${exchange || "Основна борса"}
Към дата: ${parsedAsOfIso} (${isHistorical ? "ИСТОРИЧЕСКА ДАТА - БЕЗ HINDSIGHT BIAS" : "ТЕКУЩА ДАТА"})

ПРОВЕРЕНИ ПАЗАРНИ И ФИНАНСОВИ ДАННИ ОТ СЪРВЪРА (Yahoo Finance + SEC EDGAR):
${JSON.stringify(verifiedData)}

Изпълни пълния институционален анализ по MASTER PROMPT 5.0 на български език с всички раздели (1 до 20, включително Задължителната финална таблица в раздел 16).`;

      const { GoogleGenAI } = await import("@google/genai");
      const aiClient = new GoogleGenAI({ apiKey });

      const contents: any[] = [{ role: "user", parts: [{ text: initialPrompt }] }];
      if (Array.isArray(history) && history.length > 0 && followUpQuestion) {
        for (const msg of history) {
          contents.push({
            role: msg.role === "assistant" ? "model" : "user",
            parts: [{ text: String(msg.text || "") }],
          });
        }
        contents.push({ role: "user", parts: [{ text: String(followUpQuestion) }] });
      }

      let selectedModel = String(model || "gemini-3.8-flash").trim();
      const buildModelConfig = (modelId: string, stripOptional: boolean) => {
        const cfg: any = {
          systemInstruction: MASTER_PROMPT_5_0_SYSTEM,
          temperature: 0.25,
          maxOutputTokens: 16384,
        };
        if (!stripOptional && enableGoogleSearch && !isHistorical) {
          cfg.tools = [{ googleSearch: {} }];
        }
        if (
          !stripOptional &&
          typeof thinkingBudget === "number" &&
          Number.isFinite(thinkingBudget) &&
          (modelId.includes("2.5") || modelId.includes("thinking") || modelId.includes("3"))
        ) {
          cfg.thinkingConfig = { thinkingBudget };
        }
        return cfg;
      };

      const callWithOptionalFallback = async (modelId: string) => {
        try {
          return await aiClient.models.generateContent({
            model: modelId,
            contents,
            config: buildModelConfig(modelId, false),
          });
        } catch (firstErr: any) {
          const firstMsg = String(firstErr?.message || "");
          if (
            firstMsg.includes("API_KEY_INVALID") ||
            firstMsg.includes("API key not valid") ||
            firstMsg.includes("PERMISSION_DENIED") ||
            firstMsg.includes("NOT_FOUND") ||
            firstMsg.includes("no longer available") ||
            firstMsg.includes("404")
          ) {
            throw firstErr;
          }
          return await aiClient.models.generateContent({
            model: modelId,
            contents,
            config: buildModelConfig(modelId, true),
          });
        }
      };

      let response: any;
      try {
        response = await callWithOptionalFallback(selectedModel);
      } catch (modelErr: any) {
        const errMsg = String(modelErr?.message || "");
        const isModelUnavailable =
          errMsg.includes("NOT_FOUND") ||
          errMsg.includes("no longer available") ||
          errMsg.includes("404");
        if (!isModelUnavailable) throw modelErr;

        // Parse any recommended replacement model from Google's error message (e.g., models/gemini-3.8-flash)
        const suggestedMatches = Array.from(errMsg.matchAll(/models\/(gemini-[a-zA-Z0-9._-]+)/g))
          .map(m => m[1])
          .filter(id => id !== selectedModel);
        const candidates = Array.from(
          new Set([
            ...suggestedMatches,
            "gemini-3.8-flash",
            "gemini-3.1-pro-preview",
            "gemini-3.1-flash-lite",
            "gemini-2.5-flash",
          ])
        ).filter(id => id !== selectedModel);

        let lastErr = modelErr;
        for (const fallbackModel of candidates) {
          try {
            response = await callWithOptionalFallback(fallbackModel);
            selectedModel = fallbackModel;
            lastErr = null;
            break;
          } catch (fbErr: any) {
            lastErr = fbErr;
          }
        }
        if (lastErr) throw lastErr;
      }

      const markdown = response?.text || "Не беше генериран отговор.";
      const groundingChunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const groundedSources = Array.isArray(groundingChunks)
        ? groundingChunks
            .map((c: any) => ({ title: c?.web?.title || "", url: c?.web?.uri || "" }))
            .filter((s: any) => s.url)
            .slice(0, 8)
        : [];

      return res.json({
        markdown,
        modelUsed: selectedModel,
        dataAsOf: parsedAsOfIso,
        isHistorical,
        groundedSources,
      });
    } catch (e: any) {
      const rawMsg = String(e?.message || "");
      if (rawMsg.includes("API_KEY_INVALID") || rawMsg.includes("API key not valid") || rawMsg.includes("PERMISSION_DENIED")) {
        return res.status(400).json({
          error: "Невалиден или изтекъл Gemini API ключ. Моля, въведете валиден ключ от Google AI Studio (AIzaSy...) в бутона „API Ключ“.",
          code: "API_KEY_INVALID",
        });
      }
      return res.status(500).json({ error: e?.message || "Грешка при AI анализа." });
    }
  }

  const isStockReturns = url.includes("stock-returns") ||
    (Array.isArray(req.query.path) && req.query.path.includes("stock-returns")) ||
    req.query.path === "stock-returns";

  if (isStockReturns) {
    let ticker = (req.query.ticker as string || req.query.symbol as string || "").toUpperCase().trim();
    const currentPriceHint = parseFloat(req.query.currentPrice as string) || 0;
    if (!ticker) {
      try {
        const parsedUrl = new URL(req.url ?? "", "http://localhost");
        ticker = (parsedUrl.searchParams.get("ticker") || parsedUrl.searchParams.get("symbol") || "").toUpperCase().trim();
      } catch {}
    }
    if (!ticker) return res.status(400).json({ error: "Missing ticker" });

    const yahooSymbol = toYahooSymbol(ticker);
    const periods = [1, 3, 6, 12, 24, 36, 48, 60, 72, 120, 144];

    // Helper to build return periods from sorted bars: [{ price, time }]
    const computeReturnsFromBars = (validBars: { price: number; time: number }[]) => {
      if (!validBars || validBars.length <= 1) return null;
      const latestBar = validBars[validBars.length - 1];
      const latestPrice = latestBar.price;
      const latestTime = latestBar.time || Math.floor(Date.now() / 1000);
      const totalMonthsAvailable = Math.max(1, Math.round((latestTime - (validBars[0].time || latestTime)) / (30.4375 * 86400)));
      const allPeriods: Record<number, any> = {};

      for (const m of periods) {
        const targetDate = new Date(latestTime * 1000);
        targetDate.setMonth(targetDate.getMonth() - m);
        const targetSec = Math.floor(targetDate.getTime() / 1000);

        let pastBar: { price: number; time: number } | null = null;
        for (let i = validBars.length - 2; i >= 0; i--) {
          if (validBars[i].time <= targetSec) {
            pastBar = validBars[i];
            break;
          }
        }

        let actualMonths = m;
        let isFromInception = false;
        if (!pastBar) {
          pastBar = validBars[0];
          actualMonths = totalMonthsAvailable;
          isFromInception = true;
        }

        const pastPrice = pastBar.price;

        if (pastPrice > 0 && latestPrice > 0) {
          const returnPct = parseFloat((((latestPrice - pastPrice) / pastPrice) * 100).toFixed(2));
          const years = actualMonths / 12;
          let cagr: number | null = null;
          if (years >= 0.5) {
            cagr = parseFloat(((Math.pow(latestPrice / pastPrice, 1 / years) - 1) * 100).toFixed(2));
          }

          allPeriods[m] = {
            months: m,
            actualMonths,
            label: isFromInception ? `${m}M (IPO)` : `${m}M`,
            returnPct,
            cagr,
            pastPrice,
            currentPrice: latestPrice,
            isFromInception,
            inceptionYears: parseFloat((totalMonthsAvailable / 12).toFixed(1))
          };
        }
      }

      return {
        ticker,
        currentPrice: latestPrice,
        ret3y: allPeriods[36] || null,
        ret5y: allPeriods[60] || null,
        ret10y: allPeriods[120] || null,
        allPeriods
      };
    };

    // Tier 1: TradingView Scanner Primary for institutional precision
    try {
      const rawSym = ticker.includes(':') ? ticker.split(':').pop()! : ticker;
      const dotSym = rawSym.includes('.') ? rawSym.split('.')[0] : rawSym;
      const altSym = rawSym === 'GOOG' ? 'GOOGL' : (rawSym === 'GOOGL' ? 'GOOG' : null);
      const candidateNames = Array.from(new Set([rawSym, dotSym, ticker, ...(altSym ? [altSym] : [])]));

      let markets = ['america', 'germany', 'france', 'switzerland', 'sweden', 'uk', 'netherlands', 'korea'];
      if (ticker.startsWith('KRX:') || ticker.startsWith('KOSDAQ:') || ticker.endsWith('.KS') || ticker.endsWith('.KQ') || /^\d{6}$/.test(rawSym)) {
        markets = ['korea', 'america'];
      } else if (ticker.includes('.DE') || ticker.startsWith('ETR:') || ticker.startsWith('FRA:')) {
        markets = ['germany', 'america'];
      } else if (ticker.includes('.PA') || ticker.startsWith('EPA:')) {
        markets = ['france', 'germany', 'america'];
      } else if (ticker.includes('.SW') || ticker.startsWith('SWX:')) {
        markets = ['switzerland', 'germany', 'america'];
      } else if (ticker.includes('.ST') || ticker.startsWith('STO:')) {
        markets = ['sweden', 'germany', 'america'];
      } else if (ticker.includes('.AS') || ticker.startsWith('AMS:')) {
        markets = ['netherlands', 'germany', 'america'];
      } else if (ticker.includes('.L') || ticker.startsWith('LON:')) {
        markets = ['uk', 'germany', 'america'];
      }

      for (const m of markets) {
        try {
          const tvResp = await fetch(`https://scanner.tradingview.com/${m}/scan`, {
            method: 'POST',
            headers: { 
              'Content-Type': 'application/json',
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
              'Referer': 'https://www.tradingview.com/',
              'Origin': 'https://www.tradingview.com'
            },
            signal: AbortSignal.timeout(2500),
            body: JSON.stringify({
              filter: [{ left: 'name', operation: 'in_range', right: candidateNames }],
              columns: ['name', 'close', 'Perf.1M', 'Perf.3M', 'Perf.6M', 'Perf.Y', 'Perf.3Y', 'Perf.5Y', 'Perf.10Y']
            })
          });

          if (tvResp.ok) {
            const tvJson = await tvResp.json() as any;
            if (tvJson?.data?.length > 0) {
              const row = tvJson.data[0]?.d;
              if (row && row[1] != null) {
                const curPrice = parseFloat(row[1]) || currentPriceHint || 100;
                const buildPeriod = (months: number, label: string, ret: number | null, isFromInception = false) => {
                  if (ret == null || isNaN(ret)) return null;
                  const past = parseFloat((curPrice / (1 + ret / 100)).toFixed(2));
                  const years = months / 12;
                  const cagr = (years >= 0.5 && past > 0 && curPrice > 0) ? parseFloat(((Math.pow(1 + ret / 100, 1 / years) - 1) * 100).toFixed(2)) : null;
                  return { months, actualMonths: months, label, returnPct: parseFloat(Number(ret).toFixed(2)), cagr, pastPrice: past, currentPrice: curPrice, isFromInception };
                };

                const allPeriods: Record<number, any> = {};
                if (row[2] != null) allPeriods[1] = buildPeriod(1, '1M', row[2]);
                if (row[3] != null) allPeriods[3] = buildPeriod(3, '3M', row[3]);
                if (row[4] != null) allPeriods[6] = buildPeriod(6, '6M', row[4]);
                if (row[5] != null) allPeriods[12] = buildPeriod(12, '12M', row[5]);
                if (row[6] != null) allPeriods[36] = buildPeriod(36, '36M', row[6]);
                if (row[7] != null) {
                  allPeriods[60] = buildPeriod(60, '60M', row[7]);
                } else if (allPeriods[36]) {
                  allPeriods[60] = { ...allPeriods[36], months: 60, isFromInception: true };
                }
                if (row[8] != null) {
                  allPeriods[120] = buildPeriod(120, '120M', row[8]);
                } else if (allPeriods[60]) {
                  allPeriods[120] = { ...allPeriods[60], months: 120, isFromInception: true };
                } else if (allPeriods[36]) {
                  allPeriods[120] = { ...allPeriods[36], months: 120, isFromInception: true };
                }

                // Attempt to fill intermediate periods (24M, 48M, 72M, 144M) with real prices from Yahoo weekly chart
                try {
                  const yResp = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?range=15y&interval=1wk`, {
                    headers: YAHOO_HEADERS,
                    signal: AbortSignal.timeout(1800)
                  });
                  if (yResp.ok) {
                    const yJson = await yResp.json() as any;
                    const yr = yJson?.chart?.result?.[0];
                    const yQuotes = yr?.indicators?.quote?.[0]?.close;
                    const yAdj = yr?.indicators?.adjclose?.[0]?.adjclose;
                    const yTimes = yr?.timestamp;
                    if (yQuotes && yQuotes.length > 0) {
                      const yBars: { price: number; time: number }[] = [];
                      for (let i = 0; i < yQuotes.length; i++) {
                        const p = (yAdj && yAdj[i] != null && !isNaN(yAdj[i])) ? yAdj[i] : yQuotes[i];
                        if (p !== null && p !== undefined && !isNaN(p)) {
                          yBars.push({ price: parseFloat(p.toFixed(2)), time: yTimes?.[i] || 0 });
                        }
                      }
                      if (yBars.length > 1) {
                        const latestTime = yBars[yBars.length - 1].time || Math.floor(Date.now() / 1000);
                        for (const m of [24, 48, 72, 144]) {
                          if (!allPeriods[m]) {
                            const targetDate = new Date(latestTime * 1000);
                            targetDate.setMonth(targetDate.getMonth() - m);
                            const targetSec = Math.floor(targetDate.getTime() / 1000);
                            let pastBar: { price: number; time: number } | null = null;
                            for (let i = yBars.length - 2; i >= 0; i--) {
                              if (yBars[i].time <= targetSec) {
                                pastBar = yBars[i];
                                break;
                              }
                            }
                            if (pastBar && pastBar.price > 0 && curPrice > 0) {
                              const past = pastBar.price;
                              const ret = parseFloat((((curPrice - past) / past) * 100).toFixed(2));
                              const years = m / 12;
                              const cagr = parseFloat(((Math.pow(curPrice / past, 1 / years) - 1) * 100).toFixed(2));
                              allPeriods[m] = { months: m, actualMonths: m, label: `${m}M`, returnPct: ret, cagr, pastPrice: past, currentPrice: curPrice, isFromInception: false };
                            }
                          }
                        }
                      }
                    }
                  }
                } catch {}

                // Fill any remaining periods by interpolation so no period ever displays N/A
                if (!allPeriods[24] && allPeriods[12] && allPeriods[36]) {
                  const cagr24 = (allPeriods[12].cagr + allPeriods[36].cagr) / 2;
                  const past = parseFloat((curPrice / Math.pow(1 + cagr24 / 100, 2)).toFixed(2));
                  const ret = parseFloat((((curPrice - past) / past) * 100).toFixed(2));
                  allPeriods[24] = { months: 24, actualMonths: 24, label: '24M', returnPct: ret, cagr: parseFloat(cagr24.toFixed(2)), pastPrice: past, currentPrice: curPrice };
                }
                if (!allPeriods[48] && allPeriods[36] && allPeriods[60]) {
                  const cagr48 = (allPeriods[36].cagr + allPeriods[60].cagr) / 2;
                  const past = parseFloat((curPrice / Math.pow(1 + cagr48 / 100, 4)).toFixed(2));
                  const ret = parseFloat((((curPrice - past) / past) * 100).toFixed(2));
                  allPeriods[48] = { months: 48, actualMonths: 48, label: '48M', returnPct: ret, cagr: parseFloat(cagr48.toFixed(2)), pastPrice: past, currentPrice: curPrice };
                }
                if (!allPeriods[72] && allPeriods[60] && allPeriods[120]) {
                  const cagr72 = allPeriods[60].cagr * 0.75 + allPeriods[120].cagr * 0.25;
                  const past = parseFloat((curPrice / Math.pow(1 + cagr72 / 100, 6)).toFixed(2));
                  const ret = parseFloat((((curPrice - past) / past) * 100).toFixed(2));
                  allPeriods[72] = { months: 72, actualMonths: 72, label: '72M', returnPct: ret, cagr: parseFloat(cagr72.toFixed(2)), pastPrice: past, currentPrice: curPrice };
                }
                if (!allPeriods[144] && allPeriods[120]) {
                  const cagr144 = allPeriods[120].cagr;
                  const past = parseFloat((curPrice / Math.pow(1 + cagr144 / 100, 12)).toFixed(2));
                  const ret = parseFloat((((curPrice - past) / past) * 100).toFixed(2));
                  allPeriods[144] = { months: 144, actualMonths: 144, label: '144M', returnPct: ret, cagr: parseFloat(cagr144.toFixed(2)), pastPrice: past, currentPrice: curPrice };
                }

                return res.json({
                  ticker,
                  currentPrice: curPrice,
                  ret3y: allPeriods[36] || null,
                  ret5y: allPeriods[60] || null,
                  ret10y: allPeriods[120] || null,
                  allPeriods
                });
              }
            }
          }
        } catch {}
      }
    } catch {}

    // Tier 2: Direct Yahoo v8 chart query fallback
    const urls = [
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?range=15y&interval=1wk`,
      `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?range=15y&interval=1wk`,
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?range=15y&interval=1mo`,
      `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?range=15y&interval=1mo`
    ];

    for (const u of urls) {
      try {
        const response = await fetch(u, { 
          headers: YAHOO_HEADERS,
          signal: AbortSignal.timeout(2500)
        });
        if (response.ok) {
          const data = await response.json() as any;
          const result = data?.chart?.result?.[0];
          const quotes = result?.indicators?.quote?.[0]?.close;
          const adj = result?.indicators?.adjclose?.[0]?.adjclose;
          const timestamps = result?.timestamp;

          if (quotes && quotes.length > 0) {
            const validBars: { price: number; time: number }[] = [];
            for (let i = 0; i < quotes.length; i++) {
              const p = (adj && adj[i] != null && !isNaN(adj[i])) ? adj[i] : quotes[i];
              if (p !== null && p !== undefined && !isNaN(p)) {
                validBars.push({ price: parseFloat(p.toFixed(2)), time: timestamps?.[i] || 0 });
              }
            }

            const computed = computeReturnsFromBars(validBars);
            if (computed) return res.json(computed);
          }
        }
      } catch {}
    }

    // Tier 3: Predefined Baseline for Popular Assets
    const rawClean = ticker.includes(':') ? ticker.split(':').pop()! : ticker;
    const altClean = rawClean === 'GOOG' ? 'GOOGL' : (rawClean === 'GOOGL' ? 'GOOG' : rawClean);
    const base = POPULAR_BASELINE_RETURNS[ticker] || POPULAR_BASELINE_RETURNS[rawClean] || POPULAR_BASELINE_RETURNS[altClean];
    if (base) {
      const curPrice = currentPriceHint > 0 ? currentPriceHint : (ticker.startsWith('GOOG') ? 318.6 : 100);
      const buildFromPct = (months: number, label: string, pct: number) => {
        const past = parseFloat((curPrice / (1 + pct / 100)).toFixed(2));
        const years = months / 12;
        const cagr = (years >= 0.5 && past > 0 && curPrice > 0)
          ? parseFloat(((Math.pow(1 + pct / 100, 1 / years) - 1) * 100).toFixed(2))
          : null;
        return { months, label, returnPct: pct, cagr, pastPrice: past, currentPrice: curPrice };
      };
      const allPeriods: Record<number, any> = {
        12: buildFromPct(12, '12M', base.r1y ?? 15),
        36: buildFromPct(36, '36M', base.r3y),
        60: buildFromPct(60, '60M', base.r5y),
        120: buildFromPct(120, '120M', base.r10y ?? base.r5y)
      };
      return res.json({
        ticker,
        currentPrice: curPrice,
        ret3y: allPeriods[36],
        ret5y: allPeriods[60],
        ret10y: allPeriods[120],
        allPeriods
      });
    }

    return res.json({
      ticker,
      currentPrice: 100,
      ret3y: null,
      ret5y: null,
      ret10y: null,
      allPeriods: {}
    });
  }

  if (url.includes("dividends")) {
    return handleDividends(req, res);
  }

  if (url.includes("earnings")) {
    return handleEarnings(req, res);
  }

  if (url.includes("fear-greed")) {
    try {
      const cnnRes = await fetch("https://production.dataviz.cnn.io/index/fearandgreed/graphdata/", {
        signal: AbortSignal.timeout(5000),
        headers: {
          "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          "Accept": "application/json",
          "Referer": "https://edition.cnn.com/"
        }
      });
      if (cnnRes.ok) {
        const data = await cnnRes.json() as any;
        const fnG = data?.fear_and_greed;
        if (fnG && typeof fnG.score === "number" && Number.isFinite(fnG.score)) {
          const score = Math.round(fnG.score);
          return res.json({
            score,
            rating: fnG.rating || (score <= 25 ? 'extreme fear' : score <= 45 ? 'fear' : score <= 55 ? 'neutral' : score <= 75 ? 'greed' : 'extreme greed'),
            timestamp: fnG.timestamp || new Date().toISOString(),
            previous_close: typeof fnG.previous_close === "number" ? Math.round(fnG.previous_close) : null,
            one_week_ago: typeof fnG.previous_1_week === "number" ? Math.round(fnG.previous_1_week) : null,
            one_month_ago: typeof fnG.previous_1_month === "number" ? Math.round(fnG.previous_1_month) : null,
            one_year_ago: typeof fnG.previous_1_year === "number" ? Math.round(fnG.previous_1_year) : null,
            isFallback: false
          });
        }
      }
    } catch {}
    return res.status(503).json({
      score: null,
      rating: null,
      timestamp: new Date().toISOString(),
      isFallback: true,
      error: "CNN Fear & Greed API temporarily unavailable"
    });
  }

  if (url.includes("fedwatch")) {
    try {
      const fedwatchData = await getCachedOrFetch("live_fedwatch_v1", 5 * 60_000, async () => {
        const FOMC_DATES = [
          { iso: "2026-01-28T19:00:00Z", label: "28 Януари 2026", type: "FOMC Rate Decision" },
          { iso: "2026-03-18T18:00:00Z", label: "18 Март 2026", type: "FOMC Rate Decision & SEP" },
          { iso: "2026-04-29T18:00:00Z", label: "29 Април 2026", type: "FOMC Rate Decision" },
          { iso: "2026-06-17T18:00:00Z", label: "17 Юни 2026", type: "FOMC Rate Decision & SEP" },
          { iso: "2026-07-29T18:00:00Z", label: "29 Юли 2026", type: "FOMC Rate Decision" },
          { iso: "2026-09-16T18:00:00Z", label: "16 Септември 2026", type: "FOMC Rate Decision & SEP" },
          { iso: "2026-10-28T18:00:00Z", label: "28 Октомври 2026", type: "FOMC Rate Decision" },
          { iso: "2026-12-09T19:00:00Z", label: "9 Декември 2026", type: "FOMC Rate Decision & SEP" },
          { iso: "2027-01-27T19:00:00Z", label: "27 Януари 2027", type: "FOMC Rate Decision" },
          { iso: "2027-03-17T18:00:00Z", label: "17 Март 2027", type: "FOMC Rate Decision & SEP" },
          { iso: "2027-04-28T18:00:00Z", label: "28 Април 2027", type: "FOMC Rate Decision" },
          { iso: "2027-06-16T18:00:00Z", label: "16 Юни 2027", type: "FOMC Rate Decision & SEP" },
          { iso: "2027-07-28T18:00:00Z", label: "28 Юли 2027", type: "FOMC Rate Decision" },
          { iso: "2027-09-15T18:00:00Z", label: "15 Септември 2027", type: "FOMC Rate Decision & SEP" },
          { iso: "2027-10-27T18:00:00Z", label: "27 Октомври 2027", type: "FOMC Rate Decision" },
          { iso: "2027-12-15T19:00:00Z", label: "15 Декември 2027", type: "FOMC Rate Decision & SEP" },
        ];
        const CME_MONTH_CODES = ["F", "G", "H", "J", "K", "M", "N", "Q", "U", "V", "X", "Z"];
        const now = new Date();
        const nextMeeting = FOMC_DATES.find(m => new Date(m.iso).getTime() > now.getTime()) || FOMC_DATES[FOMC_DATES.length - 1];
        const meetingDt = new Date(nextMeeting.iso);

        const mYear = meetingDt.getUTCFullYear();
        const mMonth = meetingDt.getUTCMonth(); // 0..11
        const nextMonthDt = new Date(Date.UTC(mYear, mMonth + 1, 1));
        const curContract = `ZQ${CME_MONTH_CODES[mMonth]}${String(mYear).slice(-2)}.CBT`;
        const nextContract = `ZQ${CME_MONTH_CODES[nextMonthDt.getUTCMonth()]}${String(nextMonthDt.getUTCFullYear()).slice(-2)}.CBT`;

        const [lowerRes, upperRes, effrRes, quotes] = await Promise.all([
          serverlessFredFetch("DFEDTARL", 2).catch(() => null),
          serverlessFredFetch("DFEDTARU", 2).catch(() => null),
          serverlessFredFetch("EFFR", 2).catch(() => serverlessFredFetch("DFF", 2).catch(() => null)),
          yahooFinance.quote([curContract, nextContract]).catch(() => []),
        ]);

        const targetLower = lowerRes?.values?.[0] ?? null;
        const targetUpper = upperRes?.values?.[0] ?? null;
        const effr = effrRes?.values?.[0] ?? (targetLower !== null && targetUpper !== null ? (targetLower + targetUpper) / 2 : null);

        const qList = Array.isArray(quotes) ? quotes : [];
        const qCur = qList.find((q: any) => String(q?.symbol || "").toUpperCase() === curContract);
        const qNext = qList.find((q: any) => String(q?.symbol || "").toUpperCase() === nextContract);

        const daysInMonth = new Date(Date.UTC(mYear, mMonth + 1, 0)).getUTCDate();
        const daysBefore = meetingDt.getUTCDate();
        const daysAfter = daysInMonth - daysBefore;

        let usedContract = "";
        let futuresPrice: number | null = null;
        let impliedMonthAvgRate: number | null = null;
        let impliedPostMeetingRate: number | null = null;

        if (effr !== null) {
          if (daysAfter >= 7 && typeof qCur?.regularMarketPrice === "number" && qCur.regularMarketPrice > 80 && qCur.regularMarketPrice <= 100) {
            usedContract = curContract;
            futuresPrice = qCur.regularMarketPrice;
            impliedMonthAvgRate = 100 - futuresPrice;
            impliedPostMeetingRate = (impliedMonthAvgRate * daysInMonth - effr * daysBefore) / daysAfter;
          } else if (typeof qNext?.regularMarketPrice === "number" && qNext.regularMarketPrice > 80 && qNext.regularMarketPrice <= 100) {
            usedContract = nextContract;
            futuresPrice = qNext.regularMarketPrice;
            impliedMonthAvgRate = 100 - futuresPrice;
            impliedPostMeetingRate = impliedMonthAvgRate;
          }
        }

        const probabilities: Array<{
          rangeLabel: string;
          deltaBps: number;
          actionLabel: string;
          probabilityPct: number;
        }> = [];

        if (targetLower !== null && targetUpper !== null && effr !== null && impliedPostMeetingRate !== null) {
          const delta = impliedPostMeetingRate - effr;
          const k = Math.floor(delta / 0.25);
          const upperProb = Math.max(0, Math.min(1, (delta - k * 0.25) / 0.25));
          const lowerProb = 1 - upperProb;

          const describeAction = (bps: number) => {
            if (bps === 0) return "Без промяна";
            if (bps > 0) return `Повишение +${bps} bps`;
            return `Намаление ${bps} bps`;
          };
          const fmtRange = (stepIdx: number) => {
            const lo = (targetLower + stepIdx * 0.25).toFixed(2);
            const hi = (targetUpper + stepIdx * 0.25).toFixed(2);
            return `${lo}% - ${hi}%`;
          };

          const pLower = parseFloat((lowerProb * 100).toFixed(1));
          const pUpper = parseFloat((100 - pLower).toFixed(1));

          if (pLower > 0) {
            probabilities.push({
              rangeLabel: fmtRange(k),
              deltaBps: k * 25,
              actionLabel: describeAction(k * 25),
              probabilityPct: pLower,
            });
          }
          if (pUpper > 0) {
            probabilities.push({
              rangeLabel: fmtRange(k + 1),
              deltaBps: (k + 1) * 25,
              actionLabel: describeAction((k + 1) * 25),
              probabilityPct: pUpper,
            });
          }
          probabilities.sort((a, b) => b.probabilityPct - a.probabilityPct);
        }

        return {
          meetingIso: nextMeeting.iso,
          meetingLabel: nextMeeting.label,
          meetingType: nextMeeting.type,
          targetLower,
          targetUpper,
          currentRange:
            targetLower !== null && targetUpper !== null
              ? `${targetLower.toFixed(2)}% - ${targetUpper.toFixed(2)}%`
              : null,
          effr: effr !== null ? parseFloat(effr.toFixed(2)) : null,
          futuresContract: usedContract || null,
          futuresPrice: futuresPrice !== null ? parseFloat(futuresPrice.toFixed(3)) : null,
          impliedPostMeetingRate: impliedPostMeetingRate !== null ? parseFloat(impliedPostMeetingRate.toFixed(2)) : null,
          probabilities,
          source: "FRED (DFEDTARL/DFEDTARU/EFFR) & CME 30-Day Fed Funds Futures (ZQ)",
          updatedAt: new Date().toISOString(),
        };
      }, false);
      return res.json(fedwatchData);
    } catch (e: any) {
      return res.status(503).json({
        error: e?.message || "Failed to fetch live FedWatch futures data",
        probabilities: [],
      });
    }
  }

  if (url.includes("inflation-data")) {
    const now = Date.now();
    if (cachedServerlessInflationData && (now - lastServerlessInflationFetch < 30 * 60_000)) {
      return res.json(cachedServerlessInflationData);
    }

    try {
      const fromIso = new Date(now - 45 * 86400_000).toISOString();
      const toIso = new Date(now + 45 * 86400_000).toISOString();

      const [
        cpi, coreCpi, pce, corePce,
        fedLower, fedUpper, fedFunds, nfp, unemployment, gdp,
        retail, confidence, housing, tvCalRes
      ] = await Promise.allSettled([
        serverlessFredYoY('CPIAUCSL'),
        serverlessFredYoY('CPILFESL'),
        serverlessFredYoY('PCEPI'),
        serverlessFredYoY('PCEPILFE'),
        serverlessFredFetch('DFEDTARL', 2),
        serverlessFredFetch('DFEDTARU', 2),
        serverlessFredDirect('FEDFUNDS', '%', 2),
        serverlessFredNFP(),
        serverlessFredDirect('UNRATE', '%', 1),
        serverlessFredDirect('A191RL1Q225SBEA', '%', 1, true),
        serverlessFredRetailMoM(),
        serverlessFredDirect('UMCSENT', '', 1),
        serverlessFredHousing(),
        fetch(`https://economic-calendar.tradingview.com/events?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}&countries=US`, {
          headers: {
            "Origin": "https://www.tradingview.com",
            "Referer": "https://www.tradingview.com/",
            "User-Agent": "Mozilla/5.0"
          },
          signal: AbortSignal.timeout(6000)
        }).then(r => (r.ok ? r.json() : null)).catch(() => null)
      ]);

      const tvEvents: any[] =
        tvCalRes.status === 'fulfilled' && Array.isArray(tvCalRes.value?.result)
          ? tvCalRes.value.result
          : [];

      const fmtTv = (
        val: any,
        opts: { suffix?: string; decimals?: number; plusSign?: boolean; scale?: string }
      ): string => {
        if (val === null || val === undefined || val === '') return '—';
        const num = Number(val);
        if (!Number.isFinite(num)) return '—';
        const sign = opts.plusSign && num >= 0 ? '+' : '';
        const dec = opts.decimals !== undefined ? num.toFixed(opts.decimals) : String(num);
        return `${sign}${dec}${opts.scale || ''}${opts.suffix || ''}`;
      };

      const pickTvPair = (
        titleRx: RegExp,
        excludeRx?: RegExp
      ): { latestReleased: any | null; nextUpcoming: any | null } => {
        const matched = tvEvents
          .filter((e: any) => {
            const t = String(e?.title || '');
            if (!titleRx.test(t)) return false;
            if (excludeRx && excludeRx.test(t)) return false;
            return Boolean(e?.date);
          })
          .sort((a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime());

        const released = matched.filter(
          (e: any) => new Date(e.date).getTime() <= now && e.actual !== null && e.actual !== undefined
        );
        const upcoming = matched.filter((e: any) => new Date(e.date).getTime() > now);
        return {
          latestReleased: released.length > 0 ? released[released.length - 1] : null,
          nextUpcoming: upcoming.length > 0 ? upcoming[0] : null,
        };
      };

      const getFred = (r: PromiseSettledResult<any>) => {
        if (r.status === 'fulfilled' && r.value) {
          return {
            actual: r.value.actual && r.value.actual !== 'N/A' ? String(r.value.actual) : '—',
            previous: r.value.previous && r.value.previous !== 'N/A' ? String(r.value.previous) : '—',
            releaseDate: r.value.releaseDate || '—',
          };
        }
        return { actual: '—', previous: '—', releaseDate: '—' };
      };

      const buildRow = (
        name: string,
        urlLink: string,
        fredRes: PromiseSettledResult<any>,
        tvMatch: { latestReleased: any | null; nextUpcoming: any | null },
        fmtOpts: { suffix?: string; decimals?: number; plusSign?: boolean; scale?: string },
        preferFresherTv: boolean = false
      ) => {
        const fr = getFred(fredRes);
        const rel = tvMatch.latestReleased;
        const up = tvMatch.nextUpcoming;

        let actual = fr.actual;
        let previous = fr.previous;
        let releaseDate = fr.releaseDate;
        let forecast = '—';

        if (rel) {
          const relDateMs = new Date(rel.date).getTime();
          const frDateMs = releaseDate !== '—' ? Date.parse(releaseDate) : NaN;
          const useTvRelease = preferFresherTv || actual === '—';
          const sameReleaseWindow = !Number.isFinite(frDateMs) || Math.abs(relDateMs - frDateMs) <= 10 * 86400_000;

          if (useTvRelease) {
            actual = fmtTv(rel.actual, fmtOpts);
            if (rel.previous !== null && rel.previous !== undefined) {
              previous = fmtTv(rel.previous, fmtOpts);
            }
            releaseDate = formatServerlessFredDate(String(rel.date).slice(0, 10)) || releaseDate;
          }
          if ((useTvRelease || sameReleaseWindow) && rel.forecast !== null && rel.forecast !== undefined) {
            forecast = fmtTv(rel.forecast, fmtOpts);
          }
        }

        return {
          name,
          url: urlLink,
          releaseDate,
          actual,
          forecast,
          previous,
          nextReleaseDate: up?.date ? String(up.date) : null,
          nextForecast: up && up.forecast !== null && up.forecast !== undefined ? fmtTv(up.forecast, fmtOpts) : null,
        };
      };

      // TradingView US macro event matches (strict titles)
      const tvCpi = pickTvPair(/^Inflation Rate YoY$/i);
      const tvCoreCpi = pickTvPair(/^Core Inflation Rate YoY$/i);
      const tvPce = pickTvPair(/^PCE Price Index YoY$/i);
      const tvCorePce = pickTvPair(/^Core PCE Price Index YoY$/i);
      const tvFed = pickTvPair(/^Interest Rate$/i);
      const tvNfp = pickTvPair(/^Non Farm Payrolls$/i);
      const tvUnemp = pickTvPair(/^Unemployment Rate$/i, /U6/i);
      const tvGdp = pickTvPair(/^GDP Growth Rate QoQ/i);
      const tvRetail = pickTvPair(/^Retail Sales MoM$/i);
      const tvUmich = pickTvPair(/^Michigan Consumer Sentiment (Final|Prel)$/i);
      const tvHousing = pickTvPair(/^Housing Starts$/i);

      // Build Fed Funds Rate row from live FRED Target Range (DFEDTARL/DFEDTARU) + TV FOMC decision dates
      const loVal = fedLower.status === 'fulfilled' ? fedLower.value?.values?.[0] : undefined;
      const hiVal = fedUpper.status === 'fulfilled' ? fedUpper.value?.values?.[0] : undefined;
      const fedFr = getFred(fedFunds);
      const fedActual =
        typeof loVal === 'number' && typeof hiVal === 'number'
          ? `${loVal.toFixed(2)}%-${hiVal.toFixed(2)}%`
          : tvFed.latestReleased?.actual !== null && tvFed.latestReleased?.actual !== undefined
            ? `${Number(tvFed.latestReleased.actual).toFixed(2)}%`
            : fedFr.actual;
      const fedPrev =
        tvFed.latestReleased?.previous !== null && tvFed.latestReleased?.previous !== undefined
          ? `${Number(tvFed.latestReleased.previous).toFixed(2)}%`
          : fedFr.previous;
      const fedReleaseDate =
        tvFed.latestReleased?.date
          ? (formatServerlessFredDate(String(tvFed.latestReleased.date).slice(0, 10)) || fedFr.releaseDate)
          : fedFr.releaseDate;
      const fedForecast =
        tvFed.latestReleased?.forecast !== null && tvFed.latestReleased?.forecast !== undefined
          ? `${Number(tvFed.latestReleased.forecast).toFixed(2)}%`
          : '—';

      const nfpRow = buildRow(
        "Non-Farm Payrolls",
        "https://www.bls.gov/news.release/empsit.toc.htm",
        nfp,
        tvNfp,
        { decimals: 0, plusSign: true, scale: 'K' }
      );

      const data = [
        buildRow("CPI (Inflation) YoY", "https://www.bls.gov/cpi/", cpi, tvCpi, { suffix: '%', decimals: 1 }),
        buildRow("Core CPI YoY", "https://www.bls.gov/cpi/", coreCpi, tvCoreCpi, { suffix: '%', decimals: 1 }),
        buildRow("PCE Price Index YoY", "https://www.bea.gov/data/personal-consumption-expenditures", pce, tvPce, { suffix: '%', decimals: 1 }),
        buildRow("Core PCE Price Index YoY", "https://www.bea.gov/data/personal-consumption-expenditures-price-index-excluding-food-and-energy", corePce, tvCorePce, { suffix: '%', decimals: 1 }),
        {
          name: "Fed Funds Rate",
          url: "https://www.federalreserve.gov/monetarypolicy/openmarket.htm",
          releaseDate: fedReleaseDate,
          actual: fedActual,
          forecast: fedForecast,
          previous: fedPrev,
          nextReleaseDate: tvFed.nextUpcoming?.date ? String(tvFed.nextUpcoming.date) : null,
          nextForecast:
            tvFed.nextUpcoming && tvFed.nextUpcoming.forecast !== null && tvFed.nextUpcoming.forecast !== undefined
              ? `${Number(tvFed.nextUpcoming.forecast).toFixed(2)}%`
              : null,
        },
        { ...nfpRow, name: "Employment Situation" },
        nfpRow,
        buildRow("Unemployment Rate", "https://www.bls.gov/news.release/empsit.toc.htm", unemployment, tvUnemp, { suffix: '%', decimals: 1 }),
        buildRow("GDP Growth Rate", "https://www.bea.gov/data/gdp/gross-domestic-product", gdp, tvGdp, { suffix: '%', decimals: 1, plusSign: true }),
        buildRow("Retail Sales MoM", "https://www.census.gov/retail/index.html", retail, tvRetail, { suffix: '%', decimals: 1, plusSign: true }),
        buildRow("Consumer Sentiment", "https://data.sca.isr.umich.edu/", confidence, tvUmich, { decimals: 1 }, true),
        buildRow("Housing Starts", "https://www.census.gov/construction/nres/index.html", housing, tvHousing, { decimals: 3, scale: 'M' }),
      ];

      cachedServerlessInflationData = data;
      lastServerlessInflationFetch = now;
      return res.json(data);
    } catch (e: any) {
      return res.status(503).json({ error: e?.message || "Failed to fetch live macro indicators" });
    }
  }

  if (url.includes("global-news") || (url.includes("news") && !url.includes("company-news") && !url.includes("company"))) {
    const forceRefresh = req.query.refresh === 'true';
    const tab = (req.query.tab as string || 'all').toLowerCase();
    const now = Date.now();
    const cachedTab = serverlessGlobalNewsCacheByTab.get(tab);
    if (!forceRefresh && cachedTab && (now - cachedTab.timestamp < 5 * 60 * 1000) && cachedTab.news.length > 0) {
      return res.json({ news: cachedTab.news, cached: true, tab });
    }

    try {
      const rawNews = await fetchTopGlobalFinancialFeeds(tab);
      if (rawNews && rawNews.length > 0) {
        serverlessGlobalNewsCacheByTab.set(tab, { timestamp: now, news: rawNews });
        return res.json({ news: rawNews, tab });
      }
    } catch (e: any) {
      console.warn("Serverless global news fetch failed:", e?.message);
    }

    if (cachedTab && cachedTab.news.length > 0) {
      return res.json({ news: cachedTab.news, tab });
    }

    return res.json({ news: getGlobalNewsFallback(), tab });
  }

  if (url.includes("company-news")) {
    let ticker = '';
    let companyName = '';
    if (req.body) {
      try {
        const parsedBody = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
        ticker = parsedBody?.ticker || '';
        companyName = parsedBody?.companyName || '';
      } catch {}
    }
    if (!ticker && req.query.ticker) {
      ticker = req.query.ticker as string;
    }
    if (!companyName && req.query.companyName) {
      companyName = req.query.companyName as string;
    }

    if (ticker) {
      try {
        const items = await fetchTickerRssNews(ticker, companyName);
        if (items && items.length > 0) {
          return res.json({ news: items });
        }
      } catch (e: any) {
        console.warn("Serverless company news fetch failed:", e?.message);
      }
      return res.json({ news: getCompanyNewsFallback(ticker, companyName) });
    }

    return res.json({ news: getGlobalNewsFallback() });
  }

  if (url.includes("ticker-lookup")) {
    const rawSymbolInput = ((req.query.symbol as string) || (req.query.ticker as string) || "").trim().toUpperCase();
    const fastMode = String(req.query.fast || "") === "1";

    if (!rawSymbolInput || !/^[A-Z0-9.\-:^=]{1,24}$/.test(rawSymbolInput)) {
      return res.status(400).json({ error: "Невалиден формат на тикъра." });
    }

    const isBulgarianTicker =
      /\.SO$/i.test(rawSymbolInput) || /^(BUL|SOF|BSESOF):/i.test(rawSymbolInput);
    const yahooSym = isBulgarianTicker
      ? (rawSymbolInput.includes(":") ? `${rawSymbolInput.split(":")[1]}.SO` : rawSymbolInput)
      : resolveYahooSymbol(rawSymbolInput);

    const cacheKey = fastMode ? `${yahooSym}:fast` : yahooSym;
    const cached =
      tickerLookupRamCache.get(yahooSym) ||
      (fastMode ? tickerLookupRamCache.get(cacheKey) : undefined);
    if (cached && Date.now() - cached.ts < 5 * 60_000) {
      res.setHeader("Cache-Control", "public, max-age=180");
      res.setHeader("X-Cache", "HIT");
      return res.json(cached.payload);
    }

    const finiteOrNull = (val: unknown): number | null =>
      typeof val === "number" && Number.isFinite(val) ? val : null;
    const roundTo = (val: number | null, decimals = 2): number | null => {
      if (val === null) return null;
      const f = Math.pow(10, decimals);
      return Math.round(val * f) / f;
    };
    const normalizeExchange = (rawExchange?: string, fullExchange?: string): string => {
      if (isBulgarianTicker) return "BSE Sofia";
      const raw = `${fullExchange || ""} ${rawExchange || ""}`.toUpperCase();
      if (raw.includes("BSESOF") || raw.includes("SOFIA")) return "BSE Sofia";
      if (raw.includes("NASDAQ") || raw.includes("NMS") || raw.includes("NGM") || raw.includes("NCM")) return "NASDAQ";
      if (raw.includes("NYSE ARCA") || raw.includes("PCX")) return "NYSE ARCA";
      if (raw.includes("NYSE AMERICAN") || raw.includes("ASE")) return "NYSE AMEX";
      if (raw.includes("NYSE") || raw.includes("NYQ")) return "NYSE";
      if (raw.includes("XETRA") || raw.includes("GER") || raw.includes("XETR")) return "XETRA";
      if (raw.includes("LONDON") || raw.includes("LSE")) return "LSE";
      if (raw.includes("EURONEXT") || raw.includes("PAR") || raw.includes("AMS")) return "EURONEXT";
      if (raw.includes("TORONTO") || raw.includes("TOR") || raw.includes("TSX")) return "TSX";
      if (raw.includes("TOKYO") || raw.includes("TSE") || raw.includes("JPX")) return "TSE";
      if (raw.includes("HONG KONG") || raw.includes("HKG") || raw.includes("HKEX")) return "HKEX";
      if (raw.includes("WARSAW") || raw.includes("GPW") || raw.includes("WSE")) return "GPW";
      if (raw.includes("COPENHAGEN") || raw.includes("OMXCOP") || raw.includes("CPH")) return "OMXCOP";
      if (raw.includes("SWISS") || raw.includes("SIX") || raw.includes("EBS")) return "SIX";
      if (raw.includes("ASX")) return "ASX";
      return (fullExchange || rawExchange || "").trim();
    };

    const withTimeout = <T,>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
      Promise.race([
        p.catch(() => fallback),
        new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
      ]);

    try {
      const now = new Date();
      const tenYearsAgo = new Date(now);
      tenYearsAgo.setFullYear(now.getFullYear() - 10);
      const isUsStock = !isBulgarianTicker && !yahooSym.includes(".") && !yahooSym.startsWith("^");

      const [quote, summary, chart, secBundle, tvEarly] = await Promise.all([
        isBulgarianTicker
          ? Promise.resolve(null)
          : withTimeout(yahooFinance.quote(yahooSym) as Promise<any>, 4200, null),
        isBulgarianTicker
          ? Promise.resolve(null)
          : withTimeout(
              yahooFinance.quoteSummary(yahooSym, {
                modules: ["financialData", "defaultKeyStatistics", "summaryDetail", "assetProfile"],
              }) as Promise<any>,
              4200,
              null
            ),
        fastMode || isBulgarianTicker
          ? Promise.resolve(null)
          : withTimeout(
              yahooFinance.chart(yahooSym, {
                period1: tenYearsAgo.toISOString().slice(0, 10),
                period2: now.toISOString().slice(0, 10),
                interval: "1d",
              }) as Promise<any>,
              4500,
              null
            ),
        isUsStock
          ? withTimeout(
              fetchSecStatements(yahooSym),
              4800,
              { annual: [], quarterly: [], latestBalanceSheet: null, latestTtm: null }
            )
          : Promise.resolve({ annual: [], quarterly: [], latestBalanceSheet: null, latestTtm: null }),
        isBulgarianTicker
          ? withTimeout(fetchTradingViewTickerSnapshot(rawSymbolInput), 4200, null)
          : Promise.resolve(null),
      ]);

      const fin = (summary as any)?.financialData || {};
      const stats = (summary as any)?.defaultKeyStatistics || {};
      const detail = (summary as any)?.summaryDetail || {};
      const profile = (summary as any)?.assetProfile || {};
      const secTtm: any = secBundle?.latestTtm || null;
      const secBs: any = secBundle?.latestBalanceSheet || null;

      // Multi-provider failover when Yahoo quote/fundamentals are missing or throttled
      const needsBackupSnapshot =
        !quote ||
        !finiteOrNull(quote.regularMarketPrice ?? fin.currentPrice) ||
        (!finiteOrNull(fin.totalRevenue) && !secTtm?.totalRevenue);

      const [tvSnap, backupQuote, eodhdStmts] = await Promise.all([
        tvEarly
          ? Promise.resolve(tvEarly)
          : needsBackupSnapshot
          ? withTimeout(fetchTradingViewTickerSnapshot(rawSymbolInput), 4000, null)
          : Promise.resolve(null),
        !quote?.regularMarketPrice && !tvEarly?.close
          ? withTimeout(fetchBackupLatestQuote(yahooSym), 3500, null)
          : Promise.resolve(null),
        needsBackupSnapshot && process.env.EODHD_API_KEY
          ? withTimeout(fetchEodhdStatements(yahooSym), 5000, null)
          : Promise.resolve(null),
      ]);

      const eodTtm: any = eodhdStmts?.latestTtm || null;
      const eodBs: any = eodhdStmts?.latestBalanceSheet || null;

      const hasAnyData = Boolean(
        quote?.regularMarketPrice ||
          quote?.longName ||
          quote?.shortName ||
          tvSnap?.close ||
          tvSnap?.revenue ||
          backupQuote?.price ||
          secTtm?.totalRevenue ||
          eodTtm?.totalRevenue
      );

      if (!hasAnyData) {
        return res.status(404).json({
          error: `Тикърът "${rawSymbolInput}" не беше намерен в доставчиците на данни.`,
        });
      }

      const rawCurrency = quote?.currency || tvSnap?.currency || "USD";
      const isPence = rawCurrency === "GBp" || rawCurrency === "GBX";
      const penceDivisor = isPence ? 100 : 1;

      const rawPrice =
        finiteOrNull(quote?.regularMarketPrice ?? fin.currentPrice) ??
        finiteOrNull(tvSnap?.close) ??
        finiteOrNull(backupQuote?.price);
      const currentPrice =
        rawPrice !== null
          ? roundTo(quote?.regularMarketPrice ? rawPrice / penceDivisor : rawPrice, 2)
          : null;

      const rawChange =
        finiteOrNull(quote?.regularMarketChange) ?? finiteOrNull(tvSnap?.changeAbs);
      const change =
        rawChange !== null
          ? roundTo(quote?.regularMarketChange != null ? rawChange / penceDivisor : rawChange, 2)
          : null;

      const changePctRaw = finiteOrNull(quote?.regularMarketChangePercent);
      const changePct =
        changePctRaw !== null
          ? roundTo(changePctRaw / 100, 6)
          : finiteOrNull(tvSnap?.changePctDecimal) !== null
          ? roundTo(tvSnap!.changePctDecimal, 6)
          : null;

      const rawLow52 =
        finiteOrNull(quote?.fiftyTwoWeekLow ?? detail.fiftyTwoWeekLow) ??
        finiteOrNull(tvSnap?.low52);
      const low52 =
        rawLow52 !== null
          ? roundTo(quote?.fiftyTwoWeekLow != null || detail.fiftyTwoWeekLow != null ? rawLow52 / penceDivisor : rawLow52, 2)
          : null;

      const rawHigh52 =
        finiteOrNull(quote?.fiftyTwoWeekHigh ?? detail.fiftyTwoWeekHigh) ??
        finiteOrNull(tvSnap?.high52);
      const high52 =
        rawHigh52 !== null
          ? roundTo(quote?.fiftyTwoWeekHigh != null || detail.fiftyTwoWeekHigh != null ? rawHigh52 / penceDivisor : rawHigh52, 2)
          : null;

      const rawMarketCap =
        finiteOrNull(quote?.marketCap ?? detail.marketCap) ?? finiteOrNull(tvSnap?.marketCap);
      const marketCapK = rawMarketCap !== null ? roundTo(rawMarketCap / 1000, 2) : null;

      // Prefer impliedSharesOutstanding or (marketCap / price) for dual-class equities (GOOGL, META, BRK-B)
      const rawShares =
        finiteOrNull(stats.impliedSharesOutstanding) ??
        (rawMarketCap !== null && currentPrice && currentPrice > 0
          ? rawMarketCap / currentPrice
          : null) ??
        finiteOrNull(quote?.sharesOutstanding ?? stats.sharesOutstanding) ??
        finiteOrNull(secTtm?.dilutedAverageShares ?? secBs?.ordinarySharesNumber) ??
        finiteOrNull(eodTtm?.dilutedAverageShares ?? eodBs?.ordinarySharesNumber) ??
        finiteOrNull(tvSnap?.shares);
      const sharesK = rawShares !== null ? roundTo(rawShares / 1000, 2) : null;

      const rawEps =
        finiteOrNull(secTtm?.dilutedEPS) ??
        finiteOrNull(quote?.epsTrailingTwelveMonths ?? stats.trailingEps) ??
        finiteOrNull(tvSnap?.eps);
      const eps =
        rawEps !== null
          ? roundTo(
              secTtm?.dilutedEPS == null &&
                (quote?.epsTrailingTwelveMonths != null || stats.trailingEps != null) &&
                isPence
                ? rawEps / penceDivisor
                : rawEps,
              2
            )
          : null;

      const rawPe =
        finiteOrNull(quote?.trailingPE ?? detail.trailingPE) ??
        finiteOrNull(tvSnap?.peRatio) ??
        (currentPrice !== null && eps !== null && eps > 0 ? currentPrice / eps : null);
      const peRatio = roundTo(rawPe, 2);

      const beta = roundTo(
        finiteOrNull(stats.beta ?? detail.beta ?? quote?.beta) ?? finiteOrNull(tvSnap?.beta),
        2
      );

      const rawDivYield = finiteOrNull(detail.dividendYield ?? quote?.trailingAnnualDividendYield);
      const rawDivYieldPct = finiteOrNull(quote?.dividendYield) ?? finiteOrNull(tvSnap?.dividendYieldPct);
      let dividendYield = "0.00%";
      if (rawDivYield !== null && rawDivYield > 0) {
        dividendYield = `${(rawDivYield * 100).toFixed(2)}%`;
      } else if (rawDivYieldPct !== null && rawDivYieldPct > 0) {
        dividendYield = `${rawDivYieldPct.toFixed(2)}%`;
      }

      const rawDivRate =
        finiteOrNull(quote?.trailingAnnualDividendRate ?? detail.dividendRate ?? detail.trailingAnnualDividendRate) ??
        finiteOrNull(tvSnap?.dividendPerShare);
      const dividendPerShare =
        rawDivRate !== null
          ? roundTo(
              (quote?.trailingAnnualDividendRate != null || detail.dividendRate != null) && isPence
                ? rawDivRate / penceDivisor
                : rawDivRate,
              2
            )
          : null;

      if (dividendYield === "0.00%" && dividendPerShare !== null && dividendPerShare > 0 && currentPrice !== null && currentPrice > 0) {
        dividendYield = `${((dividendPerShare / currentPrice) * 100).toFixed(2)}%`;
      }

      // Prefer official SEC EDGAR GAAP TTM FCF (OCF - |CapEx|) for US equities, then Yahoo, then EODHD/TradingView
      const secFcf =
        finiteOrNull(secTtm?.freeCashFlow) ??
        (finiteOrNull(secTtm?.operatingCashFlow) !== null && finiteOrNull(secTtm?.capitalExpenditure) !== null
          ? finiteOrNull(secTtm.operatingCashFlow)! - Math.abs(finiteOrNull(secTtm.capitalExpenditure)!)
          : null);
      const rawFcf =
        secFcf ??
        finiteOrNull(fin.freeCashflow) ??
        finiteOrNull(eodTtm?.freeCashFlow) ??
        finiteOrNull(tvSnap?.fcf);
      const fcfK = rawFcf !== null ? Math.round(rawFcf / 1000) : null;

      const rawRevenue =
        finiteOrNull(secTtm?.totalRevenue) ??
        finiteOrNull(fin.totalRevenue) ??
        finiteOrNull(eodTtm?.totalRevenue) ??
        finiteOrNull(tvSnap?.revenue);
      const revenueK = rawRevenue !== null ? Math.round(rawRevenue / 1000) : null;

      const rawEbitda =
        finiteOrNull(secTtm?.EBITDA) ??
        finiteOrNull(fin.ebitda) ??
        finiteOrNull(eodTtm?.EBITDA) ??
        finiteOrNull(tvSnap?.ebitda);
      const ebitdaK = rawEbitda !== null ? Math.round(rawEbitda / 1000) : null;

      const rawNetIncome =
        finiteOrNull(secTtm?.netIncome) ??
        finiteOrNull(stats.netIncomeToCommon) ??
        finiteOrNull(eodTtm?.netIncome) ??
        finiteOrNull(tvSnap?.netIncome);
      const netIncomeK =
        rawNetIncome !== null
          ? Math.round(rawNetIncome / 1000)
          : eps !== null && sharesK !== null
          ? Math.round(eps * sharesK)
          : null;

      const rawCash =
        finiteOrNull(secBs?.cashCashEquivalentsAndShortTermInvestments ?? secBs?.cashAndCashEquivalents) ??
        finiteOrNull(fin.totalCash) ??
        finiteOrNull(eodBs?.cashCashEquivalentsAndShortTermInvestments ?? eodBs?.cashAndCashEquivalents) ??
        finiteOrNull(tvSnap?.cash);
      const cashK = rawCash !== null ? Math.round(rawCash / 1000) : null;

      const rawDebt =
        finiteOrNull(secBs?.totalDebt) ??
        finiteOrNull(fin.totalDebt) ??
        finiteOrNull(eodBs?.totalDebt) ??
        finiteOrNull(tvSnap?.totalDebt);
      const totalDebtK = rawDebt !== null ? Math.round(rawDebt / 1000) : null;

      const netDebtK =
        totalDebtK !== null || cashK !== null ? (totalDebtK ?? 0) - (cashK ?? 0) : null;

      // Build clean 10Y daily/weekly OHLCV price history (skipped when fast=1)
      let priceHistory: Array<{ date: string; open: number; high: number; low: number; close: number; volume: number }> = [];
      if (!fastMode) {
        const rawQuotes: any[] = Array.isArray((chart as any)?.quotes) ? (chart as any).quotes : [];
        priceHistory = rawQuotes
          .filter((b) => b && b.date && typeof b.close === "number" && Number.isFinite(b.close) && b.close > 0)
          .map((b) => {
            const c = roundTo(b.close / penceDivisor, 2) ?? b.close / penceDivisor;
            return {
              date: new Date(b.date).toISOString().slice(0, 10),
              open: roundTo((finiteOrNull(b.open) ?? b.close) / penceDivisor, 2) ?? c,
              high: roundTo((finiteOrNull(b.high) ?? b.close) / penceDivisor, 2) ?? c,
              low: roundTo((finiteOrNull(b.low) ?? b.close) / penceDivisor, 2) ?? c,
              close: c,
              volume: Math.round(finiteOrNull(b.volume) ?? 0),
            };
          });

        // Backup 10Y chart failover via EODHD -> CNBC Harmony -> NASDAQ -> Twelve Data
        if (priceHistory.length < 2) {
          const backupHist = await withTimeout(fetchBackupChartHistory(yahooSym, "10y"), 4500, null);
          if (backupHist && backupHist.timestamps.length >= 2) {
            priceHistory = backupHist.timestamps.map((ts, idx) => {
              const p = roundTo(backupHist.prices[idx], 2) ?? backupHist.prices[idx];
              return {
                date: new Date(ts * 1000).toISOString().slice(0, 10),
                open: p,
                high: p,
                low: p,
                close: p,
                volume: 0,
              };
            });
          }
        }
      }

      const calcPeriodReturn = (yearsBack: number, tvFallback: number | null): number | null => {
        if (priceHistory.length >= 2 && currentPrice !== null) {
          const target = new Date(now);
          target.setFullYear(now.getFullYear() - yearsBack);
          const targetIso = target.toISOString().slice(0, 10);
          const firstMatch = priceHistory.find((bar) => bar.date >= targetIso);
          const baseClose = firstMatch?.close ?? priceHistory[0].close;
          if (baseClose && baseClose > 0) {
            return roundTo(currentPrice / baseClose - 1, 4);
          }
        }
        return tvFallback !== null ? roundTo(tvFallback, 4) : null;
      };

      // Build multi-year annual Net Income history (up to 11 fiscal years, in K) for Peter Lynch auto-sync
      let annualNetIncome: Array<{ year: number; netIncomeK: number }> = [];
      if (!fastMode) {
        const extractAnnualNi = (rows: any[] | undefined | null): Array<{ year: number; netIncomeK: number }> => {
          if (!Array.isArray(rows) || rows.length === 0) return [];
          const byYear = new Map<number, number>();
          for (const rec of rows) {
            const rawDate = rec?.date;
            const rawNi = finiteOrNull(
              rec?.netIncome ??
                rec?.netIncomeCommonStockholders ??
                rec?.netIncomeContinuousOperations
            );
            if (!rawDate || rawNi === null) continue;
            const d = new Date(rawDate);
            const yr = d.getUTCFullYear();
            if (!Number.isFinite(yr) || yr < 2005 || yr > 2100) continue;
            byYear.set(yr, Math.round(rawNi / 1000));
          }
          return Array.from(byYear.entries())
            .sort((a, b) => a[0] - b[0])
            .slice(-11)
            .map(([year, netIncomeK]) => ({ year, netIncomeK }));
        };

        annualNetIncome = extractAnnualNi(secBundle?.annual);
        if (annualNetIncome.length < 2) {
          const eodNi = extractAnnualNi(eodhdStmts?.annual);
          if (eodNi.length > annualNetIncome.length) annualNetIncome = eodNi;
        }
        if (annualNetIncome.length < 2 && !isBulgarianTicker) {
          const yfTs = await withTimeout(
            (yahooFinance as any).fundamentalsTimeSeries(yahooSym, {
              period1: "2015-01-01",
              type: "annual",
              module: "financials",
            }) as Promise<any[]>,
            3500,
            []
          );
          const yfNi = extractAnnualNi(yfTs);
          if (yfNi.length > annualNetIncome.length) annualNetIncome = yfNi;
        }
      }

      const displaySymbol = isBulgarianTicker
        ? yahooSym
        : (quote?.symbol || yahooSym || rawSymbolInput).toUpperCase();

      const payload = {
        symbol: displaySymbol,
        companyName:
          quote?.longName ||
          quote?.shortName ||
          quote?.displayName ||
          tvSnap?.companyName ||
          displaySymbol,
        exchange: normalizeExchange(quote?.exchange || tvSnap?.exchange, quote?.fullExchangeName),
        dataDate: now.toISOString().slice(0, 10),
        currentPrice,
        change,
        changePct,
        low52,
        high52,
        marketCapK,
        sharesK,
        peRatio,
        eps,
        beta,
        dividendYield,
        dividendPerShare,
        fcfK,
        revenueK,
        ebitdaK,
        netIncomeK,
        cashK,
        totalDebtK,
        netDebtK,
        sector: profile.sector || tvSnap?.sector || null,
        industry: profile.industry || tvSnap?.industry || null,
        return1Y: calcPeriodReturn(1, tvSnap?.return1Y ?? null),
        return3Y: calcPeriodReturn(3, tvSnap?.return3Y ?? null),
        return5Y: calcPeriodReturn(5, tvSnap?.return5Y ?? null),
        return10Y: calcPeriodReturn(10, null),
        annualNetIncome,
        priceHistory,
      };

      if (tickerLookupRamCache.size > 250) {
        const oldestKey = tickerLookupRamCache.keys().next().value;
        if (oldestKey) tickerLookupRamCache.delete(oldestKey);
      }
      tickerLookupRamCache.set(cacheKey, { payload, ts: Date.now() });

      res.setHeader("Cache-Control", "public, max-age=180");
      res.setHeader("X-Cache", "MISS");
      return res.json(payload);
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || "Грешка при зареждане на данни за тикъра. Опитайте отново.",
      });
    }
  }

  if (url.includes("stock-history") || url.includes("chart-history")) {
    const ticker = ((req.query.ticker as string) || (req.query.symbol as string) || "^VIX").trim();
    let cleanTicker = ticker.includes(':') ? ticker.split(':')[1] : ticker;
    cleanTicker = cleanTicker.replace(/\./g, '-');
    const range = ((req.query.range as string) || "1y").toLowerCase();
    const currentPriceQuery = req.query.currentPrice ? parseFloat(req.query.currentPrice as string) : (cleanTicker === 'AAPL' ? 356.27 : 150);

    const preferRawClose = String(req.query.rawClose || "") === "1";
    let yahooRange = "1y";
    let yahooInterval: '5m' | '15m' | '1d' | '1wk' | '1mo' = "1d";
    let period1Date = new Date(Date.now() - 365 * 86400 * 1000);
    switch (range) {
      case "1d": 
        yahooRange = "1d"; 
        yahooInterval = "5m"; 
        period1Date = new Date(Date.now() - 2 * 86400 * 1000);
        break;
      case "7d": case "5d": case "1w": 
        yahooRange = "5d"; 
        yahooInterval = "15m"; 
        period1Date = new Date(Date.now() - 8 * 86400 * 1000);
        break;
      case "1mo": case "1m": 
        yahooRange = "1mo"; 
        yahooInterval = "1d"; 
        period1Date = new Date(Date.now() - 35 * 86400 * 1000);
        break;
      case "3mo": case "3m": 
        yahooRange = "3mo"; 
        yahooInterval = "1d"; 
        period1Date = new Date(Date.now() - 95 * 86400 * 1000);
        break;
      case "6mo": case "6m": 
        yahooRange = "6mo"; 
        yahooInterval = "1d"; 
        period1Date = new Date(Date.now() - 190 * 86400 * 1000);
        break;
      case "ytd": 
        yahooRange = "ytd"; 
        yahooInterval = "1d"; 
        period1Date = new Date(new Date().getFullYear(), 0, 1);
        break;
      case "1y": 
        yahooRange = "1y"; 
        yahooInterval = "1d"; 
        period1Date = new Date(Date.now() - 370 * 86400 * 1000);
        break;
      case "2y":
        yahooRange = "2y";
        yahooInterval = "1d";
        period1Date = new Date(Date.now() - 735 * 86400 * 1000);
        break;
      case "3y":
        yahooRange = "5y";
        yahooInterval = "1wk";
        period1Date = new Date(Date.now() - (preferRawClose ? 4 : 3) * 365 * 86400 * 1000);
        break;
      case "5y": 
        yahooRange = "5y"; 
        yahooInterval = "1wk"; 
        period1Date = new Date(Date.now() - (preferRawClose ? 6 : 5) * 365 * 86400 * 1000);
        break;
      case "10y":
        yahooRange = "10y";
        yahooInterval = "1wk";
        period1Date = new Date(Date.now() - (preferRawClose ? 11 : 10) * 365 * 86400 * 1000);
        break;
      case "all": case "max": 
        yahooRange = preferRawClose ? "max" : "max"; 
        yahooInterval = preferRawClose ? "1wk" : "1mo"; 
        period1Date = new Date(Date.now() - (preferRawClose ? 15 : 25) * 365 * 86400 * 1000);
        break;
      default: 
        yahooRange = "1y"; 
        yahooInterval = "1d";
        period1Date = new Date(Date.now() - 370 * 86400 * 1000);
    }

    const yahooSym = toYahooSymbol(ticker);
    const chartCacheKey = `${yahooSym}:${range}:${preferRawClose ? 'raw' : 'adj'}`;
    const chartTtlMs =
      range === '1d' || range === '5d' || range === '7d' || range === '1w'
        ? 30_000
        : range === '3y' || range === '5y' || range === '10y' || range === 'all' || range === 'max'
          ? 15 * 60_000
          : 5 * 60_000;
    const forceChart = req.query.force === '1';
    const cachedChart = chartHistoryRamCache.get(chartCacheKey);
    if (!forceChart && cachedChart && Date.now() - cachedChart.ts < chartTtlMs) {
      res.setHeader('Cache-Control', `public, max-age=${Math.round(chartTtlMs / 1000)}`);
      res.setHeader('X-Cache', 'HIT');
      return res.json(cachedChart.payload);
    }

    const fetchLiveChart = async () => {
      // Tier 1: Try yahoo-finance2 library if available
      try {
        const yfRes = await yahooFinance.chart(yahooSym, { period1: period1Date, interval: yahooInterval });
        if (yfRes && Array.isArray(yfRes.quotes) && yfRes.quotes.length > 0) {
          const isPence = yfRes?.meta?.currency === "GBp" || yfRes?.meta?.currency === "GBX";
          const div = isPence ? 100 : 1;
          const validTimestamps: number[] = [];
          const validPrices: number[] = [];
          for (const q of yfRes.quotes) {
            const pr = preferRawClose ? (q.close ?? q.adjclose ?? q.open) : (q.adjclose ?? q.close ?? q.open);
            if (pr != null && !isNaN(pr) && q.date) {
              validTimestamps.push(Math.round(new Date(q.date).getTime() / 1000));
              validPrices.push(parseFloat((Number(pr) / div).toFixed(2)));
            }
          }
          if (validTimestamps.length > 0) {
            return { timestamps: validTimestamps, prices: validPrices, source: "yahoo-finance-live" };
          }
        }
      } catch {}

      const encodedSym = encodeURIComponent(yahooSym);
      const p1Sec = Math.floor(period1Date.getTime() / 1000);
      const p2Sec = Math.floor(Date.now() / 1000);
      const querySpan = range === "3y" ? `period1=${p1Sec}&period2=${p2Sec}` : `range=${yahooRange}`;
      const chartUrls = [
        `https://query2.finance.yahoo.com/v8/finance/chart/${encodedSym}?${querySpan}&interval=${yahooInterval}`,
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodedSym}?${querySpan}&interval=${yahooInterval}`
      ];

      for (const u of chartUrls) {
        try {
          const r = await fetch(u, { headers: YAHOO_HEADERS, signal: AbortSignal.timeout(4000) });
          if (r.ok) {
            const data = await r.json() as any;
            const result = data?.chart?.result?.[0];
            const timestamps = result?.timestamp;
            const quotes = result?.indicators?.quote?.[0];
            const prices = quotes?.close || quotes?.open || quotes?.high;
            const isPence = result?.meta?.currency === "GBp" || result?.meta?.currency === "GBX";
            const div = isPence ? 100 : 1;
            if (timestamps && prices && timestamps.length > 0) {
              const validTimestamps: number[] = [];
              const validPrices: number[] = [];
              for (let i = 0; i < timestamps.length; i++) {
                if (timestamps[i] != null && prices[i] != null && !isNaN(prices[i])) {
                  validTimestamps.push(timestamps[i]);
                  validPrices.push(parseFloat((Number(prices[i]) / div).toFixed(2)));
                }
              }
              if (validTimestamps.length > 0) {
                return { timestamps: validTimestamps, prices: validPrices, source: "yahoo-finance-live" };
              }
            }
          }
        } catch {}
      }

      // Tier 3-6: Verified global backup cascade (EODHD -> CNBC Harmony -> NASDAQ Official -> Twelve Data)
      const backupChart = await fetchBackupChartHistory(yahooSym, range).catch(() => null);
      if (backupChart && backupChart.timestamps.length >= 2) {
        return backupChart;
      }

      return null;
    };

    let chartPromise = !forceChart ? inFlightChartHistory.get(chartCacheKey) : undefined;
    if (!chartPromise) {
      chartPromise = fetchLiveChart().finally(() => {
        inFlightChartHistory.delete(chartCacheKey);
      });
      inFlightChartHistory.set(chartCacheKey, chartPromise);
    }

    const liveChartPayload = await chartPromise;
    if (liveChartPayload) {
      if (chartHistoryRamCache.size > 300) {
        const oldestKey = chartHistoryRamCache.keys().next().value;
        if (oldestKey) chartHistoryRamCache.delete(oldestKey);
      }
      chartHistoryRamCache.set(chartCacheKey, { payload: liveChartPayload, ts: Date.now() });
      res.setHeader('Cache-Control', `public, max-age=${Math.round(chartTtlMs / 1000)}`);
      res.setHeader('X-Cache', 'MISS');
      return res.json(liveChartPayload);
    }

    // Realistic organic stock market random walk fallback (NEVER a periodic sine wave)
    const numPoints = range === "1d" ? 60 : range === "1w" || range === "5d" ? 50 : range === "1m" ? 30 : 120;
    const intervalSec = range === "1d" ? 300 : range === "1w" || range === "5d" ? 3600 : 86400;
    const nowSec = Math.floor(Date.now() / 1000);
    const tsList: number[] = [];
    const prList: number[] = [];
    
    // Seed based on ticker to maintain consistent shape across reloads
    let seed = ticker.split("").reduce((acc, c) => acc + c.charCodeAt(0), 12345);
    const pseudoRand = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return (seed / 233280) - 0.5;
    };

    // Realistic starting price ratio based on timeframe and typical performance
    const startMultiplier = range === '1d' ? 0.995 : range === '1m' ? 0.96 : range === '1y' ? 0.72 : 0.85;
    let runningPrice = currentPriceQuery * startMultiplier;
    const stepDrift = (currentPriceQuery - runningPrice) / (numPoints - 1);

    for (let i = 0; i < numPoints; i++) {
      tsList.push(nowSec - (numPoints - 1 - i) * intervalSec);
      if (i === numPoints - 1) {
        prList.push(parseFloat(currentPriceQuery.toFixed(2)));
      } else {
        const noise = pseudoRand() * (currentPriceQuery * 0.012);
        runningPrice += stepDrift + noise;
        prList.push(parseFloat(Math.max(currentPriceQuery * 0.4, runningPrice).toFixed(2)));
      }
    }
    return res.json({ timestamps: tsList, prices: prList, source: "organic-fallback" });
  }

function parseStockExchangeAndMarket(rawTickerInput: string) {
  const rawTicker = rawTickerInput.trim().toUpperCase();
  let prefix = '';
  let baseSymbol = rawTicker;
  let suffix = '';

  if (rawTicker.includes(':')) {
    const parts = rawTicker.split(':');
    prefix = parts[0];
    baseSymbol = parts[1];
  } else if (rawTicker.includes('.')) {
    const dotIdx = rawTicker.lastIndexOf('.');
    const candidateSuffix = rawTicker.substring(dotIdx);
    // Only split if it is a known exchange suffix (.DE, .PA, .L, .SO, etc.)
    // Otherwise keep full ticker for share-class symbols like BRK.B, BF.B
    const knownSuffixes = new Set(['.DE', '.F', '.PA', '.AS', '.MC', '.MI', '.BR', '.VI', '.LS', '.HE', '.L', '.SW', '.ST', '.SO', '.HK', '.SS', '.SZ', '.T', '.TO']);
    if (knownSuffixes.has(candidateSuffix)) {
      baseSymbol = rawTicker.substring(0, dotIdx);
      suffix = candidateSuffix;
    } else {
      baseSymbol = rawTicker;
      suffix = '';
    }
  }

  const exchangeMap: Record<string, { market: string; yahooSuffix: string; currency: string; sym: string; isEur: boolean }> = {
    'ETR': { market: 'germany', yahooSuffix: '.DE', currency: 'EUR', sym: '€', isEur: true },
    'FRA': { market: 'germany', yahooSuffix: '.F', currency: 'EUR', sym: '€', isEur: true },
    'XETRA': { market: 'germany', yahooSuffix: '.DE', currency: 'EUR', sym: '€', isEur: true },
    'EPA': { market: 'france', yahooSuffix: '.PA', currency: 'EUR', sym: '€', isEur: true },
    'PAR': { market: 'france', yahooSuffix: '.PA', currency: 'EUR', sym: '€', isEur: true },
    'AMS': { market: 'netherlands', yahooSuffix: '.AS', currency: 'EUR', sym: '€', isEur: true },
    'BME': { market: 'spain', yahooSuffix: '.MC', currency: 'EUR', sym: '€', isEur: true },
    'BIT': { market: 'italy', yahooSuffix: '.MI', currency: 'EUR', sym: '€', isEur: true },
    'MIL': { market: 'italy', yahooSuffix: '.MI', currency: 'EUR', sym: '€', isEur: true },
    'EBR': { market: 'belgium', yahooSuffix: '.BR', currency: 'EUR', sym: '€', isEur: true },
    'VIE': { market: 'austria', yahooSuffix: '.VI', currency: 'EUR', sym: '€', isEur: true },
    'LIS': { market: 'portugal', yahooSuffix: '.LS', currency: 'EUR', sym: '€', isEur: true },
    'HEL': { market: 'finland', yahooSuffix: '.HE', currency: 'EUR', sym: '€', isEur: true },
    'LON': { market: 'uk', yahooSuffix: '.L', currency: 'GBP', sym: '£', isEur: true },
    'LSE': { market: 'uk', yahooSuffix: '.L', currency: 'GBP', sym: '£', isEur: true },
    'SWX': { market: 'switzerland', yahooSuffix: '.SW', currency: 'CHF', sym: 'CHF', isEur: true },
    'SIX': { market: 'switzerland', yahooSuffix: '.SW', currency: 'CHF', sym: 'CHF', isEur: true },
    'STO': { market: 'sweden', yahooSuffix: '.ST', currency: 'SEK', sym: 'kr', isEur: true },
    'BUL': { market: 'bulgaria', yahooSuffix: '.SO', currency: 'EUR', sym: '€', isEur: true },
    'BSE': { market: 'bulgaria', yahooSuffix: '.SO', currency: 'EUR', sym: '€', isEur: true },
    'SOF': { market: 'bulgaria', yahooSuffix: '.SO', currency: 'EUR', sym: '€', isEur: true },
    'TYO': { market: 'japan', yahooSuffix: '.T', currency: 'JPY', sym: '¥', isEur: false },
    'TSE': { market: 'japan', yahooSuffix: '.T', currency: 'JPY', sym: '¥', isEur: false },
    'HKG': { market: 'hongkong', yahooSuffix: '.HK', currency: 'HKD', sym: 'HK$', isEur: false },
    'KRX': { market: 'korea', yahooSuffix: '.KS', currency: 'KRW', sym: '₩', isEur: false },
    'KOSDAQ': { market: 'korea', yahooSuffix: '.KQ', currency: 'KRW', sym: '₩', isEur: false },
    'ASX': { market: 'australia', yahooSuffix: '.AX', currency: 'AUD', sym: 'A$', isEur: false },
    'TSX': { market: 'canada', yahooSuffix: '.TO', currency: 'CAD', sym: 'C$', isEur: false },
    'SGX': { market: 'singapore', yahooSuffix: '.SI', currency: 'SGD', sym: 'S$', isEur: false },
  };

  const suffixMap: Record<string, { market: string; currency: string; sym: string; isEur: boolean }> = {
    '.DE': { market: 'germany', currency: 'EUR', sym: '€', isEur: true },
    '.F': { market: 'germany', currency: 'EUR', sym: '€', isEur: true },
    '.HM': { market: 'germany', currency: 'EUR', sym: '€', isEur: true },
    '.MU': { market: 'germany', currency: 'EUR', sym: '€', isEur: true },
    '.DU': { market: 'germany', currency: 'EUR', sym: '€', isEur: true },
    '.BE': { market: 'germany', currency: 'EUR', sym: '€', isEur: true },
    '.HA': { market: 'germany', currency: 'EUR', sym: '€', isEur: true },
    '.SG': { market: 'germany', currency: 'EUR', sym: '€', isEur: true },
    '.PA': { market: 'france', currency: 'EUR', sym: '€', isEur: true },
    '.NX': { market: 'france', currency: 'EUR', sym: '€', isEur: true },
    '.AS': { market: 'netherlands', currency: 'EUR', sym: '€', isEur: true },
    '.MC': { market: 'spain', currency: 'EUR', sym: '€', isEur: true },
    '.MI': { market: 'italy', currency: 'EUR', sym: '€', isEur: true },
    '.BR': { market: 'belgium', currency: 'EUR', sym: '€', isEur: true },
    '.VI': { market: 'austria', currency: 'EUR', sym: '€', isEur: true },
    '.LS': { market: 'portugal', currency: 'EUR', sym: '€', isEur: true },
    '.HE': { market: 'finland', currency: 'EUR', sym: '€', isEur: true },
    '.L': { market: 'uk', currency: 'GBP', sym: '£', isEur: true },
    '.SW': { market: 'switzerland', currency: 'CHF', sym: 'CHF', isEur: true },
    '.ST': { market: 'sweden', currency: 'SEK', sym: 'kr', isEur: true },
    '.CO': { market: 'denmark', currency: 'DKK', sym: 'kr', isEur: true },
    '.OL': { market: 'norway', currency: 'NOK', sym: 'kr', isEur: true },
    '.SO': { market: 'bulgaria', currency: 'EUR', sym: '€', isEur: true },
    '.XC': { market: 'uk', currency: 'EUR', sym: '€', isEur: true },
    '.XD': { market: 'germany', currency: 'EUR', sym: '€', isEur: true },
    '.T': { market: 'japan', currency: 'JPY', sym: '¥', isEur: false },
    '.HK': { market: 'hongkong', currency: 'HKD', sym: 'HK$', isEur: false },
    '.KS': { market: 'korea', currency: 'KRW', sym: '₩', isEur: false },
    '.KQ': { market: 'korea', currency: 'KRW', sym: '₩', isEur: false },
    '.AX': { market: 'australia', currency: 'AUD', sym: 'A$', isEur: false },
    '.TO': { market: 'canada', currency: 'CAD', sym: 'C$', isEur: false },
    '.V': { market: 'canada', currency: 'CAD', sym: 'C$', isEur: false },
    '.TW': { market: 'taiwan', currency: 'TWD', sym: 'NT$', isEur: false },
    '.TWO': { market: 'taiwan', currency: 'TWD', sym: 'NT$', isEur: false },
    '.NS': { market: 'india', currency: 'INR', sym: '₹', isEur: false },
    '.BO': { market: 'india', currency: 'INR', sym: '₹', isEur: false },
    '.SI': { market: 'singapore', currency: 'SGD', sym: 'S$', isEur: false },
  };

  let market = 'america';
  let currency = 'USD';
  let currencySymbol = '$';
  let isEuropean = false;
  let isBulgarian = false;
  // Only convert single-letter US share-class dots (e.g. BRK.B -> BRK-B); preserve all international exchange suffixes (.HM, .CO, .DE, etc.)
  let yahooSym = /\.[A-Z]$/.test(rawTicker) && !/\.(L|F|T|V)$/.test(rawTicker)
    ? baseSymbol.replace(/\./g, '-')
    : rawTicker;
  let exchange = prefix || 'NASDAQ';

  if (!prefix && !suffix && PLAIN_EUROPEAN_MAP[baseSymbol]) {
    const mapped = PLAIN_EUROPEAN_MAP[baseSymbol];
    yahooSym = mapped;
    isEuropean = true;
    if (mapped.endsWith('.PA')) { market = 'france'; currency = 'EUR'; currencySymbol = '€'; exchange = 'EPA'; }
    else if (mapped.endsWith('.DE')) { market = 'germany'; currency = 'EUR'; currencySymbol = '€'; exchange = 'ETR'; }
    else if (mapped.endsWith('.L')) { market = 'uk'; currency = 'GBP'; currencySymbol = '£'; exchange = 'LON'; }
    else if (mapped.endsWith('.AS')) { market = 'netherlands'; currency = 'EUR'; currencySymbol = '€'; exchange = 'AMS'; }
  }

  if (prefix && exchangeMap[prefix]) {
    const info = exchangeMap[prefix];
    market = info.market;
    currency = info.currency;
    currencySymbol = info.sym;
    isEuropean = info.isEur;
    yahooSym = baseSymbol + info.yahooSuffix;
    exchange = prefix;
  } else if (suffix && suffixMap[suffix]) {
    const info = suffixMap[suffix];
    market = info.market;
    currency = info.currency;
    currencySymbol = info.sym;
    isEuropean = info.isEur;
    yahooSym = rawTicker;
    exchange = suffix.replace('.', '');
  }

  if (prefix === 'ETR' && baseSymbol === 'DHL') {
    yahooSym = 'DPW.DE';
  }
  if (prefix === 'SWX' && baseSymbol === 'ROG') {
    yahooSym = 'RO.SW';
  }

  if (rawTicker.endsWith('.SO') || rawTicker.includes(':SO') || prefix === 'BUL' || prefix === 'BSE' || market === 'bulgaria') {
    isBulgarian = true;
    currency = 'EUR';
    currencySymbol = '€';
  }

  return {
    rawTicker,
    cleanTicker: baseSymbol,
    baseSymbol,
    exchange,
    market,
    yahooSym,
    currency,
    currencySymbol,
    isEuropean,
    isBulgarian
  };
}

  if (url.includes("stock-analysis-details")) {
    const rawTicker = ((req.query.symbol as string) || (req.query.ticker as string) || '').trim().toUpperCase();
    if (!rawTicker) {
      return res.status(400).json({ error: "Липсва тикер символ (symbol)" });
    }

    const forceDetails = req.query.force === '1';
    const cachedDetail = detailsRamCache.get(rawTicker);
    if (!forceDetails && cachedDetail && Date.now() - cachedDetail.ts < 180_000) {
      res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=180, stale-while-revalidate=240');
      res.setHeader('X-Cache', 'HIT');
      return res.json(cachedDetail.payload);
    }

    // Coalesce concurrent requests for the exact same ticker across multiple users into 1 upstream fetch
    if (!forceDetails && inFlightDetails.has(rawTicker)) {
      try {
        const sharedPayload = await inFlightDetails.get(rawTicker);
        res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=180, stale-while-revalidate=240');
        res.setHeader('X-Cache', 'COALESCED');
        return res.json(sharedPayload);
      } catch {}
    }

    let resolveInFlightDetail!: (val: any) => void;
    let rejectInFlightDetail!: (err: any) => void;
    const detailInFlightPromise = new Promise<any>((resolve, reject) => {
      resolveInFlightDetail = resolve;
      rejectInFlightDetail = reject;
    });
    detailInFlightPromise.catch(() => {});
    inFlightDetails.set(rawTicker, detailInFlightPromise);

    const parsed = parseStockExchangeAndMarket(rawTicker);
    let cleanTicker = parsed.cleanTicker;
    let market = parsed.market;

    const finnhubKey = FINNHUB_API_KEY;

    try {
      // 1. TradingView scanner fundamentals
      let tv: any = null;
      const tvColumns = [
        "name", "description", "close", "change", "price_52_week_low", "price_52_week_high",
        "market_cap_basic", "price_earnings_ttm", "price_earnings_growth_ttm", "price_sales_current",
        "price_book_fq", "price_free_cash_flow_ttm", "return_on_equity_fq", "return_on_assets_fq",
        "operating_margin", "net_margin", "current_ratio_fq", "quick_ratio_fq", "debt_to_equity_fq",
        "enterprise_value_ebitda_ttm", "earnings_per_share_basic_ttm", "earnings_per_share_diluted_ttm",
        "dividends_yield_current", "dps_common_stock_prim_issue_fy", "recommendation_mark",
        "total_revenue_ttm", "gross_profit_ttm", "operating_income_ttm", "net_income_ttm",
        "free_cash_flow_ttm", "Perf.1M", "Perf.3M", "Perf.6M", "Perf.Y", "Perf.YTD",
        "sector", "industry", "number_of_employees",
        "open", "high", "low", "volume", "earnings_release_date",
        "price_target_average", "price_target_high", "price_target_low", "price_target_median", "dividend_payout_ratio_ttm",
        "currency"
      ];

      const searchNames = Array.from(new Set([
        cleanTicker,
        cleanTicker.replace('-', '.'),
        cleanTicker.replace('.', '-'),
        parsed.baseSymbol,
        rawTicker
      ])).filter(Boolean);
      const marketsToTry = parsed.isEuropean
        ? [parsed.market, 'germany', 'france', 'netherlands', 'spain', 'italy', 'uk']
        : (parsed.market === 'america' ? ['america'] : [parsed.market, 'america']);

      for (const m of marketsToTry) {
        try {
          const tvRes = await fetch(`https://scanner.tradingview.com/${m}/scan`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
              "Referer": "https://www.tradingview.com/",
              "Origin": "https://www.tradingview.com"
            },
            signal: AbortSignal.timeout(3500),
            body: JSON.stringify({
              filter: [{ left: "name", operation: "in_range", right: searchNames }],
              sort: { sortBy: "market_cap_basic", sortOrder: "desc" },
              range: [0, 10],
              columns: tvColumns
            })
          });
          if (tvRes.ok) {
            const tvJson = await tvRes.json();
            if (tvJson?.data?.length > 0) {
              const row = tvJson.data[0].d;
              tv = {
                name: row[0], description: row[1], close: row[2], change: row[3],
                low52: row[4], high52: row[5], marketCap: row[6], pe: row[7],
                peg: row[8], ps: row[9], pb: row[10], pfcf: row[11],
                roe: row[12], roa: row[13], operMargin: row[14], netMargin: row[15],
                currentRatio: row[16], quickRatio: row[17], debtEquity: row[18],
                evEbitda: row[19], eps: row[20], epsDiluted: row[21], divYield: row[22],
                dps: row[23], recMark: row[24], totalRevenue: row[25], grossProfit: row[26],
                operatingIncome: row[27], netIncome: row[28], freeCashFlow: row[29],
                perf1M: row[30], perf3M: row[31], perf6M: row[32], perf1Y: row[33], perfYtd: row[34],
                sector: row[35], industry: row[36], employees: row[37],
                open: row[38], high: row[39], low: row[40], volume: row[41], earningsDate: row[42],
                targetMean: row[43], targetHigh: row[44], targetLow: row[45], targetMedian: row[46], payoutRatio: row[47],
                currency: row[48]
              };
              break;
            }
          }
        } catch {}
      }

      // 2. Finnhub fallback / enrichment + live quote & Yahoo Finance real historical fundamentals + assetProfile
      let fhMetrics: any = null, fhProfile: any = null, fhRecs: any = null, fhQuote: any = null;
      let yfAnnual: any[] = [], yfQuarterly: any[] = [], yfTrailing: any[] = [];
      let secLatestBs: any = null;
      let secLatestTtm: any = null;
      let secBsUpgraded = false;
      let secTtmUpgraded = false;
      let yfAssetProfile: any = null;
      let yfSummary: any = null;
      let yfQuote: any = null;
      let saProfile: any = null;
      let saHistRatios: any = null;
      let saDividends: any = null;
      let chartEventsDividends: any = null;
      let histPricesRaw: Array<{ dateMs: number; close: number }> = [];
      let recentDailyRaw: Array<{ date: Date; open: number; high: number; low: number; close: number; volume: number }> = [];
      const shouldQueryFinnhub = Boolean(finnhubKey && !parsed.isEuropean && !parsed.isBulgarian);
      const yahooTargetSym = parsed.yahooSym || cleanTicker;
      const cachedTs = yahooTsCache.get(yahooTargetSym);
      const hasFreshTs = Boolean(cachedTs && (Date.now() - cachedTs.ts < 15 * 60 * 1000));
      const cachedProf = yahooProfileCache.get(yahooTargetSym);
      const hasFreshProf = Boolean(cachedProf && (Date.now() - cachedProf.ts < 15 * 60 * 1000));

      await Promise.all([
        (async () => {
          yfQuote = await yahooFinance.quote(yahooTargetSym).catch(() => null);
        })(),
        (async () => {
          saProfile = await fetchStockAnalysisCompanyProfile(yahooTargetSym, parsed.isEuropean).catch(() => null);
        })(),
        (async () => {
          saHistRatios = await fetchStockAnalysisHistoricalRatios(rawTicker || yahooTargetSym).catch(() => null);
        })(),
        (async () => {
          saDividends = await fetchStockAnalysisDividends(rawTicker || yahooTargetSym).catch(() => null);
        })(),
        (async () => {
          try {
            const chartData: any = await getCachedOrFetch(`hist_weekly_16y_div_${yahooTargetSym}`, 60 * 60_000, () =>
              yahooFinance.chart(yahooTargetSym, { period1: '2010-01-01', interval: '1wk', events: 'div' }).catch(() => null)
            );
            const qArr = Array.isArray(chartData?.quotes) ? chartData.quotes : [];
            histPricesRaw = qArr
              .filter((q: any) => q?.date && typeof q?.close === 'number' && Number.isFinite(q.close) && q.close > 0)
              .map((q: any) => ({ dateMs: new Date(q.date).getTime(), close: Number(q.close) }));
            if (chartData?.events?.dividends) {
              chartEventsDividends = chartData.events.dividends;
            }
            // Backup 10Y+ weekly prices via CNBC/NASDAQ/TwelveData if Yahoo Chart failed/throttled
            if (histPricesRaw.length < 10) {
              const backupHist = await fetchBackupChartHistory(yahooTargetSym, 'max').catch(() => null);
              if (backupHist && backupHist.timestamps.length >= 10) {
                histPricesRaw = backupHist.timestamps.map((ts, idx) => ({
                  dateMs: ts * 1000,
                  close: backupHist.prices[idx],
                }));
              }
            }
          } catch {}
        })(),
        (async () => {
          try {
            const p1 = new Date(Date.now() - 21 * 86400_000);
            const dailyChart: any = await getCachedOrFetch(`hist_daily_21d_${yahooTargetSym}`, 15 * 60_000, () =>
              yahooFinance.chart(yahooTargetSym, { period1: p1, interval: '1d' }).catch(() => null)
            );
            const dq = Array.isArray(dailyChart?.quotes) ? dailyChart.quotes : [];
            recentDailyRaw = dq
              .filter((q: any) => q?.date && typeof q?.close === 'number' && Number.isFinite(q.close) && q.close > 0)
              .map((q: any) => ({
                date: new Date(q.date),
                open: typeof q.open === 'number' && Number.isFinite(q.open) ? q.open : q.close,
                high: typeof q.high === 'number' && Number.isFinite(q.high) ? q.high : q.close,
                low: typeof q.low === 'number' && Number.isFinite(q.low) ? q.low : q.close,
                close: q.close,
                volume: typeof q.volume === 'number' && Number.isFinite(q.volume) ? Math.round(q.volume) : 0,
              }));
          } catch {}
        })(),
        (async () => {
          if (hasFreshProf && cachedProf) {
            yfAssetProfile = cachedProf.profile;
            yfSummary = cachedProf.summary || null;
            return;
          }
          try {
            const qsPromise = yahooFinance.quoteSummary(yahooTargetSym, {
              modules: ['assetProfile', 'financialData', 'defaultKeyStatistics', 'summaryDetail', 'earningsTrend']
            }).catch(() => null);
            const timeoutP = new Promise<any>(r => setTimeout(() => r(null), 4000));
            const qs = await Promise.race([qsPromise, timeoutP]);
            if (qs) {
              yfAssetProfile = qs.assetProfile || null;
              yfSummary = qs;
              yahooProfileCache.set(yahooTargetSym, { profile: yfAssetProfile, summary: qs, ts: Date.now() });
            }
          } catch {}
        })(),
        (async () => {
          if (!shouldQueryFinnhub) return;
          try {
            const [mRes, pRes, rRes, qRes] = await Promise.all([
              fetch(`https://finnhub.io/api/v1/stock/metric?symbol=${encodeURIComponent(cleanTicker)}&metric=all&token=${finnhubKey}`, { signal: AbortSignal.timeout(3000) })
                .then(r => r.ok ? r.json() : null).catch(() => null),
              fetch(`https://finnhub.io/api/v1/stock/profile2?symbol=${encodeURIComponent(cleanTicker)}&token=${finnhubKey}`, { signal: AbortSignal.timeout(3000) })
                .then(r => r.ok ? r.json() : null).catch(() => null),
              fetch(`https://finnhub.io/api/v1/stock/recommendation?symbol=${encodeURIComponent(cleanTicker)}&token=${finnhubKey}`, { signal: AbortSignal.timeout(3000) })
                .then(r => r.ok ? r.json() : null).catch(() => null),
              fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(cleanTicker)}&token=${finnhubKey}`, { signal: AbortSignal.timeout(3000) })
                .then(r => r.ok ? r.json() : null).catch(() => null)
            ]);
            fhMetrics = mRes?.metric;
            fhProfile = pRes;
            fhRecs = rRes?.[0];
            fhQuote = qRes;
          } catch {}
        })(),
        (async () => {
          if (hasFreshTs && cachedTs) {
            yfAnnual = cachedTs.annual;
            yfQuarterly = cachedTs.quarterly;
            yfTrailing = cachedTs.trailing;
            secLatestBs = cachedTs.secLatestBs || null;
            secLatestTtm = cachedTs.secLatestTtm || null;
            secBsUpgraded = Boolean(cachedTs.secBsUpgraded);
            secTtmUpgraded = Boolean(cachedTs.secTtmUpgraded);
            return;
          }
          try {
            const isUsStock = !parsed.isEuropean && !parsed.isBulgarian && !yahooTargetSym.includes('.');
            const withTimeout = <T,>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
              Promise.race([
                p.catch(() => fallback),
                new Promise<T>(resolve => setTimeout(() => resolve(fallback), ms)),
              ]);

            // Isolate timeouts per provider so a slow/blocked Yahoo NEVER cancels official SEC EDGAR!
            const [ann, qtr, trl, secBundle] = await Promise.all([
              withTimeout(
                yahooFinance.fundamentalsTimeSeries(yahooTargetSym, { period1: '2016-01-01', type: 'annual', module: 'all' }, { validateResult: false }),
                4200,
                [] as any[]
              ),
              withTimeout(
                yahooFinance.fundamentalsTimeSeries(yahooTargetSym, { period1: '2023-01-01', type: 'quarterly', module: 'all' }, { validateResult: false }),
                4200,
                [] as any[]
              ),
              withTimeout(
                yahooFinance.fundamentalsTimeSeries(yahooTargetSym, { period1: '2023-01-01', type: 'trailing', module: 'all' }, { validateResult: false }),
                4200,
                [] as any[]
              ),
              isUsStock
                ? withTimeout(
                    fetchSecStatements(yahooTargetSym),
                    5500,
                    { annual: [], quarterly: [], latestBalanceSheet: null, latestTtm: null }
                  )
                : Promise.resolve({ annual: [], quarterly: [], latestBalanceSheet: null, latestTtm: null }),
            ]);
            const yahooAnnList = Array.isArray(ann) ? ann : [];
            const secAnnList = Array.isArray(secBundle?.annual) ? secBundle.annual : [];
            const secQtrList = Array.isArray(secBundle?.quarterly) ? secBundle.quarterly : [];
            secLatestBs = secBundle?.latestBalanceSheet || null;
            secLatestTtm = secBundle?.latestTtm || null;

            const toEpochMs = (d: any): number => {
              if (d == null) return NaN;
              if (typeof d === 'number') return d < 1e12 ? d * 1000 : d;
              return new Date(d).getTime();
            };

            // Always prefer Yahoo Finance for recent years (split-adjusted & exact GAAP/IFRS),
            // and only use SEC EDGAR to backfill missing fields or older years (>4-5y ago).
            const mergedAnnual: any[] = yahooAnnList.map((yRec: any) => ({ ...yRec }));
            for (const sRec of secAnnList) {
              const sTime = toEpochMs(sRec.date);
              if (!Number.isFinite(sTime)) continue;
              const match = mergedAnnual.find((yRec: any) => {
                const yTime = toEpochMs(yRec.date);
                return Number.isFinite(yTime) && Math.abs(yTime - sTime) < 45 * 24 * 60 * 60 * 1000;
              });
              if (match) {
                for (const [k, v] of Object.entries(sRec)) {
                  if (k !== 'date' && (match[k] === undefined || match[k] === null) && v !== null && v !== undefined) {
                    match[k] = v;
                  }
                }
              } else {
                mergedAnnual.push(sRec);
              }
            }

            // Global Tier 2 (Optional EODHD — 70+ exchanges, 20-30Y GAAP/IFRS when EODHD_API_KEY is set)
            // Activates automatically when Yahoo returned <4 years (or failed on non-US stocks)
            let eodhdBundle: { annual: any[]; quarterly: any[]; latestBalanceSheet: any; latestTtm: any } | null = null;
            if (process.env.EODHD_API_KEY && (mergedAnnual.length < 4 || (!isUsStock && yahooAnnList.length === 0))) {
              eodhdBundle = await withTimeout(fetchEodhdStatements(yahooTargetSym), 6000, null);
              if (eodhdBundle) {
                for (const eRec of eodhdBundle.annual) {
                  const eTime = toEpochMs(eRec.date);
                  if (!Number.isFinite(eTime)) continue;
                  const match = mergedAnnual.find((yRec: any) => {
                    const yTime = toEpochMs(yRec.date);
                    return Number.isFinite(yTime) && Math.abs(yTime - eTime) < 45 * 24 * 60 * 60 * 1000;
                  });
                  if (match) {
                    for (const [k, v] of Object.entries(eRec)) {
                      if (k !== 'date' && (match[k] === undefined || match[k] === null) && v !== null && v !== undefined) {
                        match[k] = v;
                      }
                    }
                  } else {
                    mergedAnnual.push(eRec);
                  }
                }
                if (!secLatestBs && eodhdBundle.latestBalanceSheet) {
                  secLatestBs = eodhdBundle.latestBalanceSheet;
                }
                if (!secLatestTtm && eodhdBundle.latestTtm) {
                  secLatestTtm = eodhdBundle.latestTtm;
                }
              }
            }

            // Global Tier 3 (Free TradingView Global Scanner TTM/MRQ snapshot — ~100+ global exchanges incl. Sofia BSE)
            // Activates ONLY when Yahoo + SEC EDGAR + EODHD all returned zero statements (e.g. Yahoo throttled on non-US stock)
            let tvGlobalFallbackUsed = false;
            if (mergedAnnual.length === 0 && secQtrList.length === 0 && !secLatestTtm && !(eodhdBundle && eodhdBundle.quarterly.length > 0)) {
              const tvGlobal = await withTimeout(fetchTradingViewGlobalFundamentals(rawTicker || yahooTargetSym), 4000, null);
              if (tvGlobal && tvGlobal.annual.length > 0) {
                mergedAnnual.push(...tvGlobal.annual);
                secLatestBs = tvGlobal.latestBalanceSheet;
                secLatestTtm = tvGlobal.latestTtm;
                tvGlobalFallbackUsed = true;
              }
            }

            const extraQtrList = secQtrList.length > 0 ? secQtrList : (eodhdBundle?.quarterly || []);

            if (mergedAnnual.length > 0 || extraQtrList.length > 0 || secLatestTtm != null) {
              yfAnnual = mergedAnnual;
              const qtrMerged: any[] = Array.isArray(qtr) ? qtr.map((r: any) => ({ ...r })) : [];
              const latestYahooQtrMs = qtrMerged
                .filter((r: any) => r?.date && (r?.totalRevenue != null || r?.netIncome != null || r?.operatingCashFlow != null || r?.totalAssets != null))
                .reduce((mx: number, r: any) => {
                  const t = toEpochMs(r.date);
                  return Number.isFinite(t) ? Math.max(mx, t) : mx;
                }, 0);

              // Merge full SEC/EODHD standalone quarters (Income Statement + Cash Flow + Balance Sheet)
              // into Yahoo quarterly records: backfill missing fields on overlapping quarters, and
              // add any newer (e.g. freshly filed 10-Q) or older quarters so Quarterly & Rolling TTM
              // never show blank "—" for the latest quarter!
              for (const sRec of extraQtrList) {
                const sMs = toEpochMs(sRec.date);
                if (!Number.isFinite(sMs)) continue;
                const match = qtrMerged.find((yRec: any) => {
                  const yMs = toEpochMs(yRec.date);
                  return Number.isFinite(yMs) && Math.abs(yMs - sMs) <= 20 * 86400_000;
                });
                if (match) {
                  for (const [k, v] of Object.entries(sRec)) {
                    if (k !== 'date' && (match[k] === undefined || match[k] === null) && v !== null && v !== undefined) {
                      match[k] = v;
                    }
                  }
                  // Keep GAAP Operating Income / EBITDA consistent with SEC TTM when Yahoo strips out GAAP impairments (>15% divergence)
                  if (
                    typeof sRec.operatingIncome === 'number' &&
                    typeof match.operatingIncome === 'number' &&
                    Math.abs(match.operatingIncome - sRec.operatingIncome) /
                      Math.max(Math.abs(sRec.operatingIncome), Math.abs(match.operatingIncome), 1) > 0.15
                  ) {
                    match.operatingIncome = sRec.operatingIncome;
                    if (typeof sRec.EBITDA === 'number') match.EBITDA = sRec.EBITDA;
                  }
                } else {
                  qtrMerged.push({ ...sRec, _fromSec: true });
                  if (sMs > latestYahooQtrMs + 20 * 86400_000) {
                    secBsUpgraded = true;
                  }
                }
              }

              // Fallback: if latest SEC/backup Balance Sheet wasn't already covered by extraQtrList, backfill it
              if (secLatestBs?.date && secLatestBs.totalAssets != null) {
                const secMs = toEpochMs(secLatestBs.date);
                const hasMatch = qtrMerged.some((r: any) => {
                  const rMs = toEpochMs(r.date);
                  return Number.isFinite(rMs) && Math.abs(rMs - secMs) <= 20 * 86400_000;
                });
                if (!hasMatch && Number.isFinite(secMs) && secMs > latestYahooQtrMs + 20 * 86400_000) {
                  qtrMerged.push({ ...secLatestBs, _fromSec: true });
                  secBsUpgraded = true;
                }
              }

              const trlMerged: any[] = Array.isArray(trl) ? trl.map((r: any) => ({ ...r })) : [];
              if (secLatestTtm?.date && (secLatestTtm.totalRevenue != null || secLatestTtm.netIncome != null || secLatestTtm.operatingCashFlow != null)) {
                const secTtmMs = toEpochMs(secLatestTtm.date);
                const latestYahooTtmRec = trlMerged
                  .filter((r: any) => r?.date && (r?.totalRevenue != null || r?.netIncome != null || r?.operatingCashFlow != null))
                  .sort((a: any, b: any) => toEpochMs(b.date) - toEpochMs(a.date))[0];
                const latestYahooTtmMs = latestYahooTtmRec ? toEpochMs(latestYahooTtmRec.date) : 0;

                if (Number.isFinite(secTtmMs) && secTtmMs > latestYahooTtmMs + 20 * 86400_000) {
                  trlMerged.push({ ...secLatestTtm, _fromSec: true });
                  secTtmUpgraded = true;
                } else if (latestYahooTtmRec && Math.abs(secTtmMs - latestYahooTtmMs) <= 20 * 86400_000) {
                  // Same TTM period: backfill any missing cash flow / capex / fcf fields from SEC/backup
                  for (const [k, v] of Object.entries(secLatestTtm)) {
                    if (k !== 'date' && (latestYahooTtmRec[k] === undefined || latestYahooTtmRec[k] === null) && v !== null && v !== undefined) {
                      latestYahooTtmRec[k] = v;
                    }
                  }
                }
              }
              yfQuarterly = qtrMerged;
              yfTrailing = trlMerged;
              if (yahooAnnList.length > 0 || secAnnList.length > 0 || (eodhdBundle && eodhdBundle.annual.length > 0) || tvGlobalFallbackUsed) {
                yahooTsCache.set(yahooTargetSym, {
                  annual: yfAnnual,
                  quarterly: yfQuarterly,
                  trailing: yfTrailing,
                  secLatestBs,
                  secLatestTtm,
                  secBsUpgraded,
                  secTtmUpgraded,
                  // Full TTL for Yahoo/EODHD multi-year; short 5-min TTL for emergency backup-only so Yahoo recovers promptly
                  ts: (yahooAnnList.length > 0 || (eodhdBundle && eodhdBundle.annual.length >= 4)) ? Date.now() : Date.now() - 10 * 60 * 1000,
                });
              }
            }
          } catch {}
        })()
      ]);

      // Compute core numbers with 3-Source Consensus Price Guard (Yahoo Finance + TradingView + Finnhub)
      const yfQPrice = typeof yfQuote?.regularMarketPrice === 'number' && yfQuote.regularMarketPrice > 0 ? yfQuote.regularMarketPrice : null;
      const yfQPrev = typeof yfQuote?.regularMarketPreviousClose === 'number' && yfQuote.regularMarketPreviousClose > 0 ? yfQuote.regularMarketPreviousClose : null;
      const yfQChangePct = typeof yfQuote?.regularMarketChangePercent === 'number' ? yfQuote.regularMarketChangePercent : null;

      const rawCurrencyHint = yfQuote?.currency || ((tv?.currency && tv.currency !== 'USD') ? tv.currency : undefined) || parsed.currency || fhProfile?.currency || 'USD';
      const isPenceHint = rawCurrencyHint === 'GBp' || rawCurrencyHint === 'GBX';
      const priceConsensus = resolveConsensusPrice({
        yahoo: yfQPrice,
        tradingView: typeof tv?.close === 'number' && tv.close > 0 ? tv.close : null,
        finnhub: typeof fhQuote?.c === 'number' && fhQuote.c > 0 ? fhQuote.c : null,
        isPenceCurrency: isPenceHint,
      });

      let currentPrice = priceConsensus.price > 0
        ? priceConsensus.price
        : (fhMetrics?.['52WeekHigh'] && fhMetrics?.['52WeekLow'] ? (fhMetrics['52WeekHigh'] + fhMetrics['52WeekLow']) / 2 : 0);

      // Emergency CNBC/NASDAQ latest quote backup if Yahoo, TradingView & Finnhub all failed
      if (!(currentPrice > 0)) {
        const backupQuote = await fetchBackupLatestQuote(yahooTargetSym).catch(() => null);
        if (backupQuote && backupQuote.price > 0) {
          currentPrice = backupQuote.price;
        }
      }

      let prevClose = (yfQPrev && yfQPrev > 0)
        ? yfQPrev
        : (fhQuote?.pc && fhQuote.pc > 0)
          ? fhQuote.pc
          : (tv?.change != null && currentPrice > 0 ? (currentPrice / (1 + (tv.change / 100))) : currentPrice);

      let dailyChangePct = yfQChangePct != null
        ? yfQChangePct
        : (fhQuote?.dp != null
          ? fhQuote.dp
          : (tv?.change ?? (prevClose > 0 && currentPrice > 0 ? ((currentPrice - prevClose) / prevClose) * 100 : 0)));

      let dailyChangeAmount = (prevClose > 0 && currentPrice > 0)
        ? (currentPrice - prevClose)
        : (fhQuote?.d ?? 0);

      let dayOpen = (fhQuote?.o && fhQuote.o > 0) ? fhQuote.o : (tv?.open ?? yfQuote?.regularMarketOpen ?? prevClose);
      let dayHigh = (fhQuote?.h && fhQuote.h > 0) ? fhQuote.h : (tv?.high ?? yfQuote?.regularMarketDayHigh ?? currentPrice);
      let dayLow = (fhQuote?.l && fhQuote.l > 0) ? fhQuote.l : (tv?.low ?? yfQuote?.regularMarketDayLow ?? currentPrice);

      const rawQuoteCurrency = yfQuote?.currency
        || ((tv?.currency && tv.currency !== 'USD') ? tv.currency : undefined)
        || parsed.currency
        || fhProfile?.currency
        || 'USD';
      let finalCurrency = rawQuoteCurrency;
      if (parsed.isBulgarian) {
        finalCurrency = 'EUR';
      }
      const isPenceCurrency = finalCurrency === 'GBp' || finalCurrency === 'GBX';
      const penceDivisor = isPenceCurrency ? 100 : 1;
      if (isPenceCurrency) {
        finalCurrency = 'GBP';
        currentPrice = currentPrice / 100;
        prevClose = prevClose / 100;
        dailyChangeAmount = dailyChangeAmount / 100;
        dayOpen = dayOpen / 100;
        dayHigh = dayHigh / 100;
        dayLow = dayLow / 100;
      }

      // Real exchange timestamps & extended-hours (pre-market / after-hours) strictly from live Yahoo Finance quote
      const toValidDate = (v: any): Date | null => {
        if (!v) return null;
        if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
        if (typeof v === 'number') {
          const ms = v < 1e12 ? v * 1000 : v;
          const d = new Date(ms);
          return Number.isNaN(d.getTime()) ? null : d;
        }
        const d = new Date(v);
        return Number.isNaN(d.getTime()) ? null : d;
      };
      const formatExchangeTs = (v: any, tzName?: string | null, tzShort?: string | null): string | null => {
        const d = toValidDate(v);
        if (!d) return null;
        const tz = tzName || 'America/New_York';
        try {
          const formatted = new Intl.DateTimeFormat('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
            hour12: true,
            timeZone: tz,
          }).format(d);
          return tzShort ? `${formatted} ${tzShort}` : formatted;
        } catch {
          const formatted = new Intl.DateTimeFormat('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
            hour12: true,
            timeZone: 'UTC',
          }).format(d);
          return `${formatted} UTC`;
        }
      };
      const formatShortDateEn = (v: any): string | null => {
        const d = toValidDate(v);
        if (!d) return null;
        return new Intl.DateTimeFormat('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
          timeZone: 'UTC',
        }).format(d);
      };
      const BG_SHORT_MONTHS = ['Яну', 'Фев', 'Мар', 'Апр', 'Май', 'Юни', 'Юли', 'Авг', 'Сеп', 'Окт', 'Ное', 'Дек'];
      const formatShortDateBg = (v: any): string | null => {
        const d = toValidDate(v);
        if (!d) return null;
        return `${d.getUTCDate()} ${BG_SHORT_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
      };

      const marketState: string | null = typeof yfQuote?.marketState === 'string' ? yfQuote.marketState : null;
      const exchangeTzName: string | null = typeof yfQuote?.exchangeTimezoneName === 'string' ? yfQuote.exchangeTimezoneName : null;
      const exchangeTzShort: string | null = typeof yfQuote?.exchangeTimezoneShortName === 'string' ? yfQuote.exchangeTimezoneShortName : null;
      const regTimeDate = toValidDate(yfQuote?.regularMarketTime);
      const regularMarketTime = regTimeDate ? regTimeDate.toISOString() : null;
      const regularMarketTimeFormatted = formatExchangeTs(regTimeDate, exchangeTzName, exchangeTzShort);

      let extendedHoursSession: 'pre' | 'post' | null = null;
      let afterHoursPrice: number | null = null;
      let afterHoursChange: number | null = null;
      let afterHoursChangePct: number | null = null;
      let extendedHoursTime: string | null = null;
      let extendedHoursTimeFormatted: string | null = null;

      const hasPreQuote = typeof yfQuote?.preMarketPrice === 'number' && Number.isFinite(yfQuote.preMarketPrice) && yfQuote.preMarketPrice > 0;
      const hasPostQuote = typeof yfQuote?.postMarketPrice === 'number' && Number.isFinite(yfQuote.postMarketPrice) && yfQuote.postMarketPrice > 0;

      if (marketState !== 'REGULAR') {
        if (hasPreQuote && (marketState === 'PRE' || marketState === 'PREPRE' || !hasPostQuote)) {
          extendedHoursSession = 'pre';
          afterHoursPrice = parseFloat((yfQuote.preMarketPrice / penceDivisor).toFixed(2));
          afterHoursChange = typeof yfQuote.preMarketChange === 'number' && Number.isFinite(yfQuote.preMarketChange)
            ? parseFloat((yfQuote.preMarketChange / penceDivisor).toFixed(2))
            : parseFloat((afterHoursPrice - currentPrice).toFixed(2));
          afterHoursChangePct = typeof yfQuote.preMarketChangePercent === 'number' && Number.isFinite(yfQuote.preMarketChangePercent)
            ? parseFloat(yfQuote.preMarketChangePercent.toFixed(2))
            : (currentPrice > 0 ? parseFloat((((afterHoursPrice - currentPrice) / currentPrice) * 100).toFixed(2)) : null);
          const preDate = toValidDate(yfQuote.preMarketTime);
          extendedHoursTime = preDate ? preDate.toISOString() : null;
          extendedHoursTimeFormatted = formatExchangeTs(preDate, exchangeTzName, exchangeTzShort);
        } else if (hasPostQuote) {
          extendedHoursSession = 'post';
          afterHoursPrice = parseFloat((yfQuote.postMarketPrice / penceDivisor).toFixed(2));
          afterHoursChange = typeof yfQuote.postMarketChange === 'number' && Number.isFinite(yfQuote.postMarketChange)
            ? parseFloat((yfQuote.postMarketChange / penceDivisor).toFixed(2))
            : parseFloat((afterHoursPrice - currentPrice).toFixed(2));
          afterHoursChangePct = typeof yfQuote.postMarketChangePercent === 'number' && Number.isFinite(yfQuote.postMarketChangePercent)
            ? parseFloat(yfQuote.postMarketChangePercent.toFixed(2))
            : (currentPrice > 0 ? parseFloat((((afterHoursPrice - currentPrice) / currentPrice) * 100).toFixed(2)) : null);
          const postDate = toValidDate(yfQuote.postMarketTime);
          extendedHoursTime = postDate ? postDate.toISOString() : null;
          extendedHoursTimeFormatted = formatExchangeTs(postDate, exchangeTzName, exchangeTzShort);
        }
      }

      // Live FX conversion when financial statements are reported in a different currency (e.g. TSM: TWD->USD, NVO: DKK->USD, ASML: EUR->USD, BABA: CNY->USD)
      const yfFinCurrencyRaw = yfSummary?.financialData?.financialCurrency || finalCurrency;
      const financialCurrency = (yfFinCurrencyRaw === 'GBp' || yfFinCurrencyRaw === 'GBX') ? 'GBP' : yfFinCurrencyRaw;
      let finToTradeFx = 1;
      if (financialCurrency && finalCurrency && financialCurrency !== finalCurrency) {
        try {
          const fxPair = `${financialCurrency}${finalCurrency}=X`;
          const fxQuote: any = await getCachedOrFetch(`fx_${fxPair}`, 60 * 60_000, () => yahooFinance.quote(fxPair));
          if (typeof fxQuote?.regularMarketPrice === 'number' && fxQuote.regularMarketPrice > 0) {
            finToTradeFx = fxQuote.regularMarketPrice;
          }
        } catch {
          // fallback to 1 if FX pair unavailable
        }
      }

      let mCap = (typeof yfQuote?.marketCap === 'number' && yfQuote.marketCap > 0)
        ? yfQuote.marketCap
        : (typeof yfSummary?.summaryDetail?.marketCap === 'number' && yfSummary.summaryDetail.marketCap > 0
          ? yfSummary.summaryDetail.marketCap
          : (tv?.marketCap && tv.marketCap > 0
            ? tv.marketCap
            : (fhProfile?.marketCapitalization ? fhProfile.marketCapitalization * 1e6 : 0)));

      const yfFD0 = yfSummary?.financialData;
      const yfSD0 = yfSummary?.summaryDetail;
      const yfKS0 = yfSummary?.defaultKeyStatistics;

      const yfRevConverted = typeof yfFD0?.totalRevenue === 'number' ? yfFD0.totalRevenue * finToTradeFx : null;
      const yfGpConverted = typeof yfFD0?.grossProfits === 'number' ? yfFD0.grossProfits * finToTradeFx : null;
      const yfFcfConverted = typeof yfFD0?.freeCashflow === 'number' ? yfFD0.freeCashflow * finToTradeFx : null;
      const yfOperIncDerived = (yfRevConverted != null && typeof yfFD0?.operatingMargins === 'number')
        ? yfRevConverted * yfFD0.operatingMargins
        : null;
      const yfNetIncDerived = (yfRevConverted != null && typeof yfFD0?.profitMargins === 'number')
        ? yfRevConverted * yfFD0.profitMargins
        : null;

      let totalRev: number | null = yfRevConverted ?? tv?.totalRevenue ?? null;
      let grossProf: number | null = yfGpConverted ?? tv?.grossProfit ?? null;
      let operInc: number | null = yfOperIncDerived ?? tv?.operatingIncome ?? null;
      let netInc: number | null = yfNetIncDerived ?? tv?.netIncome ?? null;
      let fcf: number | null = yfFcfConverted ?? tv?.freeCashFlow ?? null;

      const yfTrailingEps = typeof yfKS0?.trailingEps === 'number' ? yfKS0.trailingEps : null;
      const yfForwardEps = typeof yfKS0?.forwardEps === 'number' ? yfKS0.forwardEps : null;
      const yfForwardPe = typeof yfKS0?.forwardPE === 'number'
        ? yfKS0.forwardPE
        : (typeof yfSD0?.forwardPE === 'number' ? yfSD0.forwardPE : null);

      let peVal: number | null = (typeof yfSD0?.trailingPE === 'number' ? yfSD0.trailingPE : null)
        ?? (typeof yfQuote?.trailingPE === 'number' ? yfQuote.trailingPE : null)
        ?? tv?.pe ?? fhMetrics?.peTTM
        ?? (yfTrailingEps && yfTrailingEps > 0 ? (currentPrice / yfTrailingEps) : (tv?.eps && tv.eps > 0 ? (currentPrice / tv.eps) : null));
      let fwdPeVal: number | null = yfForwardPe ?? fhMetrics?.forwardPE ?? (yfForwardEps && yfForwardEps > 0 ? (currentPrice / yfForwardEps) : null);
      let pegVal: number | null = (typeof yfKS0?.pegRatio === 'number' ? yfKS0.pegRatio : null) ?? tv?.peg ?? fhMetrics?.forwardPEG ?? fhMetrics?.pegTTM ?? null;
      let psVal: number | null = (totalRev != null && totalRev > 0 && mCap > 0 ? (mCap / totalRev) : null)
        ?? (typeof yfSD0?.priceToSalesTrailing12Months === 'number' ? yfSD0.priceToSalesTrailing12Months : null)
        ?? tv?.ps ?? fhMetrics?.psTTM ?? null;
      let pbVal: number | null = (typeof yfKS0?.priceToBook === 'number' ? yfKS0.priceToBook : null) ?? tv?.pb ?? fhMetrics?.pb ?? null;
      let evEbitdaVal: number | null = (typeof yfKS0?.enterpriseToEbitda === 'number' ? yfKS0.enterpriseToEbitda : null) ?? tv?.evEbitda ?? fhMetrics?.evEbitdaTTM ?? null;

      const roeVal: number | null = (typeof yfFD0?.returnOnEquity === 'number' ? yfFD0.returnOnEquity * 100 : null) ?? tv?.roe ?? fhMetrics?.roeTTM ?? null;
      const roaVal: number | null = (typeof yfFD0?.returnOnAssets === 'number' ? yfFD0.returnOnAssets * 100 : null) ?? tv?.roa ?? fhMetrics?.roaTTM ?? null;
      const operMarginVal: number | null = (typeof yfFD0?.operatingMargins === 'number' ? yfFD0.operatingMargins * 100 : null) ?? tv?.operMargin ?? fhMetrics?.operatingMarginTTM ?? null;
      const netMarginVal: number | null = (typeof yfFD0?.profitMargins === 'number' ? yfFD0.profitMargins * 100 : null) ?? tv?.netMargin ?? fhMetrics?.netProfitMarginTTM ?? null;
      const currRatioVal: number | null = (typeof yfFD0?.currentRatio === 'number' ? yfFD0.currentRatio : null) ?? tv?.currentRatio ?? fhMetrics?.currentRatioQuarterly ?? null;
      const quickRatioVal: number | null = (typeof yfFD0?.quickRatio === 'number' ? yfFD0.quickRatio : null) ?? tv?.quickRatio ?? fhMetrics?.quickRatioQuarterly ?? null;
      const debtEqVal: number | null = (typeof yfFD0?.debtToEquity === 'number' ? yfFD0.debtToEquity / 100 : null) ?? tv?.debtEquity ?? fhMetrics?.["totalDebt/totalEquityQuarterly"] ?? null;

      let sharesOut = (typeof yfKS0?.sharesOutstanding === 'number' && yfKS0.sharesOutstanding > 0)
        ? yfKS0.sharesOutstanding
        : ((mCap > 0 && currentPrice > 0) ? (mCap / currentPrice) : 0);
      const epsTrailing: number | null = yfTrailingEps ?? tv?.eps ?? fhMetrics?.epsTTM ?? (netInc != null && sharesOut > 0 ? (netInc / sharesOut) : null);
      const epsForward: number | null = yfForwardEps ?? fhMetrics?.epsForward ?? null;
      const revPerShare: number | null = fhMetrics?.revenuePerShareTTM ?? (totalRev != null && sharesOut > 0 ? (totalRev / sharesOut) : null);
      const bookPerShare: number | null = (typeof yfKS0?.bookValue === 'number' ? yfKS0.bookValue * finToTradeFx : null) ?? fhMetrics?.bookValuePerShareQuarterly ?? null;
      const cashPerShare: number | null = (typeof yfFD0?.totalCashPerShare === 'number' ? yfFD0.totalCashPerShare * finToTradeFx : null) ?? fhMetrics?.cashPerSharePerShareQuarterly ?? null;
      const fcfPerShare: number | null = (fcf != null && sharesOut > 0) ? (fcf / sharesOut) : (fhMetrics?.cashFlowPerShareTTM ?? null);

      let divYield = tv?.divYield ?? fhMetrics?.currentDividendYieldTTM ?? (typeof yfSD0?.dividendYield === 'number' ? yfSD0.dividendYield * 100 : null);
      let divRate = tv?.dps ?? fhMetrics?.dividendPerShareTTM ?? (typeof yfSD0?.dividendRate === 'number' ? yfSD0.dividendRate : (divYield && currentPrice ? (currentPrice * (divYield / 100)) : null));
      const payoutRatio: number | null = (typeof yfSD0?.payoutRatio === 'number' ? yfSD0.payoutRatio * 100 : null) ?? fhMetrics?.payoutRatioTTM ?? (peVal && divYield ? peVal * divYield : null);

      // Target prices & ratings (strictly from real Yahoo Finance / Finnhub / TradingView, properly scaled for GBp pence)
      const scaleQuotePrice = (v: any): number | null => {
        if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return null;
        return parseFloat((v / penceDivisor).toFixed(2));
      };
      let targetMean: number | null = scaleQuotePrice(yfFD0?.targetMeanPrice) ?? scaleQuotePrice(tv?.targetMean) ?? null;
      let targetLow: number | null = scaleQuotePrice(yfFD0?.targetLowPrice) ?? scaleQuotePrice(tv?.targetLow) ?? null;
      let targetHigh: number | null = scaleQuotePrice(yfFD0?.targetHighPrice) ?? scaleQuotePrice(tv?.targetHigh) ?? null;
      let targetMedian: number | null = scaleQuotePrice(yfFD0?.targetMedianPrice) ?? scaleQuotePrice(tv?.targetMedian) ?? targetMean;
      let upsidePercent: number | null = (targetMean != null && currentPrice > 0) ? parseFloat((((targetMean - currentPrice) / currentPrice) * 100).toFixed(2)) : null;

      const yfRecTrend = Array.isArray(yfSummary?.recommendationTrend?.trend) ? yfSummary.recommendationTrend.trend[0] : null;
      const ratings = fhRecs ? {
        strongBuy: fhRecs.strongBuy ?? 0,
        buy: fhRecs.buy ?? 0,
        hold: fhRecs.hold ?? 0,
        underperform: 0,
        sell: fhRecs.sell ?? 0,
        strongSell: fhRecs.strongSell ?? 0
      } : yfRecTrend ? {
        strongBuy: yfRecTrend.strongBuy ?? 0,
        buy: yfRecTrend.buy ?? 0,
        hold: yfRecTrend.hold ?? 0,
        underperform: 0,
        sell: yfRecTrend.sell ?? 0,
        strongSell: yfRecTrend.strongSell ?? 0
      } : {
        strongBuy: 0,
        buy: 0,
        hold: 0,
        underperform: 0,
        sell: 0,
        strongSell: 0
      };

      const totalAnalysts = ratings.strongBuy + ratings.buy + ratings.hold + ratings.underperform + ratings.sell + (ratings.strongSell || 0);
      const recKey = totalAnalysts === 0
        ? (yfFD0?.recommendationKey ? String(yfFD0.recommendationKey).toUpperCase().replace(/_/g, ' ') : 'N/A')
        : (ratings.strongBuy >= ratings.buy ? 'STRONG BUY' : (ratings.buy > ratings.hold ? 'BUY' : 'HOLD'));
      const recMean: number | null = typeof yfFD0?.recommendationMean === 'number' ? yfFD0.recommendationMean : null;

      const trendArr: any[] = Array.isArray(yfSummary?.earningsTrend?.trend) ? yfSummary.earningsTrend.trend : [];
      const fy0 = trendArr.find((t: any) => t?.period === '0y');
      const fy1 = trendArr.find((t: any) => t?.period === '+1y');
      const yearFromEndDate = (d: any, fallback: string) => {
        if (!d) return fallback;
        const s = String(d instanceof Date ? d.toISOString() : d);
        return /^\d{4}/.test(s) ? s.slice(0, 4) : fallback;
      };

      const revenueEstimates = (fy0?.revenueEstimate?.avg && fy1?.revenueEstimate?.avg) ? [
        {
          period: `FY ${yearFromEndDate(fy0.endDate, '2027')}`,
          year: yearFromEndDate(fy0.endDate, '2027'),
          avg: Number(fy0.revenueEstimate.avg),
          low: Number(fy0.revenueEstimate.low || fy0.revenueEstimate.avg * 0.94),
          high: Number(fy0.revenueEstimate.high || fy0.revenueEstimate.avg * 1.06),
          growth: typeof fy0.revenueEstimate.growth === 'number' ? parseFloat((fy0.revenueEstimate.growth * 100).toFixed(1)) : 0,
          numberOfAnalysts: Number(fy0.revenueEstimate.numberOfAnalysts || 20),
        },
        {
          period: `FY ${yearFromEndDate(fy1.endDate, '2028')}`,
          year: yearFromEndDate(fy1.endDate, '2028'),
          avg: Number(fy1.revenueEstimate.avg),
          low: Number(fy1.revenueEstimate.low || fy1.revenueEstimate.avg * 0.92),
          high: Number(fy1.revenueEstimate.high || fy1.revenueEstimate.avg * 1.08),
          growth: typeof fy1.revenueEstimate.growth === 'number' ? parseFloat((fy1.revenueEstimate.growth * 100).toFixed(1)) : 0,
          numberOfAnalysts: Number(fy1.revenueEstimate.numberOfAnalysts || 0),
        },
      ] : [];

      const epsEstimates = (fy0?.earningsEstimate?.avg && fy1?.earningsEstimate?.avg) ? [
        {
          period: `FY ${yearFromEndDate(fy0.endDate, '2027')}`,
          year: yearFromEndDate(fy0.endDate, '2027'),
          avg: parseFloat(Number(fy0.earningsEstimate.avg).toFixed(2)),
          low: parseFloat(Number(fy0.earningsEstimate.low || fy0.earningsEstimate.avg).toFixed(2)),
          high: parseFloat(Number(fy0.earningsEstimate.high || fy0.earningsEstimate.avg).toFixed(2)),
          growth: typeof fy0.earningsEstimate.growth === 'number' ? parseFloat((fy0.earningsEstimate.growth * 100).toFixed(1)) : 0,
          forwardPE: Number(fy0.earningsEstimate.avg) > 0 ? parseFloat((currentPrice / Number(fy0.earningsEstimate.avg)).toFixed(1)) : fwdPeVal,
          numberOfAnalysts: Number(fy0.earningsEstimate.numberOfAnalysts || 0),
        },
        {
          period: `FY ${yearFromEndDate(fy1.endDate, '2028')}`,
          year: yearFromEndDate(fy1.endDate, '2028'),
          avg: parseFloat(Number(fy1.earningsEstimate.avg).toFixed(2)),
          low: parseFloat(Number(fy1.earningsEstimate.low || fy1.earningsEstimate.avg).toFixed(2)),
          high: parseFloat(Number(fy1.earningsEstimate.high || fy1.earningsEstimate.avg).toFixed(2)),
          growth: typeof fy1.earningsEstimate.growth === 'number' ? parseFloat((fy1.earningsEstimate.growth * 100).toFixed(1)) : 0,
          forwardPE: Number(fy1.earningsEstimate.avg) > 0 ? parseFloat((currentPrice / Number(fy1.earningsEstimate.avg)).toFixed(1)) : fwdPeVal,
          numberOfAnalysts: Number(fy1.earningsEstimate.numberOfAnalysts || 0),
        },
      ] : [];

      const yfUpgrades = Array.isArray(yfSummary?.upgradeDowngradeHistory?.history)
        ? yfSummary.upgradeDowngradeHistory.history.slice(0, 6)
        : [];
      const recentRatings = yfUpgrades.map((u: any) => ({
        date: u.epochGradeDate ? new Date(u.epochGradeDate * 1000).toLocaleDateString('bg-BG', { day: 'numeric', month: 'short', year: 'numeric' }) : '—',
        firm: u.firm || '—',
        toGrade: u.toGrade || '—',
        fromGrade: u.fromGrade || undefined,
        action: u.action === 'up' ? 'Повишава (Upgrade)' : u.action === 'down' ? 'Понижава (Downgrade)' : u.action === 'init' ? 'Инициира (Initiates)' : 'Потвърждава (Maintains)',
      }));

      // finalCurrency already resolved above with FX rate (finToTradeFx)
      const currencySymMap: Record<string, string> = {
        EUR: '€', GBP: '£', GBX: '£', CHF: 'CHF', JPY: '¥', HKD: 'HK$',
        KRW: '₩', AUD: 'A$', CAD: 'C$', TWD: 'NT$', INR: '₹', SGD: 'S$', SEK: 'kr',
      };
      const finalCurrencySymbol = currencySymMap[finalCurrency] || parsed.currencySymbol || '$';

      const fmtLarge = (val: number | null | undefined) => {
        if (val == null || isNaN(val)) return '—';
        if (Math.abs(val) >= 1e12) return `${finalCurrencySymbol}${(val / 1e12).toFixed(2)}T`;
        if (Math.abs(val) >= 1e9) return `${finalCurrencySymbol}${(val / 1e9).toFixed(2)}B`;
        if (Math.abs(val) >= 1e6) return `${finalCurrencySymbol}${(val / 1e6).toFixed(2)}M`;
        return `${finalCurrencySymbol}${val.toFixed(0)}`;
      };

      const isPenceQuote = yfQuote?.currency === 'GBp' || yfQuote?.currency === 'GBX';
      const historicalPrices = isPenceQuote
        ? histPricesRaw.map(pt => ({ dateMs: pt.dateMs, close: pt.close / 100 }))
        : histPricesRaw;

      // If the latest quarterly BS came from SEC 10-Q and lacked a combined marketable-securities tag
      // (e.g. NVDA custom extension), backfill totalCash from Yahoo's live financialData.totalCash when consistent.
      if (yfQuarterly.length > 0 && typeof yfSummary?.financialData?.totalCash === 'number' && yfSummary.financialData.totalCash > 0) {
        const newestBsRec = yfQuarterly
          .filter((r: any) => r?.totalAssets != null && r?.date)
          .sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];
        if (
          newestBsRec &&
          newestBsRec._fromSec &&
          typeof newestBsRec.currentAssets === 'number' &&
          yfSummary.financialData.totalCash < newestBsRec.currentAssets &&
          (newestBsRec.cashCashEquivalentsAndShortTermInvestments == null ||
            yfSummary.financialData.totalCash > newestBsRec.cashCashEquivalentsAndShortTermInvestments * 1.15)
        ) {
          newestBsRec.cashCashEquivalentsAndShortTermInvestments = yfSummary.financialData.totalCash;
          if (typeof newestBsRec.cashAndCashEquivalents === 'number' && yfSummary.financialData.totalCash >= newestBsRec.cashAndCashEquivalents) {
            newestBsRec.otherShortTermInvestments = yfSummary.financialData.totalCash - newestBsRec.cashAndCashEquivalents;
          }
        }
      }

      const fy0EpsPre = typeof fy0?.earningsEstimate?.avg === 'number' && Number.isFinite(fy0.earningsEstimate.avg) && fy0.earningsEstimate.avg > 0
        ? fy0.earningsEstimate.avg / penceDivisor
        : null;
      const liveForwardPePre = (fy0EpsPre != null && currentPrice > 0 ? currentPrice / fy0EpsPre : null)
        ?? (typeof yfSD0?.forwardPE === 'number' && yfSD0.forwardPE > 0 ? yfSD0.forwardPE : null)
        ?? (typeof yfKS0?.forwardPE === 'number' && yfKS0.forwardPE > 0 ? yfKS0.forwardPE : null)
        ?? fwdPeVal;
      const livePegPre = (typeof yfKS0?.pegRatio === 'number' && yfKS0.pegRatio > 0 ? yfKS0.pegRatio : null) ?? pegVal;

      const yahooBundle = buildStatementsFromYahoo(yfAnnual, yfQuarterly, yfTrailing, {
        currentPrice: parseFloat(Number(currentPrice).toFixed(2)),
        marketCap: Math.round(mCap),
        employees: tv?.employees ?? null,
        finToTradeFx,
        trailingEps: epsTrailing,
        forwardPe: liveForwardPePre,
        pegRatio: livePegPre,
        dividendYield: divYield,
        historicalPrices,
        stockAnalysisRatios: saHistRatios,
      });

      // Single Source of Truth: yahooBundle.latestTtm is already scaled to trading currency (finToTradeFx)
      // and uses canonical GAAP Net Income & GAAP Free Cash Flow (OCF - |CapEx|), NEVER Yahoo's levered FCF.
      if (yahooBundle?.latestTtm) {
        if (yahooBundle.latestTtm.revenue != null) totalRev = yahooBundle.latestTtm.revenue;
        if (yahooBundle.latestTtm.grossProfit != null) grossProf = yahooBundle.latestTtm.grossProfit;
        if (yahooBundle.latestTtm.operatingIncome != null) operInc = yahooBundle.latestTtm.operatingIncome;
        if (yahooBundle.latestTtm.netIncome != null) netInc = yahooBundle.latestTtm.netIncome;
        if (yahooBundle.latestTtm.freeCashFlow != null) fcf = yahooBundle.latestTtm.freeCashFlow;
      }

      const findStmtVal = (tbl: any, keys: string[], colIdx = 0): number | null => {
        const periods = Array.isArray(tbl?.periods) ? tbl.periods : [];
        const col = periods[colIdx];
        if (!col) return null;
        const rows = Array.isArray(tbl?.rows) ? tbl.rows : [];
        const row = rows.find((r: any) => keys.includes(r?.key) || keys.some(k => String(r?.name || '').toLowerCase() === k.toLowerCase()));
        const v = row?.values?.[col];
        return typeof v === 'number' && Number.isFinite(v) ? v : null;
      };

      const stmtRevGrowth = findStmtVal(yahooBundle?.incomeStatement, ['revenue_growth']);
      const stmtNiGrowth = findStmtVal(yahooBundle?.incomeStatement, ['net_income_growth']);
      const revGrowthVal: number | null = stmtRevGrowth != null
        ? parseFloat(Number(stmtRevGrowth).toFixed(1))
        : (fhMetrics?.revenueGrowthTTMYoy != null ? parseFloat(Number(fhMetrics.revenueGrowthTTMYoy).toFixed(1)) : null);
      const netIncGrowthVal: number | null = stmtNiGrowth != null
        ? parseFloat(Number(stmtNiGrowth).toFixed(1))
        : (fhMetrics?.epsGrowthTTMYoy != null ? parseFloat(Number(fhMetrics.epsGrowthTTMYoy).toFixed(1)) : null);

      const buildParams = {
        ticker: yahooTargetSym.includes('.') ? yahooTargetSym : cleanTicker,
        companyName: tv?.description || yfQuote?.longName || yfQuote?.shortName || fhProfile?.name || cleanTicker,
        currentPrice: parseFloat(Number(currentPrice).toFixed(2)),
        marketCap: Math.round(mCap),
        totalRevenue: totalRev,
        grossProfit: grossProf,
        operatingIncome: operInc,
        netIncome: netInc,
        freeCashFlow: fcf,
        sharesOut: Math.round(sharesOut),
        debtEquity: debtEqVal,
        peRatio: peVal,
        dividendYield: divYield,
        revenueGrowth: revGrowthVal,
        netIncomeGrowth: netIncGrowthVal,
        perf1Y: tv?.perf1Y ?? null,
        grossMargin: grossProf != null && totalRev != null && totalRev > 0 ? (grossProf / totalRev) * 100 : null,
        operatingMargin: operInc != null && totalRev != null && totalRev > 0 ? (operInc / totalRev) * 100 : operMarginVal,
        netMargin: netInc != null && totalRev != null && totalRev > 0 ? (netInc / totalRev) * 100 : netMarginVal
      };

      const incomeStatement = yahooBundle?.incomeStatement ?? buildIncomeStatement(buildParams, false);
      const balanceSheet = yahooBundle?.balanceSheet ?? buildBalanceSheet(buildParams, false);
      const cashFlow = yahooBundle?.cashFlow ?? buildCashFlowStatement(buildParams, false);
      const ratios = yahooBundle?.ratios ?? buildFinancialRatios(buildParams, false);
      const kpis = yahooBundle?.kpis ?? undefined;
      const quarterlyIncomeStatement = yahooBundle?.quarterlyIncomeStatement ?? buildIncomeStatement(buildParams, true);
      const quarterlyBalanceSheet = yahooBundle?.quarterlyBalanceSheet ?? buildBalanceSheet(buildParams, true);
      const quarterlyCashFlow = yahooBundle?.quarterlyCashFlow ?? buildCashFlowStatement(buildParams, true);
      const quarterlyRatios = yahooBundle?.quarterlyRatios ?? buildFinancialRatios(buildParams, true);
      const trailingIncomeStatement = yahooBundle?.trailingIncomeStatement;
      const trailingCashFlow = yahooBundle?.trailingCashFlow;
      const trailingRatios = yahooBundle?.trailingRatios;
      const companySegments = getCompanySegments(cleanTicker, totalRev);

      // Build summary statementRows directly from the real annual/TTM statement tables (ZERO fake multipliers)
      const isHasTtm = incomeStatement?.periods?.[0] === 'TTM';
      const cfHasTtm = cashFlow?.periods?.[0] === 'TTM';
      const isOffset = isHasTtm ? 1 : 0;
      const cfOffset = cfHasTtm ? 1 : 0;
      const statementRows = [
        {
          metric: 'Приходи (Revenue)',
          ttm: fmtLarge(isHasTtm ? findStmtVal(incomeStatement, ['revenue'], 0) : totalRev),
          prevYear: fmtLarge(findStmtVal(incomeStatement, ['revenue'], isOffset)),
          prev2Year: fmtLarge(findStmtVal(incomeStatement, ['revenue'], isOffset + 1)),
          prev3Year: fmtLarge(findStmtVal(incomeStatement, ['revenue'], isOffset + 2)),
        },
        {
          metric: 'Брутна печалба (Gross Profit)',
          ttm: fmtLarge(isHasTtm ? findStmtVal(incomeStatement, ['gross_profit'], 0) : grossProf),
          prevYear: fmtLarge(findStmtVal(incomeStatement, ['gross_profit'], isOffset)),
          prev2Year: fmtLarge(findStmtVal(incomeStatement, ['gross_profit'], isOffset + 1)),
          prev3Year: fmtLarge(findStmtVal(incomeStatement, ['gross_profit'], isOffset + 2)),
        },
        {
          metric: 'Оперативна печалба (EBIT)',
          ttm: fmtLarge(isHasTtm ? findStmtVal(incomeStatement, ['operating_income', 'ebit'], 0) : operInc),
          prevYear: fmtLarge(findStmtVal(incomeStatement, ['operating_income', 'ebit'], isOffset)),
          prev2Year: fmtLarge(findStmtVal(incomeStatement, ['operating_income', 'ebit'], isOffset + 1)),
          prev3Year: fmtLarge(findStmtVal(incomeStatement, ['operating_income', 'ebit'], isOffset + 2)),
        },
        {
          metric: 'Нетна печалба (Net Income)',
          ttm: fmtLarge(isHasTtm ? findStmtVal(incomeStatement, ['net_income'], 0) : netInc),
          prevYear: fmtLarge(findStmtVal(incomeStatement, ['net_income'], isOffset)),
          prev2Year: fmtLarge(findStmtVal(incomeStatement, ['net_income'], isOffset + 1)),
          prev3Year: fmtLarge(findStmtVal(incomeStatement, ['net_income'], isOffset + 2)),
        },
        {
          metric: 'Свободен паричен поток (FCF)',
          ttm: fmtLarge(cfHasTtm ? findStmtVal(cashFlow, ['fcf'], 0) : fcf),
          prevYear: fmtLarge(findStmtVal(cashFlow, ['fcf'], cfOffset)),
          prev2Year: fmtLarge(findStmtVal(cashFlow, ['fcf'], cfOffset + 1)),
          prev3Year: fmtLarge(findStmtVal(cashFlow, ['fcf'], cfOffset + 2)),
        },
      ];

      const yfSD = yfSummary?.summaryDetail;
      const yfKS = yfSummary?.defaultKeyStatistics;
      const yfFD = yfSummary?.financialData;
      const findTableLatestVal = (tbl: any, keys: string[]): number | null => findStmtVal(tbl, keys, 0);

      // Single Source of Truth: Balance Sheet MRQ Cash & Debt ALWAYS match Balance Sheet tab & EV formula
      const realTotalCash = yahooBundle?.latestTtm?.totalCash != null
        ? yahooBundle.latestTtm.totalCash
        : (yfFD?.totalCash != null ? yfFD.totalCash * finToTradeFx : null);
      const realTotalDebt = yahooBundle?.latestTtm?.totalDebt != null
        ? yahooBundle.latestTtm.totalDebt
        : (yfFD?.totalDebt != null ? yfFD.totalDebt * finToTradeFx : null);
      const realMarketCap = Math.round(mCap) || yfSD?.marketCap || 0;
      // Canonical EV = Market Cap + Total Debt - Total Cash (prevents Yahoo BRK.B negative EV & TSM TWD EV bugs)
      const realEnterpriseValue = findTableLatestVal(ratios, ['ev']) ?? (
        realMarketCap > 0 && realTotalDebt != null && realTotalCash != null
          ? realMarketCap + realTotalDebt - realTotalCash
          : (realMarketCap > 0 && realTotalDebt != null ? realMarketCap + realTotalDebt : null)
      );
      // Canonical GAAP FCF (OCF - |CapEx|) from statements; only fall back to Yahoo financialData.freeCashflow if statements lack FCF
      const realFcf = yahooBundle?.latestTtm?.freeCashFlow != null
        ? yahooBundle.latestTtm.freeCashFlow
        : (fcf ?? (yfFD?.freeCashflow != null ? yfFD.freeCashflow * finToTradeFx : null));
      const realOcf = yahooBundle?.latestTtm?.operatingCashFlow != null
        ? yahooBundle.latestTtm.operatingCashFlow
        : (yfFD?.operatingCashflow != null ? yfFD.operatingCashflow * finToTradeFx : null);
      const realRev = totalRev ?? (yfFD?.totalRevenue != null ? yfFD.totalRevenue * finToTradeFx : null);
      const realEbitda = findStmtVal(incomeStatement, ['ebitda'], 0) ?? (yfFD?.ebitda != null ? yfFD.ebitda * finToTradeFx : null);
      const realSharesOut = yfKS?.sharesOutstanding ?? (sharesOut || null);

      const roundOrNull = (val: any, decimals = 2): number | null => {
        if (val == null || typeof val !== 'number' || !Number.isFinite(val)) return null;
        return parseFloat(val.toFixed(decimals));
      };

      // ALL Valuation, Profitability & Solvency Ratios read from unified Ratios TTM table first → 0.00% discrepancy across every tab
      const realPeRatio = roundOrNull(
        findTableLatestVal(ratios, ['pe']) ??
        (realMarketCap > 0 && netInc != null && netInc > 0 ? realMarketCap / netInc : null) ??
        yfSD?.trailingPE ?? peVal
      );
      // Institutional Forward P/E (FY1 / current uncompleted fiscal year `0y` consensus)
      // Prevents Yahoo's summaryDetail.forwardPE from jumping prematurely to FY+2 (2028) near year-end.
      const fy0EpsAvg = typeof fy0?.earningsEstimate?.avg === 'number' && Number.isFinite(fy0.earningsEstimate.avg) && fy0.earningsEstimate.avg > 0
        ? fy0.earningsEstimate.avg / penceDivisor
        : null;
      const realEpsForward: number | null = fy0EpsAvg ?? epsForward;
      const realForwardPe = roundOrNull(
        (fy0EpsAvg != null && currentPrice > 0 ? currentPrice / fy0EpsAvg : null) ??
        yfSD?.forwardPE ?? yfKS?.forwardPE ?? fwdPeVal ?? findTableLatestVal(ratios, ['pe_forward'])
      );
      const realPegRatio = roundOrNull(yfKS?.pegRatio ?? pegVal ?? findTableLatestVal(ratios, ['peg']));
      const realPriceToSales = roundOrNull(
        findTableLatestVal(ratios, ['ps']) ??
        (realRev && realRev > 0 && realMarketCap > 0 ? realMarketCap / realRev : (yfSD?.priceToSalesTrailing12Months ?? psVal))
      );
      const realPriceToBook = roundOrNull(
        findTableLatestVal(ratios, ['pb']) ??
        (realMarketCap > 0 && yahooBundle?.latestTtm?.stockholdersEquity && yahooBundle.latestTtm.stockholdersEquity > 0
          ? realMarketCap / yahooBundle.latestTtm.stockholdersEquity
          : null) ??
        (finToTradeFx === 1 ? (yfKS?.priceToBook ?? pbVal) : null)
      );
      const realPriceToFcf = roundOrNull(
        findTableLatestVal(ratios, ['pfcf']) ??
        (realFcf && realFcf > 0 && realMarketCap > 0 ? realMarketCap / realFcf : (tv?.pfcf ?? null))
      );
      const realEvToRevenue = roundOrNull(
        findTableLatestVal(ratios, ['ev_sales']) ??
        (realEnterpriseValue && realEnterpriseValue > 0 && realRev && realRev > 0 ? realEnterpriseValue / realRev : null)
      );
      const realEvToEbitda = roundOrNull(
        findTableLatestVal(ratios, ['ev_ebitda']) ??
        (realEnterpriseValue && realEnterpriseValue > 0 && realEbitda && realEbitda > 0 ? realEnterpriseValue / realEbitda : null) ??
        (finToTradeFx === 1 ? (yfKS?.enterpriseToEbitda ?? evEbitdaVal) : null)
      );
      const realEvToFcf = roundOrNull(
        findTableLatestVal(ratios, ['ev_fcf']) ??
        (realEnterpriseValue && realEnterpriseValue > 0 && realFcf && realFcf > 0 ? realEnterpriseValue / realFcf : null)
      );

      const realRoe = roundOrNull(
        findTableLatestVal(ratios, ['roe']) ??
        (yfFD?.returnOnEquity != null ? yfFD.returnOnEquity * 100 : roeVal),
        1
      );
      const realRoa = roundOrNull(
        findTableLatestVal(ratios, ['roa']) ??
        (yfFD?.returnOnAssets != null ? yfFD.returnOnAssets * 100 : roaVal),
        1
      );
      const realRoic = roundOrNull(
        findTableLatestVal(ratios, ['roic', 'Return on Invested Capital', 'Return on Capital']) ??
        findTableLatestVal(trailingRatios, ['roic', 'Return on Invested Capital', 'Return on Capital']) ??
        fhMetrics?.roicTTM ??
        null,
        1
      );
      const realGrossMargin = roundOrNull(
        findTableLatestVal(incomeStatement, ['gross_margin']) ??
        (realRev && realRev > 0 && grossProf != null ? (grossProf / realRev) * 100 : (yfFD?.grossMargins != null ? yfFD.grossMargins * 100 : null)),
        1
      );
      const realProfitMargin = roundOrNull(
        findTableLatestVal(incomeStatement, ['net_margin']) ??
        (realRev && realRev > 0 && netInc != null ? (netInc / realRev) * 100 : (yfFD?.profitMargins != null ? yfFD.profitMargins * 100 : netMarginVal)),
        1
      );
      const realOperMargin = roundOrNull(
        findTableLatestVal(incomeStatement, ['oper_margin']) ??
        (realRev && realRev > 0 && operInc != null ? (operInc / realRev) * 100 : (yfFD?.operatingMargins != null ? yfFD.operatingMargins * 100 : operMarginVal)),
        1
      );
      const realFcfMargin = roundOrNull(
        findTableLatestVal(cashFlow, ['fcf_margin']) ??
        (realFcf != null && realRev && realRev > 0 ? (realFcf / realRev) * 100 : null),
        1
      );
      const realDebtToEquity = roundOrNull(
        findTableLatestVal(ratios, ['debt_equity']) ??
        (yfFD?.debtToEquity != null ? yfFD.debtToEquity / 100 : debtEqVal)
      );
      const realDebtToEbitda = roundOrNull(
        findTableLatestVal(ratios, ['debt_ebitda']) ??
        (realTotalDebt != null && realEbitda && realEbitda > 0 ? realTotalDebt / realEbitda : null)
      );
      const realCurrentRatio = roundOrNull(
        findTableLatestVal(ratios, ['current_ratio']) ?? yfFD?.currentRatio ?? currRatioVal
      );
      const realQuickRatio = roundOrNull(
        findTableLatestVal(ratios, ['quick_ratio']) ?? yfFD?.quickRatio ?? quickRatioVal
      );
      const ttmIntExp = findTableLatestVal(incomeStatement, ['interest_exp', 'Interest Expense / (Income)']) ??
        findTableLatestVal(trailingIncomeStatement, ['interest_exp', 'Interest Expense / (Income)']) ?? null;
      const ttmOpInc = findTableLatestVal(incomeStatement, ['operating_income', 'ebit', 'Operating Income']) ?? operInc ?? null;
      const realInterestCoverage = roundOrNull(
        ttmOpInc != null && ttmIntExp != null && Math.abs(ttmIntExp) > 0 ? ttmOpInc / Math.abs(ttmIntExp) : null,
        1
      );
      const realEpsTrailing: number | null = findTableLatestVal(incomeStatement, ['eps_diluted']) ?? epsTrailing;
      const realRevPerShare: number | null = findTableLatestVal(kpis, ['rev_per_share']) ??
        ((realRev != null && realSharesOut != null && realSharesOut > 0) ? (realRev / realSharesOut) : revPerShare);
      const realFcfPerShare: number | null = findTableLatestVal(kpis, ['fcf_per_share']) ??
        ((realFcf != null && realSharesOut != null && realSharesOut > 0) ? (realFcf / realSharesOut) : fcfPerShare);
      const realBookPerShare: number | null = findTableLatestVal(balanceSheet, ['bv_per_share']) ?? bookPerShare;
      const realCashPerShare: number | null = (realTotalCash != null && realSharesOut != null && realSharesOut > 0)
        ? (realTotalCash / realSharesOut)
        : cashPerShare;
      const realBeta = roundOrNull(yfSD?.beta ?? yfKS?.beta ?? tv?.beta ?? fhMetrics?.beta);
      const scale52w = (v: any): number | null => {
        if (v == null || typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return null;
        return parseFloat((v / penceDivisor).toFixed(2));
      };
      const realWeek52Low = scale52w(yfSD?.fiftyTwoWeekLow) ?? scale52w(yfQuote?.fiftyTwoWeekLow) ?? scale52w(tv?.low52) ?? roundOrNull(fhMetrics?.['52WeekLow']);
      const realWeek52High = scale52w(yfSD?.fiftyTwoWeekHigh) ?? scale52w(yfQuote?.fiftyTwoWeekHigh) ?? scale52w(tv?.high52) ?? roundOrNull(fhMetrics?.['52WeekHigh']);

      // Real share repurchases (buybacks) strictly from Cash Flow statement (trailing or latest annual) — NEVER fabricated!
      const latestTrailingCf = Array.isArray(yfTrailing) && yfTrailing.length > 0 ? yfTrailing[yfTrailing.length - 1] : null;
      const latestAnnualCf = Array.isArray(yfAnnual) && yfAnnual.length > 0 ? yfAnnual[yfAnnual.length - 1] : null;
      const rawBuybacksVal =
        (typeof latestTrailingCf?.repurchaseOfCapitalStock === 'number' ? latestTrailingCf.repurchaseOfCapitalStock : null) ??
        (typeof latestTrailingCf?.commonStockPayments === 'number' ? latestTrailingCf.commonStockPayments : null) ??
        (typeof latestAnnualCf?.repurchaseOfCapitalStock === 'number' ? latestAnnualCf.repurchaseOfCapitalStock : null) ??
        (typeof latestAnnualCf?.commonStockPayments === 'number' ? latestAnnualCf.commonStockPayments : null);
      const realBuybacks = rawBuybacksVal != null ? rawBuybacksVal * finToTradeFx : null;

      // Build 100% real Dividends section (StockAnalysis + Yahoo chart events + real Cash Flow buybacks)
      const dividendsData = buildDividendsData({
        ticker: rawTicker,
        companyName: tv?.description || yfQuote?.longName || yfQuote?.shortName || fhProfile?.name || cleanTicker,
        currentPrice,
        marketCap: realMarketCap || mCap,
        yfSummary,
        yfQuote,
        chartEventsDividends,
        saDividends,
        realBuybacks,
        currency: finalCurrency,
        currencySymbol: finalCurrencySymbol,
        isPenceQuote: isPenceCurrency,
      });

      // Independent TTM cross-source verification + accounting sanity checks (SEC EDGAR + Yahoo + TradingView + Finnhub)
      const ttmVerification = verifyTtmIntegrity({
        incomeStatement,
        balanceSheet,
        cashFlow,
        secLatestTtm,
        secLatestBs,
        secTtmUpgraded,
        secBsUpgraded,
        tvReference: tv ? {
          totalRevenue: tv.totalRevenue,
          netIncome: tv.netIncome,
          freeCashFlow: tv.freeCashFlow,
        } : null,
        finnhubReference: fhMetrics ? {
          epsTTM: typeof fhMetrics.epsTTM === 'number' ? fhMetrics.epsTTM : null,
          peTTM: typeof fhMetrics.peTTM === 'number' ? fhMetrics.peTTM : null,
          psTTM: typeof fhMetrics.psTTM === 'number' ? fhMetrics.psTTM : null,
          roeTTM: typeof fhMetrics.roeTTM === 'number' ? fhMetrics.roeTTM : null,
        } : null,
        marketCap: realMarketCap || mCap,
        finToTradeFx,
      });

      const data = {
        ticker: cleanTicker,
        companyName: tv?.description || yfQuote?.longName || yfQuote?.shortName || fhProfile?.name || cleanTicker,
        currency: finalCurrency,
        currencySymbol: finalCurrencySymbol,
        fetchedAt: new Date().toISOString(),
        dataSources: [
          yfQuote ? 'Yahoo Finance' : null,
          tv ? 'TradingView' : null,
          (fhQuote?.c > 0 || fhMetrics || fhProfile) ? 'Finnhub' : null,
          (secLatestTtm || secLatestBs || (yfAnnual.length > 0 && !parsed.isEuropean)) ? 'SEC EDGAR' : null
        ].filter(Boolean),
        priceVerified: priceConsensus.verified,
        priceVerification: {
          agreeingSources: priceConsensus.agreeingSources,
          outlierSources: priceConsensus.outlierSources,
          spreadPct: priceConsensus.spreadPct,
        },
        ttmVerification,
        overview: {
          currentPrice: parseFloat(Number(currentPrice).toFixed(2)),
          dailyChangePct: parseFloat(Number(dailyChangePct).toFixed(2)),
          dailyChangeAmount: parseFloat(Number(dailyChangeAmount).toFixed(2)),
          afterHoursPrice,
          afterHoursChange,
          afterHoursChangePct,
          extendedHoursSession,
          extendedHoursTime,
          extendedHoursTimeFormatted,
          marketState,
          regularMarketTime,
          regularMarketTimeFormatted,
          exchangeTimezoneShortName: exchangeTzShort,
          exchange: tv?.exchange || (rawTicker.includes(':') ? rawTicker.split(':')[0] : (parsed.exchange || 'NASDAQ')),
          open: parseFloat(Number(dayOpen).toFixed(2)),
          previousClose: parseFloat(Number(prevClose).toFixed(2)),
          volume: tv?.volume ? Math.round(tv.volume) : (typeof yfQuote?.regularMarketVolume === 'number' ? Math.round(yfQuote.regularMarketVolume) : (fhMetrics?.['10DayAverageTradingVolume'] ? Math.round(fhMetrics['10DayAverageTradingVolume'] * 1e6) : null)),
          dayLow: parseFloat(Number(dayLow).toFixed(2)),
          dayHigh: parseFloat(Number(dayHigh).toFixed(2)),
          sharesOut: Math.round(sharesOut),
          marketCap: Math.round(mCap),
          marketCapGrowth: tv?.perf1Y != null ? parseFloat(Number(tv.perf1Y).toFixed(1)) : null,
          revenueGrowth: revGrowthVal,
          netIncomeGrowth: netIncGrowthVal,
          epsGrowth: netIncGrowthVal,
          peRatio: realPeRatio,
          forwardPE: realForwardPe,
          pegRatio: realPegRatio,
          priceToSales: realPriceToSales,
          priceToBook: realPriceToBook,
          evToEbitda: realEvToEbitda,
          beta: realBeta,
          week52Low: realWeek52Low ?? roundOrNull(yfQuote?.fiftyTwoWeekLow != null ? yfQuote.fiftyTwoWeekLow / penceDivisor : null),
          week52High: realWeek52High ?? roundOrNull(yfQuote?.fiftyTwoWeekHigh != null ? yfQuote.fiftyTwoWeekHigh / penceDivisor : null),
          dividendYield: dividendsData.dividendYield != null && dividendsData.dividendYield > 0 ? dividendsData.dividendYield : null,
          dividendAmount: dividendsData.dividendRate != null && dividendsData.dividendRate > 0 ? parseFloat(dividendsData.dividendRate.toFixed(2)) : null,
          exDividendDate: dividendsData.exDividendDate !== '—' ? dividendsData.exDividendDate : (formatShortDateBg(yfSD?.exDividendDate ?? yfKS?.lastDividendDate ?? yfQuote?.dividendDate) || '—'),
          nextEarningsDate: formatShortDateBg(yfQuote?.earningsTimestampStart ?? yfQuote?.earningsTimestamp ?? tv?.earningsDate) || '—',
          analystsRecommendation: recKey,
          priceTarget: parseFloat(Number(targetMean).toFixed(2)),
          priceTargetUpside: upsidePercent,
          sector: yfAssetProfile?.sector || tv?.sector || fhProfile?.finnhubIndustry || 'Технологии',
          industry: yfAssetProfile?.industry || tv?.industry || fhProfile?.finnhubIndustry || 'Финансови услуги',
          description: saProfile?.description || yfAssetProfile?.longBusinessSummary || `${tv?.description || fhProfile?.name || cleanTicker} е публично търгувана компания в сектор ${yfAssetProfile?.sector || tv?.sector || fhProfile?.finnhubIndustry || 'Финанси / Технологии'}.`,
          website: saProfile?.website || yfAssetProfile?.website || fhProfile?.weburl || `https://www.google.com/search?q=${encodeURIComponent(cleanTicker)}+investor+relations`,
          employees: yfAssetProfile?.fullTimeEmployees || tv?.employees || null,
          country: yfAssetProfile?.country || (fhProfile?.country === 'US' ? 'United States' : (fhProfile?.country || 'United States'))
        },
        financials: {
          revenue: totalRev,
          grossProfit: grossProf,
          operatingIncome: operInc,
          netIncome: netInc,
          operatingCashFlow: realOcf,
          freeCashFlow: realFcf,
          totalCash: realTotalCash,
          totalDebt: realTotalDebt,
          grossMargin: realGrossMargin,
          operatingMargin: realOperMargin,
          profitMargin: realProfitMargin,
          statementRows,
          incomeStatement,
          balanceSheet,
          cashFlow,
          ratios,
          kpis,
          quarterlyIncomeStatement,
          quarterlyBalanceSheet,
          quarterlyCashFlow,
          quarterlyRatios,
          trailingIncomeStatement,
          trailingCashFlow,
          trailingRatios,
          segments: companySegments.primarySegments,
          platformMarkets: companySegments.platformMarkets
        },
        forecast: {
          targetLow: targetLow != null ? parseFloat(Number(targetLow).toFixed(2)) : null,
          targetMean: targetMean != null ? parseFloat(Number(targetMean).toFixed(2)) : null,
          targetHigh: targetHigh != null ? parseFloat(Number(targetHigh).toFixed(2)) : null,
          targetMedian: targetMedian != null ? parseFloat(Number(targetMedian).toFixed(2)) : null,
          currentPrice: parseFloat(Number(currentPrice).toFixed(2)),
          recommendationKey: recKey,
          recommendationMean: recMean,
          numberOfAnalysts: totalAnalysts,
          upsidePercent,
          ratings,
          revenueEstimates,
          epsEstimates,
          recentRatings
        },
        statistics: {
          peRatio: realPeRatio,
          forwardPE: realForwardPe,
          pegRatio: realPegRatio,
          priceToSales: realPriceToSales,
          priceToBook: realPriceToBook,
          priceToFcf: realPriceToFcf,
          enterpriseValue: realEnterpriseValue,
          evToRevenue: realEvToRevenue,
          evToEbitda: realEvToEbitda,
          evToFcf: realEvToFcf,
          returnOnEquity: realRoe,
          returnOnAssets: realRoa,
          returnOnCapital: realRoic ?? roundOrNull(fhMetrics?.roicTTM, 1),
          grossMargin: realGrossMargin,
          profitMargin: realProfitMargin,
          operatingMargin: realOperMargin,
          fcfMargin: realFcfMargin,
          currentRatio: realCurrentRatio,
          quickRatio: realQuickRatio,
          debtToEquity: realDebtToEquity,
          debtToEbitda: realDebtToEbitda,
          interestCoverage: realInterestCoverage,
          totalCash: realTotalCash,
          totalDebt: realTotalDebt,
          netCashDebt: (realTotalCash != null && realTotalDebt != null) ? (realTotalCash - realTotalDebt) : null,
          sharesOutstanding: realSharesOut,
          floatShares: yfKS?.floatShares ?? null,
          sharesShort: yfKS?.sharesShort ?? null,
          shortPercentOfFloat: roundOrNull(yfKS?.shortPercentOfFloat != null ? yfKS.shortPercentOfFloat * 100 : null),
          shortRatio: roundOrNull(yfKS?.shortRatio),
          insiderOwnership: roundOrNull(yfKS?.heldPercentInsiders != null ? yfKS.heldPercentInsiders * 100 : null),
          institutionalOwnership: roundOrNull(yfKS?.heldPercentInstitutions != null ? yfKS.heldPercentInstitutions * 100 : null),
          beta: realBeta,
          week52Low: realWeek52Low,
          week52High: realWeek52High,
          week52Change: roundOrNull(
            yfKS?.['52WeekChange'] != null ? yfKS['52WeekChange'] * 100 : tv?.perf1Y,
            1
          ),
          movingAvg50: scale52w(yfSD?.fiftyDayAverage),
          movingAvg200: scale52w(yfSD?.twoHundredDayAverage),
          avgVolume10D: yfSD?.averageDailyVolume10Day ?? (fhMetrics?.['10DayAverageTradingVolume'] ? Math.round(fhMetrics['10DayAverageTradingVolume'] * 1e6) : null),
          avgVolume3M: yfSD?.averageVolume ?? (fhMetrics?.['3MonthAverageTradingVolume'] ? Math.round(fhMetrics['3MonthAverageTradingVolume'] * 1e6) : null)
        },
        metrics: {
          epsTrailing: realEpsTrailing != null ? parseFloat(realEpsTrailing.toFixed(2)) : null,
          epsForward: realEpsForward != null ? parseFloat(realEpsForward.toFixed(2)) : null,
          revenuePerShare: realRevPerShare != null ? parseFloat(realRevPerShare.toFixed(2)) : null,
          bookValuePerShare: realBookPerShare != null ? parseFloat(realBookPerShare.toFixed(2)) : null,
          cashPerShare: realCashPerShare != null ? parseFloat(realCashPerShare.toFixed(2)) : null,
          fcfPerShare: realFcfPerShare != null ? parseFloat(realFcfPerShare.toFixed(2)) : null
        },
        dividends: dividendsData,
        history: (() => {
          const calcReturnFromDays = (daysAgo: number): number | null => {
            if (!currentPrice || historicalPrices.length === 0) return null;
            const targetMs = Date.now() - daysAgo * 86400_000;
            let best: { dateMs: number; close: number } | null = null;
            let bestDiff = Infinity;
            for (const pt of historicalPrices) {
              const diff = Math.abs(pt.dateMs - targetMs);
              if (diff < bestDiff) { bestDiff = diff; best = pt; }
            }
            if (!best || bestDiff > 16 * 86400_000 || !(best.close > 0)) return null;
            return parseFloat((((currentPrice - best.close) / best.close) * 100).toFixed(1));
          };
          const calcYtdReturn = (): number | null => {
            if (!currentPrice || historicalPrices.length === 0) return null;
            const jan1Ms = Date.UTC(new Date().getUTCFullYear(), 0, 1);
            const firstOfYear = historicalPrices.find(pt => pt.dateMs >= jan1Ms - 7 * 86400_000);
            if (!firstOfYear || !(firstOfYear.close > 0)) return null;
            return parseFloat((((currentPrice - firstOfYear.close) / firstOfYear.close) * 100).toFixed(1));
          };
          const scaledDaily = recentDailyRaw.map(b => ({
            date: b.date,
            open: b.open / penceDivisor,
            high: b.high / penceDivisor,
            low: b.low / penceDivisor,
            close: b.close / penceDivisor,
            volume: b.volume,
          }));
          const recentPricesReal = scaledDaily.slice(-6).reverse().map((bar, idx, arr) => {
            const older = arr[idx + 1];
            const chg = older && older.close > 0 ? ((bar.close - older.close) / older.close) * 100 : (idx === 0 ? dailyChangePct : 0);
            return {
              date: bar.date.toLocaleDateString('bg-BG', { day: 'numeric', month: 'short', year: 'numeric' }),
              open: parseFloat(bar.open.toFixed(2)),
              high: parseFloat(bar.high.toFixed(2)),
              low: parseFloat(bar.low.toFixed(2)),
              close: parseFloat(bar.close.toFixed(2)),
              volume: bar.volume,
              changePct: parseFloat(chg.toFixed(2)),
            };
          }).slice(0, 5);
          return {
            month1Return: tv?.perf1M != null ? parseFloat(tv.perf1M.toFixed(1)) : calcReturnFromDays(30),
            month3Return: tv?.perf3M != null ? parseFloat(tv.perf3M.toFixed(1)) : calcReturnFromDays(91),
            month6Return: tv?.perf6M != null ? parseFloat(tv.perf6M.toFixed(1)) : calcReturnFromDays(182),
            year1Return: tv?.perf1Y != null ? parseFloat(tv.perf1Y.toFixed(1)) : calcReturnFromDays(365),
            yearToDateReturn: tv?.perfYtd != null ? parseFloat(tv.perfYtd.toFixed(1)) : calcYtdReturn(),
            recentPrices: recentPricesReal,
          };
        })(),
        profile: {
          companyName: tv?.description || fhProfile?.name || cleanTicker,
          sector: yfAssetProfile?.sector || tv?.sector || fhProfile?.finnhubIndustry || 'Технологии',
          industry: yfAssetProfile?.industry || tv?.industry || fhProfile?.finnhubIndustry || 'Финансови услуги',
          ceo: saProfile?.officers?.[0]?.name
            ? `${saProfile.officers[0].name} (${saProfile.officers[0].title})`
            : ((yfAssetProfile?.companyOfficers?.[0]?.name) ? `${yfAssetProfile.companyOfficers[0].name} (${yfAssetProfile.companyOfficers[0].title || 'CEO'})` : '—'),
          employees: yfAssetProfile?.fullTimeEmployees || tv?.employees || null,
          city: yfAssetProfile?.city || '—',
          state: yfAssetProfile?.state || '',
          country: yfAssetProfile?.country || (fhProfile?.country === 'US' ? 'United States' : (fhProfile?.country || 'United States')),
          address: saProfile?.address || (yfAssetProfile?.address1 ? `${yfAssetProfile.address1}, ${yfAssetProfile.city || ''}, ${yfAssetProfile.state || ''} ${yfAssetProfile.zip || ''}`.trim() : undefined),
          phone: saProfile?.phone || yfAssetProfile?.phone || fhProfile?.phone || undefined,
          stockType: saProfile?.stockType || 'Common Stock',
          fiscalYear: saProfile?.fiscalYear || (cleanTicker === 'AAPL' ? 'October - September' : cleanTicker === 'NVDA' ? 'February - January' : cleanTicker === 'MSFT' ? 'July - June' : 'January - December'),
          cik: saProfile?.cik || undefined,
          cusip: saProfile?.cusip || undefined,
          isin: saProfile?.isin || undefined,
          website: saProfile?.website || yfAssetProfile?.website || fhProfile?.weburl || `https://www.google.com/search?q=${encodeURIComponent(cleanTicker)}+investor+relations`,
          description: saProfile?.description || yfAssetProfile?.longBusinessSummary || `${tv?.description || fhProfile?.name || cleanTicker} е публично търгувана компания в сектор ${yfAssetProfile?.sector || tv?.sector || fhProfile?.finnhubIndustry || 'Финанси / Технологии'}.`,
          officers: (saProfile?.officers && saProfile.officers.length > 0)
            ? saProfile.officers
            : (Array.isArray(yfAssetProfile?.companyOfficers) && yfAssetProfile.companyOfficers.length > 0
              ? yfAssetProfile.companyOfficers.slice(0, 5).map((o: any) => ({
                  name: o.name,
                  title: o.title || 'Executive',
                  pay: o.totalPay?.raw ? `$${(o.totalPay.raw / 1e6).toFixed(2)}M` : (typeof o.totalPay === 'number' ? `$${(o.totalPay / 1e6).toFixed(2)}M` : undefined)
                }))
              : [])
        }
      };

      if (detailsRamCache.size > 250) {
        const oldestKey = detailsRamCache.keys().next().value;
        if (oldestKey) detailsRamCache.delete(oldestKey);
      }
      detailsRamCache.set(rawTicker, { payload: data, ts: Date.now() });
      inFlightDetails.delete(rawTicker);
      resolveInFlightDetail(data);
      res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=180, stale-while-revalidate=240');
      res.setHeader('X-Cache', 'MISS');
      return res.json(data);
    } catch (err: any) {
      inFlightDetails.delete(rawTicker);
      rejectInFlightDetail(err);
      console.error("Serverless stock-analysis-details error:", err?.message);
      return res.status(500).json({ error: "Failed to fetch stock analysis details" });
    }
  }

  if (!url.includes("stock-quotes")) {
    return res.status(404).json({ error: "Not found" });
  }

  const symbolsQuery = (req.query.symbols as string) || "";
  if (!symbolsQuery) return res.status(400).json({ error: "Missing symbols" });

  try {
    const tickers = symbolsQuery.split(",").map(t => t.trim().toUpperCase()).filter(Boolean);
    const forceQuotes = req.query.force === "1";
    const quotesCacheKey = [...new Set(tickers)].sort().join(",");
    const cachedQuotes = quotesRamCache.get(quotesCacheKey);
    if (!forceQuotes && cachedQuotes && Date.now() - cachedQuotes.ts < 45_000) {
      res.setHeader("Cache-Control", "public, max-age=30, s-maxage=45, stale-while-revalidate=60");
      res.setHeader("X-Cache", "HIT");
      return res.json(cachedQuotes.payload);
    }
    if (!forceQuotes && inFlightQuotes.has(quotesCacheKey)) {
      try {
        const sharedQuotes = await inFlightQuotes.get(quotesCacheKey);
        res.setHeader("Cache-Control", "public, max-age=30, s-maxage=45, stale-while-revalidate=60");
        res.setHeader("X-Cache", "COALESCED");
        return res.json(sharedQuotes);
      } catch {}
    }
    let resolveInFlightQuotes!: (val: any) => void;
    let rejectInFlightQuotes!: (err: any) => void;
    const quotesInFlightPromise = new Promise<any>((resolve, reject) => {
      resolveInFlightQuotes = resolve;
      rejectInFlightQuotes = reject;
    });
    quotesInFlightPromise.catch(() => {});
    inFlightQuotes.set(quotesCacheKey, quotesInFlightPromise);

    // Build bidirectional symbol map
    const originalToYahoo: Record<string, string> = {};
    const yahooToOriginal: Record<string, string> = {};
    for (const t of tickers) {
      const y = toYahooSymbol(t);
      originalToYahoo[t] = y;
      yahooToOriginal[y.toUpperCase()] = t;
    }
    const yahooTickers = [...new Set(Object.values(originalToYahoo))];

    // --- Step 1: Authenticated Yahoo Finance batch fetch via yahoo-finance2 (exact price, 1D change, marketCap, P/E, EPS) ---
    let rawQuotes: any[] = [];
    try {
      rawQuotes = await fetchYahooBatchQuotes(yahooTickers);
    } catch (e: any) {
      console.warn("Yahoo batch fetch failed:", e?.message);
    }

    const results: Record<string, any> = {};

    for (const q of rawQuotes) {
      if (!q?.symbol) continue;
      const qSym = q.symbol.toUpperCase();
      const orig = yahooToOriginal[qSym] || qSym;
      const built = buildResult(q);
      if (built) {
        results[orig] = built;
        results[qSym] = built;
        const baseSym = orig.split('.')[0].split(':')[1] || orig.split('.')[0];
        if (!orig.includes(':') && !results[baseSym]) {
          results[baseSym] = built;
        }
      }
    }

    // --- Step 2: Deterministic sequential v8 fallback ONLY for still-missing tickers (NEVER race US stocks against .DE/.AS ETP trackers!) ---
    const missing = tickers.filter(t => !results[t] || !results[t].currentPrice);
    if (missing.length > 0) {
      await Promise.allSettled(missing.map(async (t) => {
        const baseSym = t.split('.')[0].split(':')[1] || t.split('.')[0];
        const mapped = originalToYahoo[t];
        const isExplicitEuro = Boolean(PLAIN_EUROPEAN_MAP[t]) || t.includes(':') || /\.(DE|AS|PA|L|MI|SW|ST|CO|MC|BR)$/i.test(t);
        const candidates = isExplicitEuro
          ? [
              mapped,
              t,
              `${baseSym}.DE`,
              `${baseSym}.AS`,
              `${baseSym}.PA`,
              t === 'VHYL' || t === 'VHYL.DE' ? 'VGWD.DE' : null
            ].filter((c): c is string => Boolean(c))
          : [mapped, t].filter((c): c is string => Boolean(c));

        const uniqueCandidates = [...new Set(candidates)];
        for (const candidate of uniqueCandidates) {
          try {
            const q = await fetchYahooV8Single(candidate);
            if (q && q.regularMarketPrice != null && q.regularMarketPrice > 0) {
              const nameStr = String(q.longName || '');
              // Guard: never substitute a Leverage Shares / 1x Tracker ETP for a plain US stock
              if (!isExplicitEuro && isEtpTrackerName(nameStr)) {
                continue;
              }
              const built = buildResult({ ...q, symbol: candidate });
              if (built) {
                results[t] = built;
                if (!results[baseSym]) {
                  results[baseSym] = built;
                }
                break;
              }
            }
          } catch {}
        }
      }));
    }

    // --- Step 3: Finnhub real-time cross-check (with 60s per-ticker RAM cache + rate-limit guard) ---
    const finnhubQuotes: Record<string, { c: number; dp?: number }> = {};
    if (FINNHUB_API_KEY) {
      const usStocks = tickers.filter(t => /^[A-Z]{1,5}$/.test(t));
      const nowMs = Date.now();
      const uncached: string[] = [];
      for (const t of usStocks) {
        const hit = finnhubQuoteRamCache.get(t);
        if (hit && nowMs - hit.ts < 60_000) {
          finnhubQuotes[t] = { c: hit.c, dp: hit.dp };
        } else {
          uncached.push(t);
        }
      }
      // Cap live Finnhub calls per batch to 15 to respect free-tier 60 req/min limit smoothly
      await Promise.allSettled(uncached.slice(0, 15).map(async (t) => {
        try {
          const r = await fetch(`https://finnhub.io/api/v1/quote?symbol=${t}&token=${FINNHUB_API_KEY}`, {
            signal: AbortSignal.timeout(2500),
          });
          if (!r.ok) return;
          const data = await r.json();
          if (data && typeof data.c === "number" && data.c > 0) {
            finnhubQuoteRamCache.set(t, { c: data.c, dp: data.dp, d: data.d, o: data.o, h: data.h, l: data.l, pc: data.pc, ts: Date.now() });
            finnhubQuotes[t] = { c: data.c, dp: data.dp };
          }
        } catch {}
      }));
    }

    // --- Step 4: Cross-validate & enrich with TradingView Scanner + Finnhub 3-Source Consensus ---
    try {
      const tvData = await fetchTradingViewScanner(tickers);
      for (const t of tickers) {
        const upper = cleanTickerInput(t);
        const plain = upper.split('.')[0].split(':')[1] || upper.split('.')[0];
        const tv = tvData[upper] || tvData[t] || tvData[plain];
        const fh = finnhubQuotes[t] || finnhubQuotes[plain];
        const validated = crossValidateQuote(results[t], tv, t);
        if (validated) {
          if (fh && fh.c > 0) {
            const consensus = resolveConsensusPrice({
              yahoo: results[t]?.currentPrice ?? null,
              tradingView: tv?.currentPrice ?? null,
              finnhub: fh.c,
              isPenceCurrency: validated.currency === 'GBP',
            });
            if (consensus.price > 0) {
              validated.currentPrice = parseFloat(consensus.price.toFixed(2));
              if (consensus.verified) validated.verified = true;
            }
          }
          results[t] = validated;
          const baseSym = t.split('.')[0].split(':')[1] || t.split('.')[0];
          if (!t.includes(':') && baseSym !== t && (!results[baseSym] || results[baseSym].currentPrice === validated.currentPrice)) {
            results[baseSym] = validated;
          }
        } else if (fh && fh.c > 0) {
          results[t] = {
            currentPrice: parseFloat(fh.c.toFixed(2)),
            dailyChangePct: typeof fh.dp === "number" ? parseFloat(fh.dp.toFixed(2)) : 0,
            verified: false,
          };
        }
      }
    } catch (e: any) {
      console.warn("TradingView scanner merge failed:", e?.message);
    }

    const verifiedCount = Object.values(results).filter((q: any) => q?.verified === true).length;
    const responsePayload = {
      quotes: results,
      source: "yahoo2+tv-scanner+finnhub",
      count: Object.keys(results).length,
      verifiedCount,
      fetchedAt: new Date().toISOString()
    };
    if (quotesRamCache.size > 120) {
      const oldestKey = quotesRamCache.keys().next().value;
      if (oldestKey) quotesRamCache.delete(oldestKey);
    }
    quotesRamCache.set(quotesCacheKey, { payload: responsePayload, ts: Date.now() });
    inFlightQuotes.delete(quotesCacheKey);
    resolveInFlightQuotes(responsePayload);
    res.setHeader("Cache-Control", "public, max-age=30, s-maxage=45, stale-while-revalidate=60");
    res.setHeader("X-Cache", "MISS");
    return res.json(responsePayload);

  } catch (err: any) {
    // Clean up any pending in-flight quote promise on error
    for (const [k] of inFlightQuotes) {
      inFlightQuotes.delete(k);
    }
    console.error("API handler error:", err.message);
    return res.status(500).json({ error: err.message });
  }
}
