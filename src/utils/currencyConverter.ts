// Central Multi-Currency & Real-Time FX Conversion Engine for RayVes Capital Platform
// Supports: Native/AUTO (US in USD, European in EUR, Chinese in CNY, British in GBP),
// as well as global conversion into EUR (€), USD ($), CNY (¥), or GBP (£).

export type DisplayCurrency = 'AUTO' | 'EUR' | 'USD' | 'CNY' | 'GBP';

export interface FxRates {
  EUR_USD: number; // 1 EUR = X USD (e.g. 1.08)
  USD_CNY: number; // 1 USD = X CNY (e.g. 7.24)
  GBP_USD: number; // 1 GBP = X USD (e.g. 1.27)
  USD_HKD: number; // 1 USD = X HKD (e.g. 7.78)
  USD_JPY: number; // 1 USD = X JPY (e.g. 154.5)
  USD_CHF?: number; // 1 USD = X CHF (e.g. 0.88)
  USD_SEK?: number; // 1 USD = X SEK (e.g. 10.6)
  USD_DKK?: number; // 1 USD = X DKK (e.g. 6.9)
  USD_NOK?: number; // 1 USD = X NOK (e.g. 10.8)
  USD_CAD?: number; // 1 USD = X CAD (e.g. 1.38)
  USD_AUD?: number; // 1 USD = X AUD (e.g. 1.52)
  USD_PLN?: number; // 1 USD = X PLN (e.g. 3.98)
  source?: string;
  asOfDate?: string;
}

export const DEFAULT_FX_RATES: FxRates = {
  EUR_USD: 1.08,
  USD_CNY: 7.24,
  GBP_USD: 1.27,
  USD_HKD: 7.78,
  USD_JPY: 154.5,
  USD_CHF: 0.88,
  USD_SEK: 10.6,
  USD_DKK: 6.90,
  USD_NOK: 10.80,
  USD_CAD: 1.38,
  USD_AUD: 1.52,
  USD_PLN: 3.98,
};

let cachedLiveFxRates: FxRates = { ...DEFAULT_FX_RATES };

/**
 * Fetch live FX rates from the cross-validated ECB + Yahoo Finance endpoint (/api/fx-rates),
 * with automatic fallback to /api/stock-quotes if needed.
 */
export async function fetchLiveFxRates(): Promise<FxRates> {
  try {
    const fxRes = await fetch('/api/fx-rates', { cache: 'no-store' });
    if (fxRes.ok) {
      const fxData = await fxRes.json();
      const r = fxData?.rates;
      if (r && typeof r.EUR_USD === 'number' && r.EUR_USD > 0.5) {
        cachedLiveFxRates = {
          EUR_USD: r.EUR_USD,
          USD_CNY: typeof r.USD_CNY === 'number' && r.USD_CNY > 4.0 ? r.USD_CNY : cachedLiveFxRates.USD_CNY,
          GBP_USD: typeof r.GBP_USD === 'number' && r.GBP_USD > 0.7 ? r.GBP_USD : cachedLiveFxRates.GBP_USD,
          USD_HKD: typeof r.USD_HKD === 'number' && r.USD_HKD > 5.0 ? r.USD_HKD : cachedLiveFxRates.USD_HKD,
          USD_JPY: typeof r.USD_JPY === 'number' && r.USD_JPY > 80.0 ? r.USD_JPY : cachedLiveFxRates.USD_JPY,
          USD_CHF: typeof r.USD_CHF === 'number' && r.USD_CHF > 0.5 ? r.USD_CHF : cachedLiveFxRates.USD_CHF,
          USD_SEK: typeof r.USD_SEK === 'number' && r.USD_SEK > 5.0 ? r.USD_SEK : cachedLiveFxRates.USD_SEK,
          USD_DKK: typeof r.USD_DKK === 'number' && r.USD_DKK > 4.0 ? r.USD_DKK : cachedLiveFxRates.USD_DKK,
          USD_NOK: typeof r.USD_NOK === 'number' && r.USD_NOK > 5.0 ? r.USD_NOK : cachedLiveFxRates.USD_NOK,
          USD_CAD: typeof r.USD_CAD === 'number' && r.USD_CAD > 0.8 ? r.USD_CAD : cachedLiveFxRates.USD_CAD,
          USD_AUD: typeof r.USD_AUD === 'number' && r.USD_AUD > 0.8 ? r.USD_AUD : cachedLiveFxRates.USD_AUD,
          USD_PLN: typeof r.USD_PLN === 'number' && r.USD_PLN > 2.0 ? r.USD_PLN : cachedLiveFxRates.USD_PLN,
          source: fxData?.source || 'ECB + Yahoo Finance',
          asOfDate: fxData?.asOfDate,
        };
        return cachedLiveFxRates;
      }
    }

    const res = await fetch('/api/stock-quotes?symbols=EURUSD=X,USDCNY=X,GBPUSD=X,USDHKD=X,USDJPY=X,USDCHF=X,USDSEK=X', { cache: 'no-store' });
    if (!res.ok) return cachedLiveFxRates;
    const data = await res.json();
    const q = data?.quotes || {};

    const eurUsd = q['EURUSD=X']?.currentPrice;
    const usdCny = q['USDCNY=X']?.currentPrice;
    const gbpUsd = q['GBPUSD=X']?.currentPrice;
    const usdHkd = q['USDHKD=X']?.currentPrice;
    const usdJpy = q['USDJPY=X']?.currentPrice;
    const usdChf = q['USDCHF=X']?.currentPrice;
    const usdSek = q['USDSEK=X']?.currentPrice;

    cachedLiveFxRates = {
      ...cachedLiveFxRates,
      EUR_USD: typeof eurUsd === 'number' && eurUsd > 0.5 ? eurUsd : cachedLiveFxRates.EUR_USD,
      USD_CNY: typeof usdCny === 'number' && usdCny > 4.0 ? usdCny : cachedLiveFxRates.USD_CNY,
      GBP_USD: typeof gbpUsd === 'number' && gbpUsd > 0.7 ? gbpUsd : cachedLiveFxRates.GBP_USD,
      USD_HKD: typeof usdHkd === 'number' && usdHkd > 5.0 ? usdHkd : cachedLiveFxRates.USD_HKD,
      USD_JPY: typeof usdJpy === 'number' && usdJpy > 80.0 ? usdJpy : cachedLiveFxRates.USD_JPY,
      USD_CHF: typeof usdChf === 'number' && usdChf > 0.5 ? usdChf : cachedLiveFxRates.USD_CHF,
      USD_SEK: typeof usdSek === 'number' && usdSek > 5.0 ? usdSek : cachedLiveFxRates.USD_SEK,
    };
  } catch (e) {
    console.warn('Using fallback FX rates:', e);
  }
  return cachedLiveFxRates;
}

export function getCachedFxRates(): FxRates {
  return cachedLiveFxRates;
}

/**
 * Accurately identify native/trading currency of a stock
 * American: USD ($)
 * European: EUR (€)
 * Chinese (mainland/HK): CNY (¥) or HKD
 * British: GBP (£)
 * Japanese: JPY (¥)
 */
export function getStockNativeCurrency(stock?: { ticker?: string; currency?: string; companyName?: string } | null): string {
  if (!stock) return 'USD';
  
  // 1. Explicit currency from data / Yahoo / TradingView
  if (stock.currency) {
    const c = stock.currency.trim().toUpperCase();
    if (c === 'EUR') return 'EUR';
    if (c === 'USD') return 'USD';
    if (c === 'CNY' || c === 'RMB') return 'CNY';
    if (c === 'GBP' || c === 'GBX' || c === 'GBPENCE') return 'GBP';
    if (c === 'HKD') return 'HKD';
    if (c === 'JPY') return 'JPY';
    if (c === 'CHF') return 'CHF';
    if (c === 'SEK') return 'SEK';
    if (c === 'DKK') return 'DKK';
    if (c === 'NOK') return 'NOK';
  }

  const ticker = (stock.ticker || '').trim().toUpperCase();

  // 2. Chinese Mainland Exchanges (.SS Shanghai, .SZ Shenzhen, or 6-digit A-share tickers)
  if (
    ticker.endsWith('.SS') || ticker.endsWith('.SZ') ||
    ticker.startsWith('SHA:') || ticker.startsWith('SHE:') ||
    /^(00|30|60|68)\d{4}(\.(SZ|SS))?$/.test(ticker)
  ) {
    return 'CNY';
  }

  // 3. Hong Kong Exchange (.HK)
  if (ticker.endsWith('.HK') || ticker.startsWith('HKG:') || /^\d{4,5}\.HK$/.test(ticker)) {
    return 'HKD';
  }

  // 4a. Swiss & Nordic non-EUR European exchanges
  if (ticker.endsWith('.SW') || ticker.startsWith('SWX:')) {
    return 'CHF';
  }
  if (ticker.endsWith('.ST') || ticker.startsWith('STO:')) {
    return 'SEK';
  }
  if (ticker.endsWith('.CO') || ticker.startsWith('CPH:')) {
    return 'DKK';
  }
  if (ticker.endsWith('.OL') || ticker.startsWith('OSL:')) {
    return 'NOK';
  }

  // 4b. Eurozone exchanges & EUR-denominated plain tickers/ETFs
  if (
    ticker.endsWith('.DE') || ticker.endsWith('.F') || ticker.endsWith('.PA') ||
    ticker.endsWith('.AS') || ticker.endsWith('.MC') || ticker.endsWith('.MI') ||
    ticker.endsWith('.VI') || ticker.endsWith('.BR') || ticker.endsWith('.HE') ||
    ticker.endsWith('.LS') || ticker.endsWith('.SO') ||
    ticker.startsWith('ETR:') || ticker.startsWith('EPA:') ||
    ticker.startsWith('AMS:') || ticker.startsWith('BME:') || ticker.startsWith('BIT:') ||
    ticker.startsWith('EBR:') ||
    ['STMPA', 'VU', 'SXR8', 'JGPI', 'VHYL', 'XNAS', 'EUNL', 'VWCE', 'QDVE', 'IS3N', 'VGWD', '4GLD', 'MEUD'].includes(ticker)
  ) {
    return 'EUR';
  }

  // 5. UK exchanges (London)
  if (ticker.endsWith('.L') || ticker.endsWith('.LON') || ticker.startsWith('LON:') || ticker === 'BRBY') {
    return 'GBP';
  }

  // 6. Japan exchange (Tokyo)
  if (ticker.endsWith('.T') || ticker.startsWith('TYO:')) {
    return 'JPY';
  }

  // 7. Check by company name for prominent Chinese or European stocks if ticker is plain
  const name = (stock.companyName || '').toLowerCase();
  if (name.includes('kweichow moutai') || name.includes('byd co') || name.includes('contemporary amperex') || name.includes('ping an')) {
    return 'CNY';
  }
  if (name.includes('tencent') || name.includes('alibaba') && ticker.includes('9988')) {
    return 'HKD';
  }

  return 'USD';
}

/**
 * Returns symbol for currency
 */
export function getCurrencySymbol(curr: DisplayCurrency | string = 'EUR'): string {
  const c = curr.toUpperCase();
  if (c === 'EUR') return '€';
  if (c === 'USD') return '$';
  if (c === 'CNY' || c === 'RMB') return '¥';
  if (c === 'GBP' || c === 'GBX') return '£';
  if (c === 'HKD') return 'HK$';
  if (c === 'JPY') return '¥';
  if (c === 'CHF') return 'CHF ';
  if (c === 'SEK' || c === 'DKK' || c === 'NOK') return 'kr ';
  if (c === 'AUTO') return '🌐';
  return '$';
}

/**
 * Convert value from source currency to target display currency using live FX rates
 */
export function convertCurrency(
  val: number | null | undefined,
  fromCurr: string = 'USD',
  targetCurr: DisplayCurrency | string = 'EUR',
  ratesInput?: FxRates | number
): number {
  if (val === null || val === undefined || isNaN(val)) return 0;
  
  const from = fromCurr.toUpperCase();
  const target = targetCurr.toUpperCase();

  // If AUTO mode or identical currency, no conversion needed
  if (target === 'AUTO' || from === target) return val;

  const rates: FxRates = typeof ratesInput === 'number'
    ? { ...cachedLiveFxRates, EUR_USD: ratesInput > 0 ? ratesInput : cachedLiveFxRates.EUR_USD }
    : (ratesInput || cachedLiveFxRates);

  // 1. Convert source value to intermediate USD ($)
  let valInUsd = val;
  if (from === 'USD') {
    valInUsd = val;
  } else if (from === 'EUR') {
    valInUsd = val * rates.EUR_USD;
  } else if (from === 'GBP') {
    valInUsd = val * rates.GBP_USD;
  } else if (from === 'GBX' || from === 'GBPENCE') {
    valInUsd = (val / 100) * rates.GBP_USD;
  } else if (from === 'CNY' || from === 'RMB') {
    valInUsd = val / rates.USD_CNY;
  } else if (from === 'HKD') {
    valInUsd = val / rates.USD_HKD;
  } else if (from === 'JPY') {
    valInUsd = val / rates.USD_JPY;
  } else if (from === 'CHF') {
    valInUsd = val / (rates.USD_CHF || 0.88);
  } else if (from === 'SEK') {
    valInUsd = val / (rates.USD_SEK || 10.6);
  } else if (from === 'DKK') {
    valInUsd = val / (rates.USD_DKK || 6.9);
  } else if (from === 'NOK') {
    valInUsd = val / (rates.USD_NOK || 10.8);
  } else if (from === 'CAD') {
    valInUsd = val / (rates.USD_CAD || 1.38);
  } else if (from === 'AUD') {
    valInUsd = val / (rates.USD_AUD || 1.52);
  } else if (from === 'PLN') {
    valInUsd = val / (rates.USD_PLN || 3.98);
  } else if (from === 'BGN') {
    valInUsd = (val / 1.95583) * rates.EUR_USD;
  }

  // 2. Convert USD to target currency
  if (target === 'USD') {
    return valInUsd;
  }
  if (target === 'EUR') {
    return valInUsd / rates.EUR_USD;
  }
  if (target === 'CNY' || target === 'RMB') {
    return valInUsd * rates.USD_CNY;
  }
  if (target === 'GBP') {
    return valInUsd / rates.GBP_USD;
  }
  if (target === 'HKD') {
    return valInUsd * rates.USD_HKD;
  }
  if (target === 'JPY') {
    return valInUsd * rates.USD_JPY;
  }

  return valInUsd;
}

/**
 * Format currency amount with symbol and fixed decimals
 */
export function formatCurrencyAmount(
  val: number | null | undefined,
  curr: DisplayCurrency | string = 'EUR',
  decimals: number = 2
): string {
  if (val === null || val === undefined || isNaN(val)) return '-';
  const sym = getCurrencySymbol(curr);
  return `${sym}${Number(val).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  })}`;
}

/**
 * Formats large market cap numbers (T, B, M) in the active currency
 */
export function formatCurrencyMarketCap(
  val: number | null | undefined,
  fromCurr: string = 'USD',
  targetCurr: DisplayCurrency | string = 'EUR',
  ratesInput?: FxRates | number
): string {
  if (val === null || val === undefined || isNaN(val) || val <= 0) return '—';
  
  const effectiveTarget = targetCurr === 'AUTO' ? fromCurr : targetCurr;
  const converted = convertCurrency(val, fromCurr, effectiveTarget, ratesInput);
  const sym = getCurrencySymbol(effectiveTarget);

  if (converted >= 1e12) {
    return `${sym}${(converted / 1e12).toFixed(2)}T`;
  }
  if (converted >= 1e9) {
    return `${sym}${(converted / 1e9).toFixed(2)}B`;
  }
  if (converted >= 1e6) {
    return `${sym}${(converted / 1e6).toFixed(1)}M`;
  }
  return `${sym}${Math.round(converted).toLocaleString()}`;
}
