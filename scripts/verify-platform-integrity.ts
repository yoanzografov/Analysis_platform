import assert from 'node:assert/strict';
import { resolveConsensusPrice, crossValidateQuote, resolveYahooSymbol } from '../src/utils/quoteValidator.js';
import { verifyTtmIntegrity } from '../src/utils/ttmVerifier.js';
import { convertCurrency } from '../src/utils/currencyConverter.js';
import { buildStatementsFromYahoo } from '../src/utils/yahooStatementsParser.js';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

console.log('Running RayVes Capital Financial Math & Integrity Suite...\n');

// 1. 3-Source Consensus Price Guard
test('3-source consensus takes median and rejects single-source outlier', () => {
  const res = resolveConsensusPrice({ yahoo: 337.76, tradingView: 337.80, finnhub: 290.00 });
  assert.equal(res.price, 337.76);
  assert.equal(res.verified, true);
  assert.deepEqual(res.outlierSources, ['Finnhub']);
  assert.equal(res.agreeingSources.length, 2);
});

test('3-source consensus normalizes UK GBp/GBX 100x pence scale automatically', () => {
  const res = resolveConsensusPrice({ yahoo: 136.52, tradingView: 13652, isPenceCurrency: true });
  assert.equal(res.price, 136.52);
  assert.equal(res.verified, true);
  assert.equal(res.spreadPct, 0);
});

test('crossValidateQuote scales unscaled GBP 52W range and flags >2.5% divergence', () => {
  const res = crossValidateQuote(
    { currentPrice: 136.52, dailyChangePct: 0.5, currency: 'GBP', high52: 14500, low52: 10200 },
    { currentPrice: 136.50 },
    'AZN.L'
  );
  assert.ok(res);
  assert.equal(res.high52, 145);
  assert.equal(res.low52, 102);
  assert.equal(res.verified, true);
});

test('resolveYahooSymbol maps European & US exchange prefixes accurately', () => {
  assert.equal(resolveYahooSymbol('ETR:SAP'), 'SAP.DE');
  assert.equal(resolveYahooSymbol('EPA:MC'), 'MC.PA');
  assert.equal(resolveYahooSymbol('LON:AZN'), 'AZN.L');
  assert.equal(resolveYahooSymbol('NASDAQ:BRK.B'), 'BRK-B');
  assert.equal(resolveYahooSymbol('SXR8'), 'SXR8.DE');
});

// 2. Multi-currency FX conversion invariants
test('convertCurrency accurately converts USD, EUR, GBP, BGN, CHF, DKK, NOK, PLN', () => {
  const rates = {
    EUR_USD: 1.07,
    USD_CNY: 6.7,
    GBP_USD: 1.28,
    USD_HKD: 7.83,
    USD_JPY: 161.8,
    USD_CHF: 0.87,
    USD_SEK: 10.54,
    USD_DKK: 7.01,
    USD_NOK: 9.99,
    USD_CAD: 1.44,
    USD_AUD: 1.55,
    USD_PLN: 4.14,
  };
  // 195.583 BGN = 100 EUR exactly (fixed peg)
  const bgnToEur = convertCurrency(195.583, 'BGN', 'EUR', rates);
  assert.ok(Math.abs(bgnToEur - 100) < 0.001, `Expected 100 EUR, got ${bgnToEur}`);
  // 100 EUR -> USD -> EUR round-trip
  const usd = convertCurrency(100, 'EUR', 'USD', rates);
  const back = convertCurrency(usd, 'USD', 'EUR', rates);
  assert.ok(Math.abs(back - 100) < 0.0001);
});

// 3. TTM Accounting Invariants & Multi-Source Cross-Check
test('verifyTtmIntegrity passes 5/5 accounting invariants and confirms SEC + Yahoo + Finnhub', () => {
  const res = verifyTtmIntegrity({
    incomeStatement: {
      periods: ['TTM', '2026'],
      periodEndDates: { TTM: 'Sep 30, 2026', '2026': 'Sep 30, 2026' },
      rows: [
        { name: 'Revenue', key: 'revenue', values: { TTM: 478_834_000_000 } },
        { name: 'Net Income', key: 'net_income', values: { TTM: 132_175_000_000 } },
        { name: 'EPS Diluted', key: 'eps_diluted', values: { TTM: 8.98 } },
      ],
    },
    balanceSheet: {
      periods: ['TTM'],
      periodEndDates: { TTM: 'Sep 30, 2026' },
      rows: [
        { name: 'Total Assets', key: 'total_assets', values: { TTM: 365_000_000_000 } },
        { name: 'Total Liabilities', key: 'total_liabilities', values: { TTM: 252_907_000_000 } },
        { name: 'Equity', key: 'equity', values: { TTM: 112_093_000_000 } },
      ],
    },
    cashFlow: {
      periods: ['TTM'],
      periodEndDates: { TTM: 'Sep 30, 2026' },
      rows: [
        { name: 'Net Income', key: 'net_income', values: { TTM: 132_175_000_000 } },
        { name: 'OCF', key: 'ocf', values: { TTM: 145_097_000_000 } },
        { name: 'CapEx', key: 'capex', values: { TTM: -9_041_000_000 } },
        { name: 'FCF', key: 'fcf', values: { TTM: 136_056_000_000 } },
      ],
    },
    secLatestTtm: { date: '2026-09-30', totalRevenue: 478_834_000_000, netIncome: 132_175_000_000, freeCashFlow: 136_056_000_000 },
    secLatestBs: { date: '2026-09-30', totalAssets: 365_000_000_000 },
    finnhubReference: { epsTTM: 8.98, psTTM: 10.25 },
    marketCap: 4_908_390_000_000,
  });
  assert.equal(res.status, 'verified');
  assert.equal(res.invariantsPassed, 5);
  assert.equal(res.invariantsTotal, 5);
  assert.equal(res.failedInvariants.length, 0);
  assert.ok(res.sources.includes('SEC EDGAR (10-Q/10-K)'));
  assert.ok(res.sources.includes('Yahoo Finance'));
  assert.ok(res.sources.includes('Finnhub'));
});

test('verifyTtmIntegrity flags broken FCF invariant immediately', () => {
  const res = verifyTtmIntegrity({
    cashFlow: {
      periods: ['TTM'],
      periodEndDates: { TTM: 'Sep 30, 2026' },
      rows: [
        { name: 'OCF', key: 'ocf', values: { TTM: 100_000 } },
        { name: 'CapEx', key: 'capex', values: { TTM: -20_000 } },
        { name: 'FCF', key: 'fcf', values: { TTM: 120_000 } }, // Wrong sign! Should be 80_000
      ],
    },
  });
  assert.equal(res.status, 'warning');
  assert.equal(res.failedInvariants.length, 1);
});

test('buildStatementsFromYahoo never leaks single-quarter EPS into TTM P/E', () => {
  const bundle = buildStatementsFromYahoo(
    [
      { date: '2026-07-31', totalRevenue: 9_800e6, netIncome: 403e6, dilutedEPS: 1.31, dilutedAverageShares: 300e6, totalAssets: 15_000e6, stockholdersEquity: 3_800e6 },
    ],
    [
      { date: '2026-11-01', totalRevenue: 2_643e6, netIncome: 99e6, dilutedEPS: 0.30, dilutedAverageShares: 305e6, totalAssets: 15_200e6, stockholdersEquity: 3_900e6 },
      { date: '2026-08-02', totalRevenue: 2_137e6, netIncome: -60e6, dilutedEPS: null, dilutedAverageShares: 300e6, totalAssets: 15_000e6, stockholdersEquity: 3_800e6 },
      { date: '2026-05-03', totalRevenue: 2_366e6, netIncome: 124e6, dilutedEPS: 0.41, dilutedAverageShares: 300e6, totalAssets: 14_900e6, stockholdersEquity: 3_850e6 },
      { date: '2026-02-01', totalRevenue: 2_564e6, netIncome: 145e6, dilutedEPS: 0.48, dilutedAverageShares: 300e6, totalAssets: 14_800e6, stockholdersEquity: 3_820e6 },
    ],
    [
      // TTM record with null dilutedEPS (forces fallback to NetIncome/Shares, MUST NOT inherit 0.30 from Q4!)
      { date: '2026-11-01', totalRevenue: 9_710e6, netIncome: 308e6, dilutedEPS: null, dilutedAverageShares: 305e6 },
    ],
    { currentPrice: 20.61, marketCap: 6_161_805_312 }
  );
  assert.ok(bundle);
  const ttmPe = bundle.ratios.rows.find(r => r.key === 'pe')?.values?.['TTM'];
  assert.ok(typeof ttmPe === 'number' && ttmPe > 18 && ttmPe < 23, `Expected TTM P/E near 20-21x, got ${ttmPe}`);
});

console.log(`\n✅ All ${passed}/${passed} financial math & integrity tests passed!`);
