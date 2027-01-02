import { PortfolioPosition, PortfolioTransaction, PortfolioDividendRecord } from '../types';

export interface ParsedBrokerData {
  broker: 'Interactive Brokers' | 'Trading 212' | 'Revolut' | 'Generic CSV' | 'Неразпознат формат';
  positions: PortfolioPosition[];
  transactions: PortfolioTransaction[];
  dividends: PortfolioDividendRecord[];
  cashBalance?: number;
  baseCurrency?: 'EUR' | 'USD';
  summary: {
    totalPositions: number;
    totalTransactions: number;
    totalDividends: number;
    currencies: string[];
    sampleTickers: string[];
  };
}

function detectDelimiter(headerLine: string): string {
  let commas = 0;
  let semis = 0;
  let tabs = 0;
  let inQuotes = false;
  for (let i = 0; i < headerLine.length; i++) {
    const ch = headerLine[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes) {
      if (ch === ',') commas++;
      else if (ch === ';') semis++;
      else if (ch === '\t') tabs++;
    }
  }
  if (tabs > commas && tabs > semis) return '\t';
  if (semis > commas) return ';';
  return ',';
}

function cleanCsvTokens(line: string, delimiter = ','): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let c = 0; c < line.length; c++) {
    const char = line[c];
    if (char === '"') {
      if (inQuotes && line[c + 1] === '"') {
        cur += '"';
        c++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += char;
    }
  }
  cells.push(cur.trim());
  return cells;
}

/**
 * Robust numeric parser supporting:
 * - US format: "1,234.56", "$185.20", "-45.10"
 * - European format: "1.234,56", "12,50"
 * - Currency prefixes/suffixes: "USD 185.20", "EUR 92.40", "GBP 12.10"
 * - Accounting negatives: "(125.40)"
 */
function cleanNum(val: any): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (val === null || val === undefined) return 0;
  let str = String(val).trim();
  if (!str || str === '-' || str === '--' || str.toLowerCase() === 'n/a') return 0;

  let isAccountingNeg = false;
  if (str.startsWith('(') && str.endsWith(')')) {
    isAccountingNeg = true;
    str = str.slice(1, -1).trim();
  }

  // Strip currency symbols & 3-letter ISO codes & whitespace
  str = str
    .replace(/\b(USD|EUR|GBP|CHF|CAD|JPY|HKD|AUD|BGN|PLN|SEK|NOK|DKK)\b/gi, '')
    .replace(/[$€£¥\s\u00A0]/g, '')
    .trim();

  // Detect European decimal comma vs US thousands comma
  const hasComma = str.includes(',');
  const hasDot = str.includes('.');
  if (hasComma && hasDot) {
    if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
      // European: 1.234,56 -> 1234.56
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      // US: 1,234.56 -> 1234.56
      str = str.replace(/,/g, '');
    }
  } else if (hasComma && !hasDot) {
    const parts = str.split(',');
    // Single comma with 1-2 or 4+ decimal digits (not a 3-digit thousands group) -> decimal comma
    if (parts.length === 2 && parts[1].length !== 3) {
      str = `${parts[0]}.${parts[1]}`;
    } else {
      str = str.replace(/,/g, '');
    }
  }

  const num = parseFloat(str);
  if (!Number.isFinite(num)) return 0;
  return isAccountingNeg ? -Math.abs(num) : num;
}

const IBKR_EXCHANGE_SUFFIX: Record<string, string> = {
  IBIS: '.DE',
  IBIS2: '.DE',
  XETRA: '.DE',
  FWB: '.DE',
  FWB2: '.DE',
  GETTEX: '.DE',
  GETTEX2: '.DE',
  TGATE: '.DE',
  AEB: '.AS',
  SBF: '.PA',
  LSE: '.L',
  LSEETF: '.L',
  LSEIOB1: '.L',
  BVME: '.MI',
  'BVME.ETF': '.MI',
  EBS: '.SW',
  SWX: '.SW',
  BM: '.MC',
  ENEXTBE: '.BR',
  VSE: '.VI',
  SFB: '.ST',
  CPH: '.CO',
  HEX: '.HE',
  OSE: '.OL',
  WSE: '.WA',
  TSE: '.TO',
  VENTURE: '.V',
  SEHK: '.HK',
  TSEJ: '.T',
  ASX: '.AX',
  SGX: '.SI',
};

const US_EXCHANGES = new Set([
  'NASDAQ',
  'NYSE',
  'ARCA',
  'AMEX',
  'BATS',
  'IEX',
  'ISLAND',
  'PINK',
  'OTCBB',
  'SMART',
]);

function normalizeTicker(rawTicker: string, listingExch?: string, currency?: string): string {
  let sym = (rawTicker || '').trim().toUpperCase();
  if (!sym) return '';
  // Remove Trading 212 suffixes like _US_EQ, _EQ, _DE_EQ
  sym = sym.replace(/_(EQ|US_EQ|DE_EQ|UK_EQ)$/i, '');
  if (sym === 'BRK B' || sym === 'BRK-B') return 'BRK.B';
  if (sym === 'BF B' || sym === 'BF-B') return 'BF.B';

  // IBKR space-separated class shares (e.g. "HEI A" -> "HEI-A" or "BRK B" -> "BRK.B")
  if (/^[A-Z0-9]+ [A-Z]$/.test(sym)) {
    sym = sym.replace(' ', '.');
  }

  // Append Yahoo-compatible exchange suffix for non-US IBKR listings when ticker doesn't already have one
  if (!sym.includes('.') && listingExch) {
    const ex = listingExch.trim().toUpperCase();
    if (!US_EXCHANGES.has(ex)) {
      const suffix = IBKR_EXCHANGE_SUFFIX[ex];
      if (suffix) {
        return `${sym}${suffix}`;
      }
    }
  }

  // Known popular European UCITS ETFs on XETRA/EUR if listingExch wasn't provided
  if (!sym.includes('.') && currency === 'EUR') {
    const xetraEtfs = new Set(['VWCE', 'SXR8', 'EUNL', 'VUAA', 'IWDA', 'CSPX', 'IS3N', 'SXRV', 'QDVE', 'VUSA', 'VWRL', 'IUSQ', 'ZPRV', 'ZPRX', 'DBXD', 'EXS1']);
    if (xetraEtfs.has(sym)) {
      return `${sym}.DE`;
    }
  }

  return sym;
}

function isEquityAssetCategory(cat: string): boolean {
  const c = (cat || '').trim().toLowerCase();
  if (!c) return true; // If column omitted, assume equity
  if (c.includes('forex') || c.includes('fx') || c.includes('cash') || c.includes('future') || c.includes('option') || c.includes('bond') || c.includes('cfd') || c.includes('warrant')) {
    return false;
  }
  return c.includes('stock') || c.includes('equity') || c.includes('etf') || c.includes('fund') || c.includes('adr');
}

function parseDateIso(raw: string): string {
  const s = (raw || '').trim();
  if (!s) return new Date().toISOString().split('T')[0];
  // YYYY-MM-DD or YYYY-MM-DD, HH:MM:SS or YYYY-MM-DDTHH:MM:SS
  const isoMatch = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  // YYYYMMDD (IBKR Flex)
  const compactMatch = s.match(/^(\d{4})(\d{2})(\d{2})/);
  if (compactMatch) return `${compactMatch[1]}-${compactMatch[2]}-${compactMatch[3]}`;
  // DD.MM.YYYY or DD/MM/YYYY
  const euMatch = s.match(/^(\d{2})[./](\d{2})[./](\d{4})/);
  if (euMatch) return `${euMatch[3]}-${euMatch[2]}-${euMatch[1]}`;
  return new Date().toISOString().split('T')[0];
}

/**
 * Universal Broker & Spreadsheet CSV Parser
 */
export function parseBrokerCsv(csvContent: string): ParsedBrokerData {
  const cleanText = (csvContent || '').replace(/^\uFEFF/, '');
  const lines = cleanText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length === 0) {
    return {
      broker: 'Неразпознат формат',
      positions: [],
      transactions: [],
      dividends: [],
      summary: { totalPositions: 0, totalTransactions: 0, totalDividends: 0, currencies: [], sampleTickers: [] }
    };
  }

  // 1. Detect Interactive Brokers Activity Statement CSV
  const isIbkrStatement = lines.some(l =>
    l.includes('Interactive Brokers') ||
    l.startsWith('Statement,Header') ||
    l.startsWith('Open Positions,Header') ||
    l.startsWith('Trades,Header') ||
    l.startsWith('Dividends,Header') ||
    l.startsWith('Financial Instrument Information,Header')
  );

  if (isIbkrStatement) {
    return parseIbkrActivityStatement(lines);
  }

  const delim = detectDelimiter(lines[0]);
  const headerLower = lines[0].toLowerCase();

  // 1b. Detect Interactive Brokers Flex Query / Portfolio Flat CSV
  const isIbkrFlex =
    (headerLower.includes('symbol') || headerLower.includes('financial instrument')) &&
    (headerLower.includes('costbasisprice') ||
      headerLower.includes('markprice') ||
      headerLower.includes('listingexchange') ||
      headerLower.includes('currencyprimary') ||
      headerLower.includes('conid') ||
      headerLower.includes('avg price') ||
      headerLower.includes('cost basis'));
  if (isIbkrFlex && !headerLower.includes('action')) {
    return parseIbkrFlatCsv(lines, delim);
  }

  // 2. Detect Trading 212
  const isT212 =
    headerLower.includes('action') &&
    headerLower.includes('isin') &&
    (headerLower.includes('ticker') || headerLower.includes('no. of shares'));
  if (isT212) {
    return parseTrading212(lines, delim);
  }

  // 3. Detect Revolut
  const isRevolut =
    headerLower.includes('date') &&
    headerLower.includes('ticker') &&
    headerLower.includes('type') &&
    headerLower.includes('quantity');
  if (isRevolut) {
    return parseRevolut(lines, delim);
  }

  // 4. Fallback Generic CSV / Excel export
  return parseGenericCsv(lines, delim);
}

// ------------------------------------------------------------------------------------------------
// 1. Interactive Brokers Activity Statement Parser (2-Pass Institutional Grade)
// ------------------------------------------------------------------------------------------------
function parseIbkrActivityStatement(lines: string[]): ParsedBrokerData {
  interface InstrumentMeta {
    description: string;
    listingExch: string;
    assetCategory: string;
  }

  const instrumentMap = new Map<string, InstrumentMeta>();
  const realizedBySymbolInBase = new Map<string, number>();
  let baseCurrency: 'EUR' | 'USD' = 'EUR';
  let baseSummaryCash: number | undefined;
  let cashBalanceEUR: number | undefined;
  let cashBalanceUSD: number | undefined;
  let dividendsTotalNative: number | undefined;
  let dividendsTotalInBase: number | undefined;

  // PASS 1: Extract Account Information (Base Currency), Financial Instrument Information (Company Name + Exchange),
  // Realized & Unrealized Performance Summary (exact base-currency Realized P/L), and Dividends Base Currency Total
  {
    let currentSection = '';
    let sectionHeaders: string[] = [];
    for (const line of lines) {
      const cells = cleanCsvTokens(line, ',');
      if (cells.length < 3) continue;

      if (cells[0] === 'Account Information' && cells[1] === 'Data') {
        const field = (cells[2] || '').trim().toLowerCase();
        const val = (cells[3] || '').trim().toUpperCase();
        if (field.includes('base currency') && (val === 'USD' || val === 'EUR')) {
          baseCurrency = val;
        }
        continue;
      }

      if (cells[1] === 'Header') {
        currentSection = cells[0];
        sectionHeaders = cells.slice(2).map(h => h.trim().toLowerCase());
        continue;
      }

      if (cells[1] === 'Data' && currentSection === 'Financial Instrument Information') {
        const rowData = cells.slice(2);
        const row: Record<string, string> = {};
        sectionHeaders.forEach((h, idx) => { row[h] = rowData[idx] || ''; });
        const rawSym = (row['symbol'] || '').trim().toUpperCase();
        if (!rawSym) continue;
        // IBKR sometimes lists aliases like "VWCE, VWCE.DE" -> index every symbol variant
        const meta: InstrumentMeta = {
          description: (row['description'] || rawSym).trim(),
          listingExch: (row['listing exch'] || row['listing exchange'] || '').trim().toUpperCase(),
          assetCategory: (row['asset category'] || '').trim(),
        };
        rawSym.split(',').forEach(part => {
          const s = part.trim();
          if (s) instrumentMap.set(s, meta);
        });
        continue;
      }

      if (cells[1] === 'Data' && currentSection === 'Realized & Unrealized Performance Summary') {
        const rowData = cells.slice(2);
        const row: Record<string, string> = {};
        sectionHeaders.forEach((h, idx) => { row[h] = rowData[idx] || ''; });
        const assetCat = row['asset category'] || '';
        const rawSym = (row['symbol'] || '').trim().toUpperCase();
        if (!rawSym || !isEquityAssetCategory(assetCat)) continue;
        const realizedTotal = cleanNum(row['realized total']);
        if (realizedTotal !== 0) {
          realizedBySymbolInBase.set(rawSym, (realizedBySymbolInBase.get(rawSym) || 0) + realizedTotal);
        }
        continue;
      }

      if (cells[1] === 'Data' && currentSection === 'Dividends') {
        const currCol = (cells[2] || '').trim().toLowerCase();
        const amt = cleanNum(cells[cells.length - 1]);
        if (currCol === 'total' && amt > 0) {
          dividendsTotalNative = amt;
        } else if (
          (currCol === 'total in eur' && baseCurrency === 'EUR') ||
          (currCol === 'total in usd' && baseCurrency === 'USD')
        ) {
          if (amt > 0) dividendsTotalInBase = amt;
        }
      }
    }
  }

  // PASS 2: Extract Open Positions, Trades, Dividends, and Cash Report
  const positionMap = new Map<string, PortfolioPosition>();
  const orderTrades: PortfolioTransaction[] = [];
  const rawTradesFallback: PortfolioTransaction[] = [];
  const dividends: PortfolioDividendRecord[] = [];

  let currentSection = '';
  let sectionHeaders: string[] = [];

  for (const line of lines) {
    const cells = cleanCsvTokens(line, ',');
    if (cells.length < 3) continue;

    if (cells[1] === 'Header') {
      currentSection = cells[0];
      sectionHeaders = cells.slice(2).map(h => h.trim().toLowerCase());
      continue;
    }

    if (cells[1] !== 'Data') continue; // Automatically skips Total, SubTotal, Notes, Header rows!

    const rowData = cells.slice(2);
    const row: Record<string, string> = {};
    sectionHeaders.forEach((h, idx) => { row[h] = rowData[idx] || ''; });

    // A. Open Positions
    if (currentSection === 'Open Positions') {
      const discriminator = (row['datadiscriminator'] || '').trim().toLowerCase();
      // Only take Summary rows (skip Lot / SubTotal / Total to avoid double-counting)
      if (discriminator && discriminator !== 'summary') continue;

      const assetCategory = row['asset category'] || '';
      if (!isEquityAssetCategory(assetCategory)) continue;

      const rawSym = (row['symbol'] || '').trim().toUpperCase();
      if (!rawSym) continue;

      const meta = instrumentMap.get(rawSym);
      const rawCurrency = (row['currency'] || 'USD').trim().toUpperCase();
      const currency: 'USD' | 'EUR' | 'GBP' =
        rawCurrency === 'EUR' ? 'EUR' : rawCurrency === 'GBP' ? 'GBP' : 'USD';
      const ticker = normalizeTicker(rawSym, meta?.listingExch, currency);

      const qty = cleanNum(row['quantity']);
      const costBasis = cleanNum(row['cost basis']);
      const closePrice = cleanNum(row['close price']);
      let costPrice = cleanNum(row['cost price']);
      if (costPrice <= 0 && qty > 0 && costBasis !== 0) {
        costPrice = Math.abs(costBasis / qty);
      }
      if (costPrice <= 0 && closePrice > 0) {
        costPrice = closePrice;
      }

      if (ticker && qty > 0) {
        const companyName = (row['description'] || meta?.description || ticker).trim();
        const existing = positionMap.get(ticker);
        if (existing) {
          const mergedShares = existing.shares + qty;
          const mergedAvg =
            mergedShares > 0
              ? (existing.shares * existing.buyPrice + qty * costPrice) / mergedShares
              : costPrice;
          positionMap.set(ticker, {
            ...existing,
            shares: parseFloat(mergedShares.toFixed(6)),
            buyPrice: parseFloat(mergedAvg.toFixed(4)),
          });
        } else {
          positionMap.set(ticker, {
            id: `ibkr-pos-${ticker.toLowerCase()}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            ticker,
            companyName,
            shares: parseFloat(qty.toFixed(6)),
            buyPrice: parseFloat(costPrice.toFixed(4)),
            closePrice: closePrice > 0 ? parseFloat(closePrice.toFixed(4)) : undefined,
            currency,
            buyDate: new Date().toISOString().split('T')[0],
            notes: meta?.listingExch ? `Interactive Brokers (${meta.listingExch})` : 'Interactive Brokers',
          });
        }
      }
      continue;
    }

    // B. Trades
    if (currentSection === 'Trades') {
      const discriminator = (row['datadiscriminator'] || '').trim().toLowerCase();
      if (discriminator && discriminator !== 'order' && discriminator !== 'trade') continue;

      const assetCategory = row['asset category'] || '';
      if (!isEquityAssetCategory(assetCategory)) continue;

      const rawSym = (row['symbol'] || '').trim().toUpperCase();
      if (!rawSym) continue;

      const meta = instrumentMap.get(rawSym);
      const rawCurrency = (row['currency'] || 'USD').trim().toUpperCase();
      const currency: 'USD' | 'EUR' | 'GBP' =
        rawCurrency === 'EUR' ? 'EUR' : rawCurrency === 'GBP' ? 'GBP' : 'USD';
      const ticker = normalizeTicker(rawSym, meta?.listingExch, currency);

      const qty = cleanNum(row['quantity']);
      const tradePrice = cleanNum(row['t. price'] || row['price']);
      const basis = cleanNum(row['basis']);
      const commFee = Math.abs(cleanNum(row['comm/fee'] || row['commission']));
      const pnl = cleanNum(row['realized p/l']);
      const dateStr = parseDateIso(row['date/time'] || row['date'] || '');

      if (ticker && qty !== 0 && tradePrice > 0) {
        const isSale = qty < 0;
        const absShares = Math.abs(qty);
        // For sales, IBKR gives Cost Basis of sold shares -> exact buyPrice = |Basis| / shares
        const derivedBuyPrice =
          isSale && basis !== 0 ? parseFloat((Math.abs(basis) / absShares).toFixed(4)) : tradePrice;
        const pnlPct =
          isSale && basis !== 0 && pnl !== 0
            ? parseFloat(((pnl / Math.abs(basis)) * 100).toFixed(2))
            : undefined;

        const txObj: PortfolioTransaction = {
          id: `ibkr-tx-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          date: dateStr,
          ticker,
          type: isSale ? 'Продажба' : 'Покупка',
          shares: parseFloat(absShares.toFixed(6)),
          buyPrice: derivedBuyPrice,
          sellPrice: isSale ? tradePrice : undefined,
          fee: commFee > 0 ? parseFloat(commFee.toFixed(2)) : undefined,
          currency: currency === 'EUR' ? 'EUR' : currency === 'GBP' ? 'GBP' : 'USD',
          pnlVal: isSale && pnl !== 0 ? parseFloat(pnl.toFixed(2)) : undefined,
          pnlPct,
        };

        if (discriminator === 'trade') {
          rawTradesFallback.push(txObj);
        } else {
          orderTrades.push(txObj);
        }
      }
      continue;
    }

    // C. Dividends & Payment in Lieu of Dividends
    if (currentSection === 'Dividends' || currentSection === 'Payment in Lieu of Dividends') {
      const dateRaw = (row['date'] || '').trim();
      const desc = (row['description'] || '').trim();
      const amount = cleanNum(row['amount']);
      if (!dateRaw || !desc || amount <= 0) continue;

      // Matches "AAPL(US0378331005) Cash Dividend...", "BRK B(US0846707026)...", "VWCE(IE00BK5BQT80)..."
      const match = desc.match(/^([A-Z0-9.\-\s]+?)\s*\(/i);
      const rawTicker = match ? match[1].trim().toUpperCase() : '';
      if (!rawTicker) continue;

      const meta = instrumentMap.get(rawTicker);
      const rawCurr = (row['currency'] || 'USD').trim().toUpperCase();
      const divCurrency: 'USD' | 'EUR' | 'GBP' =
        rawCurr === 'EUR' ? 'EUR' : rawCurr === 'GBP' ? 'GBP' : 'USD';
      const ticker = normalizeTicker(rawTicker, meta?.listingExch, rawCurr);

      dividends.push({
        id: `ibkr-div-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        date: parseDateIso(dateRaw),
        ticker,
        amount: parseFloat(amount.toFixed(2)),
        currency: divCurrency,
      });
      continue;
    }

    // D. Cash Report
    if (currentSection === 'Cash Report') {
      const item = (row['currency summary'] || row['description'] || '').trim().toLowerCase();
      const curr = (row['currency'] || '').trim().toUpperCase();
      const total = cleanNum(row['total']);
      if (item === 'ending cash' || item.includes('ending cash')) {
        if (curr.includes('BASE CURRENCY')) {
          baseSummaryCash = total;
        } else if (curr === 'EUR') {
          cashBalanceEUR = total;
        } else if (curr === 'USD') {
          cashBalanceUSD = total;
        }
      }
    }
  }

  const positions = Array.from(positionMap.values());
  const transactions = (orderTrades.length > 0 ? orderTrades : rawTradesFallback).sort((a, b) =>
    b.date.localeCompare(a.date)
  );

  // Attach exact IBKR base-currency Realized P/L (historical trade-date FX) from Realized & Unrealized Performance Summary
  if (realizedBySymbolInBase.size > 0) {
    const normalizedRealizedBase = new Map<string, number>();
    realizedBySymbolInBase.forEach((val, rawSym) => {
      const meta = instrumentMap.get(rawSym);
      const norm = normalizeTicker(rawSym, meta?.listingExch);
      normalizedRealizedBase.set(norm, (normalizedRealizedBase.get(norm) || 0) + val);
    });

    const sellsByTicker = new Map<string, PortfolioTransaction[]>();
    transactions.forEach(t => {
      if (t.type === 'Продажба' && t.pnlVal !== undefined) {
        const list = sellsByTicker.get(t.ticker) || [];
        list.push(t);
        sellsByTicker.set(t.ticker, list);
      }
    });

    sellsByTicker.forEach((sells, ticker) => {
      const exactBaseTotal = normalizedRealizedBase.get(ticker);
      if (exactBaseTotal === undefined) return;
      if (sells.length === 1) {
        sells[0].pnlInBase = parseFloat(exactBaseTotal.toFixed(4));
        sells[0].baseCurrency = baseCurrency;
      } else {
        const nativeSum = sells.reduce((acc, s) => acc + (s.pnlVal || 0), 0);
        if (Math.abs(nativeSum) > 0.0001) {
          const ratio = exactBaseTotal / nativeSum;
          sells.forEach(s => {
            s.pnlInBase = parseFloat(((s.pnlVal || 0) * ratio).toFixed(4));
            s.baseCurrency = baseCurrency;
          });
        }
      }
    });
  }

  // Attach exact IBKR base-currency Dividend equivalent (historical pay-date FX) from "Dividends,Data,Total in EUR/USD"
  if (dividends.length > 0 && dividendsTotalInBase !== undefined && dividendsTotalInBase > 0) {
    const parsedDivNativeSum = dividends.reduce((acc, d) => acc + d.amount, 0);
    const denom = dividendsTotalNative && dividendsTotalNative > 0 ? dividendsTotalNative : parsedDivNativeSum;
    if (denom > 0) {
      const ratio = dividendsTotalInBase / denom;
      dividends.forEach(d => {
        d.amountInBase = parseFloat((d.amount * ratio).toFixed(4));
        d.baseCurrency = baseCurrency;
      });
    }
  }

  dividends.sort((a, b) => b.date.localeCompare(a.date));

  let effectiveCash: number | undefined;
  if (baseSummaryCash !== undefined && baseSummaryCash >= 0) {
    effectiveCash = parseFloat(baseSummaryCash.toFixed(2));
  } else if (baseCurrency === 'EUR' && cashBalanceEUR !== undefined) {
    effectiveCash = parseFloat(cashBalanceEUR.toFixed(2));
  } else if (baseCurrency === 'USD' && cashBalanceUSD !== undefined) {
    effectiveCash = parseFloat(cashBalanceUSD.toFixed(2));
  } else if (cashBalanceEUR !== undefined || cashBalanceUSD !== undefined) {
    effectiveCash = parseFloat((cashBalanceEUR ?? cashBalanceUSD ?? 0).toFixed(2));
  }

  return buildResult('Interactive Brokers', positions, transactions, dividends, effectiveCash, baseCurrency);
}

// ------------------------------------------------------------------------------------------------
// 1b. Interactive Brokers Standalone Portfolio / Flex Query Flat CSV Parser
// ------------------------------------------------------------------------------------------------
function parseIbkrFlatCsv(lines: string[], delim: string): ParsedBrokerData {
  const headers = cleanCsvTokens(lines[0], delim).map(h => h.trim().toLowerCase());
  const positions: PortfolioPosition[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cells = cleanCsvTokens(lines[i], delim);
    if (cells.length < 2) continue;
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => { row[h] = cells[idx] || ''; });

    const assetCat = row['assetclass'] || row['asset category'] || '';
    if (assetCat && !isEquityAssetCategory(assetCat) && assetCat.toUpperCase() !== 'STK') continue;

    const rawSym = (row['symbol'] || row['financial instrument'] || '').trim().toUpperCase();
    if (!rawSym || rawSym === 'TOTAL') continue;

    const listingExch = row['listingexchange'] || row['listing exch'] || row['exchange'] || '';
    const rawCurr = (row['currencyprimary'] || row['currency'] || 'USD').trim().toUpperCase();
    const currency: 'USD' | 'EUR' | 'GBP' =
      rawCurr === 'EUR' ? 'EUR' : rawCurr === 'GBP' ? 'GBP' : 'USD';
    const ticker = normalizeTicker(rawSym, listingExch, currency);

    const qty = cleanNum(row['quantity'] || row['position'] || row['shares']);
    let price = cleanNum(
      row['costbasisprice'] ||
        row['cost price'] ||
        row['avg price'] ||
        row['average price'] ||
        row['openprice'] ||
        row['markprice']
    );
    const basis = cleanNum(row['costbasismoney'] || row['cost basis']);
    if (price <= 0 && qty > 0 && basis !== 0) {
      price = Math.abs(basis / qty);
    }

    if (ticker && qty > 0) {
      positions.push({
        id: `ibkr-flex-${ticker.toLowerCase()}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        ticker,
        companyName: (row['description'] || ticker).trim(),
        shares: parseFloat(qty.toFixed(6)),
        buyPrice: parseFloat(price.toFixed(4)),
        currency,
        buyDate: new Date().toISOString().split('T')[0],
        notes: 'Interactive Brokers',
      });
    }
  }

  return buildResult('Interactive Brokers', positions, [], [], undefined, 'EUR');
}

// ------------------------------------------------------------------------------------------------
// 2. Trading 212 Parser (Chronological + Correct Share Price Currency)
// ------------------------------------------------------------------------------------------------
function parseTrading212(lines: string[], delim: string): ParsedBrokerData {
  const headers = cleanCsvTokens(lines[0], delim).map(h => h.trim().toLowerCase());
  const transactions: PortfolioTransaction[] = [];
  const dividends: PortfolioDividendRecord[] = [];

  // Parse all rows first and sort chronologically (oldest -> newest) so sells deduct from prior buys accurately
  const parsedRows: Array<{ row: Record<string, string>; timeRaw: string }> = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = cleanCsvTokens(lines[i], delim);
    if (cells.length < 3) continue;
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => { row[h] = cells[idx] || ''; });
    parsedRows.push({ row, timeRaw: row['time'] || '' });
  }
  parsedRows.sort((a, b) => a.timeRaw.localeCompare(b.timeRaw));

  const holdingsMap = new Map<string, {
    shares: number;
    totalCost: number;
    currency: 'USD' | 'EUR' | 'GBP';
    name: string;
    lastDate: string;
  }>();

  for (const { row } of parsedRows) {
    const action = (row['action'] || '').toLowerCase();
    const rawCurrPrice = (row['currency (price / share)'] || row['currency (total)'] || 'USD').toUpperCase();
    const currency: 'USD' | 'EUR' | 'GBP' = rawCurrPrice.includes('EUR')
      ? 'EUR'
      : rawCurrPrice.includes('GBP')
      ? 'GBP'
      : 'USD';

    const ticker = normalizeTicker(row['ticker'], undefined, currency);
    const name = row['name'] || ticker;
    const time = parseDateIso(row['time'] || '');
    const shares = cleanNum(row['no. of shares']);
    const pricePerShare = cleanNum(row['price / share']);
    const total = cleanNum(row['total']);

    if (action.includes('dividend')) {
      const divAmount = cleanNum(row['total'] || row['net amount']);
      if (ticker && divAmount > 0) {
        dividends.push({
          id: `t212-div-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          date: time,
          ticker,
          amount: parseFloat(divAmount.toFixed(2)),
        });
      }
      continue;
    }

    if (action.includes('buy')) {
      if (ticker && shares > 0) {
        const unitPrice = pricePerShare > 0 ? pricePerShare : total / shares;
        transactions.push({
          id: `t212-tx-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          date: time,
          ticker,
          type: 'Покупка',
          shares: parseFloat(shares.toFixed(6)),
          buyPrice: parseFloat(unitPrice.toFixed(4)),
          currency,
        });

        const cur = holdingsMap.get(ticker) || { shares: 0, totalCost: 0, currency, name, lastDate: time };
        cur.shares += shares;
        cur.totalCost += shares * unitPrice;
        cur.lastDate = time;
        holdingsMap.set(ticker, cur);
      }
      continue;
    }

    if (action.includes('sell')) {
      if (ticker && shares > 0) {
        const resultPnl = cleanNum(row['result']);
        const existing = holdingsMap.get(ticker);
        const avgBuyPrice = existing && existing.shares > 0 ? existing.totalCost / existing.shares : pricePerShare;

        transactions.push({
          id: `t212-tx-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          date: time,
          ticker,
          type: 'Продажба',
          shares: parseFloat(shares.toFixed(6)),
          buyPrice: parseFloat(avgBuyPrice.toFixed(4)),
          sellPrice: parseFloat(pricePerShare.toFixed(4)),
          currency,
          pnlVal: resultPnl !== 0 ? parseFloat(resultPnl.toFixed(2)) : undefined,
        });

        if (existing) {
          existing.shares = Math.max(0, existing.shares - shares);
          existing.totalCost = existing.shares * avgBuyPrice;
          if (existing.shares <= 0.00001) holdingsMap.delete(ticker);
        }
      }
    }
  }

  const positions: PortfolioPosition[] = [];
  holdingsMap.forEach((val, sym) => {
    if (val.shares > 0.0001) {
      const avgPrice = val.totalCost / val.shares;
      positions.push({
        id: `t212-pos-${sym.toLowerCase()}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        ticker: sym,
        companyName: val.name,
        shares: parseFloat(val.shares.toFixed(6)),
        buyPrice: parseFloat(avgPrice.toFixed(4)),
        currency: val.currency,
        buyDate: val.lastDate,
        notes: 'Trading 212 Import',
      });
    }
  });

  transactions.sort((a, b) => b.date.localeCompare(a.date));
  dividends.sort((a, b) => b.date.localeCompare(a.date));
  return buildResult('Trading 212', positions, transactions, dividends, undefined, 'EUR');
}

// ------------------------------------------------------------------------------------------------
// 3. Revolut Parser (Chronological + Handles "USD 185.20" Strings)
// ------------------------------------------------------------------------------------------------
function parseRevolut(lines: string[], delim: string): ParsedBrokerData {
  const headers = cleanCsvTokens(lines[0], delim).map(h => h.trim().toLowerCase());
  const transactions: PortfolioTransaction[] = [];
  const dividends: PortfolioDividendRecord[] = [];

  const parsedRows: Array<{ row: Record<string, string>; dateRaw: string }> = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = cleanCsvTokens(lines[i], delim);
    if (cells.length < 3) continue;
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => { row[h] = cells[idx] || ''; });
    parsedRows.push({ row, dateRaw: row['date'] || '' });
  }
  parsedRows.sort((a, b) => a.dateRaw.localeCompare(b.dateRaw));

  const holdingsMap = new Map<string, { shares: number; totalCost: number; currency: 'USD' | 'EUR'; lastDate: string }>();

  for (const { row } of parsedRows) {
    const type = (row['type'] || '').toUpperCase();
    const currency: 'USD' | 'EUR' = (row['currency'] || 'USD').toUpperCase().includes('EUR') ? 'EUR' : 'USD';
    const ticker = normalizeTicker(row['ticker'], undefined, currency);
    const date = parseDateIso(row['date'] || '');
    const qty = cleanNum(row['quantity']);
    const price = cleanNum(row['price per share'] || row['price']);
    const totalAmount = cleanNum(row['total amount'] || row['amount']);

    if (type.includes('DIVIDEND')) {
      if (ticker && totalAmount > 0) {
        dividends.push({
          id: `rev-div-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          date,
          ticker,
          amount: parseFloat(totalAmount.toFixed(2)),
        });
      }
      continue;
    }

    if (type.includes('BUY')) {
      if (ticker && qty > 0) {
        const unitPrice = price > 0 ? price : totalAmount / qty;
        transactions.push({
          id: `rev-tx-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          date,
          ticker,
          type: 'Покупка',
          shares: parseFloat(qty.toFixed(6)),
          buyPrice: parseFloat(unitPrice.toFixed(4)),
          currency,
        });

        const cur = holdingsMap.get(ticker) || { shares: 0, totalCost: 0, currency, lastDate: date };
        cur.shares += qty;
        cur.totalCost += qty * unitPrice;
        cur.lastDate = date;
        holdingsMap.set(ticker, cur);
      }
      continue;
    }

    if (type.includes('SELL')) {
      if (ticker && qty > 0) {
        const existing = holdingsMap.get(ticker);
        const avgPrice = existing && existing.shares > 0 ? existing.totalCost / existing.shares : price;
        transactions.push({
          id: `rev-tx-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          date,
          ticker,
          type: 'Продажба',
          shares: parseFloat(qty.toFixed(6)),
          buyPrice: parseFloat(avgPrice.toFixed(4)),
          sellPrice: parseFloat(price.toFixed(4)),
          currency,
        });

        if (existing) {
          existing.shares = Math.max(0, existing.shares - qty);
          existing.totalCost = existing.shares * avgPrice;
          if (existing.shares <= 0.00001) holdingsMap.delete(ticker);
        }
      }
    }
  }

  const positions: PortfolioPosition[] = [];
  holdingsMap.forEach((val, sym) => {
    if (val.shares > 0.0001) {
      positions.push({
        id: `rev-pos-${sym.toLowerCase()}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        ticker: sym,
        shares: parseFloat(val.shares.toFixed(6)),
        buyPrice: parseFloat((val.totalCost / val.shares).toFixed(4)),
        currency: val.currency,
        buyDate: val.lastDate,
        notes: 'Revolut Import',
      });
    }
  });

  transactions.sort((a, b) => b.date.localeCompare(a.date));
  dividends.sort((a, b) => b.date.localeCompare(a.date));
  return buildResult('Revolut', positions, transactions, dividends, undefined, 'USD');
}

// ------------------------------------------------------------------------------------------------
// 4. Generic CSV Parser (Supports , ; \t delimiters & European decimal commas)
// ------------------------------------------------------------------------------------------------
function parseGenericCsv(lines: string[], delim: string): ParsedBrokerData {
  const headers = cleanCsvTokens(lines[0], delim).map(h => h.trim().toLowerCase());
  const positions: PortfolioPosition[] = [];

  const tickerIdx = headers.findIndex(h => h.includes('ticker') || h.includes('symbol') || h.includes('тикер') || h.includes('акция'));
  const sharesIdx = headers.findIndex(h => h.includes('share') || h.includes('qty') || h.includes('quantity') || h.includes('брой') || h.includes('дялове'));
  const priceIdx = headers.findIndex(h => h.includes('price') || h.includes('cost') || h.includes('цена') || h.includes('покупна'));
  const currencyIdx = headers.findIndex(h => h.includes('curr') || h.includes('валута'));
  const nameIdx = headers.findIndex(h => h.includes('name') || h.includes('company') || h.includes('име'));

  if (tickerIdx === -1 || (sharesIdx === -1 && priceIdx === -1)) {
    return {
      broker: 'Неразпознат формат',
      positions: [],
      transactions: [],
      dividends: [],
      summary: { totalPositions: 0, totalTransactions: 0, totalDividends: 0, currencies: [], sampleTickers: [] }
    };
  }

  for (let i = 1; i < lines.length; i++) {
    const cells = cleanCsvTokens(lines[i], delim);
    if (cells.length <= tickerIdx) continue;

    const rawCurr = currencyIdx !== -1 ? (cells[currencyIdx] || '').toUpperCase() : 'USD';
    const currency: 'USD' | 'EUR' | 'GBP' = rawCurr.includes('EUR') ? 'EUR' : (rawCurr.includes('GBP') ? 'GBP' : 'USD');
    const ticker = normalizeTicker(cells[tickerIdx], undefined, currency);
    const shares = sharesIdx !== -1 ? cleanNum(cells[sharesIdx]) : 1;
    const buyPrice = priceIdx !== -1 ? cleanNum(cells[priceIdx]) : 0;
    const companyName = nameIdx !== -1 ? cells[nameIdx] : ticker;

    if (ticker && ticker.length >= 1 && shares > 0) {
      positions.push({
        id: `csv-pos-${ticker.toLowerCase()}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        ticker,
        companyName,
        shares: parseFloat(shares.toFixed(6)),
        buyPrice: parseFloat(buyPrice.toFixed(4)),
        currency,
        buyDate: new Date().toISOString().split('T')[0],
        notes: 'CSV Импорт',
      });
    }
  }

  return buildResult('Generic CSV', positions, [], [], undefined, 'EUR');
}

function buildResult(
  broker: ParsedBrokerData['broker'],
  positions: PortfolioPosition[],
  transactions: PortfolioTransaction[],
  dividends: PortfolioDividendRecord[],
  cashBalance?: number,
  baseCurrency: 'EUR' | 'USD' = 'EUR'
): ParsedBrokerData {
  const currenciesSet = new Set<string>();
  positions.forEach(p => currenciesSet.add(p.currency || 'USD'));
  transactions.forEach(t => currenciesSet.add(t.currency || 'USD'));

  const sampleTickers = Array.from(new Set([
    ...positions.map(p => p.ticker),
    ...transactions.map(t => t.ticker),
    ...dividends.map(d => d.ticker)
  ])).slice(0, 10);

  return {
    broker,
    positions,
    transactions,
    dividends,
    cashBalance,
    baseCurrency,
    summary: {
      totalPositions: positions.length,
      totalTransactions: transactions.length,
      totalDividends: dividends.length,
      currencies: Array.from(currenciesSet),
      sampleTickers
    }
  };
}
