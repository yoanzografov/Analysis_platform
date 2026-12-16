#!/usr/bin/env node
/**
 * Automated Stock Data Quality & Cross-Endpoint Consistency Monitor
 * Verifies:
 *   1. /api/sources-health (all 5 external providers online)
 *   2. Canary multi-market basket (US, EU, UK, Swiss, Swedish) across BOTH
 *      /api/stock-quotes (Home / Table / Portfolio) and /api/stock-analysis-details (Stocks)
 *      - Price parity (<= 1.0% diff)
 *      - Market Cap parity (<= 3.0% diff)
 *      - 1D % change sign parity
 *      - Currency accuracy (USD, EUR, GBP, CHF, SEK)
 *      - No GBp pence leakage (52W range scaled consistently with price)
 *      - No ETP tracker substitutions (LS 1x / Leverage Shares / Tracker ETP)
 *   3. Full Interactive Table ticker coverage (>= 98% price, >= 95% Market Cap, 0 ETP corruptions)
 *
 * Usage:
 *   npm run check:data
 *   BASE_URL=https://analysis-platform-pink.vercel.app node scripts/check-data-health.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_URL = (process.env.BASE_URL || 'https://rayves-platform.onrender.com').replace(/\/$/, '');

const CANARY_STOCKS = [
  { ticker: 'AAPL', expectedCurrency: 'USD' },
  { ticker: 'NVDA', expectedCurrency: 'USD' },
  { ticker: 'MSFT', expectedCurrency: 'USD' },
  { ticker: 'AMZN', expectedCurrency: 'USD' },
  { ticker: 'GOOG', expectedCurrency: 'USD' },
  { ticker: 'META', expectedCurrency: 'USD' },
  { ticker: 'BRK.B', expectedCurrency: 'USD' },
  { ticker: 'TSM', expectedCurrency: 'USD' },
  { ticker: 'ASML', expectedCurrency: 'USD' },
  { ticker: 'NVO', expectedCurrency: 'USD' },
  { ticker: 'EPA:MC', expectedCurrency: 'EUR' },
  { ticker: 'ETR:SAP', expectedCurrency: 'EUR' },
  { ticker: 'STMPA', expectedCurrency: 'EUR' },
  { ticker: 'BRBY', expectedCurrency: 'GBP' },
  { ticker: 'SWX:ROG', expectedCurrency: 'CHF' },
  { ticker: 'STO:EVO', expectedCurrency: 'SEK' },
];

async function fetchJson(url) {
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    const out = execFileSync('curl', ['-sS', '--max-time', '20', url], { encoding: 'utf8', maxBuffer: 15 * 1024 * 1024 });
    return JSON.parse(out);
  }
}

function loadCsvTickers() {
  const csvFile = path.resolve(__dirname, '../src/data/initialStocks.ts');
  const txt = fs.readFileSync(csvFile, 'utf8');
  const tickers = [];
  for (const line of txt.split('\n')) {
    const parts = line.split(',');
    const t = parts[1]?.trim();
    if (t && /^[A-Z0-9.:^-]{1,14}$/.test(t) && !tickers.includes(t)) {
      tickers.push(t);
    }
  }
  return tickers;
}

async function main() {
  const failures = [];
  const warnings = [];

  console.log(`\n🔍 RayVes Data Quality Health Check — ${BASE_URL}`);
  console.log('='.repeat(70));

  // 1. Check /api/sources-health
  try {
    const health = await fetchJson(`${BASE_URL}/api/sources-health?force=1`);
    console.log(`\n[1/3] Data Sources Health: ${health.overall?.toUpperCase()} (${health.okCount}/${health.totalCount})`);
    for (const s of health.sources || []) {
      const icon = s.status === 'ok' ? '✅' : '❌';
      console.log(`  ${icon} ${s.name.padEnd(22)} ${String(s.latencyMs + 'ms').padEnd(8)} ${s.detail}`);
      if (s.status !== 'ok') {
        failures.push(`Source down: ${s.name} (${s.detail})`);
      }
    }
  } catch (err) {
    failures.push(`/api/sources-health failed: ${err.message}`);
  }

  // 2. Cross-check canary basket: /api/stock-quotes vs /api/stock-analysis-details
  console.log(`\n[2/3] Canary Multi-Market Cross-Check (${CANARY_STOCKS.length} stocks):`);
  const canarySyms = CANARY_STOCKS.map(c => c.ticker).join(',');
  const quotesRes = await fetchJson(`${BASE_URL}/api/stock-quotes?symbols=${encodeURIComponent(canarySyms)}`);
  const quotes = quotesRes.quotes || {};

  for (const { ticker, expectedCurrency } of CANARY_STOCKS) {
    const q = quotes[ticker];
    let details = null;
    try {
      details = await fetchJson(`${BASE_URL}/api/stock-analysis-details?symbol=${encodeURIComponent(ticker)}`);
    } catch (err) {
      failures.push(`${ticker}: /api/stock-analysis-details error (${err.message})`);
      continue;
    }

    const o = details?.overview || {};
    const issues = [];

    if (!q || !(q.currentPrice > 0)) {
      issues.push('missing quote price');
    }
    if (!(o.currentPrice > 0)) {
      issues.push('missing details price');
    }
    if (q?.companyName && /Leverage Shares|LS 1x|Tracker ETP/i.test(q.companyName)) {
      issues.push(`ETP substitution (${q.companyName})`);
    }
    if (q?.currency && q.currency !== expectedCurrency) {
      issues.push(`quote currency=${q.currency}, expected ${expectedCurrency}`);
    }
    if (details?.currency && details.currency !== expectedCurrency) {
      issues.push(`details currency=${details.currency}, expected ${expectedCurrency}`);
    }
    if (q?.currentPrice > 0 && o.currentPrice > 0) {
      const priceDiffPct = Math.abs(q.currentPrice - o.currentPrice) / o.currentPrice * 100;
      if (priceDiffPct > 1.0) {
        issues.push(`price mismatch quotes=${q.currentPrice} vs details=${o.currentPrice} (${priceDiffPct.toFixed(2)}%)`);
      }
    }
    if (q?.marketCap > 0 && o.marketCap > 0) {
      const mcapDiffPct = Math.abs(q.marketCap - o.marketCap) / o.marketCap * 100;
      if (mcapDiffPct > 3.0) {
        issues.push(`marketCap mismatch ${(q.marketCap / 1e9).toFixed(1)}B vs ${(o.marketCap / 1e9).toFixed(1)}B (${mcapDiffPct.toFixed(1)}%)`);
      }
    } else if (!q?.marketCap || !o.marketCap) {
      issues.push(`missing marketCap (quotes=${Boolean(q?.marketCap)}, details=${Boolean(o.marketCap)})`);
    }
    if (Math.abs(q?.dailyChangePct || 0) > 0.15 && Math.abs(o.dailyChangePct || 0) > 0.15) {
      if (Math.sign(q.dailyChangePct) !== Math.sign(o.dailyChangePct)) {
        issues.push(`1D% sign mismatch quotes=${q.dailyChangePct}% vs details=${o.dailyChangePct}%`);
      }
    }
    if (o.week52High && o.currentPrice > 0 && o.week52High > o.currentPrice * 10) {
      issues.push(`possible GBp pence leak: price=${o.currentPrice}, 52W High=${o.week52High}`);
    }

    // Full 25-metric cross-tab parity check (Overview / Statistics / IS / BS / CF / Ratios / Trailing)
    const fin = details?.financials || {};
    const st = details?.statistics || {};
    const firstColVal = (stmt, key) => {
      const col = stmt?.periods?.[0];
      const row = stmt?.rows?.find(r => r.key === key);
      return col && row && typeof row.values?.[col] === 'number' ? row.values[col] : null;
    };
    const isClose = (a, b, tolPct = 1.5, absTol = 0.15) => {
      if (a == null || b == null) return true;
      if (Math.abs(a - b) <= absTol) return true;
      return (Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-9)) * 100 <= tolPct;
    };
    const metricPairs = [
      ['Revenue', fin.revenue, firstColVal(fin.incomeStatement, 'revenue')],
      ['GrossProfit', fin.grossProfit, firstColVal(fin.incomeStatement, 'gross_profit')],
      ['OperatingIncome', fin.operatingIncome, firstColVal(fin.incomeStatement, 'operating_income')],
      ['NetIncome(Ov/IS)', fin.netIncome, firstColVal(fin.incomeStatement, 'net_income')],
      ['NetIncome(IS/CF)', firstColVal(fin.incomeStatement, 'net_income'), firstColVal(fin.cashFlow, 'net_income')],
      ['NetIncome(IS/Tr)', firstColVal(fin.incomeStatement, 'net_income'), firstColVal(fin.trailingIncomeStatement, 'net_income')],
      ['OCF', fin.operatingCashFlow, firstColVal(fin.cashFlow, 'ocf')],
      ['FCF(Ov/IS)', fin.freeCashFlow, firstColVal(fin.incomeStatement, 'fcf')],
      ['FCF(IS/CF)', firstColVal(fin.incomeStatement, 'fcf'), firstColVal(fin.cashFlow, 'fcf')],
      ['FCF(IS/Tr)', firstColVal(fin.incomeStatement, 'fcf'), firstColVal(fin.trailingCashFlow, 'fcf')],
      ['TotalCash', fin.totalCash, firstColVal(fin.balanceSheet, 'cash')],
      ['TotalDebt', fin.totalDebt, firstColVal(fin.balanceSheet, 'total_debt')],
      ['MarketCap', o.marketCap, firstColVal(fin.ratios, 'market_cap')],
      ['EV', st.enterpriseValue, firstColVal(fin.ratios, 'ev')],
      ['P/E', st.peRatio, firstColVal(fin.ratios, 'pe')],
      ['P/S', st.priceToSales, firstColVal(fin.ratios, 'ps')],
      ['P/B', st.priceToBook, firstColVal(fin.ratios, 'pb')],
      ['P/FCF', st.priceToFcf, firstColVal(fin.ratios, 'pfcf')],
      ['EV/Sales', st.evToRevenue, firstColVal(fin.ratios, 'ev_sales')],
      ['EV/EBITDA', st.evToEbitda, firstColVal(fin.ratios, 'ev_ebitda')],
      ['EV/FCF', st.evToFcf, firstColVal(fin.ratios, 'ev_fcf')],
      ['GrossMargin', st.grossMargin, firstColVal(fin.incomeStatement, 'gross_margin')],
      ['OperMargin', st.operatingMargin, firstColVal(fin.incomeStatement, 'oper_margin')],
      ['NetMargin', st.profitMargin, firstColVal(fin.incomeStatement, 'net_margin')],
      ['FCFMargin', st.fcfMargin, firstColVal(fin.cashFlow, 'fcf_margin')],
      ['ROE', st.returnOnEquity, firstColVal(fin.ratios, 'roe')],
      ['ROA', st.returnOnAssets, firstColVal(fin.ratios, 'roa')],
      ['Debt/Equity', st.debtToEquity, firstColVal(fin.ratios, 'debt_equity')],
      ['CurrentRatio', st.currentRatio, firstColVal(fin.ratios, 'current_ratio')],
    ];
    for (const [mName, a, b] of metricPairs) {
      if (!isClose(a, b)) {
        issues.push(`${mName} mismatch (${a} vs ${b})`);
      }
    }

    // TTM Institutional Integrity Verification Check (SEC EDGAR / TV cross-check + 5 accounting invariants)
    const ttmVer = details?.ttmVerification;
    if (!ttmVer) {
      issues.push('missing ttmVerification payload');
    } else if (Array.isArray(ttmVer.failedInvariants) && ttmVer.failedInvariants.length > 0) {
      issues.push(`TTM invariants failed: ${ttmVer.failedInvariants.join(', ')}`);
    }

    const icon = issues.length === 0 ? '✅' : '❌';
    const verifiedTag = q?.verified ? '✓2x' : '   ';
    const ttmTag = ttmVer
      ? (ttmVer.status === 'verified' || ttmVer.status === 'sec_primary'
          ? `TTM:✓(${ttmVer.sources.map(s => s.startsWith('SEC') ? 'SEC' : s.startsWith('Trading') ? 'TV' : 'YF').join('+')})`
          : `TTM:${ttmVer.status}`)
      : 'TTM:NONE';
    console.log(
      `  ${icon} ${ticker.padEnd(8)} ${verifiedTag} ${(details.currency || '-').padEnd(4)} P=${String(q?.currentPrice ?? '-').padEnd(8)} 1D=${String((q?.dailyChangePct ?? 0) + '%').padEnd(8)} MCap=${(q?.marketCap ? (q.marketCap / 1e9).toFixed(1) + 'B' : 'NONE').padEnd(8)} ${ttmTag}` +
      (issues.length ? `  <-- ${issues.join('; ')}` : '')
    );
    if (issues.length > 0) {
      failures.push(`${ticker}: ${issues.join('; ')}`);
    }
  }

  // 3. Full Interactive Table coverage check
  const allTickers = loadCsvTickers();
  console.log(`\n[3/3] Full Interactive Table Coverage (${allTickers.length} tickers):`);
  const fullRes = await fetchJson(`${BASE_URL}/api/stock-quotes?symbols=${encodeURIComponent(allTickers.join(','))}`);
  const fullQuotes = fullRes.quotes || {};
  let hasPrice = 0;
  let hasMcap = 0;
  let etpCount = 0;
  const missingPrice = [];

  for (const t of allTickers) {
    const item = fullQuotes[t];
    if (item && item.currentPrice > 0) hasPrice++;
    else missingPrice.push(t);
    if (item && item.marketCap > 0) hasMcap++;
    if (item?.companyName && /Leverage Shares|LS 1x|Tracker ETP/i.test(item.companyName)) {
      etpCount++;
      failures.push(`Full scan ETP corruption: ${t} -> ${item.companyName}`);
    }
  }

  const pricePct = (hasPrice / allTickers.length) * 100;
  const mcapPct = (hasMcap / allTickers.length) * 100;
  console.log(`  Live prices:     ${hasPrice}/${allTickers.length} (${pricePct.toFixed(1)}%)`);
  console.log(`  Live Market Cap: ${hasMcap}/${allTickers.length} (${mcapPct.toFixed(1)}%)`);
  console.log(`  Cross-verified:  ${fullRes.verifiedCount ?? 0}`);
  console.log(`  ETP corruptions: ${etpCount}`);
  if (missingPrice.length > 0) {
    warnings.push(`Missing price (${missingPrice.length}): ${missingPrice.join(', ')}`);
  }
  if (pricePct < 98) failures.push(`Price coverage dropped below 98%: ${pricePct.toFixed(1)}%`);
  if (mcapPct < 95) failures.push(`Market Cap coverage dropped below 95%: ${mcapPct.toFixed(1)}%`);

  console.log('\n' + '='.repeat(70));
  if (warnings.length > 0) {
    console.log('⚠️  Warnings:');
    warnings.forEach(w => console.log(`  - ${w}`));
  }
  if (failures.length > 0) {
    console.error(`❌ FAILED with ${failures.length} issue(s):`);
    failures.forEach(f => console.error(`  - ${f}`));
    process.exit(1);
  }
  console.log('✅ ALL DATA QUALITY CHECKS PASSED!\n');
}

main().catch(err => {
  console.error('❌ Fatal check error:', err);
  process.exit(1);
});
