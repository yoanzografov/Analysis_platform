/**
 * 100% Real Dividend Data Engine (StockAnalysis + Yahoo Finance chart events + real Cash Flow buybacks).
 * Zero fabricated payouts, zero synthetic dates, zero hardcoded overrides.
 */

import * as cheerio from 'cheerio';

export interface DividendPayoutRecord {
  date: string;        // Formatted Ex-Dividend Date, e.g. "10 Ное 2026"
  rawDate?: string;    // "2026-11-10"
  amount: string;      // "$0.2600" or "€2.5000"
  cashAmount?: number; // 0.26
  recordDate?: string; // Real record date from exchange/StockAnalysis, or "—"
  payDate?: string;    // Real pay date from exchange/StockAnalysis, or "—"
  type: string;        // "Редовен", "Годишен", "Полугодишен", "Месечен", "Специален"
}

export interface DividendAnnualRecord {
  year: string;
  amount: number;
  growth?: number | null;
}

export interface StockDividendsSection {
  dividendYield: number | null;
  dividendRate: number | null;
  payoutRatio: number | null;
  fiveYearAvgYield: number | null;
  exDividendDate: string;
  dividendDate: string;
  frequency: string;
  payoutFrequency?: string;
  dividendGrowth1Y?: number | null;
  growthYears?: number;
  buybackYield?: number | null;
  shareholderYield?: number | null;
  narrative?: string;
  source?: string;
  payouts: Array<DividendPayoutRecord>;
  annualHistory?: Array<DividendAnnualRecord>;
}

export interface StockAnalysisDividendResult {
  dividendYield: number | null;
  dividendRate: number | null;
  payoutRatio: number | null;
  dividendGrowth1Y: number | null;
  growthYears: number | null;
  buybackYield: number | null;
  exDividendDate: string | null;
  payDate: string | null;
  frequency: string | null;
  payouts: Array<{
    exDate: string;
    cashAmount: number;
    recordDate?: string | null;
    payDate?: string | null;
    currency?: string;
  }>;
}

const BG_MONTHS_SHORT = ['Яну', 'Фев', 'Мар', 'Апр', 'Май', 'Юни', 'Юли', 'Авг', 'Сеп', 'Окт', 'Ное', 'Дек'];
const BG_MONTHS_FULL = [
  'януари', 'февруари', 'март', 'април', 'май', 'юни',
  'юли', 'август', 'септември', 'октомври', 'ноември', 'декември'
];

export function formatBgDate(dateInput: string | Date | number | null | undefined, formatType: 'short' | 'full' = 'short'): string {
  if (!dateInput) return '—';
  let d: Date;
  if (dateInput instanceof Date) {
    d = dateInput;
  } else if (typeof dateInput === 'number') {
    d = new Date(dateInput < 1e12 ? dateInput * 1000 : dateInput);
  } else {
    const trimmed = String(dateInput).trim();
    if (!trimmed || trimmed === '—' || trimmed === '-' || trimmed === 'n/a' || trimmed === 'N/A') return '—';
    d = new Date(trimmed);
  }
  if (isNaN(d.getTime())) return String(dateInput);

  const day = d.getUTCDate();
  const monthIdx = d.getUTCMonth();
  const year = d.getUTCFullYear();

  if (formatType === 'full') {
    return `${day} ${BG_MONTHS_FULL[monthIdx]} ${year}`;
  }
  return `${day} ${BG_MONTHS_SHORT[monthIdx]} ${year}`;
}

function toIsoDateStr(input: string | Date | number): string | null {
  let d: Date;
  if (input instanceof Date) {
    d = input;
  } else if (typeof input === 'number') {
    d = new Date(input < 1e12 ? input * 1000 : input);
  } else {
    const s = String(input).trim();
    if (!s || s === '—' || s === '-' || s === 'n/a' || s === 'N/A') return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    d = new Date(s);
  }
  if (isNaN(d.getTime())) return null;
  return d.toISOString().split('T')[0];
}

const US_PREFIXES = new Set(['NASDAQ', 'NYSE', 'NYSEARCA', 'NYSEAMERICAN', 'AMEX', 'BATS', 'OTC', 'OTCMKTS']);
const PREFIX_TO_SA_EXCH: Record<string, string> = {
  ETR: 'etr', XETR: 'etr', FRA: 'fra', LON: 'lon', LSE: 'lon',
  EPA: 'epa', SWX: 'swx', AMS: 'ams', BIT: 'bit', TYO: 'tyo', TSE: 'tyo',
  TSX: 'tsx', HKG: 'hkg', ASX: 'asx', STO: 'sto', CPH: 'cph', HEL: 'hel',
  OSL: 'osl', BME: 'bme', NSE: 'nse', KRX: 'krx', KOSDAQ: 'kosdaq',
  TPE: 'tpe', VIE: 'vie', EBR: 'ebr', WSE: 'wse', SGX: 'sgx', JSE: 'jse',
};
const SUFFIX_TO_SA_EXCH: Record<string, string> = {
  DE: 'etr', F: 'fra', L: 'lon', PA: 'epa', SW: 'swx', AS: 'ams',
  MI: 'bit', T: 'tyo', TO: 'tsx', HK: 'hkg', AX: 'asx', ST: 'sto',
  CO: 'cph', HE: 'hel', OL: 'osl', MC: 'bme', NS: 'nse', KS: 'krx',
  KQ: 'kosdaq', TW: 'tpe', VI: 'vie', BR: 'ebr', WA: 'wse', SI: 'sgx',
};
const PLAIN_SA_EXCH: Record<string, { exch: string; sym: string }> = {
  BRBY: { exch: 'lon', sym: 'BRBY' },
  STMPA: { exch: 'epa', sym: 'STMPA' },
  VU: { exch: 'epa', sym: 'VU' },
  DHL: { exch: 'etr', sym: 'DHL' },
};

function buildStockAnalysisDividendUrl(rawTicker: string): string {
  const clean = rawTicker.trim().toUpperCase();
  if (PLAIN_SA_EXCH[clean]) {
    const { exch, sym } = PLAIN_SA_EXCH[clean];
    return `https://stockanalysis.com/quote/${exch}/${encodeURIComponent(sym)}/dividend/`;
  }
  if (clean.includes(':')) {
    const [exch, sym] = clean.split(':');
    if (US_PREFIXES.has(exch)) {
      return `https://stockanalysis.com/stocks/${encodeURIComponent(sym.replace(/-/g, '.').toLowerCase())}/dividend/`;
    }
    const saExch = PREFIX_TO_SA_EXCH[exch];
    if (saExch) {
      return `https://stockanalysis.com/quote/${saExch}/${encodeURIComponent(sym)}/dividend/`;
    }
  }
  if (clean.includes('.')) {
    const dotIdx = clean.lastIndexOf('.');
    const base = clean.slice(0, dotIdx);
    const suffix = clean.slice(dotIdx + 1);
    const saExch = SUFFIX_TO_SA_EXCH[suffix];
    if (saExch && !(suffix === 'B' || suffix === 'A')) {
      return `https://stockanalysis.com/quote/${saExch}/${encodeURIComponent(base)}/dividend/`;
    }
    return `https://stockanalysis.com/stocks/${encodeURIComponent(clean.toLowerCase())}/dividend/`;
  }
  return `https://stockanalysis.com/stocks/${encodeURIComponent(clean.replace(/-/g, '.').toLowerCase())}/dividend/`;
}

function parseNumLoose(str?: string | null): number | null {
  if (!str) return null;
  const cleaned = str.replace(/[,%$€£¥\s]/g, '').replace(/CHF|SEK|DKK|NOK|GBp|GBX|USD|EUR|GBP/gi, '').trim();
  if (!cleaned || cleaned === '-' || cleaned === '—' || cleaned.toLowerCase() === 'n/a') return null;
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
}

const saDivCache = new Map<string, { data: StockAnalysisDividendResult | null; ts: number }>();

/**
 * Fetches real, verified dividend history (exact Ex-Dividend Date, Cash Amount, Record Date, Pay Date,
 * Yield, Annual Dividend, Payout Ratio, Frequency, Dividend Growth, Buyback Yield) from StockAnalysis.
 */
export async function fetchStockAnalysisDividends(rawTicker: string): Promise<StockAnalysisDividendResult | null> {
  const key = rawTicker.trim().toUpperCase();
  if (!key) return null;

  const cached = saDivCache.get(key);
  if (cached && (Date.now() - cached.ts < 30 * 60 * 1000)) {
    return cached.data;
  }

  const url = buildStockAnalysisDividendUrl(key);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(4000),
    });

    if (!res.ok) {
      saDivCache.set(key, { data: null, ts: Date.now() });
      return null;
    }

    const html = await res.text();
    const $ = cheerio.load(html);

    // 1. Parse summary info cards (Dividend Yield, Annual Dividend, Ex-Dividend Date, Payout Frequency, Payout Ratio, Dividend Growth, Buyback Yield)
    const cardMap: Record<string, string> = {};
    $('div').each((_, el) => {
      const children = $(el).children();
      if (children.length === 2) {
        const label = $(children[0]).text().trim();
        const val = $(children[1]).text().trim();
        if (
          label &&
          val &&
          label.length < 40 &&
          val.length < 40 &&
          /^(Dividend Yield|Annual Dividend|Ex-Dividend Date|Payout Frequency|Payout Ratio|Dividend Growth|Buyback Yield|Shareholder Yield|Pay Date|Years of Growth)$/i.test(label)
        ) {
          cardMap[label.toLowerCase()] = val;
        }
      }
    });

    // Also parse key-value table rows if present
    $('table tr').each((_, tr) => {
      const cells = $(tr).find('td, th');
      if (cells.length === 2) {
        const k = $(cells[0]).text().trim().toLowerCase();
        const v = $(cells[1]).text().trim();
        if (/^(dividend yield|annual dividend|ex-dividend date|payout frequency|payout ratio|dividend growth|buyback yield|shareholder yield)$/.test(k)) {
          if (!cardMap[k]) cardMap[k] = v;
        }
      }
    });

    // 2. Parse Dividend History Table (Ex-Dividend Date | Cash Amount | Record Date | Pay Date)
    const payouts: StockAnalysisDividendResult['payouts'] = [];
    $('table').each((_, tbl) => {
      const headers = $(tbl)
        .find('thead th')
        .map((__, th) => $(th).text().trim().toLowerCase())
        .get();
      const exIdx = headers.findIndex(h => h.includes('ex-dividend') || h === 'ex-date');
      const amtIdx = headers.findIndex(h => h.includes('cash amount') || h === 'amount' || h === 'dividend');
      if (exIdx === -1 || amtIdx === -1) return;

      const recIdx = headers.findIndex(h => h.includes('record'));
      const payIdx = headers.findIndex(h => h.includes('pay'));

      $(tbl).find('tbody tr').each((__, tr) => {
        const tds = $(tr).find('td');
        if (tds.length <= Math.max(exIdx, amtIdx)) return;
        const exRaw = $(tds[exIdx]).text().trim();
        const amtRaw = $(tds[amtIdx]).text().trim();
        const recRaw = recIdx >= 0 && tds.length > recIdx ? $(tds[recIdx]).text().trim() : null;
        const payRaw = payIdx >= 0 && tds.length > payIdx ? $(tds[payIdx]).text().trim() : null;

        const isoEx = toIsoDateStr(exRaw);
        const amtVal = parseNumLoose(amtRaw);
        if (isoEx && amtVal != null && amtVal > 0) {
          payouts.push({
            exDate: isoEx,
            cashAmount: amtVal,
            recordDate: recRaw ? toIsoDateStr(recRaw) : null,
            payDate: payRaw ? toIsoDateStr(payRaw) : null,
          });
        }
      });
    });

    const freqRaw = cardMap['payout frequency'] || null;
    let frequencyBg: string | null = null;
    if (freqRaw) {
      const fl = freqRaw.toLowerCase();
      if (fl.includes('quarter')) frequencyBg = 'Тримесечно';
      else if (fl.includes('month')) frequencyBg = 'Месечно';
      else if (fl.includes('semi') || fl.includes('biannual')) frequencyBg = 'Полугодишно';
      else if (fl.includes('annual') || fl.includes('year')) frequencyBg = 'Годишно';
    }

    const result: StockAnalysisDividendResult = {
      dividendYield: parseNumLoose(cardMap['dividend yield']),
      dividendRate: parseNumLoose(cardMap['annual dividend']),
      payoutRatio: parseNumLoose(cardMap['payout ratio']),
      dividendGrowth1Y: parseNumLoose(cardMap['dividend growth']),
      growthYears: parseNumLoose(cardMap['years of growth']),
      buybackYield: parseNumLoose(cardMap['buyback yield']),
      exDividendDate: cardMap['ex-dividend date'] ? toIsoDateStr(cardMap['ex-dividend date']) : null,
      payDate: cardMap['pay date'] ? toIsoDateStr(cardMap['pay date']) : null,
      frequency: frequencyBg,
      payouts,
    };

    // Only accept if we got either real payouts or at least one summary card
    const hasUseful =
      result.payouts.length > 0 ||
      result.dividendYield != null ||
      result.dividendRate != null ||
      result.buybackYield != null;

    const finalRes = hasUseful ? result : null;
    saDivCache.set(key, { data: finalRes, ts: Date.now() });
    return finalRes;
  } catch {
    saDivCache.set(key, { data: null, ts: Date.now() });
    return null;
  }
}

export function buildDividendsData(params: {
  ticker: string;
  companyName: string;
  currentPrice: number;
  marketCap: number;
  yfSummary?: any;
  yfQuote?: any;
  chartEventsDividends?: Array<{ amount: number; date: Date | string | number }> | Record<string, { amount: number; date: Date | string | number }>;
  saDividends?: StockAnalysisDividendResult | null;
  realBuybacks?: number | null;
  currency?: string;
  currencySymbol?: string;
  isPenceQuote?: boolean;
}): StockDividendsSection {
  const {
    ticker,
    companyName,
    currentPrice,
    marketCap,
    yfSummary,
    yfQuote,
    chartEventsDividends,
    saDividends,
    realBuybacks = null,
    currency = 'USD',
    currencySymbol,
    isPenceQuote = false,
  } = params;

  const currSym = currencySymbol || (currency === 'EUR' ? '€' : (currency === 'GBP' || currency === 'GBX' ? '£' : (currency === 'CHF' ? 'CHF ' : (currency === 'SEK' ? 'kr ' : '$'))));
  const penceDiv = isPenceQuote ? 100 : 1;

  const summaryDetail = yfSummary?.summaryDetail;
  const defaultKeyStats = yfSummary?.defaultKeyStatistics;

  // 1. Collect REAL historical payout events (Priority 1: StockAnalysis with exact Record/Pay dates; Priority 2: Yahoo chart events)
  interface NormalizedPayout {
    isoDate: string;
    dateObj: Date;
    amount: number;
    recordDateIso: string | null;
    payDateIso: string | null;
  }

  let normalizedEvents: NormalizedPayout[] = [];
  let sourceLabel = 'Yahoo Finance';

  // Parse StockAnalysis payouts (exact Ex-Date, Cash Amount, Record Date, Pay Date — usually latest ~20 payouts)
  const saEvents: NormalizedPayout[] = (saDividends && saDividends.payouts.length > 0)
    ? saDividends.payouts
        .map(p => ({
          isoDate: p.exDate,
          dateObj: new Date(`${p.exDate}T12:00:00Z`),
          amount: p.cashAmount,
          recordDateIso: p.recordDate || null,
          payDateIso: p.payDate || null,
        }))
        .filter(p => !isNaN(p.dateObj.getTime()) && p.amount > 0)
    : [];

  // Parse Yahoo Finance chart dividend events (full 15+ year split-adjusted history since 2010)
  const yfEvents: NormalizedPayout[] = chartEventsDividends
    ? (Array.isArray(chartEventsDividends) ? chartEventsDividends : Object.values(chartEventsDividends))
        .filter(e => e && typeof e.amount === 'number' && Number.isFinite(e.amount) && e.amount > 0 && e.date)
        .map(e => {
          const iso = toIsoDateStr(e.date);
          const scaledAmt = isPenceQuote && e.amount > currentPrice * 5 ? e.amount / 100 : e.amount;
          return iso
            ? {
                isoDate: iso,
                dateObj: new Date(`${iso}T12:00:00Z`),
                amount: parseFloat(scaledAmt.toFixed(4)),
                recordDateIso: null,
                payDateIso: null,
              }
            : null;
        })
        .filter((x): x is NormalizedPayout => x !== null && !isNaN(x.dateObj.getTime()))
    : [];

  if (saEvents.length > 0) {
    sourceLabel = yfEvents.length > saEvents.length ? 'StockAnalysis + Yahoo Finance' : 'StockAnalysis';
    // Start with StockAnalysis (preserves exact Record Date & Pay Date)
    normalizedEvents = [...saEvents];
    // Backfill older historical payouts from Yahoo Finance (prior to StockAnalysis window) so full-year sums, 1Y growth, and consecutive growth years are 100% exact (especially for monthly payers like O!)
    const saDateMsList = saEvents.map(e => e.dateObj.getTime());
    for (const ye of yfEvents) {
      const yMs = ye.dateObj.getTime();
      // Skip if StockAnalysis already has this payout within ±5 days
      const overlapsSa = saDateMsList.some(sMs => Math.abs(sMs - yMs) <= 5 * 86400_000);
      if (!overlapsSa) {
        normalizedEvents.push(ye);
      }
    }
  } else {
    normalizedEvents = [...yfEvents];
  }

  normalizedEvents.sort((a, b) => b.dateObj.getTime() - a.dateObj.getTime());

  // Deduplicate identical ex-dates (keep first)
  const seenDates = new Set<string>();
  normalizedEvents = normalizedEvents.filter(e => {
    if (seenDates.has(e.isoDate)) return false;
    seenDates.add(e.isoDate);
    return true;
  });

  // 2. Real Buyback Yield (ONLY from real StockAnalysis Buyback Yield or real Cash Flow share repurchases — NEVER fabricated!)
  let buybackYield: number | null = null;
  if (saDividends?.buybackYield != null && Number.isFinite(saDividends.buybackYield)) {
    buybackYield = parseFloat(saDividends.buybackYield.toFixed(2));
  } else if (realBuybacks != null && Number.isFinite(realBuybacks) && marketCap > 0) {
    // In cash flow statements, share repurchases are negative outflows (e.g. -95B -> +95B bought back)
    const absBuyback = realBuybacks < 0 ? Math.abs(realBuybacks) : realBuybacks;
    buybackYield = parseFloat(((absBuyback / marketCap) * 100).toFixed(2));
  }

  // 3. Determine real annual dividend rate (strictly from real feeds, NEVER hardcoded)
  // Note: For London (.L) stocks quoted in GBp pence, Yahoo sometimes returns dividendRate already in GBP (£0.25)
  // and sometimes in GBp pence (25p). Only divide by 100 if the rate exceeds 50% of the £ share price (impossible yield -> pence).
  const normalizeYfDivRate = (v: any): number | null => {
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return null;
    if (isPenceQuote && currentPrice > 0 && v > currentPrice * 0.5) {
      return v / 100;
    }
    return v;
  };
  const yfRateRaw =
    normalizeYfDivRate(summaryDetail?.dividendRate) ??
    normalizeYfDivRate(yfQuote?.dividendRate) ??
    normalizeYfDivRate(summaryDetail?.trailingAnnualDividendRate) ??
    normalizeYfDivRate(yfQuote?.trailingAnnualDividendRate);

  // Trailing 12-month sum of real historical payouts (only if recent within last 18 months)
  const nowMs = Date.now();
  const oneYearAgoMs = nowMs - 366 * 86400_000;
  const eighteenMonthsAgoMs = nowMs - 548 * 86400_000;
  const hasRecentPayout = normalizedEvents.length > 0 && normalizedEvents[0].dateObj.getTime() >= eighteenMonthsAgoMs;
  const ttmPayoutSum = normalizedEvents
    .filter(e => e.dateObj.getTime() >= oneYearAgoMs && e.dateObj.getTime() <= nowMs + 7 * 86400_000)
    .reduce((acc, e) => acc + e.amount, 0);

  const finalRateRaw =
    (saDividends?.dividendRate != null && saDividends.dividendRate > 0 ? saDividends.dividendRate : null) ??
    yfRateRaw ??
    (hasRecentPayout && ttmPayoutSum > 0 ? ttmPayoutSum : null);

  // Determine real dividend yield — cross-verify against finalRate / currentPrice so stale yields (like NVDA 0.41% vs 0.03%) never leak!
  let rawYfYield: number | null = null;
  const yldCandidate = summaryDetail?.dividendYield ?? yfQuote?.dividendYield ?? summaryDetail?.trailingAnnualDividendYield ?? yfQuote?.trailingAnnualDividendYield;
  if (typeof yldCandidate === 'number' && Number.isFinite(yldCandidate) && yldCandidate > 0) {
    // Yahoo quoteSummary gives decimal (0.0031 = 0.31%), while yahooFinance.quote sometimes gives percentage (0.31 = 0.31%)
    // Use rate/price as ground truth when both exist!
    rawYfYield = yldCandidate;
  }

  let finalYield: number | null = null;
  if (saDividends?.dividendYield != null && saDividends.dividendYield > 0) {
    finalYield = parseFloat(saDividends.dividendYield.toFixed(2));
  } else if (finalRateRaw != null && finalRateRaw > 0 && currentPrice > 0) {
    finalYield = parseFloat(((finalRateRaw / currentPrice) * 100).toFixed(2));
  } else if (rawYfYield != null) {
    // Convert decimal to percentage if Yahoo summaryDetail decimal (< 0.25)
    const pct = rawYfYield < 0.25 ? rawYfYield * 100 : rawYfYield;
    finalYield = parseFloat(pct.toFixed(2));
  }

  const hasDividends = Boolean(
    (finalRateRaw != null && finalRateRaw > 0) ||
    (finalYield != null && finalYield > 0) ||
    normalizedEvents.length > 0
  );

  // Non-dividend payer (e.g. BRK.B, AMZN, TSLA)
  if (!hasDividends) {
    const bbNote = buybackYield != null && buybackYield > 0
      ? ` Компанията възнаграждава акционерите чрез обратно изкупуване на акции (Buyback Yield: ${buybackYield.toFixed(2)}%).`
      : '';
    return {
      dividendYield: 0,
      dividendRate: 0,
      payoutRatio: null,
      fiveYearAvgYield: null,
      exDividendDate: '—',
      dividendDate: '—',
      frequency: 'Няма',
      payoutFrequency: 'Няма',
      dividendGrowth1Y: null,
      growthYears: 0,
      buybackYield,
      shareholderYield: buybackYield,
      narrative: `${companyName} (${ticker}) към момента не изплаща редовен паричен дивидент.${bbNote}`,
      source: sourceLabel,
      payouts: [],
      annualHistory: [],
    };
  }

  // 4. Derive REAL payout frequency from StockAnalysis or actual gaps between payouts
  let payoutFrequency = saDividends?.frequency || '—';
  if (payoutFrequency === '—' && normalizedEvents.length >= 2) {
    const deltas: number[] = [];
    for (let i = 0; i < Math.min(normalizedEvents.length - 1, 6); i++) {
      const diffDays = Math.abs(normalizedEvents[i].dateObj.getTime() - normalizedEvents[i + 1].dateObj.getTime()) / 86400_000;
      if (diffDays > 10) deltas.push(diffDays);
    }
    if (deltas.length > 0) {
      const avgDays = deltas.reduce((a, b) => a + b, 0) / deltas.length;
      if (avgDays > 250) payoutFrequency = 'Годишно';
      else if (avgDays > 140) payoutFrequency = 'Полугодишно';
      else if (avgDays > 60) payoutFrequency = 'Тримесечно';
      else payoutFrequency = 'Месечно';
    }
  }

  const expectedPerYear =
    payoutFrequency === 'Месечно' ? 12 :
    payoutFrequency === 'Тримесечно' ? 4 :
    payoutFrequency === 'Полугодишно' ? 2 :
    payoutFrequency === 'Годишно' ? 1 : 4;

  // 5. Build formatted REAL payout records (NEVER invent Record Date or Pay Date!)
  const payouts: DividendPayoutRecord[] = normalizedEvents.map(e => ({
    date: formatBgDate(e.isoDate, 'short'),
    rawDate: e.isoDate,
    amount: `${currSym}${e.amount.toFixed(4)}`,
    cashAmount: e.amount,
    recordDate: e.recordDateIso ? formatBgDate(e.recordDateIso, 'short') : '—',
    payDate: e.payDateIso ? formatBgDate(e.payDateIso, 'short') : '—',
    type:
      payoutFrequency === 'Годишно' ? 'Годишен' :
      payoutFrequency === 'Полугодишно' ? 'Полугодишен' :
      payoutFrequency === 'Месечно' ? 'Месечен' : 'Редовен',
  }));

  // 6. Build REAL Annual Dividend History (exact calendar-year sums of real payouts)
  const yearBuckets: Record<string, { sum: number; count: number }> = {};
  normalizedEvents.forEach(e => {
    const y = e.isoDate.slice(0, 4);
    if (!yearBuckets[y]) yearBuckets[y] = { sum: 0, count: 0 };
    yearBuckets[y].sum += e.amount;
    yearBuckets[y].count += 1;
  });

  const sortedYears = Object.keys(yearBuckets).sort();
  const annualHistory: DividendAnnualRecord[] = [];
  for (let i = 0; i < sortedYears.length; i++) {
    const yr = sortedYears[i];
    const amt = parseFloat(yearBuckets[yr].sum.toFixed(4));
    let growth: number | null = null;
    if (i > 0) {
      const prevAmt = yearBuckets[sortedYears[i - 1]].sum;
      if (prevAmt > 0) {
        growth = parseFloat((((amt - prevAmt) / prevAmt) * 100).toFixed(2));
      }
    }
    annualHistory.push({ year: yr, amount: amt, growth });
  }

  // Filter to completed full calendar years (having full expected payout count) for accurate 1Y growth & consecutive growth years
  const currentYearNum = new Date().getUTCFullYear();
  const completedYears = annualHistory.filter(rec => {
    const yNum = Number(rec.year);
    const cnt = yearBuckets[rec.year]?.count || 0;
    if (yNum > currentYearNum) return false;
    return cnt >= expectedPerYear;
  });

  // Consecutive years of dividend growth (strictly computed from real completed years)
  let growthYears = saDividends?.growthYears != null ? Math.round(saDividends.growthYears) : 0;
  if (saDividends?.growthYears == null && completedYears.length >= 2) {
    growthYears = 0;
    for (let i = completedYears.length - 1; i >= 1; i--) {
      if (completedYears[i].amount > completedYears[i - 1].amount * 1.0001) {
        growthYears++;
      } else {
        break;
      }
    }
  }

  // 1-Year Dividend Growth (from StockAnalysis or strictly computed from last 2 completed years)
  let dividendGrowth1Y: number | null = saDividends?.dividendGrowth1Y ?? null;
  if (dividendGrowth1Y == null && completedYears.length >= 2) {
    const lastFull = completedYears[completedYears.length - 1];
    const prevFull = completedYears[completedYears.length - 2];
    if (prevFull.amount > 0) {
      dividendGrowth1Y = parseFloat((((lastFull.amount - prevFull.amount) / prevFull.amount) * 100).toFixed(2));
    }
  }

  // 7. Real Payout Ratio (StockAnalysis -> Yahoo summaryDetail -> null, NEVER hardcoded 32.5%!)
  let finalPayoutRatio: number | null = null;
  if (saDividends?.payoutRatio != null && Number.isFinite(saDividends.payoutRatio)) {
    finalPayoutRatio = parseFloat(saDividends.payoutRatio.toFixed(1));
  } else if (typeof summaryDetail?.payoutRatio === 'number' && Number.isFinite(summaryDetail.payoutRatio) && summaryDetail.payoutRatio > 0) {
    const prPct = summaryDetail.payoutRatio <= 5 ? summaryDetail.payoutRatio * 100 : summaryDetail.payoutRatio;
    finalPayoutRatio = parseFloat(prPct.toFixed(1));
  }

  // 8. Real 5-Year Average Yield (strictly from Yahoo summaryDetail.fiveYearAvgDividendYield, NEVER finalYield * 0.95!)
  const fiveYearAvgYield =
    typeof summaryDetail?.fiveYearAvgDividendYield === 'number' &&
    Number.isFinite(summaryDetail.fiveYearAvgDividendYield) &&
    summaryDetail.fiveYearAvgDividendYield > 0
      ? parseFloat(summaryDetail.fiveYearAvgDividendYield.toFixed(2))
      : null;

  // 9. Real Ex-Dividend Date & Pay Date (strictly real — NEVER fake +21 days!)
  const exDateSource =
    saDividends?.exDividendDate ||
    normalizedEvents[0]?.isoDate ||
    summaryDetail?.exDividendDate ||
    defaultKeyStats?.lastDividendDate ||
    yfQuote?.dividendDate ||
    null;
  const exDividendDateFormatted = formatBgDate(exDateSource, 'short');

  const payDateSource =
    saDividends?.payDate ||
    normalizedEvents[0]?.payDateIso ||
    null;
  const dividendDateFormatted = payDateSource ? formatBgDate(payDateSource, 'short') : '—';

  const finalRate = finalRateRaw != null ? parseFloat(finalRateRaw.toFixed(4)) : 0;
  const shareholderYield =
    finalYield != null && buybackYield != null
      ? parseFloat((finalYield + buybackYield).toFixed(2))
      : finalYield;

  const freqDesc =
    payoutFrequency === 'Тримесечно' ? 'тримесечно' :
    payoutFrequency === 'Годишно' ? 'веднъж годишно' :
    payoutFrequency === 'Полугодишно' ? 'два пъти годишно' :
    payoutFrequency === 'Месечно' ? 'всеки месец' : 'периодично';

  const narrative = finalRate > 0 && finalYield != null
    ? `${companyName} (${ticker}) има годишен дивидент от ${currSym}${finalRate.toFixed(2)} на акция и дивидентна доходност от ${finalYield.toFixed(2)}%. Дивидентът се изплаща ${freqDesc}, а последната екс-дивидент дата е ${exDividendDateFormatted}.`
    : `${companyName} (${ticker}) има регистрирана дивидентна история (последна екс-дивидент дата: ${exDividendDateFormatted}).`;

  return {
    dividendYield: finalYield,
    dividendRate: finalRate,
    payoutRatio: finalPayoutRatio,
    fiveYearAvgYield,
    exDividendDate: exDividendDateFormatted,
    dividendDate: dividendDateFormatted,
    frequency: payoutFrequency,
    payoutFrequency,
    dividendGrowth1Y,
    growthYears,
    buybackYield,
    shareholderYield,
    narrative,
    source: sourceLabel,
    payouts,
    annualHistory,
  };
}
