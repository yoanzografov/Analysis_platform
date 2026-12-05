#!/usr/bin/env node
/**
 * Fetches real monthly HICP (CPI) index for Bulgaria from Eurostat Dissemination API (JSON-stat 2.0).
 * Checks active Eurostat HICP datasets/units and selects the single most up-to-date base year series
 * (never mixing base years).
 *
 * Output: data/cpi-bg.json
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_PATH = path.resolve(__dirname, '..', 'data', 'cpi-bg.json');

const CANDIDATES = [
  {
    dataset: 'ei_cphi_m',
    baseUnit: 'HICP2025',
    url: 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/ei_cphi_m?format=JSON&geo=BG&unit=HICP2025&indic=TOTAL',
  },
  {
    dataset: 'prc_hicp_midx',
    baseUnit: 'I25',
    url: 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_hicp_midx?format=JSON&geo=BG&coicop=CP00&unit=I25',
  },
  {
    dataset: 'prc_hicp_midx',
    baseUnit: 'I15',
    url: 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_hicp_midx?format=JSON&geo=BG&coicop=CP00&unit=I15',
  },
];

async function fetchJsonWithRetry(url, attempts = 3) {
  let lastErr = null;
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'RayVes-Platform/1.0 (+https://analysis-platform-pink.vercel.app)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(25000),
      });
      if (!res.ok) {
        lastErr = new Error(`HTTP ${res.status}`);
        if (res.status === 404 || res.status === 400) break;
        continue;
      }
      return await res.json();
    } catch (err) {
      lastErr = err;
      if (i < attempts) {
        await new Promise((r) => setTimeout(r, 1200 * i));
      }
    }
  }
  throw lastErr || new Error('Failed to fetch');
}

function parseJsonStatMonthly(json) {
  const timeIndex = json?.dimension?.time?.category?.index;
  const values = json?.value;
  if (!timeIndex || !values) return [];

  const entries = [];
  for (const [period, idx] of Object.entries(timeIndex)) {
    if (!/^\d{4}-\d{2}$/.test(period)) continue;
    const rawVal = Array.isArray(values) ? values[idx] : values[String(idx)];
    const num = typeof rawVal === 'number' ? rawVal : Number(rawVal);
    if (!Number.isFinite(num) || num <= 0) continue;
    entries.push([period, parseFloat(num.toFixed(2))]);
  }
  entries.sort((a, b) => a[0].localeCompare(b[0]));
  return entries;
}

async function main() {
  console.log('Checking Eurostat Dissemination API for Bulgaria HICP monthly index...');
  let best = null;

  for (const cand of CANDIDATES) {
    try {
      const json = await fetchJsonWithRetry(cand.url, 3);
      const entries = parseJsonStatMonthly(json);
      const firstMonth = entries[0]?.[0] || null;
      const lastMonth = entries[entries.length - 1]?.[0] || null;
      console.log(
        `  [${cand.dataset} | unit=${cand.baseUnit}] count=${entries.length}, range=${firstMonth} -> ${lastMonth}, updated=${json?.updated || 'n/a'}`
      );

      if (entries.length >= 120) {
        if (!best || lastMonth > best.lastMonth || (lastMonth === best.lastMonth && entries.length > best.entries.length)) {
          best = {
            ...cand,
            entries,
            firstMonth,
            lastMonth,
            updated: typeof json?.updated === 'string' ? json.updated.slice(0, 10) : new Date().toISOString().slice(0, 10),
          };
        }
      }
    } catch (err) {
      console.log(`  [${cand.dataset} | unit=${cand.baseUnit}] skipped: ${err?.message || err}`);
    }
  }

  if (!best) {
    throw new Error('Could not retrieve a valid Bulgaria HICP monthly series from Eurostat API.');
  }

  const dataMap = Object.fromEntries(best.entries);
  const payload = {
    lastUpdated: best.updated,
    baseUnit: best.baseUnit,
    dataset: best.dataset,
    source: `Eurostat Dissemination API (${best.dataset}, geo=BG, unit=${best.baseUnit})`,
    firstAvailableMonth: best.firstMonth,
    lastAvailableMonth: best.lastMonth,
    data: dataMap,
  };

  await fs.mkdir(path.dirname(OUT_PATH), { recursive: true });
  await fs.writeFile(OUT_PATH, JSON.stringify(payload, null, 2) + '\n', 'utf8');

  console.log(
    `\nSaved ${best.entries.length} real monthly CPI observations (${best.firstMonth} -> ${best.lastMonth}, unit=${best.baseUnit}) to ${OUT_PATH}`
  );
  console.log('Latest 3 months:', best.entries.slice(-3));
}

main().catch((err) => {
  console.error('fetch-cpi failed:', err);
  process.exit(1);
});
