#!/usr/bin/env node
/**
 * Fetches real historical monthly closing prices in EUR for SXR8.DE
 * (iShares Core S&P 500 UCITS ETF Acc) from Yahoo Finance from 2010-06 to latest available month.
 *
 * Output: data/sxr8.json
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YahooFinance from 'yahoo-finance2';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_PATH = path.resolve(__dirname, '..', 'data', 'sxr8.json');

const TICKER = 'SXR8.DE';
const FIRST_MONTH = '2010-06';

async function main() {
  const yf = new YahooFinance({ suppressNotices: ['yahooSurvey', 'ripHistorical'] });
  console.log(`Fetching real monthly historical closes for ${TICKER} from Yahoo Finance...`);

  const [chartRes, quoteRes] = await Promise.all([
    yf.chart(TICKER, {
      period1: '2010-05-01',
      period2: new Date(),
      interval: '1mo',
    }),
    yf.quote(TICKER).catch(() => null),
  ]);

  const quotes = Array.isArray(chartRes?.quotes) ? chartRes.quotes : [];
  if (quotes.length === 0) {
    throw new Error(`No monthly quotes returned from Yahoo Finance for ${TICKER}`);
  }

  const byMonth = new Map();
  for (const q of quotes) {
    if (!q?.date || typeof q?.close !== 'number' || !Number.isFinite(q.close) || q.close <= 0) continue;
    const d = new Date(q.date);
    if (Number.isNaN(d.getTime())) continue;
    const ym = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    if (ym < FIRST_MONTH) continue;
    byMonth.set(ym, parseFloat(q.close.toFixed(2)));
  }

  // Ensure latest live regularMarketPrice is reflected for the latest market month if valid
  if (quoteRes?.regularMarketPrice && quoteRes?.regularMarketTime) {
    const qDate = new Date(quoteRes.regularMarketTime);
    if (!Number.isNaN(qDate.getTime())) {
      const qYm = `${qDate.getUTCFullYear()}-${String(qDate.getUTCMonth() + 1).padStart(2, '0')}`;
      if (qYm >= FIRST_MONTH && Number.isFinite(quoteRes.regularMarketPrice) && quoteRes.regularMarketPrice > 0) {
        byMonth.set(qYm, parseFloat(quoteRes.regularMarketPrice.toFixed(2)));
      }
    }
  }

  const sortedEntries = Array.from(byMonth.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  if (sortedEntries.length === 0) {
    throw new Error(`Parsed 0 monthly prices for ${TICKER}`);
  }

  const firstAvailableMonth = sortedEntries[0][0];
  const lastAvailableMonth = sortedEntries[sortedEntries.length - 1][0];
  const lastClose = sortedEntries[sortedEntries.length - 1][1];

  const payload = {
    ticker: TICKER,
    name: quoteRes?.longName || quoteRes?.shortName || 'iShares Core S&P 500 UCITS ETF (Acc)',
    currency: quoteRes?.currency || 'EUR',
    firstAvailableMonth,
    lastAvailableMonth,
    lastPrice: lastClose,
    lastUpdated: new Date().toISOString().slice(0, 10),
    data: Object.fromEntries(sortedEntries),
  };

  await fs.mkdir(path.dirname(OUT_PATH), { recursive: true });
  await fs.writeFile(OUT_PATH, JSON.stringify(payload, null, 2) + '\n', 'utf8');

  console.log(
    `Saved ${sortedEntries.length} real monthly closes for ${TICKER} (${firstAvailableMonth} -> ${lastAvailableMonth}, latest: ${lastClose} EUR) to ${OUT_PATH}`
  );
  console.log('First 3 months:', sortedEntries.slice(0, 3));
  console.log('Latest 3 months:', sortedEntries.slice(-3));
}

main().catch((err) => {
  console.error('fetch-sxr8 failed:', err);
  process.exit(1);
});
