// Live official Consumer Price Index (CPI / HICP) history fetcher from FRED (BLS & Eurostat)
// Zero fabricated data — returns strictly official published monthly index series.

export type CpiRegionKey = 'US' | 'EU' | 'BG';

export interface CpiMonthlyPoint {
  /** YYYY-MM */
  d: string;
  /** Official CPI/HICP index value */
  v: number;
}

export interface CpiRegionSeries {
  region: CpiRegionKey;
  fredId: string;
  label: string;
  shortLabel: string;
  currency: 'USD' | 'EUR';
  currencySymbol: '$' | '€';
  source: string;
  earliestDate: string;
  latestDate: string;
  latestValue: number;
  latestYoYPct: number | null;
  points: CpiMonthlyPoint[];
}

export interface InflationCpiHistoryResponse {
  fetchedAt: string;
  regions: Record<CpiRegionKey, CpiRegionSeries | null>;
}

const FRED_SERIES_CONFIG: Array<{
  region: CpiRegionKey;
  fredId: string;
  label: string;
  shortLabel: string;
  currency: 'USD' | 'EUR';
  currencySymbol: '$' | '€';
  source: string;
}> = [
  {
    region: 'US',
    fredId: 'CPIAUCSL',
    label: 'САЩ — BLS CPI-U (USD)',
    shortLabel: 'САЩ (USD)',
    currency: 'USD',
    currencySymbol: '$',
    source: 'U.S. Bureau of Labor Statistics (FRED: CPIAUCSL)',
  },
  {
    region: 'EU',
    fredId: 'CP0000EZ19M086NEST',
    label: 'Еврозона — Eurostat HICP (EUR)',
    shortLabel: 'Еврозона (EUR)',
    currency: 'EUR',
    currencySymbol: '€',
    source: 'Eurostat HICP (FRED: CP0000EZ19M086NEST)',
  },
  {
    region: 'BG',
    fredId: 'CP0000BGM086NEST',
    label: 'България — Eurostat / НСИ HICP (EUR)',
    shortLabel: 'България (EUR)',
    currency: 'EUR',
    currencySymbol: '€',
    source: 'Eurostat / НСИ HICP (FRED: CP0000BGM086NEST)',
  },
];

async function fetchFredSeries(cfg: (typeof FRED_SERIES_CONFIG)[number]): Promise<CpiRegionSeries | null> {
  try {
    const res = await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(cfg.fredId)}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; RayVesPlatform/1.0)',
        Accept: 'text/csv,text/plain,*/*',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const csv = await res.text();
    const lines = csv.split(/\r?\n/);
    const points: CpiMonthlyPoint[] = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const comma = line.indexOf(',');
      if (comma === -1) continue;
      const rawDate = line.slice(0, comma).trim();
      const rawVal = line.slice(comma + 1).trim();
      if (!rawDate || !rawVal || rawVal === '.') continue;
      const num = Number(rawVal);
      if (!Number.isFinite(num) || num <= 0) continue;
      const ym = rawDate.slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(ym)) continue;
      points.push({ d: ym, v: num });
    }

    if (points.length === 0) return null;
    points.sort((a, b) => a.d.localeCompare(b.d));

    const latest = points[points.length - 1];
    const byYm = new Map(points.map((p) => [p.d, p.v]));
    let latestYoYPct: number | null = null;
    for (let i = points.length - 1; i >= Math.max(0, points.length - 4); i--) {
      const cur = points[i];
      const [cy, cm] = cur.d.split('-').map(Number);
      const prevVal = byYm.get(`${cy - 1}-${String(cm).padStart(2, '0')}`);
      if (prevVal && prevVal > 0) {
        latestYoYPct = parseFloat((((cur.v - prevVal) / prevVal) * 100).toFixed(2));
        break;
      }
    }

    return {
      region: cfg.region,
      fredId: cfg.fredId,
      label: cfg.label,
      shortLabel: cfg.shortLabel,
      currency: cfg.currency,
      currencySymbol: cfg.currencySymbol,
      source: cfg.source,
      earliestDate: points[0].d,
      latestDate: latest.d,
      latestValue: latest.v,
      latestYoYPct,
      points,
    };
  } catch {
    return null;
  }
}

export async function fetchInflationCpiHistory(): Promise<InflationCpiHistoryResponse> {
  const results = await Promise.all(FRED_SERIES_CONFIG.map((cfg) => fetchFredSeries(cfg)));
  const regions: Record<CpiRegionKey, CpiRegionSeries | null> = {
    US: null,
    EU: null,
    BG: null,
  };
  for (const r of results) {
    if (r) regions[r.region] = r;
  }
  return {
    fetchedAt: new Date().toISOString(),
    regions,
  };
}
