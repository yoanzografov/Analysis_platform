import type { VercelRequest, VercelResponse } from '@vercel/node';
import { fetchSecStatements } from './secEdgarParser.js';

const TV_HEADERS = {
  'Content-Type': 'application/json',
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept: 'application/json',
};

const SEC_HEADERS = {
  'User-Agent': 'RayVesCapital/1.0 (info@rayves.com)',
  Accept: 'application/json',
};

interface CacheEntry {
  data: any;
  ts: number;
}
const hubCache = new Map<string, CacheEntry>();

function getCached(key: string, ttlMs: number): any | null {
  const hit = hubCache.get(key);
  if (hit && Date.now() - hit.ts < ttlMs) return hit.data;
  return null;
}

function setCached(key: string, data: any) {
  if (hubCache.size > 200) {
    const firstKey = hubCache.keys().next().value;
    if (firstKey) hubCache.delete(firstKey);
  }
  hubCache.set(key, { data, ts: Date.now() });
}

export interface HubStockRow {
  symbol: string;       // Clean platform symbol (e.g. AAPL, ETR:SAP, EPA:MC, BP.L, 7203.T)
  rawTicker: string;    // Exchange ticker (e.g. SAP, MC, BP)
  tvSymbol: string;     // TradingView full symbol (e.g. NASDAQ:AAPL)
  name: string;
  exchange: string;
  country: string;
  currency: string;
  sector: string;
  industry: string;
  price: number | null;
  changePct: number | null;
  volume: number | null;
  marketCap: number | null;
  pe: number | null;
  ps: number | null;
  pb: number | null;
  pfcf: number | null;
  ev: number | null;
  revenue: number | null;
  netIncome: number | null;
  fcf: number | null;
  eps: number | null;
  operMargin: number | null;
  netMargin: number | null;
  roe: number | null;
  debtToEquity: number | null;
  revGrowth: number | null;
  divYield: number | null;
  dividend: number | null;
  payoutRatio: number | null;
  perf1W: number | null;
  perf1M: number | null;
  perf6M: number | null;
  perfYtd: number | null;
  perf1Y: number | null;
  perf5Y: number | null;
  low52: number | null;
  high52: number | null;
  recommend: number | null;
  priceTarget: number | null;
  ptUpsidePct: number | null;
  employees: number | null;
  nextEarningsDate: number | null;
  lastEarningsDate: number | null;
  epsForecast: number | null;
  revForecast: number | null;
}

const TV_BASE_COLUMNS = [
  'name',                             // 0
  'description',                      // 1
  'exchange',                         // 2
  'currency',                         // 3
  'close',                            // 4
  'change',                           // 5
  'volume',                           // 6
  'market_cap_basic',                 // 7
  'sector',                           // 8
  'industry',                         // 9
  'country',                          // 10
  'price_earnings_ttm',               // 11
  'price_sales_current',              // 12
  'price_book_fq',                    // 13
  'price_free_cash_flow_ttm',         // 14
  'enterprise_value_current',         // 15
  'total_revenue_ttm',                // 16
  'net_income_ttm',                   // 17
  'free_cash_flow_ttm',               // 18
  'earnings_per_share_diluted_ttm',   // 19
  'operating_margin_ttm',             // 20
  'net_margin_ttm',                   // 21
  'return_on_equity_fq',              // 22
  'debt_to_equity_fq',                // 23
  'total_revenue_yoy_growth_ttm',     // 24
  'dividends_yield_current',          // 25
  'dps_common_stock_prim_issue_fy',   // 26
  'dividend_payout_ratio_ttm',        // 27
  'Perf.W',                           // 28
  'Perf.1M',                          // 29
  'Perf.6M',                          // 30
  'Perf.YTD',                         // 31
  'Perf.Y',                           // 32
  'Perf.5Y',                          // 33
  'price_52_week_low',                // 34
  'price_52_week_high',               // 35
  'Recommend.All',                    // 36
  'price_target_average',             // 37
  'price_target_1y_delta',            // 38
  'number_of_employees',              // 39
  'earnings_release_next_date',       // 40
  'earnings_release_date',            // 41
  'earnings_per_share_forecast_next_fq', // 42
  'revenue_forecast_next_fq',         // 43
];

export const TV_MARKET_META: Record<string, { label: string; labelBg: string; country: string; currency: string; exchanges: string[] }> = {
  america: { label: 'United States', labelBg: 'САЩ (US)', country: 'United States', currency: 'USD', exchanges: ['NASDAQ', 'NYSE', 'AMEX'] },
  germany: { label: 'Germany', labelBg: 'Германия (DE)', country: 'Germany', currency: 'EUR', exchanges: ['XETR'] },
  france: { label: 'France', labelBg: 'Франция (FR)', country: 'France', currency: 'EUR', exchanges: ['EURONEXT'] },
  uk: { label: 'United Kingdom', labelBg: 'Великобритания (UK)', country: 'United Kingdom', currency: 'GBP', exchanges: ['LSE'] },
  switzerland: { label: 'Switzerland', labelBg: 'Швейцария (CH)', country: 'Switzerland', currency: 'CHF', exchanges: ['SIX'] },
  sweden: { label: 'Sweden', labelBg: 'Швеция (SE)', country: 'Sweden', currency: 'SEK', exchanges: ['OMXSTO'] },
  netherlands: { label: 'Netherlands', labelBg: 'Нидерландия (NL)', country: 'Netherlands', currency: 'EUR', exchanges: ['EURONEXT'] },
  japan: { label: 'Japan', labelBg: 'Япония (JP)', country: 'Japan', currency: 'JPY', exchanges: ['TSE'] },
  canada: { label: 'Canada', labelBg: 'Канада (CA)', country: 'Canada', currency: 'CAD', exchanges: ['TSX'] },
  italy: { label: 'Italy', labelBg: 'Италия (IT)', country: 'Italy', currency: 'EUR', exchanges: ['MIL'] },
  spain: { label: 'Spain', labelBg: 'Испания (ES)', country: 'Spain', currency: 'EUR', exchanges: ['BME'] },
  australia: { label: 'Australia', labelBg: 'Австралия (AU)', country: 'Australia', currency: 'AUD', exchanges: ['ASX'] },
  hongkong: { label: 'Hong Kong', labelBg: 'Хонконг (HK)', country: 'Hong Kong', currency: 'HKD', exchanges: ['HKEX'] },
  global: { label: 'Global (All)', labelBg: 'Глобален (Всички)', country: 'Global', currency: 'USD', exchanges: [] },
};

function numOrNull(v: any): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function toPlatformSymbol(tvFullSym: string, rawTicker: string, exchange: string, market: string): string {
  const clean = (rawTicker || '').trim().toUpperCase();
  const ex = (exchange || tvFullSym.split(':')[0] || '').toUpperCase();
  if (ex === 'NASDAQ' || ex === 'NYSE' || ex === 'AMEX' || ex === 'NYSE ARCA' || ex === 'BATS') {
    return clean;
  }
  if (ex === 'XETR' || ex === 'FWB' || market === 'germany') return `ETR:${clean}`;
  if (ex === 'EURONEXT' && (market === 'netherlands' || tvFullSym.startsWith('EURONEXT:') && clean.endsWith('.AS'))) return `${clean}.AS`;
  if (ex === 'EURONEXT' && market === 'netherlands') return `${clean}.AS`;
  if (ex === 'EURONEXT' || market === 'france') return `EPA:${clean}`;
  if (ex === 'LSE' || market === 'uk') return `${clean.replace(/\.+$/, '')}.L`;
  if (ex === 'SIX' || market === 'switzerland') return `SWX:${clean}`;
  if (ex === 'OMXSTO' || market === 'sweden') return `STO:${clean}`;
  if (ex === 'TSE' || market === 'japan') return `${clean}.T`;
  if (ex === 'TSX' || market === 'canada') return `${clean}.TO`;
  if (ex === 'MIL' || market === 'italy') return `${clean}.MI`;
  if (ex === 'BME' || market === 'spain') return `${clean}.MC`;
  if (ex === 'ASX' || market === 'australia') return `${clean}.AX`;
  if (ex === 'HKEX' || market === 'hongkong') return `${clean.padStart(4, '0')}.HK`;
  return clean;
}

function parseTvRow(item: any, market: string): HubStockRow | null {
  const d = item?.d;
  if (!Array.isArray(d) || !d[0]) return null;
  const rawTicker = String(d[0]).trim();
  const tvSym = String(item.s || '');
  const exchange = String(d[2] || tvSym.split(':')[0] || '');
  const rawCurrency = String(d[3] || TV_MARKET_META[market]?.currency || 'USD');
  const isPence = rawCurrency === 'GBX' || rawCurrency === 'GBp';
  const pDiv = isPence ? 100 : 1;
  const currency = isPence ? 'GBP' : rawCurrency;

  const rawPrice = numOrNull(d[4]);
  const price = rawPrice !== null ? rawPrice / pDiv : null;
  const rawLow52 = numOrNull(d[34]);
  const rawHigh52 = numOrNull(d[35]);
  const rawPt = numOrNull(d[37]);
  const priceTarget = rawPt !== null ? rawPt / pDiv : null;
  let ptUpsidePct = numOrNull(d[38]);
  if (ptUpsidePct === null && priceTarget !== null && price !== null && price > 0) {
    ptUpsidePct = ((priceTarget - price) / price) * 100;
  }

  return {
    symbol: toPlatformSymbol(tvSym, rawTicker, exchange, market),
    rawTicker,
    tvSymbol: tvSym,
    name: String(d[1] || rawTicker),
    exchange,
    country: String(d[10] || TV_MARKET_META[market]?.country || ''),
    currency,
    sector: String(d[8] || 'Other'),
    industry: String(d[9] || 'Other'),
    price: price !== null ? Number(price.toFixed(2)) : null,
    changePct: numOrNull(d[5]) !== null ? Number(Number(d[5]).toFixed(2)) : null,
    volume: numOrNull(d[6]),
    marketCap: numOrNull(d[7]),
    pe: numOrNull(d[11]),
    ps: numOrNull(d[12]),
    pb: numOrNull(d[13]),
    pfcf: numOrNull(d[14]),
    ev: numOrNull(d[15]),
    revenue: numOrNull(d[16]),
    netIncome: numOrNull(d[17]),
    fcf: numOrNull(d[18]),
    eps: numOrNull(d[19]),
    operMargin: numOrNull(d[20]),
    netMargin: numOrNull(d[21]),
    roe: numOrNull(d[22]),
    debtToEquity: numOrNull(d[23]),
    revGrowth: numOrNull(d[24]),
    divYield: numOrNull(d[25]),
    dividend: numOrNull(d[26]),
    payoutRatio: numOrNull(d[27]),
    perf1W: numOrNull(d[28]),
    perf1M: numOrNull(d[29]),
    perf6M: numOrNull(d[30]),
    perfYtd: numOrNull(d[31]),
    perf1Y: numOrNull(d[32]),
    perf5Y: numOrNull(d[33]),
    low52: rawLow52 !== null ? Number((rawLow52 / pDiv).toFixed(2)) : null,
    high52: rawHigh52 !== null ? Number((rawHigh52 / pDiv).toFixed(2)) : null,
    recommend: numOrNull(d[36]),
    priceTarget: priceTarget !== null ? Number(priceTarget.toFixed(2)) : null,
    ptUpsidePct: ptUpsidePct !== null ? Number(ptUpsidePct.toFixed(2)) : null,
    employees: numOrNull(d[39]),
    nextEarningsDate: numOrNull(d[40]),
    lastEarningsDate: numOrNull(d[41]),
    epsForecast: numOrNull(d[42]),
    revForecast: numOrNull(d[43]),
  };
}

async function tvScan(
  market: string,
  payload: {
    filter?: any[];
    sort?: { sortBy: string; sortOrder: 'asc' | 'desc' };
    range?: [number, number];
    columns?: string[];
    symbols?: { tickers?: string[]; query?: { types: string[] } };
  },
  timeoutMs = 9000
): Promise<{ totalCount: number; data: any[] }> {
  const safeMarket = TV_MARKET_META[market] ? market : 'america';
  const body = {
    filter: payload.filter || [
      { left: 'type', operation: 'in_range', right: ['stock', 'dr'] },
      { left: 'subtype', operation: 'in_range', right: ['common', 'foreign-issuer', ''] },
    ],
    options: { lang: 'en' },
    markets: [safeMarket],
    symbols: payload.symbols || { query: { types: [] }, tickers: [] },
    columns: payload.columns || TV_BASE_COLUMNS,
    sort: payload.sort || { sortBy: 'market_cap_basic', sortOrder: 'desc' },
    range: payload.range || [0, 100],
  };

  const res = await fetch(`https://scanner.tradingview.com/${safeMarket}/scan`, {
    method: 'POST',
    headers: TV_HEADERS,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw new Error(`TradingView scanner HTTP ${res.status}`);
  }
  const json = await res.json();
  return {
    totalCount: typeof json.totalCount === 'number' ? json.totalCount : (json.data?.length || 0),
    data: Array.isArray(json.data) ? json.data : [],
  };
}

const SORT_FIELD_MAP: Record<string, string> = {
  marketCap: 'market_cap_basic',
  price: 'close',
  changePct: 'change',
  volume: 'volume',
  pe: 'price_earnings_ttm',
  ps: 'price_sales_current',
  pb: 'price_book_fq',
  pfcf: 'price_free_cash_flow_ttm',
  ev: 'enterprise_value_current',
  revenue: 'total_revenue_ttm',
  netIncome: 'net_income_ttm',
  fcf: 'free_cash_flow_ttm',
  eps: 'earnings_per_share_diluted_ttm',
  operMargin: 'operating_margin_ttm',
  netMargin: 'net_margin_ttm',
  roe: 'return_on_equity_fq',
  revGrowth: 'total_revenue_yoy_growth_ttm',
  divYield: 'dividends_yield_current',
  dividend: 'dps_common_stock_prim_issue_fy',
  payoutRatio: 'dividend_payout_ratio_ttm',
  perf1W: 'Perf.W',
  perf1M: 'Perf.1M',
  perf6M: 'Perf.6M',
  perfYtd: 'Perf.YTD',
  perf1Y: 'Perf.Y',
  perf5Y: 'Perf.5Y',
  recommend: 'Recommend.All',
  ptUpsidePct: 'price_target_1y_delta',
  employees: 'number_of_employees',
  name: 'name',
};

// Popular preset screens (100% real filter rules)
function buildPresetFilters(presetId: string): any[] {
  switch (presetId) {
    case 'mega_cap':
      return [{ left: 'market_cap_basic', operation: 'greater', right: 200e9 }];
    case 'undervalued':
      return [
        { left: 'market_cap_basic', operation: 'greater', right: 2e9 },
        { left: 'price_earnings_ttm', operation: 'in_range', right: [3, 15] },
        { left: 'net_margin_ttm', operation: 'greater', right: 5 },
      ];
    case 'high_quality':
      return [
        { left: 'market_cap_basic', operation: 'greater', right: 10e9 },
        { left: 'return_on_equity_fq', operation: 'greater', right: 20 },
        { left: 'net_margin_ttm', operation: 'greater', right: 15 },
      ];
    case 'dividend_champions':
      return [
        { left: 'market_cap_basic', operation: 'greater', right: 5e9 },
        { left: 'dividends_yield_current', operation: 'in_range', right: [2.5, 12] },
        { left: 'dividend_payout_ratio_ttm', operation: 'in_range', right: [5, 85] },
      ];
    case 'hyper_growth':
      return [
        { left: 'market_cap_basic', operation: 'greater', right: 2e9 },
        { left: 'total_revenue_yoy_growth_ttm', operation: 'greater', right: 20 },
      ];
    case 'strong_buy':
      return [
        { left: 'market_cap_basic', operation: 'greater', right: 5e9 },
        { left: 'Recommend.All', operation: 'greater', right: 0.45 },
        { left: 'price_target_1y_delta', operation: 'greater', right: 10 },
      ];
    case 'near_52w_high':
      return [
        { left: 'market_cap_basic', operation: 'greater', right: 5e9 },
        { left: 'Perf.Y', operation: 'greater', right: 25 },
      ];
    default:
      return [];
  }
}

// Curated real lists (indices, thematic, cap tiers)
const CURATED_LISTS: Record<string, {
  title: string;
  titleBg: string;
  category: string;
  description: string;
  market: string;
  tickers?: string[];
  tvFilters?: any[];
  sortBy?: string;
}> = {
  sp500_leaders: {
    title: 'S&P 500 Leaders',
    titleBg: 'Лидери в S&P 500',
    category: 'Индекси',
    description: 'Най-големите публични американски компании по пазарна капитализация.',
    market: 'america',
    tvFilters: [{ left: 'exchange', operation: 'in_range', right: ['NYSE', 'NASDAQ'] }, { left: 'market_cap_basic', operation: 'greater', right: 20e9 }],
    sortBy: 'market_cap_basic',
  },
  nasdaq100_leaders: {
    title: 'NASDAQ 100 Leaders',
    titleBg: 'NASDAQ 100 (Технологични гиганти)',
    category: 'Индекси',
    description: 'Водещите нефинансови компании, листнати на NASDAQ.',
    market: 'america',
    tvFilters: [{ left: 'exchange', operation: 'equal', right: 'NASDAQ' }, { left: 'market_cap_basic', operation: 'greater', right: 15e9 }],
    sortBy: 'market_cap_basic',
  },
  magnificent_seven: {
    title: 'Magnificent Seven',
    titleBg: 'Великолепната седморка (Mag 7)',
    category: 'Тематични',
    description: 'Седемте технологични мега-компании, движещи пазара.',
    market: 'america',
    tickers: ['NASDAQ:AAPL', 'NASDAQ:MSFT', 'NASDAQ:NVDA', 'NASDAQ:AMZN', 'NASDAQ:GOOGL', 'NASDAQ:META', 'NASDAQ:TSLA'],
  },
  ai_leaders: {
    title: 'AI & Cloud Leaders',
    titleBg: 'Изкуствен интелект (AI & Cloud)',
    category: 'Тематични',
    description: 'Водещи компании в AI чипове, облачна инфраструктура и софтуер.',
    market: 'america',
    tickers: ['NASDAQ:NVDA', 'NASDAQ:MSFT', 'NASDAQ:GOOGL', 'NASDAQ:AMZN', 'NASDAQ:META', 'NASDAQ:AVGO', 'NASDAQ:AMD', 'NYSE:ORCL', 'NASDAQ:PLTR', 'NYSE:TSM', 'NASDAQ:ASML', 'NYSE:SNOW', 'NASDAQ:CRWD', 'NASDAQ:PANW', 'NYSE:ANET', 'NASDAQ:ARM', 'NASDAQ:MU', 'NYSE:IBM', 'NYSE:NOW', 'NASDAQ:SNPS'],
  },
  semiconductors: {
    title: 'Semiconductor Leaders',
    titleBg: 'Полупроводници (Semiconductors)',
    category: 'Тематични',
    description: 'Производители и дизайнери на чипове и литографско оборудване.',
    market: 'america',
    tvFilters: [{ left: 'industry', operation: 'equal', right: 'Semiconductors' }, { left: 'market_cap_basic', operation: 'greater', right: 1e9 }],
    sortBy: 'market_cap_basic',
  },
  dividend_aristocrats: {
    title: 'Dividend Aristocrats & Kings',
    titleBg: 'Дивидентни аристократи и крале',
    category: 'Дивиденти',
    description: 'Утвърдени дивидентни лидери с десетилетия непрекъснат ръст на дивидента.',
    market: 'america',
    tickers: ['NYSE:JNJ', 'NYSE:PG', 'NYSE:KO', 'NASDAQ:PEP', 'NYSE:ABBV', 'NYSE:CVX', 'NYSE:XOM', 'NYSE:WMT', 'NYSE:LOW', 'NYSE:MCD', 'NYSE:CAT', 'NYSE:O', 'NYSE:CL', 'NYSE:TGT', 'NYSE:ITW', 'NYSE:EMR', 'NYSE:GPC', 'NYSE:ED', 'NYSE:SYY', 'NYSE:ADP'],
  },
  monthly_dividends: {
    title: 'Monthly Dividend Stocks',
    titleBg: 'Акции с месечен дивидент',
    category: 'Дивиденти',
    description: 'REITs и BDC компании, изплащащи дивидент всеки месец.',
    market: 'america',
    tickers: ['NYSE:O', 'NYSE:MAIN', 'NYSE:STAG', 'NYSE:ADC', 'NYSE:EPR', 'NYSE:LTC', 'NYSE:SLG', 'NASDAQ:GLAD', 'NASDAQ:GAIN', 'NASDAQ:GOOD', 'NASDAQ:PSEC', 'NYSE:AGNC'],
  },
  reits_top: {
    title: 'Top REITs',
    titleBg: 'Най-големите REITs (Недвижими имоти)',
    category: 'Дивиденти',
    description: 'Водещи тръстове за недвижими имоти по пазарна капитализация.',
    market: 'america',
    tickers: ['NYSE:PLD', 'NYSE:AMT', 'NASDAQ:EQIX', 'NYSE:WELL', 'NYSE:SPG', 'NYSE:DLR', 'NYSE:O', 'NYSE:PSA', 'NYSE:CCI', 'NYSE:VICI', 'NYSE:EXR', 'NYSE:AVB', 'NYSE:EQR', 'NYSE:IRM', 'NYSE:SBAC'],
  },
  europe_leaders: {
    title: 'European Blue Chips (DAX / CAC)',
    titleBg: 'Европейски лидери (Германия)',
    category: 'Международни',
    description: 'Най-големите германски публични компании на XETRA.',
    market: 'germany',
    tvFilters: [{ left: 'exchange', operation: 'equal', right: 'XETR' }, { left: 'market_cap_basic', operation: 'greater', right: 5e9 }],
    sortBy: 'market_cap_basic',
  },
  france_leaders: {
    title: 'French Blue Chips (CAC 40)',
    titleBg: 'Френски лидери (Euronext Paris)',
    category: 'Международни',
    description: 'Най-големите френски компании на Euronext Paris.',
    market: 'france',
    tvFilters: [{ left: 'exchange', operation: 'equal', right: 'EURONEXT' }, { left: 'market_cap_basic', operation: 'greater', right: 5e9 }],
    sortBy: 'market_cap_basic',
  },
  most_profitable: {
    title: 'Most Profitable Companies',
    titleBg: 'Най-печеливши компании (Net Income)',
    category: 'Класации',
    description: 'Компаниите с най-голяма нетна печалба (TTM) на американските борси.',
    market: 'america',
    tvFilters: [{ left: 'exchange', operation: 'in_range', right: ['NYSE', 'NASDAQ'] }, { left: 'net_income_ttm', operation: 'greater', right: 5e9 }],
    sortBy: 'net_income_ttm',
  },
  highest_revenue: {
    title: 'Highest Revenue Companies',
    titleBg: 'Най-големи приходи (Revenue TTM)',
    category: 'Класации',
    description: 'Компаниите с най-високи годишни приходи (TTM).',
    market: 'america',
    tvFilters: [{ left: 'exchange', operation: 'in_range', right: ['NYSE', 'NASDAQ'] }, { left: 'total_revenue_ttm', operation: 'greater', right: 30e9 }],
    sortBy: 'total_revenue_ttm',
  },
  mega_cap_tier: {
    title: 'Mega-Cap Stocks ($200B+)',
    titleBg: 'Mega-Cap компании ($200B+)',
    category: 'По капитализация',
    description: 'Всички компании с пазарна капитализация над $200 млрд.',
    market: 'america',
    tvFilters: [{ left: 'exchange', operation: 'in_range', right: ['NYSE', 'NASDAQ'] }, { left: 'market_cap_basic', operation: 'greater', right: 200e9 }],
    sortBy: 'market_cap_basic',
  },
  high_roe_compounders: {
    title: 'High ROE Compounders',
    titleBg: 'Качествени компаундъри (ROE > 25%)',
    category: 'Класации',
    description: 'Компании с изключителна възвръщаемост на капитала (ROE > 25%) и стабилен марж.',
    market: 'america',
    tvFilters: [
      { left: 'exchange', operation: 'in_range', right: ['NYSE', 'NASDAQ'] },
      { left: 'market_cap_basic', operation: 'greater', right: 10e9 },
      { left: 'return_on_equity_fq', operation: 'greater', right: 25 },
      { left: 'net_margin_ttm', operation: 'greater', right: 15 },
    ],
    sortBy: 'market_cap_basic',
  },
};

const EXCHANGE_DIRECTORY = [
  { code: 'NASDAQ', name: 'NASDAQ Stock Market', country: 'United States', currency: 'USD', market: 'america', tvExchange: 'NASDAQ' },
  { code: 'NYSE', name: 'New York Stock Exchange', country: 'United States', currency: 'USD', market: 'america', tvExchange: 'NYSE' },
  { code: 'AMEX', name: 'NYSE American (AMEX)', country: 'United States', currency: 'USD', market: 'america', tvExchange: 'AMEX' },
  { code: 'XETR', name: 'Deutsche Börse XETRA', country: 'Germany', currency: 'EUR', market: 'germany', tvExchange: 'XETR' },
  { code: 'EPA', name: 'Euronext Paris', country: 'France', currency: 'EUR', market: 'france', tvExchange: 'EURONEXT' },
  { code: 'LSE', name: 'London Stock Exchange', country: 'United Kingdom', currency: 'GBP', market: 'uk', tvExchange: 'LSE' },
  { code: 'SIX', name: 'SIX Swiss Exchange', country: 'Switzerland', currency: 'CHF', market: 'switzerland', tvExchange: 'SIX' },
  { code: 'AMS', name: 'Euronext Amsterdam', country: 'Netherlands', currency: 'EUR', market: 'netherlands', tvExchange: 'EURONEXT' },
  { code: 'STO', name: 'Nasdaq Stockholm', country: 'Sweden', currency: 'SEK', market: 'sweden', tvExchange: 'OMXSTO' },
  { code: 'TSE', name: 'Tokyo Stock Exchange', country: 'Japan', currency: 'JPY', market: 'japan', tvExchange: 'TSE' },
  { code: 'TSX', name: 'Toronto Stock Exchange', country: 'Canada', currency: 'CAD', market: 'canada', tvExchange: 'TSX' },
  { code: 'MIL', name: 'Borsa Italiana (Milan)', country: 'Italy', currency: 'EUR', market: 'italy', tvExchange: 'MIL' },
  { code: 'BME', name: 'Bolsa de Madrid (BME)', country: 'Spain', currency: 'EUR', market: 'spain', tvExchange: 'BME' },
  { code: 'ASX', name: 'Australian Securities Exchange', country: 'Australia', currency: 'AUD', market: 'australia', tvExchange: 'ASX' },
  { code: 'HKEX', name: 'Hong Kong Stock Exchange', country: 'Hong Kong', currency: 'HKD', market: 'hongkong', tvExchange: 'HKEX' },
];

async function handleScreener(req: VercelRequest, res: VercelResponse) {
  const body = req.method === 'POST' ? (req.body || {}) : req.query;
  const market = String(body.market || 'america').toLowerCase();
  const page = Math.max(1, Number(body.page) || 1);
  const pageSize = Math.min(200, Math.max(10, Number(body.pageSize) || 50));
  const sortByKey = String(body.sortBy || 'marketCap');
  const sortOrder: 'asc' | 'desc' = body.sortOrder === 'asc' ? 'asc' : 'desc';
  const search = String(body.search || '').trim();
  const preset = String(body.preset || '').trim();
  const exchange = String(body.exchange || '').trim();
  const sector = String(body.sector || '').trim();
  const industry = String(body.industry || '').trim();
  const filters: Array<{ field: string; op: string; value: any }> = Array.isArray(body.filters) ? body.filters : [];

  const cacheKey = `screener:${JSON.stringify({ market, page, pageSize, sortByKey, sortOrder, search, preset, exchange, sector, industry, filters })}`;
  const cached = getCached(cacheKey, 2 * 60 * 1000);
  if (cached) return res.json(cached);

  const tvFilters: any[] = [
    { left: 'type', operation: 'in_range', right: ['stock', 'dr'] },
    { left: 'is_primary', operation: 'equal', right: true },
    { left: 'market_cap_basic', operation: 'greater', right: 0 },
  ];

  // Filter to primary national exchange(s) by default to exclude OTC / foreign cross-listings
  if (!exchange && TV_MARKET_META[market]?.exchanges?.length) {
    const exList = TV_MARKET_META[market].exchanges;
    if (exList.length === 1) {
      tvFilters.push({ left: 'exchange', operation: 'equal', right: exList[0] });
    } else {
      tvFilters.push({ left: 'exchange', operation: 'in_range', right: exList });
    }
  }
  if (exchange) {
    tvFilters.push({ left: 'exchange', operation: 'equal', right: exchange });
  }
  if (sector) {
    tvFilters.push({ left: 'sector', operation: 'equal', right: sector });
  }
  if (industry) {
    tvFilters.push({ left: 'industry', operation: 'equal', right: industry });
  }
  if (search) {
    tvFilters.push({ left: 'name,description', operation: 'match', right: search });
  }
  if (preset) {
    tvFilters.push(...buildPresetFilters(preset));
  }

  for (const f of filters) {
    const tvCol = SORT_FIELD_MAP[f.field] || f.field;
    if (!tvCol) continue;
    if (f.op === 'gt' && typeof f.value === 'number') {
      tvFilters.push({ left: tvCol, operation: 'greater', right: f.value });
    } else if (f.op === 'lt' && typeof f.value === 'number') {
      tvFilters.push({ left: tvCol, operation: 'less', right: f.value });
    } else if (f.op === 'between' && Array.isArray(f.value) && f.value.length === 2) {
      tvFilters.push({ left: tvCol, operation: 'in_range', right: f.value });
    } else if (f.op === 'eq' && f.value !== undefined && f.value !== '') {
      tvFilters.push({ left: tvCol, operation: 'equal', right: f.value });
    }
  }

  const tvSortCol = SORT_FIELD_MAP[sortByKey] || 'market_cap_basic';
  const startIdx = (page - 1) * pageSize;
  const { totalCount, data } = await tvScan(market, {
    filter: tvFilters,
    sort: { sortBy: tvSortCol, sortOrder },
    range: [startIdx, startIdx + pageSize],
  });

  const rows = data.map(item => parseTvRow(item, market)).filter((r): r is HubStockRow => r !== null);
  const payload = {
    market,
    page,
    pageSize,
    totalCount,
    rows,
    fetchedAt: new Date().toISOString(),
  };
  setCached(cacheKey, payload);
  return res.json(payload);
}

const ASSET_ALIAS_MAP: Record<string, string> = {
  GOLD: 'GC=F',
  XAU: 'GC=F',
  SILVER: 'SI=F',
  XAG: 'SI=F',
  OIL: 'CL=F',
  WTI: 'CL=F',
  CRUDE: 'CL=F',
  BRENT: 'BZ=F',
  NATGAS: 'NG=F',
  COPPER: 'HG=F',
  PLATINUM: 'PL=F',
  PALLADIUM: 'PA=F',
  WHEAT: 'ZW=F',
  CORN: 'ZC=F',
  COFFEE: 'KC=F',
  BTC: 'BTC-USD',
  BITCOIN: 'BTC-USD',
  ETH: 'ETH-USD',
  ETHEREUM: 'ETH-USD',
  SOL: 'SOL-USD',
  SOLANA: 'SOL-USD',
  XRP: 'XRP-USD',
  BNB: 'BNB-USD',
  ADA: 'ADA-USD',
  DOGE: 'DOGE-USD',
  AVAX: 'AVAX-USD',
  LINK: 'LINK-USD',
  US10Y: '^TNX',
  US30Y: '^TYX',
  US5Y: '^FVX',
  US3M: '^IRX',
  SP500: '^GSPC',
  NASDAQ100: '^NDX',
  DAX: '^GDAXI',
};

const BOND_SYMBOLS = new Set([
  'TLT', 'IEF', 'SHY', 'IEI', 'BND', 'AGG', 'HYG', 'LQD', 'TIP', 'VGLT', 'VGIT', 'VGSH',
  'SGOV', 'BIL', 'MBB', 'EMB', 'JNK', 'BNDX', 'VCIT', 'VCSH', 'MUB', 'GOVT', 'EDV', 'ZROZ',
  'EUNA.DE', 'AGGH.L', 'IBTM.L', 'XG7S.DE', 'VGEA.DE', 'DTLA.L', 'IEAC.L', 'SXRL.DE',
  '^TNX', '^TYX', '^FVX', '^IRX',
]);

const COMMODITY_SYMBOLS = new Set([
  'GLD', 'IAU', 'SLV', 'USO', 'UNG', 'DBC', 'PDBC', 'GSG', 'CPER', 'PPLT', 'SGLN.L', '4GLD.DE', 'EGLN.L', 'PHAU.L',
]);

const CURATED_MULTI_ASSETS: Array<{
  symbol: string;
  name: string;
  assetClass: 'Stock' | 'ETF' | 'Commodity' | 'Crypto' | 'Bond' | 'Index';
  keywords: string;
}> = [
  // Commodities
  { symbol: 'GC=F', name: 'Злато (Gold Futures)', assetClass: 'Commodity', keywords: 'gold злато xau metal суровини' },
  { symbol: 'SI=F', name: 'Сребро (Silver Futures)', assetClass: 'Commodity', keywords: 'silver сребро xag metal суровини' },
  { symbol: 'CL=F', name: 'Петрол WTI (Crude Oil)', assetClass: 'Commodity', keywords: 'oil петрол wti crude energy суровини' },
  { symbol: 'BZ=F', name: 'Петрол Brent (Brent Crude)', assetClass: 'Commodity', keywords: 'brent oil петрол energy суровини' },
  { symbol: 'HG=F', name: 'Мед (Copper Futures)', assetClass: 'Commodity', keywords: 'copper мед metal суровини' },
  { symbol: 'NG=F', name: 'Природен газ (Natural Gas)', assetClass: 'Commodity', keywords: 'natural gas природен газ energy суровини' },
  { symbol: 'PL=F', name: 'Платина (Platinum Futures)', assetClass: 'Commodity', keywords: 'platinum платина metal суровини' },
  // Crypto
  { symbol: 'BTC-USD', name: 'Bitcoin (BTC)', assetClass: 'Crypto', keywords: 'bitcoin btc биткойн crypto крипто' },
  { symbol: 'ETH-USD', name: 'Ethereum (ETH)', assetClass: 'Crypto', keywords: 'ethereum eth етериум crypto крипто' },
  { symbol: 'SOL-USD', name: 'Solana (SOL)', assetClass: 'Crypto', keywords: 'solana sol солана crypto крипто' },
  { symbol: 'BNB-USD', name: 'BNB (Binance Coin)', assetClass: 'Crypto', keywords: 'bnb binance crypto крипто' },
  { symbol: 'XRP-USD', name: 'XRP (Ripple)', assetClass: 'Crypto', keywords: 'xrp ripple crypto крипто' },
  { symbol: 'ADA-USD', name: 'Cardano (ADA)', assetClass: 'Crypto', keywords: 'cardano ada crypto крипто' },
  { symbol: 'DOGE-USD', name: 'Dogecoin (DOGE)', assetClass: 'Crypto', keywords: 'doge dogecoin crypto крипто' },
  // Bonds
  { symbol: 'TLT', name: 'iShares 20+ Year Treasury Bond ETF', assetClass: 'Bond', keywords: 'tlt bond облигации treasury us20y дцк' },
  { symbol: 'IEF', name: 'iShares 7-10 Year Treasury Bond ETF', assetClass: 'Bond', keywords: 'ief bond облигации treasury us10y дцк' },
  { symbol: 'SHY', name: 'iShares 1-3 Year Treasury Bond ETF', assetClass: 'Bond', keywords: 'shy bond облигации short treasury дцк' },
  { symbol: 'BND', name: 'Vanguard Total Bond Market ETF', assetClass: 'Bond', keywords: 'bnd vanguard bond облигации total' },
  { symbol: 'AGG', name: 'iShares Core U.S. Aggregate Bond ETF', assetClass: 'Bond', keywords: 'agg bond облигации aggregate' },
  { symbol: 'HYG', name: 'iShares High Yield Corporate Bond ETF', assetClass: 'Bond', keywords: 'hyg high yield corporate bond облигации' },
  { symbol: 'LQD', name: 'iShares Investment Grade Corp Bond ETF', assetClass: 'Bond', keywords: 'lqd corporate investment grade bond облигации' },
  { symbol: 'TIP', name: 'iShares TIPS Inflation-Protected Bond ETF', assetClass: 'Bond', keywords: 'tip tips inflation bond облигации инфлация' },
  { symbol: 'SGOV', name: 'iShares 0-3 Month Treasury Bill ETF', assetClass: 'Bond', keywords: 'sgov tbill cash bond облигации' },
  { symbol: 'EUNA.DE', name: 'iShares Global Aggregate Bond EUR Hedged UCITS', assetClass: 'Bond', keywords: 'euna eur ucits bond облигации европа' },
  { symbol: '^TNX', name: 'US 10-Year Treasury Yield (%)', assetClass: 'Bond', keywords: 'tnx us10y yield 10y облигации доходност' },
  // Popular ETFs
  { symbol: 'SPY', name: 'SPDR S&P 500 ETF Trust', assetClass: 'ETF', keywords: 'spy s&p 500 sp500 etf' },
  { symbol: 'QQQ', name: 'Invesco QQQ Trust (Nasdaq 100)', assetClass: 'ETF', keywords: 'qqq nasdaq 100 etf' },
  { symbol: 'VOO', name: 'Vanguard S&P 500 ETF', assetClass: 'ETF', keywords: 'voo vanguard s&p 500 etf' },
  { symbol: 'VTI', name: 'Vanguard Total Stock Market ETF', assetClass: 'ETF', keywords: 'vti vanguard total market etf' },
  { symbol: 'SCHD', name: 'Schwab US Dividend Equity ETF', assetClass: 'ETF', keywords: 'schd dividend etf' },
  { symbol: 'SXR8.DE', name: 'iShares Core S&P 500 UCITS ETF (EUR)', assetClass: 'ETF', keywords: 'sxr8 s&p 500 ucits eur etf' },
  { symbol: 'VWCE.DE', name: 'Vanguard FTSE All-World UCITS ETF (EUR)', assetClass: 'ETF', keywords: 'vwce all world vanguard ucits eur etf' },
  { symbol: 'IWDA.AS', name: 'iShares Core MSCI World UCITS ETF', assetClass: 'ETF', keywords: 'iwda msci world ucits etf' },
  { symbol: 'GLD', name: 'SPDR Gold Shares ETF', assetClass: 'Commodity', keywords: 'gld gold злато etf' },
  { symbol: 'SLV', name: 'iShares Silver Trust ETF', assetClass: 'Commodity', keywords: 'slv silver сребро etf' },
];

function detectAssetClass(sym: string, quote: any): 'Stock' | 'ETF' | 'Commodity' | 'Crypto' | 'Bond' | 'Index' {
  const up = sym.toUpperCase();
  if (BOND_SYMBOLS.has(up)) return 'Bond';
  if (up.endsWith('=F') || COMMODITY_SYMBOLS.has(up)) return 'Commodity';
  const qt = String(quote?.quoteType || '').toUpperCase();
  if (qt === 'CRYPTOCURRENCY' || /-(USD|EUR|GBP)$/.test(up)) return 'Crypto';
  if (qt === 'FUTURE') return 'Commodity';
  if (qt === 'ETF' || qt === 'MUTUALFUND') {
    const nm = String(quote?.longName || quote?.shortName || '').toLowerCase();
    if (/\b(bond|treasury|t-bill|tips|aggregate|corporate bond|high yield|fixed income|gilts|bund)\b/.test(nm)) {
      return 'Bond';
    }
    if (/\b(gold|silver|oil|crude|commodity|commodities|copper|platinum|natural gas)\b/.test(nm)) {
      return 'Commodity';
    }
    return 'ETF';
  }
  if (qt === 'INDEX' || up.startsWith('^')) return 'Index';
  return 'Stock';
}

function computeReturnOverDays(points: Array<{ date: string; close: number }>, daysBack: number): number | null {
  if (points.length < 2) return null;
  const last = points[points.length - 1];
  const lastMs = Date.parse(last.date);
  const targetMs = lastMs - daysBack * 86400_000;
  // Find earliest point on or after targetMs, or closest before targetMs
  let ref = points[0];
  if (Date.parse(ref.date) > targetMs + 25 * 86400_000) return null; // series doesn't go back far enough
  for (let i = points.length - 1; i >= 0; i--) {
    if (Date.parse(points[i].date) <= targetMs) {
      ref = points[i];
      break;
    }
  }
  if (!ref || ref.close <= 0) return null;
  return Number((((last.close - ref.close) / ref.close) * 100).toFixed(2));
}

function computeYtdReturn(points: Array<{ date: string; close: number }>): number | null {
  if (points.length < 2) return null;
  const last = points[points.length - 1];
  const yr = last.date.slice(0, 4);
  const yearStartIso = `${yr}-01-01`;
  let ref: { date: string; close: number } | null = null;
  for (let i = 0; i < points.length; i++) {
    if (points[i].date <= yearStartIso) ref = points[i];
    else {
      if (!ref) ref = points[i];
      break;
    }
  }
  if (!ref || ref.close <= 0) return null;
  return Number((((last.close - ref.close) / ref.close) * 100).toFixed(2));
}

function computeRiskStats(points: Array<{ date: string; close: number }>, interval: '1d' | '1wk' | '1mo') {
  if (points.length < 3) {
    return { cagrPct: null, volatilityPct: null, maxDrawdownPct: null, sharpeRatio: null };
  }
  const first = points[0];
  const last = points[points.length - 1];
  const years = Math.max(0.01, (Date.parse(last.date) - Date.parse(first.date)) / (365.25 * 86400_000));
  const cagrPct =
    years >= 0.24 && first.close > 0 && last.close > 0
      ? Number(((Math.pow(last.close / first.close, 1 / years) - 1) * 100).toFixed(2))
      : null;

  let peak = points[0].close;
  let maxDd = 0;
  const returns: number[] = [];
  for (let i = 0; i < points.length; i++) {
    const c = points[i].close;
    if (c > peak) peak = c;
    if (peak > 0) {
      const dd = ((c - peak) / peak) * 100;
      if (dd < maxDd) maxDd = dd;
    }
    if (i > 0 && points[i - 1].close > 0) {
      returns.push((c - points[i - 1].close) / points[i - 1].close);
    }
  }

  let volatilityPct: number | null = null;
  if (returns.length >= 4) {
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
    const variance = returns.reduce((a, b) => a + (b - mean) ** 2, 0) / (returns.length - 1);
    const periodsPerYear = interval === '1d' ? 252 : interval === '1wk' ? 52 : 12;
    volatilityPct = Number((Math.sqrt(variance * periodsPerYear) * 100).toFixed(2));
  }

  const sharpeRatio =
    cagrPct !== null && volatilityPct !== null && volatilityPct > 0.1
      ? Number(((cagrPct - 4.0) / volatilityPct).toFixed(2))
      : null;

  return {
    cagrPct,
    volatilityPct,
    maxDrawdownPct: Number(maxDd.toFixed(2)),
    sharpeRatio,
  };
}

const FUNDAMENTAL_COMPARE_METRICS = new Set([
  'market_cap', 'market_cap_growth',
  'revenue', 'revenue_growth', 'gross_profit', 'operating_income',
  'net_income', 'net_income_growth', 'fcf', 'eps',
  'gross_margin', 'oper_margin', 'net_margin', 'fcf_margin',
  'pe', 'ps', 'pb', 'pfcf', 'roe', 'roa', 'cash', 'debt', 'shares',
]);

const PRICE_DERIVED_FUND_METRICS = new Set(['market_cap', 'market_cap_growth', 'pe', 'ps', 'pb', 'pfcf']);

function pickNum(...vals: any[]): number | null {
  for (const v of vals) {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return null;
}

function toIsoDate(d: any): string | null {
  if (d == null) return null;
  let dt: Date;
  if (d instanceof Date) {
    dt = d;
  } else if (typeof d === 'number') {
    dt = new Date(d < 1e12 ? d * 1000 : d);
  } else {
    dt = new Date(d);
  }
  if (Number.isNaN(dt.getTime()) || dt.getUTCFullYear() < 1990) return null;
  return dt.toISOString().slice(0, 10);
}

async function fetchHistoricalFundamentals(yfSym: string, yahooFinance: any): Promise<Array<Record<string, any>>> {
  const cKey = `fund-hist:v2:${yfSym}`;
  const hit = getCached(cKey, 30 * 60 * 1000);
  if (hit) return hit;

  const isUsPlain = !yfSym.includes('.') && !yfSym.includes('=') && !yfSym.startsWith('^') && !yfSym.includes('-');
  const [annTs, trTs, secBundle] = await Promise.all([
    yahooFinance.fundamentalsTimeSeries(yfSym, { period1: '2012-01-01', type: 'annual', module: 'all' }, { validateResult: false }).catch(() => []),
    yahooFinance.fundamentalsTimeSeries(yfSym, { period1: '2023-01-01', type: 'trailing', module: 'all' }, { validateResult: false }).catch(() => []),
    isUsPlain
      ? fetchSecStatements(yfSym).catch(() => ({ annual: [], quarterly: [], latestBalanceSheet: null, latestTtm: null }))
      : Promise.resolve({ annual: [], quarterly: [], latestBalanceSheet: null, latestTtm: null }),
  ]);

  const records: Array<Record<string, any>> = [];
  const mergeList = (arr: any[], preferIncoming: boolean = true) => {
    if (!Array.isArray(arr)) return;
    for (const r of arr) {
      const iso = toIsoDate(r?.date);
      if (!iso) continue;
      const isoMs = Date.parse(iso);
      // Merge into any existing record within ±25 days (deduplicates SEC Jan 25 vs Yahoo Jan 31)
      let existing = records.find(rec => Math.abs(Date.parse(rec.date) - isoMs) <= 25 * 86400_000);
      if (!existing) {
        existing = { date: iso };
        records.push(existing);
      } else if (iso > existing.date) {
        existing.date = iso;
      }

      const choose = (incoming: number | null, prev: number | null) =>
        preferIncoming ? pickNum(incoming, prev) : pickNum(prev, incoming);

      const incOcf = pickNum(r.operatingCashFlow, r.cashFlowFromContinuingOperatingActivities);
      const incCapex = pickNum(r.capitalExpenditure, r.purchaseOfPPE);
      const incFcf = incOcf !== null && incCapex !== null
        ? incOcf - Math.abs(incCapex)
        : pickNum(r.freeCashFlow);

      existing.revenue = choose(pickNum(r.totalRevenue, r.operatingRevenue), existing.revenue);
      existing.grossProfit = choose(pickNum(r.grossProfit), existing.grossProfit);
      existing.operatingIncome = choose(pickNum(r.operatingIncome, r.EBIT), existing.operatingIncome);
      existing.netIncome = choose(pickNum(r.netIncome, r.netIncomeCommonStockholders), existing.netIncome);
      existing.ocf = choose(incOcf, existing.ocf);
      existing.capex = choose(incCapex, existing.capex);
      existing.fcf = choose(incFcf, existing.fcf);
      if (existing.fcf == null && existing.ocf != null && existing.capex != null) {
        existing.fcf = existing.ocf - Math.abs(existing.capex);
      }
      existing.eps = choose(pickNum(r.dilutedEPS, r.basicEPS), existing.eps);
      existing.shares = choose(pickNum(r.dilutedAverageShares, r.basicAverageShares, r.ordinarySharesNumber), existing.shares);
      existing.equity = choose(pickNum(r.stockholdersEquity, r.commonStockEquity), existing.equity);
      existing.assets = choose(pickNum(r.totalAssets), existing.assets);
      existing.cash = choose(pickNum(r.cashCashEquivalentsAndShortTermInvestments, r.cashAndCashEquivalents), existing.cash);
      existing.debt = choose(pickNum(r.totalDebt), existing.debt);
    }
  };

  // SEC annual first (10Y history), then Yahoo annual, then Yahoo trailing, then SEC latestTtm (canonical GAAP & most up-to-date)
  mergeList(secBundle.annual, true);
  mergeList(annTs, true);
  mergeList(trTs, true);
  if (secBundle.latestTtm) {
    mergeList([secBundle.latestTtm], true);
  }

  const sorted = records
    .filter(r => r.revenue != null || r.netIncome != null || r.fcf != null || r.assets != null)
    .sort((a, b) => a.date.localeCompare(b.date));
  setCached(cKey, sorted);
  return sorted;
}

function extractFundamentalMetric(records: Array<Record<string, any>>, idx: number, metric: string): number | null {
  const r = records[idx];
  const prev = idx > 0 ? records[idx - 1] : null;
  if (!r) return null;
  switch (metric) {
    case 'revenue': return r.revenue ?? null;
    case 'revenue_growth':
      return r.revenue != null && prev?.revenue != null && prev.revenue > 0
        ? Number((((r.revenue - prev.revenue) / Math.abs(prev.revenue)) * 100).toFixed(2))
        : null;
    case 'gross_profit': return r.grossProfit ?? null;
    case 'operating_income': return r.operatingIncome ?? null;
    case 'net_income': return r.netIncome ?? null;
    case 'net_income_growth':
      return r.netIncome != null && prev?.netIncome != null && Math.abs(prev.netIncome) > 0
        ? Number((((r.netIncome - prev.netIncome) / Math.abs(prev.netIncome)) * 100).toFixed(2))
        : null;
    case 'fcf': return r.fcf ?? null;
    case 'eps': return r.eps ?? null;
    case 'gross_margin':
      return r.grossProfit != null && r.revenue != null && r.revenue > 0
        ? Number(((r.grossProfit / r.revenue) * 100).toFixed(2))
        : null;
    case 'oper_margin':
      return r.operatingIncome != null && r.revenue != null && r.revenue > 0
        ? Number(((r.operatingIncome / r.revenue) * 100).toFixed(2))
        : null;
    case 'net_margin':
      return r.netIncome != null && r.revenue != null && r.revenue > 0
        ? Number(((r.netIncome / r.revenue) * 100).toFixed(2))
        : null;
    case 'fcf_margin':
      return r.fcf != null && r.revenue != null && r.revenue > 0
        ? Number(((r.fcf / r.revenue) * 100).toFixed(2))
        : null;
    case 'roe':
      return r.netIncome != null && r.equity != null && r.equity > 0
        ? Number(((r.netIncome / r.equity) * 100).toFixed(2))
        : null;
    case 'roa':
      return r.netIncome != null && r.assets != null && r.assets > 0
        ? Number(((r.netIncome / r.assets) * 100).toFixed(2))
        : null;
    case 'cash': return r.cash ?? null;
    case 'debt': return r.debt ?? null;
    case 'shares': return r.shares ?? null;
    default: return null;
  }
}

async function handleCompare(req: VercelRequest, res: VercelResponse, yahooFinance: any) {
  const rawSymbols = Array.from(new Set(
    String(req.query.symbols || 'AAPL,NVDA')
      .split(',')
      .map(s => {
        const clean = s.trim().toUpperCase();
        return ASSET_ALIAS_MAP[clean] || clean;
      })
      .filter(Boolean)
  )).slice(0, 6);
  const range = String(req.query.range || '1y').toLowerCase();
  const metric = String(req.query.metric || 'total_return').toLowerCase();

  if (rawSymbols.length === 0) {
    return res.status(400).json({ error: 'No symbols provided' });
  }

  const cacheKey = `compare:${rawSymbols.join(',')}:${range}:${metric}`;
  const cached = getCached(cacheKey, 5 * 60 * 1000);
  if (cached) return res.json(cached);

  const now = new Date();
  const period1 = new Date(now);
  let interval: '1d' | '1wk' | '1mo' = '1d';
  switch (range) {
    case '1m': period1.setMonth(period1.getMonth() - 1); interval = '1d'; break;
    case '3m': period1.setMonth(period1.getMonth() - 3); interval = '1d'; break;
    case '6m': period1.setMonth(period1.getMonth() - 6); interval = '1d'; break;
    case 'ytd': period1.setMonth(0, 1); period1.setHours(0, 0, 0, 0); interval = '1d'; break;
    case '1y': period1.setFullYear(period1.getFullYear() - 1); interval = '1d'; break;
    case '3y': period1.setFullYear(period1.getFullYear() - 3); interval = '1wk'; break;
    case '5y': period1.setFullYear(period1.getFullYear() - 5); interval = '1wk'; break;
    case '10y': period1.setFullYear(period1.getFullYear() - 10); interval = '1mo'; break;
    case 'max':
    case 'all': period1.setFullYear(1995, 0, 1); interval = '1mo'; break;
    default: period1.setFullYear(period1.getFullYear() - 1); interval = '1d';
  }

  const fiveYearsAgo = new Date(now);
  fiveYearsAgo.setFullYear(fiveYearsAgo.getFullYear() - 5);
  const needSeparate5y = range !== '5y' && range !== '10y' && range !== 'max' && range !== 'all';
  const needDividends = metric === 'dividend_yield' || metric === 'dividends_ttm';
  const needFundamentals = FUNDAMENTAL_COMPARE_METRICS.has(metric);

  // Resolve to Yahoo symbol for chart (supports Stocks, ETFs, UCITS, Commodities =F, Crypto -USD, Indices/Bonds ^, and EXCHANGE:TICKER)
  const toYf = (s: string) => {
    const prefixMap: Record<string, string> = {
      'ETR:': '.DE',
      'XETR:': '.DE',
      'FRA:': '.F',
      'EPA:': '.PA',
      'SWX:': '.SW',
      'STO:': '.ST',
      'ASX:': '.AX',
      'LON:': '.L',
      'LSE:': '.L',
      'AMS:': '.AS',
      'TSX:': '.TO',
      'TYO:': '.T',
      'TSE:': '.T',
      'HKG:': '.HK',
      'HKEX:': '.HK',
      'BIT:': '.MI',
      'MIL:': '.MI',
      'BME:': '.MC',
      'NASDAQ:': '',
      'NYSE:': '',
      'AMEX:': '',
    };
    for (const [pref, suf] of Object.entries(prefixMap)) {
      if (s.startsWith(pref)) {
        return `${s.slice(pref.length).replace(/\.+$/, '')}${suf}`;
      }
    }
    if (s.includes('=') || s.startsWith('^') || s.includes('-')) return s;
    if (s.includes('.') && !/\.(DE|PA|L|SW|ST|AS|TO|T|HK|MI|MC|AX|F)$/.test(s)) return s.replace(/\./g, '-');
    return s;
  };

  // For dividend TTM calculations, start chart 1 year earlier so the first visible date already has a full 12M dividend window
  const chartPeriod1 = new Date(period1);
  if (needDividends) {
    chartPeriod1.setFullYear(chartPeriod1.getFullYear() - 1);
  }
  const visibleStartIso = period1.toISOString().slice(0, 10);

  // Fetch Yahoo charts + 5Y multi-period performance + quote + (optional) fundamentals in parallel
  const chartResults = await Promise.all(rawSymbols.map(async (sym) => {
    const yfSym = toYf(sym);
    const isNonCompany = yfSym.includes('=') || yfSym.startsWith('^') || /-USD$|-EUR$/.test(yfSym);
    try {
      const [chartRes, hist5yRes, quoteRes, fundHist] = await Promise.all([
        yahooFinance.chart(yfSym, { period1: chartPeriod1, period2: now, interval, ...(needDividends ? { events: 'div' } : {}) }).catch(() => null),
        needSeparate5y
          ? yahooFinance.chart(yfSym, { period1: fiveYearsAgo, period2: now, interval: '1wk' }).catch(() => null)
          : Promise.resolve(null),
        yahooFinance.quote(yfSym).catch(() => null),
        needFundamentals && !isNonCompany
          ? fetchHistoricalFundamentals(yfSym, yahooFinance).catch(() => [])
          : Promise.resolve([]),
      ]);
      const parsePts = (resObj: any) =>
        (resObj?.quotes || [])
          .filter((q: any) => q?.date && (typeof q.adjclose === 'number' || typeof q.close === 'number') && (q.adjclose ?? q.close) > 0)
          .map((q: any) => ({
            date: new Date(q.date).toISOString().slice(0, 10),
            close: Number((q.adjclose ?? q.close).toFixed(4)),
            rawClose: Number((q.close ?? q.adjclose).toFixed(4)),
          }));
      const allPoints = parsePts(chartRes);
      const points = needDividends ? allPoints.filter((p: any) => p.date >= visibleStartIso) : allPoints;
      const dividends: Array<{ date: string; amount: number }> = (chartRes?.events?.dividends || [])
        .filter((d: any) => d?.date && typeof d.amount === 'number' && d.amount > 0)
        .map((d: any) => ({ date: new Date(d.date).toISOString().slice(0, 10), amount: d.amount }))
        .sort((a: any, b: any) => a.date.localeCompare(b.date));
      const hist5y = needSeparate5y ? parsePts(hist5yRes) : points;
      return { sym, yfSym, points, hist5y, dividends, fundHist, quote: quoteRes };
    } catch {
      return { sym, yfSym, points: [], hist5y: [], dividends: [], fundHist: [], quote: null };
    }
  }));

  // Also fetch TradingView fundamentals for equity/ETF symbols
  const tvLookup = new Map<string, HubStockRow>();
  try {
    const tvTickers: string[] = [];
    for (const s of rawSymbols) {
      if (s.includes('=') || s.startsWith('^') || /-USD$|-EUR$/.test(s)) continue;
      if (s.includes(':')) tvTickers.push(s);
      else if (!s.includes('.')) {
        tvTickers.push(`NASDAQ:${s}`, `NYSE:${s}`, `AMEX:${s}`);
      } else if (s.endsWith('.DE')) tvTickers.push(`XETR:${s.slice(0, -3)}`);
      else if (s.endsWith('.PA')) tvTickers.push(`EURONEXT:${s.slice(0, -3)}`);
      else if (s.endsWith('.L')) tvTickers.push(`LSE:${s.slice(0, -2)}`);
      else if (s.endsWith('.SW')) tvTickers.push(`SIX:${s.slice(0, -3)}`);
      else if (s.endsWith('.T')) tvTickers.push(`TSE:${s.slice(0, -2)}`);
      else tvTickers.push(`NYSE:${s}`, `NASDAQ:${s}`);
    }
    if (tvTickers.length > 0) {
      const { data: tvData } = await tvScan('global', {
        symbols: { tickers: tvTickers },
        filter: [],
        range: [0, 50],
      });
      for (const item of tvData) {
        const row = parseTvRow(item, 'america');
        if (row) {
          const keyA = row.rawTicker.toUpperCase();
          const keyB = row.symbol.toUpperCase();
          if (!tvLookup.has(keyB)) tvLookup.set(keyB, row);
          if (!tvLookup.has(keyA)) tvLookup.set(keyA, row);
        }
      }
    }
  } catch {}

  // Build aligned metric chart series
  const dateSet = new Set<string>();
  const seriesBySym: Record<string, Map<string, number>> = {};

  const isPureStatementMetric = needFundamentals && !PRICE_DERIVED_FUND_METRICS.has(metric);

  // For range='max' (like StockAnalysis MAX vs ALL), align to the latest first-date across all compared assets
  // so percentage comparisons (AAPL vs SXR8.DE vs GC=F) start at 0% on the exact same overlapping date!
  let commonStartIso = '';
  if (range === 'max') {
    const firstDates = chartResults
      .map(cr => cr.points[0]?.date)
      .filter((d): d is string => Boolean(d));
    if (firstDates.length > 1) {
      commonStartIso = firstDates.sort()[firstDates.length - 1];
    }
  }

  if (isPureStatementMetric) {
    // Pure statement series (Revenue, Net Income, FCF, Margins, ROE, Cash, Debt, etc.)
    for (const cr of chartResults) {
      const m = new Map<string, number>();
      const recs = cr.fundHist || [];
      for (let i = 0; i < recs.length; i++) {
        const d = recs[i].date;
        if (range !== 'max' && range !== 'all' && d < visibleStartIso) continue;
        const val = extractFundamentalMetric(recs, i, metric);
        if (val !== null && Number.isFinite(val)) {
          dateSet.add(d);
          m.set(d, Number(val.toFixed(2)));
        }
      }
      seriesBySym[cr.sym] = m;
    }
  } else {
    // Price-indexed series (Total Return %, Growth $10K, Stock Price %, Stock Price, Drawdown %, Dividends TTM, Dividend Yield %, Market Cap, P/E, P/S, P/B, P/FCF)
    for (const cr of chartResults) {
      const m = new Map<string, number>();
      const pts = commonStartIso ? cr.points.filter((p: any) => p.date >= commonStartIso) : cr.points;
      if (pts.length === 0) {
        seriesBySym[cr.sym] = m;
        continue;
      }

      const baseAdj = pts[0].close;
      const baseRaw = pts[0].rawClose;
      let peakAdj = pts[0].close;
      const recs = cr.fundHist || [];
      const fallbackShares = cr.quote?.sharesOutstanding ?? (cr.quote?.marketCap && cr.quote?.regularMarketPrice ? cr.quote.marketCap / cr.quote.regularMarketPrice : null);
      let baseMcap: number | null = null;

      // Helper: latest fundamental snapshot on or before date (fallback to earliest if date precedes first record)
      const fundAt = (iso: string) => {
        if (recs.length === 0) return null;
        let chosen = recs[0];
        for (let i = 0; i < recs.length; i++) {
          if (recs[i].date <= iso) chosen = recs[i];
          else break;
        }
        return chosen;
      };

      for (const pt of pts) {
        let val: number | null = null;
        if (metric === 'total_return') {
          val = baseAdj > 0 ? ((pt.close - baseAdj) / baseAdj) * 100 : null;
        } else if (metric === 'growth_10k') {
          val = baseAdj > 0 ? (pt.close / baseAdj) * 10000 : null;
        } else if (metric === 'price_pct') {
          val = baseRaw > 0 ? ((pt.rawClose - baseRaw) / baseRaw) * 100 : null;
        } else if (metric === 'price') {
          val = pt.rawClose;
        } else if (metric === 'drawdown') {
          if (pt.close > peakAdj) peakAdj = pt.close;
          val = peakAdj > 0 ? ((pt.close - peakAdj) / peakAdj) * 100 : 0;
        } else if (metric === 'dividends_ttm' || metric === 'dividend_yield') {
          const dtMs = Date.parse(pt.date);
          const oneYrAgoMs = dtMs - 365 * 86400_000;
          let sumDiv = 0;
          for (const dv of cr.dividends) {
            const dvMs = Date.parse(dv.date);
            if (dvMs > oneYrAgoMs && dvMs <= dtMs) sumDiv += dv.amount;
          }
          if (cr.dividends.length > 0) {
            val = metric === 'dividends_ttm' ? sumDiv : (pt.rawClose > 0 ? (sumDiv / pt.rawClose) * 100 : null);
          }
        } else if (PRICE_DERIVED_FUND_METRICS.has(metric)) {
          const f = fundAt(pt.date);
          const sh = f?.shares ?? fallbackShares;
          const mcap = sh && sh > 0 ? pt.rawClose * sh : null;
          if (metric === 'market_cap') {
            val = mcap;
          } else if (metric === 'market_cap_growth') {
            if (mcap !== null && mcap > 0) {
              if (baseMcap === null) baseMcap = mcap;
              val = ((mcap - baseMcap) / baseMcap) * 100;
            }
          } else if (metric === 'pe' && f) {
            if (mcap && f.netIncome && f.netIncome > 0) val = mcap / f.netIncome;
            else if (f.eps && f.eps > 0) val = pt.rawClose / f.eps;
            if (val !== null && (val <= 0 || val > 500)) val = null;
          } else if (metric === 'ps' && f && mcap && f.revenue && f.revenue > 0) {
            val = mcap / f.revenue;
            if (val > 250) val = null;
          } else if (metric === 'pb' && f && mcap && f.equity && f.equity > 0) {
            val = mcap / f.equity;
            if (val > 250) val = null;
          } else if (metric === 'pfcf' && f && mcap && f.fcf && f.fcf > 0) {
            val = mcap / f.fcf;
            if (val > 500) val = null;
          }
        }

        if (val !== null && Number.isFinite(val)) {
          dateSet.add(pt.date);
          m.set(pt.date, Number(val.toFixed(2)));
        }
      }
      seriesBySym[cr.sym] = m;
    }
  }

  const sortedDates = Array.from(dateSet).sort();
  const lastSeen: Record<string, number | null> = {};
  const chartSeries = sortedDates.map(date => {
    const row: Record<string, any> = { date };
    for (const sym of rawSymbols) {
      const val = seriesBySym[sym]?.get(date);
      if (typeof val === 'number') lastSeen[sym] = val;
      const cur = isPureStatementMetric ? val : lastSeen[sym];
      if (typeof cur === 'number' && Number.isFinite(cur)) {
        row[sym] = cur;
      }
    }
    return row;
  });

  const latestValues: Record<string, number | null> = {};
  for (const sym of rawSymbols) {
    latestValues[sym] = lastSeen[sym] ?? null;
  }

  const stocks = chartResults.map(cr => {
    const plain = cr.sym.replace(/^(ETR|EPA|SWX|STO):/, '').replace(/\.(DE|PA|L|SW|ST|AS|TO|T|HK)$/, '');
    const tv = tvLookup.get(cr.sym) || tvLookup.get(plain);
    const q = cr.quote;
    const assetClass = detectAssetClass(cr.sym, q);
    const isPence = q?.currency === 'GBp' || q?.currency === 'GBX';
    const pDiv = isPence ? 100 : 1;
    const price = q?.regularMarketPrice != null ? Number((q.regularMarketPrice / pDiv).toFixed(2)) : (tv?.price ?? (cr.points.length > 0 ? Number(cr.points[cr.points.length - 1].rawClose.toFixed(2)) : null));
    const totalReturnRange =
      cr.points.length >= 2 && cr.points[0].close > 0
        ? Number((((cr.points[cr.points.length - 1].close - cr.points[0].close) / cr.points[0].close) * 100).toFixed(2))
        : null;

    const perfSource = cr.hist5y.length >= 2 ? cr.hist5y : cr.points;
    const risk = computeRiskStats(cr.points, interval);
    const curatedMeta = CURATED_MULTI_ASSETS.find(a => a.symbol === cr.sym);
    const latestFund = Array.isArray(cr.fundHist) && cr.fundHist.length > 0 ? cr.fundHist[cr.fundHist.length - 1] : null;
    const mCapVal = q?.marketCap ?? tv?.marketCap ?? null;
    const revVal = latestFund?.revenue ?? tv?.revenue ?? null;
    const niVal = latestFund?.netIncome ?? tv?.netIncome ?? null;
    const fcfVal = latestFund?.fcf ?? tv?.fcf ?? null;
    const pfcfVal = (mCapVal && fcfVal && fcfVal > 0)
      ? Number((mCapVal / fcfVal).toFixed(2))
      : (tv?.pfcf ?? null);
    const psVal = (mCapVal && revVal && revVal > 0)
      ? Number((mCapVal / revVal).toFixed(2))
      : (tv?.ps ?? null);

    return {
      symbol: cr.sym,
      assetClass,
      name: curatedMeta?.name || tv?.name || q?.longName || q?.shortName || cr.sym,
      exchange: tv?.exchange || q?.fullExchangeName || '',
      currency: isPence ? 'GBP' : (q?.currency || tv?.currency || 'USD'),
      sector: tv?.sector || assetClass,
      industry: tv?.industry || assetClass,
      price,
      changePct: q?.regularMarketChangePercent != null ? Number(q.regularMarketChangePercent.toFixed(2)) : (tv?.changePct ?? null),
      marketCap: mCapVal,
      volume: q?.regularMarketVolume ?? tv?.volume ?? null,
      pe: tv?.pe ?? (typeof q?.trailingPE === 'number' ? Number(q.trailingPE.toFixed(2)) : null),
      forwardPe: typeof q?.forwardPE === 'number' ? Number(q.forwardPE.toFixed(2)) : null,
      ps: psVal,
      pb: tv?.pb ?? (typeof q?.priceToBook === 'number' ? Number(q.priceToBook.toFixed(2)) : null),
      pfcf: pfcfVal,
      ev: tv?.ev ?? null,
      revenue: revVal,
      netIncome: niVal,
      fcf: fcfVal,
      eps: tv?.eps ?? (typeof q?.epsTrailingTwelveMonths === 'number' ? Number(q.epsTrailingTwelveMonths.toFixed(2)) : (latestFund?.eps ?? null)),
      operMargin: tv?.operMargin ?? null,
      netMargin: tv?.netMargin ?? null,
      roe: tv?.roe ?? null,
      debtToEquity: tv?.debtToEquity ?? null,
      revGrowth: tv?.revGrowth ?? null,
      divYield:
        tv?.divYield ??
        (typeof q?.trailingAnnualDividendYield === 'number' && q.trailingAnnualDividendYield > 0
          ? Number((q.trailingAnnualDividendYield * 100).toFixed(2))
          : typeof q?.dividendYield === 'number' && q.dividendYield > 0
            ? Number(q.dividendYield.toFixed(2))
            : null),
      dividend: tv?.dividend ?? (typeof q?.trailingAnnualDividendRate === 'number' ? Number(q.trailingAnnualDividendRate.toFixed(2)) : null),
      payoutRatio: tv?.payoutRatio ?? null,
      perf1W: tv?.perf1W ?? computeReturnOverDays(cr.points.length >= 6 && interval === '1d' ? cr.points : perfSource, 7),
      perf1M: tv?.perf1M ?? computeReturnOverDays(perfSource, 30),
      perf6M: tv?.perf6M ?? computeReturnOverDays(perfSource, 182),
      perfYtd: tv?.perfYtd ?? computeYtdReturn(perfSource),
      perf1Y: tv?.perf1Y ?? computeReturnOverDays(perfSource, 365),
      perf3Y: computeReturnOverDays(perfSource, 365 * 3),
      perf5Y: tv?.perf5Y ?? computeReturnOverDays(perfSource, 365 * 5 - 10),
      rangeReturnPct: totalReturnRange,
      cagrPct: risk.cagrPct,
      volatilityPct: risk.volatilityPct,
      maxDrawdownPct: risk.maxDrawdownPct,
      sharpeRatio: risk.sharpeRatio,
      low52: q?.fiftyTwoWeekLow != null ? Number((q.fiftyTwoWeekLow / pDiv).toFixed(2)) : (tv?.low52 ?? null),
      high52: q?.fiftyTwoWeekHigh != null ? Number((q.fiftyTwoWeekHigh / pDiv).toFixed(2)) : (tv?.high52 ?? null),
      employees: tv?.employees ?? null,
    };
  });

  const payload = {
    symbols: rawSymbols,
    range,
    metric,
    stocks,
    chartSeries,
    latestValues,
    fetchedAt: new Date().toISOString(),
  };
  setCached(cacheKey, payload);
  return res.json(payload);
}

async function handleSearchAssets(req: VercelRequest, res: VercelResponse, yahooFinance: any) {
  const q = String(req.query.q || '').trim();
  if (!q) {
    return res.json({ results: CURATED_MULTI_ASSETS.slice(0, 12) });
  }
  const cacheKey = `search-assets:${q.toLowerCase()}`;
  const cached = getCached(cacheKey, 5 * 60 * 1000);
  if (cached) return res.json(cached);

  const ql = q.toLowerCase();
  const curatedMatches = CURATED_MULTI_ASSETS.filter(
    a => a.symbol.toLowerCase().includes(ql) || a.name.toLowerCase().includes(ql) || a.keywords.toLowerCase().includes(ql)
  ).map(a => ({
    symbol: a.symbol,
    name: a.name,
    assetClass: a.assetClass,
    exchange: a.assetClass,
  }));

  const seen = new Set(curatedMatches.map(m => m.symbol.toUpperCase()));
  const yahooMatches: Array<{ symbol: string; name: string; assetClass: string; exchange: string }> = [];

  try {
    const searchRes = await yahooFinance.search(q, { quotesCount: 12, newsCount: 0 });
    for (const item of searchRes?.quotes || []) {
      const sym = String(item?.symbol || '').toUpperCase();
      if (!sym || seen.has(sym)) continue;
      const qt = String(item?.quoteType || '').toUpperCase();
      if (!['EQUITY', 'ETF', 'CRYPTOCURRENCY', 'FUTURE', 'INDEX', 'MUTUALFUND'].includes(qt)) continue;
      seen.add(sym);
      yahooMatches.push({
        symbol: sym,
        name: String(item.shortname || item.longname || sym),
        assetClass: detectAssetClass(sym, item),
        exchange: String(item.exchDisp || item.exchange || ''),
      });
    }
  } catch {}

  const payload = { results: [...curatedMatches, ...yahooMatches].slice(0, 14) };
  setCached(cacheKey, payload);
  return res.json(payload);
}

async function handleIndustries(req: VercelRequest, res: VercelResponse) {
  const market = String(req.query.market || 'america').toLowerCase();
  const cacheKey = `industries:${market}`;
  const cached = getCached(cacheKey, 10 * 60 * 1000);
  if (cached) return res.json(cached);

  const tvFilters: any[] = [
    { left: 'type', operation: 'in_range', right: ['stock', 'dr'] },
    { left: 'market_cap_basic', operation: 'greater', right: 50e6 },
  ];
  if (market === 'america') {
    tvFilters.push({ left: 'exchange', operation: 'in_range', right: ['NASDAQ', 'NYSE', 'AMEX'] });
  }

  const { data } = await tvScan(market, {
    filter: tvFilters,
    sort: { sortBy: 'market_cap_basic', sortOrder: 'desc' },
    range: [0, 2500],
    columns: [
      'name',
      'sector',
      'industry',
      'market_cap_basic',
      'change',
      'Perf.Y',
      'price_earnings_ttm',
      'dividends_yield_current',
      'net_margin_ttm',
    ],
  });

  type Agg = {
    name: string;
    sector: string;
    stocks: number;
    marketCap: number;
    changeWeighted: number;
    perf1YWeighted: number;
    peVals: number[];
    divVals: number[];
    marginVals: number[];
  };

  const sectorMap = new Map<string, Agg>();
  const industryMap = new Map<string, Agg>();

  const accumulate = (map: Map<string, Agg>, key: string, sectorName: string, row: any[]) => {
    const mcap = numOrNull(row[3]) || 0;
    const chg = numOrNull(row[4]);
    const p1y = numOrNull(row[5]);
    const pe = numOrNull(row[6]);
    const div = numOrNull(row[7]);
    const margin = numOrNull(row[8]);

    let agg = map.get(key);
    if (!agg) {
      agg = { name: key, sector: sectorName, stocks: 0, marketCap: 0, changeWeighted: 0, perf1YWeighted: 0, peVals: [], divVals: [], marginVals: [] };
      map.set(key, agg);
    }
    agg.stocks += 1;
    agg.marketCap += mcap;
    if (chg !== null) agg.changeWeighted += chg * mcap;
    if (p1y !== null) agg.perf1YWeighted += p1y * mcap;
    if (pe !== null && pe > 0 && pe < 200) agg.peVals.push(pe);
    if (div !== null && div >= 0 && div < 25) agg.divVals.push(div);
    if (margin !== null && margin > -100 && margin < 100) agg.marginVals.push(margin);
  };

  for (const item of data) {
    const d = item?.d;
    if (!Array.isArray(d)) continue;
    const sec = String(d[1] || '').trim();
    const ind = String(d[2] || '').trim();
    if (!sec) continue;
    accumulate(sectorMap, sec, sec, d);
    if (ind) accumulate(industryMap, ind, sec, d);
  }

  const median = (arr: number[]) => {
    if (arr.length === 0) return null;
    const s = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return Number((s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2).toFixed(2));
  };

  const finalize = (agg: Agg) => ({
    name: agg.name,
    sector: agg.sector,
    stocks: agg.stocks,
    marketCap: Math.round(agg.marketCap),
    change1D: agg.marketCap > 0 ? Number((agg.changeWeighted / agg.marketCap).toFixed(2)) : null,
    change1Y: agg.marketCap > 0 ? Number((agg.perf1YWeighted / agg.marketCap).toFixed(2)) : null,
    pe: median(agg.peVals),
    divYield: median(agg.divVals),
    profitMargin: median(agg.marginVals),
  });

  const sectors = Array.from(sectorMap.values()).map(finalize).sort((a, b) => b.marketCap - a.marketCap);
  const industries = Array.from(industryMap.values()).map(finalize).sort((a, b) => b.marketCap - a.marketCap);

  const payload = { market, sectors, industries, fetchedAt: new Date().toISOString() };
  setCached(cacheKey, payload);
  return res.json(payload);
}

async function handleCountries(_req: VercelRequest, res: VercelResponse) {
  const cacheKey = 'countries:global';
  const cached = getCached(cacheKey, 15 * 60 * 1000);
  if (cached) return res.json(cached);

  const markets = ['america', 'germany', 'france', 'uk', 'switzerland', 'sweden', 'netherlands', 'japan', 'canada', 'italy', 'spain', 'australia', 'hongkong'];
  const results = await Promise.all(markets.map(async (m) => {
    try {
      const meta = TV_MARKET_META[m];
      const filters: any[] = [
        { left: 'type', operation: 'in_range', right: ['stock', 'dr'] },
        { left: 'is_primary', operation: 'equal', right: true },
        { left: 'market_cap_basic', operation: 'greater', right: 0 },
      ];
      if (meta.exchanges.length === 1) {
        filters.push({ left: 'exchange', operation: 'equal', right: meta.exchanges[0] });
      } else if (meta.exchanges.length > 1) {
        filters.push({ left: 'exchange', operation: 'in_range', right: meta.exchanges });
      }
      const { totalCount, data } = await tvScan(m, {
        filter: filters,
        sort: { sortBy: 'market_cap_basic', sortOrder: 'desc' },
        range: [0, 300],
        columns: ['name', 'market_cap_basic', 'total_revenue_ttm', 'net_income_ttm', 'number_of_employees', 'change'],
      }, 7000);

      let marketCap = 0;
      let revenue = 0;
      let profits = 0;
      let employees = 0;
      let chgWeighted = 0;
      for (const item of data) {
        const d = item?.d || [];
        const mc = numOrNull(d[1]) || 0;
        const rv = numOrNull(d[2]) || 0;
        const ni = numOrNull(d[3]) || 0;
        const emp = numOrNull(d[4]) || 0;
        const chg = numOrNull(d[5]) || 0;
        marketCap += mc;
        if (rv > 0) revenue += rv;
        profits += ni;
        if (emp > 0) employees += emp;
        chgWeighted += chg * mc;
      }

      return {
        market: m,
        country: meta.country,
        labelBg: meta.labelBg,
        currency: meta.currency,
        companies: totalCount,
        marketCap: Math.round(marketCap),
        revenue: Math.round(revenue),
        profits: Math.round(profits),
        employees: Math.round(employees),
        change1D: marketCap > 0 ? Number((chgWeighted / marketCap).toFixed(2)) : null,
      };
    } catch {
      return null;
    }
  }));

  const countries = results.filter(Boolean).sort((a: any, b: any) => b.companies - a.companies);
  const payload = { countries, fetchedAt: new Date().toISOString() };
  setCached(cacheKey, payload);
  return res.json(payload);
}

async function handleExchanges(_req: VercelRequest, res: VercelResponse) {
  const cacheKey = 'exchanges:global';
  const cached = getCached(cacheKey, 15 * 60 * 1000);
  if (cached) return res.json(cached);

  const rows = await Promise.all(EXCHANGE_DIRECTORY.map(async (ex) => {
    try {
      const { totalCount } = await tvScan(ex.market, {
        filter: [
          { left: 'type', operation: 'in_range', right: ['stock', 'dr'] },
          { left: 'is_primary', operation: 'equal', right: true },
          { left: 'exchange', operation: 'equal', right: ex.tvExchange },
          { left: 'market_cap_basic', operation: 'greater', right: 0 },
        ],
        range: [0, 1],
        columns: ['name'],
      }, 6000);
      return { ...ex, stocks: totalCount };
    } catch {
      return { ...ex, stocks: 0 };
    }
  }));

  const payload = {
    exchanges: rows.sort((a, b) => b.stocks - a.stocks),
    fetchedAt: new Date().toISOString(),
  };
  setCached(cacheKey, payload);
  return res.json(payload);
}

async function handleList(req: VercelRequest, res: VercelResponse) {
  const listId = String(req.query.id || '').trim();
  if (!listId) {
    const catalog = Object.entries(CURATED_LISTS).map(([id, item]) => ({
      id,
      title: item.title,
      titleBg: item.titleBg,
      category: item.category,
      description: item.description,
      market: item.market,
    }));
    return res.json({ lists: catalog });
  }

  const def = CURATED_LISTS[listId];
  if (!def) return res.status(404).json({ error: 'Unknown list ID' });

  const cacheKey = `list:${listId}`;
  const cached = getCached(cacheKey, 5 * 60 * 1000);
  if (cached) return res.json(cached);

  const scanPayload: any = {
    sort: { sortBy: def.sortBy || 'market_cap_basic', sortOrder: 'desc' },
    range: [0, 100],
  };
  if (def.tickers && def.tickers.length > 0) {
    scanPayload.symbols = { tickers: def.tickers };
    scanPayload.filter = [];
  } else {
    scanPayload.filter = [
      { left: 'type', operation: 'in_range', right: ['stock', 'dr'] },
      ...(def.tvFilters || []),
    ];
  }

  const { totalCount, data } = await tvScan(def.market, scanPayload);
  const rows = data.map(item => parseTvRow(item, def.market)).filter((r): r is HubStockRow => r !== null);
  const payload = {
    id: listId,
    title: def.title,
    titleBg: def.titleBg,
    category: def.category,
    description: def.description,
    market: def.market,
    totalCount,
    rows,
    fetchedAt: new Date().toISOString(),
  };
  setCached(cacheKey, payload);
  return res.json(payload);
}

async function handleTopStocks(req: VercelRequest, res: VercelResponse) {
  const market = String(req.query.market || 'america').toLowerCase();
  const cacheKey = `top-stocks:${market}`;
  const cached = getCached(cacheKey, 10 * 60 * 1000);
  if (cached) return res.json(cached);

  const filters: any[] = [
    { left: 'type', operation: 'in_range', right: ['stock', 'dr'] },
    { left: 'market_cap_basic', operation: 'greater', right: 5e9 },
    { left: 'Recommend.All', operation: 'greater', right: 0.35 },
    { left: 'price_target_1y_delta', operation: 'in_range', right: [5, 180] },
  ];
  if (market === 'america') {
    filters.push({ left: 'exchange', operation: 'in_range', right: ['NASDAQ', 'NYSE'] });
  }

  const { data } = await tvScan(market, {
    filter: filters,
    sort: { sortBy: 'price_target_1y_delta', sortOrder: 'desc' },
    range: [0, 60],
  });

  const rows = data
    .map(item => parseTvRow(item, market))
    .filter((r): r is HubStockRow => r !== null && r.priceTarget !== null && r.ptUpsidePct !== null)
    .slice(0, 50);

  const payload = { market, rows, fetchedAt: new Date().toISOString() };
  setCached(cacheKey, payload);
  return res.json(payload);
}

async function handleEarningsCalendar(req: VercelRequest, res: VercelResponse) {
  const market = String(req.query.market || 'america').toLowerCase();
  const minMcap = Number(req.query.minMcap) || 500e6;
  const cacheKey = `earnings-cal:${market}:${minMcap}`;
  const cached = getCached(cacheKey, 10 * 60 * 1000);
  if (cached) return res.json(cached);

  const nowSec = Math.floor(Date.now() / 1000);
  const fromSec = nowSec - 3 * 86400;
  const toSec = nowSec + 21 * 86400;

  const filters: any[] = [
    { left: 'type', operation: 'in_range', right: ['stock', 'dr'] },
    { left: 'market_cap_basic', operation: 'greater', right: minMcap },
    { left: 'earnings_release_next_date', operation: 'in_range', right: [fromSec, toSec] },
  ];
  if (market === 'america') {
    filters.push({ left: 'exchange', operation: 'in_range', right: ['NASDAQ', 'NYSE', 'AMEX'] });
  }

  const { data } = await tvScan(market, {
    filter: filters,
    sort: { sortBy: 'market_cap_basic', sortOrder: 'desc' },
    range: [0, 400],
  });

  const items = data
    .map(item => parseTvRow(item, market))
    .filter((r): r is HubStockRow => r !== null && r.nextEarningsDate !== null)
    .map(r => {
      const d = new Date(r.nextEarningsDate! * 1000);
      const dateIso = d.toISOString().slice(0, 10);
      const utcHour = d.getUTCHours();
      const timeOfDay = utcHour < 14 ? 'Before Open' : utcHour >= 20 ? 'After Close' : 'During / TBD';
      return {
        symbol: r.symbol,
        name: r.name,
        exchange: r.exchange,
        currency: r.currency,
        marketCap: r.marketCap,
        price: r.price,
        changePct: r.changePct,
        date: dateIso,
        timestamp: r.nextEarningsDate!,
        timeOfDay,
        epsForecast: r.epsForecast,
        revForecast: r.revForecast,
        sector: r.sector,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || (b.marketCap || 0) - (a.marketCap || 0));

  const payload = { market, items, fetchedAt: new Date().toISOString() };
  setCached(cacheKey, payload);
  return res.json(payload);
}

async function handleCorporateActions(req: VercelRequest, res: VercelResponse, yahooFinance: any) {
  const typeFilter = String(req.query.type || 'all').toLowerCase();
  const cacheKey = `corp-actions:${typeFilter}`;
  const cached = getCached(cacheKey, 15 * 60 * 1000);
  if (cached) return res.json(cached);

  const actions: Array<{
    date: string;
    symbol: string;
    companyName: string;
    type: 'Split' | 'Dividend' | 'SEC 8-K';
    description: string;
    url?: string;
  }> = [];

  // 1. Real Splits & Dividends from major blue-chip watchlist via Yahoo Finance chart events (last 2 years)
  const sampleTickers = ['NVDA', 'AVGO', 'WMT', 'CMG', 'DECK', 'LRCX', 'SMCI', 'SONY', 'SNY', 'AAPL', 'MSFT', 'KO', 'O', 'JNJ', 'PEP', 'ABBV', 'PG', 'MCD', 'XOM', 'CVX', 'AMZN', 'GOOGL', 'META', 'NFLX', 'TSLA'];
  const twoYearsAgo = new Date();
  twoYearsAgo.setFullYear(twoYearsAgo.getFullYear() - 2);

  await Promise.allSettled(sampleTickers.map(async (sym) => {
    try {
      const ch = await yahooFinance.chart(sym, { period1: twoYearsAgo, period2: new Date(), interval: '1mo', events: 'split,div' });
      const metaName = ch?.meta?.shortName || ch?.meta?.longName || sym;
      const splits = ch?.events?.splits || [];
      for (const sp of splits) {
        if (sp?.date) {
          actions.push({
            date: new Date(sp.date).toISOString().slice(0, 10),
            symbol: sym,
            companyName: metaName,
            type: 'Split',
            description: `Stock Split ${sp.splitRatio || `${sp.numerator}:${sp.denominator}`}`,
          });
        }
      }
      const divs = ch?.events?.dividends || [];
      // Keep latest 2 dividend events per company so feed stays crisp and current
      for (const dv of divs.slice(-2)) {
        if (dv?.date && typeof dv.amount === 'number' && dv.amount > 0) {
          actions.push({
            date: new Date(dv.date).toISOString().slice(0, 10),
            symbol: sym,
            companyName: metaName,
            type: 'Dividend',
            description: `Ex-Dividend $${dv.amount.toFixed(4)} / share`,
          });
        }
      }
    } catch {}
  }));

  // 2. Recent SEC EDGAR 8-K Material Corporate Events for top US companies
  const secCiks: Array<[string, string, string]> = [
    ['NVDA', 'NVIDIA Corp', '0001045810'],
    ['AAPL', 'Apple Inc.', '0000320193'],
    ['MSFT', 'Microsoft Corp', '0000789019'],
    ['AMZN', 'Amazon.com Inc.', '0001018724'],
    ['META', 'Meta Platforms', '0001326801'],
    ['GOOGL', 'Alphabet Inc.', '0001652044'],
    ['TSLA', 'Tesla Inc.', '0001318605'],
    ['AVGO', 'Broadcom Inc.', '0001730168'],
  ];

  await Promise.allSettled(secCiks.map(async ([sym, name, cik]) => {
    try {
      const r = await fetch(`https://data.sec.gov/submissions/CIK${cik}.json`, {
        headers: SEC_HEADERS,
        signal: AbortSignal.timeout(6000),
      });
      if (!r.ok) return;
      const sub = await r.json();
      const recent = sub?.filings?.recent;
      if (!recent || !Array.isArray(recent.form)) return;
      let added = 0;
      for (let i = 0; i < recent.form.length && added < 3; i++) {
        if (recent.form[i] === '8-K') {
          const acc = String(recent.accessionNumber[i] || '').replace(/-/g, '');
          const doc = recent.primaryDocument?.[i] || '';
          const items = Array.isArray(recent.items?.[i]) ? recent.items[i].join(', ') : '';
          actions.push({
            date: recent.filingDate[i],
            symbol: sym,
            companyName: name,
            type: 'SEC 8-K',
            description: `SEC Form 8-K${items ? ` (Items ${items})` : ''} — ${recent.primaryDocDescription?.[i] || 'Current Report'}`,
            url: acc && doc ? `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${acc}/${doc}` : undefined,
          });
          added++;
        }
      }
    } catch {}
  }));

  const filtered = actions
    .filter(a => typeFilter === 'all' || a.type.toLowerCase().includes(typeFilter))
    .sort((a, b) => b.date.localeCompare(a.date));

  const payload = { actions: filtered, fetchedAt: new Date().toISOString() };
  setCached(cacheKey, payload);
  return res.json(payload);
}

async function handleEarningsReleases(req: VercelRequest, res: VercelResponse) {
  const symbolQuery = String(req.query.symbol || '').trim().toUpperCase();
  const cacheKey = `earnings-releases:${symbolQuery || 'TOP'}`;
  const cached = getCached(cacheKey, 10 * 60 * 1000);
  if (cached) return res.json(cached);

  const defaultList: Array<[string, string, string]> = [
    ['NVDA', 'NVIDIA Corporation', '0001045810'],
    ['AAPL', 'Apple Inc.', '0000320193'],
    ['MSFT', 'Microsoft Corporation', '0000789019'],
    ['AMZN', 'Amazon.com, Inc.', '0001018724'],
    ['GOOGL', 'Alphabet Inc.', '0001652044'],
    ['META', 'Meta Platforms, Inc.', '0001326801'],
    ['TSLA', 'Tesla, Inc.', '0001318605'],
    ['AVGO', 'Broadcom Inc.', '0001730168'],
    ['NFLX', 'Netflix, Inc.', '0001065280'],
    ['AMD', 'Advanced Micro Devices', '0000002488'],
    ['COST', 'Costco Wholesale', '0000909832'],
    ['JPM', 'JPMorgan Chase & Co.', '0000019617'],
  ];

  let targets = defaultList;
  if (symbolQuery) {
    // Resolve custom ticker CIK via SEC company_tickers.json
    try {
      const tr = await fetch('https://www.sec.gov/files/company_tickers.json', {
        headers: SEC_HEADERS,
        signal: AbortSignal.timeout(6500),
      });
      if (tr.ok) {
        const j = await tr.json();
        const found = Object.values(j).find((e: any) => String(e?.ticker || '').toUpperCase() === symbolQuery) as any;
        if (found) {
          targets = [[symbolQuery, found.title || symbolQuery, String(found.cik_str).padStart(10, '0')]];
        } else {
          targets = [];
        }
      }
    } catch {
      targets = defaultList.filter(([s]) => s === symbolQuery);
    }
  }

  const releases: Array<{
    symbol: string;
    companyName: string;
    form: string;
    filingDate: string;
    reportDate: string;
    description: string;
    secUrl: string;
  }> = [];

  await Promise.allSettled(targets.map(async ([sym, name, cik]) => {
    try {
      const r = await fetch(`https://data.sec.gov/submissions/CIK${cik}.json`, {
        headers: SEC_HEADERS,
        signal: AbortSignal.timeout(6500),
      });
      if (!r.ok) return;
      const sub = await r.json();
      const recent = sub?.filings?.recent;
      if (!recent || !Array.isArray(recent.form)) return;
      const maxPerCompany = symbolQuery ? 12 : 4;
      let count = 0;
      for (let i = 0; i < recent.form.length && count < maxPerCompany; i++) {
        const form = String(recent.form[i] || '');
        const items: string[] = Array.isArray(recent.items?.[i]) ? recent.items[i] : [];
        const isEarnings8K = form === '8-K' && items.includes('2.02');
        const isPeriodic = form === '10-Q' || form === '10-K';
        if (!isEarnings8K && !isPeriodic) continue;

        const acc = String(recent.accessionNumber[i] || '').replace(/-/g, '');
        const doc = recent.primaryDocument?.[i] || '';
        const secUrl = acc && doc
          ? `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${acc}/${doc}`
          : `https://www.sec.gov/edgar/browse/?CIK=${cik}`;

        releases.push({
          symbol: sym,
          companyName: sub.name || name,
          form: isEarnings8K ? '8-K (Earnings Release)' : form,
          filingDate: recent.filingDate[i] || '',
          reportDate: recent.reportDate?.[i] || recent.filingDate[i] || '',
          description: isEarnings8K
            ? 'Официално тримесечно прессъобщение за финансови резултати (Item 2.02)'
            : form === '10-Q'
              ? 'Официален тримесечен финансов отчет (Form 10-Q)'
              : 'Официален годишен финансов отчет (Form 10-K)',
          secUrl,
        });
        count++;
      }
    } catch {}
  }));

  releases.sort((a, b) => b.filingDate.localeCompare(a.filingDate));
  const payload = { releases, fetchedAt: new Date().toISOString() };
  setCached(cacheKey, payload);
  return res.json(payload);
}

export async function handleStocksHubRequest(req: VercelRequest, res: VercelResponse, yahooFinance: any) {
  const url = req.url || '';
  try {
    if (url.includes('/stocks-hub/screener')) return await handleScreener(req, res);
    if (url.includes('/stocks-hub/compare')) return await handleCompare(req, res, yahooFinance);
    if (url.includes('/stocks-hub/search-assets')) return await handleSearchAssets(req, res, yahooFinance);
    if (url.includes('/stocks-hub/industries')) return await handleIndustries(req, res);
    if (url.includes('/stocks-hub/countries')) return await handleCountries(req, res);
    if (url.includes('/stocks-hub/exchanges')) return await handleExchanges(req, res);
    if (url.includes('/stocks-hub/list')) return await handleList(req, res);
    if (url.includes('/stocks-hub/top-stocks')) return await handleTopStocks(req, res);
    if (url.includes('/stocks-hub/earnings-calendar')) return await handleEarningsCalendar(req, res);
    if (url.includes('/stocks-hub/corporate-actions')) return await handleCorporateActions(req, res, yahooFinance);
    if (url.includes('/stocks-hub/earnings-releases')) return await handleEarningsReleases(req, res);
    return res.status(404).json({ error: 'Unknown stocks-hub endpoint' });
  } catch (err: any) {
    console.error('[StocksHub API Error]', url, err?.message || err);
    return res.status(500).json({ error: err?.message || 'Stocks Hub error' });
  }
}
