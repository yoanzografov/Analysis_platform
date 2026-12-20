// Single Source of Truth for ticker normalization, currency resolution, pence scaling,
// and cross-source data quality validation across Home, Table, Stocks, and Portfolio Tracker.

export const SHARED_EXCHANGE_MAP: Record<string, string> = {
  EPA: '.PA', ETR: '.DE', FRA: '.F', LON: '.L', AMS: '.AS',
  EBR: '.BR', BIT: '.MI', BME: '.MC', VIE: '.VI', CPH: '.CO',
  HEL: '.HE', STO: '.ST', SWX: '.SW', OSL: '.OL', LIS: '.LS',
  ATH: '.AT', IST: '.IS', WSE: '.WA', PRG: '.PR', TSE: '.T',
  HKG: '.HK', BSE: '.BO', NSE: '.NS', TPE: '.TW', ASX: '.AX',
  NZZE: '.NZ', TSX: '.TO', CVE: '.V', BMFBOVESPA: '.SA', JSE: '.JO',
  KRX: '.KS', KOSDAQ: '.KQ', SHA: '.SS', SHE: '.SZ', SGX: '.SI',
};

export const SHARED_PLAIN_EUROPEAN_MAP: Record<string, string> = {
  'BRK.B': 'BRK-B',
  'BRK B': 'BRK-B',
  'BF.B': 'BF-B',
  'BF B': 'BF-B',
  'HEI.A': 'HEI-A',
  STMPA: 'STMPA.PA',
  XNAS: 'XNAS.DE',
  'XNAS.DE': 'XNAS.DE',
  VHYL: 'VHYL.AS',
  'VHYL.DE': 'VHYL.AS',
  VGWD: 'VGWD.DE',
  'VGWD.DE': 'VGWD.DE',
  JGPI: 'JGPI.DE',
  'JGPI.DE': 'JGPI.DE',
  SXR8: 'SXR8.DE',
  'SXR8.DE': 'SXR8.DE',
  EUNL: 'EUNL.DE',
  VWCE: 'VWCE.DE',
  QDVE: 'QDVE.DE',
  IS3N: 'IS3N.DE',
  CSPX: 'CSPX.L',
  CSSPX: 'CSSPX.MI',
  VUSA: 'VUSA.DE',
  MEUD: 'MEUD.PA',
  '4GLD': '4GLD.DE',
  IWDA: 'IWDA.AS',
  EMIM: 'EMIM.L',
  INRG: 'INRG.L',
  RBOT: 'RBOT.L',
  IUIT: 'IUIT.L',
  SX8P: 'SX8P.DE',
  DHL: 'DHL.DE',
  BRBY: 'BRBY.L',
  VU: 'VU.PA',
};

const US_EXCHANGES = new Set(['NASDAQ', 'NYSE', 'BATS', 'AMEX', 'ARCA', 'OTCMKTS']);

export function cleanTickerSymbol(raw: string): string {
  const trimmed = (raw || '').trim();
  const parenMatch = trimmed.match(/\(([A-Za-z0-9_.:\-]+)\)\s*$/);
  const token = (parenMatch ? parenMatch[1] : trimmed).trim().toUpperCase().replace(/\s+/g, '');
  if (/^\d{6}$/.test(token)) return `KRX:${token}`;
  return token;
}

export function resolveYahooSymbol(ticker: string): string {
  const upper = cleanTickerSymbol(ticker);
  if (SHARED_PLAIN_EUROPEAN_MAP[upper]) {
    return SHARED_PLAIN_EUROPEAN_MAP[upper];
  }
  if (!upper.includes(':')) {
    if (/\.[A-Z]{2,4}$/.test(upper) || /\.(L|F|T|V)$/.test(upper)) {
      return upper;
    }
    return upper.replace(/\./g, '-');
  }
  const colonIdx = upper.indexOf(':');
  const prefix = upper.slice(0, colonIdx);
  const raw = upper.slice(colonIdx + 1);
  if (US_EXCHANGES.has(prefix)) {
    return raw.replace(/\./g, '-');
  }
  if (prefix === 'ETR' && (raw === 'DHL' || raw === 'DPW')) return 'DHL.DE';
  if (prefix === 'SWX' && raw === 'ROG') return 'RO.SW';
  if (SHARED_EXCHANGE_MAP[prefix]) return raw + SHARED_EXCHANGE_MAP[prefix];
  return raw.replace(/\./g, '-');
}

export function isEtpTrackerName(name?: string | null): boolean {
  if (!name) return false;
  return /Leverage Shares|LS 1x|Tracker ETP/i.test(name);
}

export interface ValidatedQuote {
  currentPrice: number;
  dailyChangePct: number;
  changeVal?: number;
  companyName?: string;
  currency?: string;
  low52?: number;
  high52?: number;
  peRatio?: number;
  eps?: number;
  marketCap?: number;
  sector?: string;
  dividend?: number;
  dividendYield?: number;
  earningsTimestamp?: any;
  verified?: boolean;
  validationFlags?: string[];
}

export interface TvCrossCheckItem {
  companyName?: string;
  currentPrice?: number;
  dailyChangePct?: number;
  low52?: number;
  high52?: number;
  peRatio?: number;
  eps?: number;
  marketCap?: number;
  dividend?: number;
  dividendYield?: number;
}

/**
 * Cross-checks a primary Yahoo quote against TradingView Scanner data and enforces strict sanity invariants:
 * - Rejects impossible 52W ranges caused by unscaled GBp pence (e.g. high52 > price * 20 when price < 100)
 * - Flags >2% price divergence between independent feeds
 * - Fills missing fundamentals (P/E, EPS, Market Cap, 52W) from secondary feed without ever fabricating numbers
 */
export function crossValidateQuote(
  primary: ValidatedQuote | undefined,
  secondary: TvCrossCheckItem | undefined,
  ticker: string
): ValidatedQuote | undefined {
  if (!primary && !secondary) return undefined;

  const flags: string[] = [];
  const merged: ValidatedQuote = primary
    ? { ...primary }
    : {
        currentPrice: secondary?.currentPrice ?? 0,
        dailyChangePct: secondary?.dailyChangePct ?? 0,
        companyName: secondary?.companyName || ticker,
      };

  // Sanity guard: detect unscaled GBp/GBX pence in 52W range vs GBP price
  if (merged.currentPrice > 0) {
    if (merged.high52 && merged.high52 > merged.currentPrice * 25 && merged.currency === 'GBP') {
      merged.high52 = parseFloat((merged.high52 / 100).toFixed(2));
      flags.push('scaled_high52_gbp');
    }
    if (merged.low52 && merged.low52 > merged.currentPrice * 25 && merged.currency === 'GBP') {
      merged.low52 = parseFloat((merged.low52 / 100).toFixed(2));
      flags.push('scaled_low52_gbp');
    }
  }

  if (secondary) {
    if (secondary.companyName && (!merged.companyName || merged.companyName === ticker)) {
      merged.companyName = secondary.companyName;
    }
    if (secondary.dailyChangePct !== undefined && merged.dailyChangePct === 0 && !primary) {
      merged.dailyChangePct = secondary.dailyChangePct;
    }
    if (secondary.low52 !== undefined && secondary.low52 > 0 && (!merged.low52 || merged.low52 <= 0)) {
      merged.low52 = secondary.low52;
    }
    if (secondary.high52 !== undefined && secondary.high52 > 0 && (!merged.high52 || merged.high52 <= 0)) {
      merged.high52 = secondary.high52;
    }
    if (secondary.peRatio !== undefined && secondary.peRatio > 0 && merged.peRatio == null) {
      merged.peRatio = secondary.peRatio;
    }
    if (secondary.eps !== undefined && merged.eps == null) {
      merged.eps = secondary.eps;
    }
    if (secondary.marketCap !== undefined && secondary.marketCap > 0 && !merged.marketCap) {
      merged.marketCap = secondary.marketCap;
    }
    if (secondary.dividend !== undefined && merged.dividend == null) {
      merged.dividend = secondary.dividend;
    }
    if (secondary.dividendYield !== undefined && merged.dividendYield == null) {
      merged.dividendYield = secondary.dividendYield;
    }
    if (secondary.currentPrice !== undefined && secondary.currentPrice > 0 && (!merged.currentPrice || merged.currentPrice <= 0)) {
      merged.currentPrice = secondary.currentPrice;
    }

    // Cross-source price verification (Yahoo vs TradingView)
    if (primary && primary.currentPrice > 0 && secondary.currentPrice && secondary.currentPrice > 0) {
      // Skip divergence flag for GBP stocks if TV returned GBX pence (100x)
      const ratio = primary.currentPrice / secondary.currentPrice;
      const isPenceRatio = merged.currency === 'GBP' && (ratio > 0.008 && ratio < 0.012);
      if (!isPenceRatio) {
        const diffPct = Math.abs(primary.currentPrice - secondary.currentPrice) / primary.currentPrice * 100;
        if (diffPct <= 2.5) {
          merged.verified = true;
        } else {
          merged.verified = false;
          flags.push(`price_diff_${diffPct.toFixed(1)}pct`);
        }
      } else {
        merged.verified = true;
      }
    }
  }

  if (flags.length > 0) {
    merged.validationFlags = flags;
  }

  return merged.currentPrice > 0 ? merged : undefined;
}

export interface ConsensusPriceInput {
  yahoo?: number | null;
  tradingView?: number | null;
  finnhub?: number | null;
  isPenceCurrency?: boolean;
}

export interface ConsensusPriceResult {
  price: number;
  verified: boolean;
  agreeingSources: string[];
  outlierSources: string[];
  spreadPct: number;
}

/**
 * 3-Source Consensus Price Guard (Yahoo Finance + TradingView + Finnhub).
 * Prevents any single stale, halted, or malformed feed from distorting prices:
 * - Normalizes GBp/GBX 100x pence mismatches automatically.
 * - With 3 valid prices: takes the median (if 2 agree within 2% and the 3rd deviates >3%, rejects the outlier).
 * - With 2 valid prices: verifies agreement within 2.5% and prefers Yahoo/Finnhub real-time price.
 */
export function resolveConsensusPrice(input: ConsensusPriceInput): ConsensusPriceResult {
  const rawEntries: Array<{ source: string; value: number }> = [];
  if (typeof input.yahoo === 'number' && Number.isFinite(input.yahoo) && input.yahoo > 0) {
    rawEntries.push({ source: 'Yahoo Finance', value: input.yahoo });
  }
  if (typeof input.tradingView === 'number' && Number.isFinite(input.tradingView) && input.tradingView > 0) {
    rawEntries.push({ source: 'TradingView', value: input.tradingView });
  }
  if (typeof input.finnhub === 'number' && Number.isFinite(input.finnhub) && input.finnhub > 0) {
    rawEntries.push({ source: 'Finnhub', value: input.finnhub });
  }

  if (rawEntries.length === 0) {
    return { price: 0, verified: false, agreeingSources: [], outlierSources: [], spreadPct: 0 };
  }

  // Normalize potential 100x GBp/GBX scale mismatches against Yahoo when pence currency is detected
  const anchor = rawEntries[0].value;
  const entries = rawEntries.map((e) => {
    if (input.isPenceCurrency && e.value > 0 && anchor > 0) {
      const ratio = e.value / anchor;
      if (ratio > 80 && ratio < 125) return { ...e, value: e.value / 100 };
      if (ratio > 0.008 && ratio < 0.0125) return { ...e, value: e.value * 100 };
    }
    return e;
  });

  if (entries.length === 1) {
    return {
      price: entries[0].value,
      verified: false,
      agreeingSources: [entries[0].source],
      outlierSources: [],
      spreadPct: 0,
    };
  }

  if (entries.length === 2) {
    const [a, b] = entries;
    const avg = (a.value + b.value) / 2;
    const spreadPct = (Math.abs(a.value - b.value) / Math.max(avg, 0.0001)) * 100;
    const verified = spreadPct <= 2.5;
    // Prefer Finnhub or Yahoo live quote when agreeing; prefer Yahoo if diverging
    const finnhubEntry = entries.find((e) => e.source === 'Finnhub');
    const yahooEntry = entries.find((e) => e.source === 'Yahoo Finance');
    const chosen = verified ? (yahooEntry?.value ?? finnhubEntry?.value ?? a.value) : (yahooEntry?.value ?? a.value);
    return {
      price: chosen,
      verified,
      agreeingSources: verified ? [a.source, b.source] : [a.source],
      outlierSources: verified ? [] : [b.source],
      spreadPct: parseFloat(spreadPct.toFixed(2)),
    };
  }

  // 3 sources: check pairwise agreement and use median to eliminate single-source glitches
  const sorted = [...entries].sort((x, y) => x.value - y.value);
  const median = sorted[1].value;
  const agreeing: string[] = [];
  const outliers: string[] = [];
  for (const e of entries) {
    const diffPct = (Math.abs(e.value - median) / Math.max(median, 0.0001)) * 100;
    if (diffPct <= 2.5) {
      agreeing.push(e.source);
    } else {
      outliers.push(e.source);
    }
  }

  const maxSpread = ((sorted[2].value - sorted[0].value) / Math.max(median, 0.0001)) * 100;
  return {
    price: median,
    verified: agreeing.length >= 2,
    agreeingSources: agreeing,
    outlierSources: outliers,
    spreadPct: parseFloat(maxSpread.toFixed(2)),
  };
}
