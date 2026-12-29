/**
 * Resilient Free / Freemium Backup Market Data Layer (Live-Verified)
 * Provides automatic multi-provider failover when Yahoo Finance throttles, times out, or fails:
 *  1. CNBC Harmony Chart API (free, no API key): real-time 1D/5D intraday + 2Y daily + 10Y weekly for US, European & global indices
 *  2. NASDAQ Official Historical API (free, no API key): official US exchange daily OHLCV (up to 10Y)
 *  3. Twelve Data API (optional TWELVEDATA_API_KEY, 800 req/day free): intraday + global daily/weekly history
 */

export interface BackupChartResult {
  timestamps: number[];
  prices: number[];
  source: 'cnbc-backup' | 'nasdaq-backup' | 'twelvedata-backup';
}

export interface BackupQuoteResult {
  price: number;
  open: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  source: 'cnbc-backup' | 'nasdaq-backup';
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
};

/**
 * Converts a Yahoo Finance / platform ticker to a CNBC Harmony symbol.
 * Supports US stocks (NVDA, BRK.B), European stocks (SAP.DE -> SAP-DE, MC.PA -> MC-FR, AZN.L -> AZN-GB), and major indices.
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
      NASDAQ: '',
      NYSE: '',
      AMEX: '',
      ETR: '-DE',
      XETRA: '-DE',
      XETR: '-DE',
      FRA: '-DE',
      EPA: '-FR',
      PAR: '-FR',
      LON: '-GB',
      LSE: '-GB',
      AMS: '-NL',
      SWX: '-CH',
      SIX: '-CH',
      BIT: '-IT',
      MIL: '-IT',
      BME: '-ES',
      STO: '-SE',
      HKG: '-HK',
      TYO: '-JP',
      TSE: '-JP',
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
    [/\.HK$/, '-HK'],
    [/\.T$/, '-JP'],
    [/\.TO$/, '-CA'],
    [/\.AX$/, '-AU'],
  ];
  for (const [re, cnbcSuf] of suffixMap) {
    if (re.test(clean)) {
      return `${clean.replace(re, '')}${cnbcSuf}`;
    }
  }

  // Unsupported non-US suffix (e.g. .SO)
  if (/\.[A-Z]{1,4}$/.test(clean)) return null;

  // Plain US stock (e.g. BRK-B -> BRK.B)
  return clean.replace(/-/g, '.');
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
 * Fetches verified historical/intraday prices from CNBC Harmony Chart API (free, no key).
 * Note: CNBC 1Y.json returns ~2Y of daily bars; 5Y.json returns ~10Y of weekly bars!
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
      // CNBC UK quotes are in GBX pence for LSE stocks > 500p
      const price = isUk && rawClose > 500 ? rawClose / 100 : rawClose;
      allPts.push({ ts: Math.round(ms / 1000), price: parseFloat(price.toFixed(2)) });
    }
    if (allPts.length < 2) return null;

    allPts.sort((a, b) => a.ts - b.ts);
    const lastTs = allPts[allPts.length - 1].ts;
    const cutoff = getRangeCutoffSec(r, lastTs);
    let filtered = cutoff > 0 ? allPts.filter(p => p.ts >= cutoff) : allPts;
    if (filtered.length < 2) filtered = allPts;

    // Downsample high-frequency 1D/5D ticks slightly so payload stays snappy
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
 * Fetches verified official US daily historical closes from NASDAQ API (free, no key).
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

    // NASDAQ returns newest -> oldest with MM/DD/YYYY and "$141.85"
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

    // For multi-year windows, sample weekly (~every 5 trading days) so response matches Yahoo weekly density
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
 * Fetches historical OHLCV closes from Twelve Data when TWELVEDATA_API_KEY is configured.
 * Supports intraday (1D / 5D) as well as daily / weekly ranges.
 */
export async function fetchTwelveDataHistory(
  yahooTicker: string,
  range: string
): Promise<BackupChartResult | null> {
  const apiKey = (process.env.TWELVEDATA_API_KEY || '').trim();
  if (!apiKey || !allowTwelveDataCall()) return null;

  const clean = (yahooTicker || '').trim().toUpperCase();
  if (!clean || clean.startsWith('^') || clean.includes('=')) return null;

  const tdSym = clean.replace(/\.DE$/, ':XETR').replace(/\.L$/, ':LSE').replace(/\.PA$/, ':EPA').replace(/-/g, '.');
  const r = (range || '1y').toLowerCase();

  let interval = '1day';
  let outputsize = 260;
  switch (r) {
    case '1d':
      interval = '5min';
      outputsize = 78;
      break;
    case '5d':
    case '7d':
    case '1w':
      interval = '15min';
      outputsize = 130;
      break;
    case '1m':
    case '1mo':
      interval = '1day';
      outputsize = 24;
      break;
    case '3m':
    case '3mo':
      interval = '1day';
      outputsize = 66;
      break;
    case '6m':
    case '6mo':
      interval = '1day';
      outputsize = 130;
      break;
    case 'ytd':
    case '1y':
      interval = '1day';
      outputsize = 260;
      break;
    case '2y':
      interval = '1day';
      outputsize = 520;
      break;
    case '3y':
      interval = '1week';
      outputsize = 160;
      break;
    case '5y':
      interval = '1week';
      outputsize = 265;
      break;
    case '10y':
      interval = '1week';
      outputsize = 525;
      break;
    case 'all':
    case 'max':
      interval = '1week';
      outputsize = 800;
      break;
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
 * Unified multi-provider backup chart cascade:
 *   CNBC Harmony (US + EU + Indices, 1D..Max) -> NASDAQ Official (US) -> Twelve Data (optional key)
 */
export async function fetchBackupChartHistory(
  yahooTicker: string,
  range: string
): Promise<BackupChartResult | null> {
  const cnbc = await fetchCnbcHistory(yahooTicker, range).catch(() => null);
  if (cnbc && cnbc.timestamps.length >= 2) return cnbc;

  const nasdaq = await fetchNasdaqHistory(yahooTicker, range).catch(() => null);
  if (nasdaq && nasdaq.timestamps.length >= 2) return nasdaq;

  const td = await fetchTwelveDataHistory(yahooTicker, range).catch(() => null);
  if (td && td.timestamps.length >= 2) return td;

  return null;
}

/**
 * Emergency latest quote backup (CNBC 1D latest bar -> NASDAQ latest close) if Yahoo, TradingView & Finnhub all fail.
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
  return null;
}
