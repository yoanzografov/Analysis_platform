// Live Operating Metrics & Breakdowns fetcher (1:1 StockAnalysis.com /metrics/ architecture)
// Primary source: StockAnalysis.com /metrics/ + parallel detail sub-pages (TipRanks / official filings, up to 20Q / 5Y unmasked)
// Fallback source (for tickers without StockAnalysis /metrics/ coverage): Yahoo Finance official fundamentalsTimeSeries (OpEx, Profitability, Margins, Productivity)
// Zero fabricated numbers, zero synthetic segment splits.

export interface MetricDataPoint {
  date: string;          // YYYY-MM-DD
  value: number | null;
  change: number | null; // YoY absolute change
  growth: number | null; // YoY % growth (percentage points, e.g. 27.47 -> +27.47%)
}

export interface MetricSeries {
  name: string;
  category: string;
  type: 'cumulative' | 'snapshot';
  valueType: 'CURRENCY' | 'PERCENT' | 'NUMBER';
  isGrowthRow: boolean;
  singlePageSlug?: string | null;
  definition?: string | null;
  trailing: MetricDataPoint[];
  quarterly: MetricDataPoint[];
  annual?: MetricDataPoint[];
}

export interface MetricGroup {
  id: string;
  title: string;
  slug: string | null;
  isOperatingGroup: boolean;
  isMarginGroup: boolean;
  supportsPctOfTotal: boolean;
  hasAnnualOnly: boolean;
  rows: MetricSeries[];
  detailSeries: MetricSeries[];
}

export interface SingleMetricPage {
  slug: string;
  name: string;
  category: string;
  definition: string | null;
  type: 'cumulative' | 'snapshot';
  valueType: 'CURRENCY' | 'PERCENT' | 'NUMBER';
  trailing: MetricDataPoint[];
  quarterly: MetricDataPoint[];
}

export interface StockMetricsResponse {
  ticker: string;
  companyName: string;
  exchange: string;
  currency: string;
  source: 'stockanalysis-tipranks' | 'yahoo-fundamentals';
  sourceLabel: string;
  sourceUrl: string | null;
  lastUpdated: string | null;
  fetchedAt: string;
  hasQuarterly: boolean;
  hasTrailing: boolean;
  hasAnnual: boolean;
  groups: MetricGroup[];
  singlePages: SingleMetricPage[];
  notice?: string | null;
}

const UA_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

const EXCHANGE_TO_SA: Record<string, string> = {
  ETR: 'etr', XETR: 'etr', FWB: 'fra', FRA: 'fra',
  EPA: 'epa', PAR: 'epa', AMS: 'ams', EBR: 'ebr',
  LON: 'lon', LSE: 'lon', MIL: 'bit', BIT: 'bit',
  BME: 'bme', SWX: 'swx', SIX: 'swx', STO: 'sto',
  CPH: 'cph', HEL: 'hel', OSL: 'osl', WSE: 'wse',
  TSX: 'tsx', TSE: 'tyo', TYO: 'tyo', HKG: 'hkg',
  ASX: 'asx', KRX: 'krx', BSE: 'bul', BUL: 'bul',
};

const EXCHANGE_TO_YAHOO_SUFFIX: Record<string, string> = {
  ETR: '.DE', XETR: '.DE', FRA: '.F', FWB: '.F',
  EPA: '.PA', PAR: '.PA', AMS: '.AS', EBR: '.BR',
  LON: '.L', LSE: '.L', MIL: '.MI', BIT: '.MI',
  BME: '.MC', SWX: '.SW', SIX: '.SW', STO: '.ST',
  CPH: '.CO', HEL: '.HE', OSL: '.OL', WSE: '.WA',
  TSX: '.TO', TSE: '.T', TYO: '.T', HKG: '.HK',
  ASX: '.AX', KRX: '.KS', BSE: '.SO', BUL: '.SO',
};

const YAHOO_SUFFIX_TO_SA: Record<string, string> = {
  DE: 'etr', F: 'fra', PA: 'epa', AS: 'ams', BR: 'ebr',
  L: 'lon', MI: 'bit', MC: 'bme', SW: 'swx', ST: 'sto',
  CO: 'cph', HE: 'hel', OL: 'osl', WA: 'wse', VI: 'vie',
  TO: 'tsx', T: 'tyo', HK: 'hkg', AX: 'asx', KS: 'krx',
  TW: 'tpe', NS: 'nse', SI: 'sgx', SA: 'bvmf', SO: 'bul',
};

function toYahooSym(rawTicker: string): string {
  const clean = rawTicker.trim().toUpperCase();
  if (clean.includes(':')) {
    const [ex, sym] = clean.split(':');
    const suffix = EXCHANGE_TO_YAHOO_SUFFIX[ex];
    if (suffix) return `${sym}${suffix}`;
    return sym.replace(/\./g, '-');
  }
  // Preserve real exchange suffixes (e.g. RHM.DE, AIR.PA, NESN.SW, 7203.T, BP.L, ASML.AS)
  if (clean.includes('.')) {
    const dotIdx = clean.lastIndexOf('.');
    const suffix = clean.slice(dotIdx + 1);
    if (YAHOO_SUFFIX_TO_SA[suffix]) {
      return clean;
    }
    // US share classes like BRK.B / BF.B / HEI.A -> BRK-B / BF-B / HEI-A
    return clean.replace(/\./g, '-');
  }
  return clean;
}

function slugifyTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseSvelteKitPayload(html: string): { info: any; data: any } | null {
  const idx = html.indexOf('node_ids:');
  if (idx === -1) return null;
  const dIdx = html.indexOf('data: [', idx);
  if (dIdx === -1) return null;
  const start = dIdx + 6;
  let depth = 0;
  let inStr = false;
  let quote = '';
  let esc = false;
  let end = -1;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (inStr) {
      if (esc) {
        esc = false;
        continue;
      }
      if (ch === '\\') {
        esc = true;
        continue;
      }
      if (ch === quote) inStr = false;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inStr = true;
      quote = ch;
      continue;
    }
    if (ch === '[') depth++;
    else if (ch === ']') {
      depth--;
      if (depth === 0) {
        end = i + 1;
        break;
      }
    }
  }
  if (end === -1) return null;
  try {
    const arrExpr = html.slice(start, end);
    // SvelteKit emits JS object literal with `void 0` and unquoted keys; Function parses it cleanly.
    const arr = new Function(`return ${arrExpr}`)();
    if (!Array.isArray(arr)) return null;
    const info = arr[1]?.data?.info ?? null;
    const node2 = arr[2]?.data?.data ?? arr[2]?.data ?? null;
    return { info, data: node2 };
  } catch {
    return null;
  }
}

function toFiniteNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v !== '[PRO]' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function parseRawValues(rawValues: any[]): MetricDataPoint[] {
  if (!Array.isArray(rawValues)) return [];
  const out: MetricDataPoint[] = [];
  const seen = new Set<string>();
  for (const pt of rawValues) {
    if (!pt || typeof pt.x !== 'string') continue;
    const val = toFiniteNumber(pt.y);
    if (val === null) continue; // Skip "[PRO]" and empty cells strictly
    if (seen.has(pt.x)) continue;
    seen.add(pt.x);
    out.push({
      date: pt.x,
      value: val,
      change: toFiniteNumber(pt.change),
      growth: toFiniteNumber(pt.growth),
    });
  }
  out.sort((a, b) => b.date.localeCompare(a.date));
  return out;
}

function enrichYoYChangeAndGrowth(points: MetricDataPoint[], isAnnual = false): MetricDataPoint[] {
  if (points.length < 2) return points;
  const byDate = new Map<string, number>();
  for (const p of points) {
    if (p.value !== null) byDate.set(p.date, p.value);
  }
  return points.map((p, idx) => {
    if (p.value === null) return p;
    if (p.change !== null && p.growth !== null) return p;

    // Match ~1 year earlier (330..400 days prior)
    const curMs = new Date(`${p.date}T00:00:00Z`).getTime();
    let priorVal: number | null = null;
    if (isAnnual) {
      const next = points[idx + 1];
      if (next && next.value !== null) priorVal = next.value;
    } else if (Number.isFinite(curMs)) {
      let bestDiff = Infinity;
      for (const cand of points) {
        if (cand.value === null) continue;
        const cMs = new Date(`${cand.date}T00:00:00Z`).getTime();
        const diffDays = (curMs - cMs) / 86400000;
        if (diffDays >= 320 && diffDays <= 410) {
          const err = Math.abs(diffDays - 365);
          if (err < bestDiff) {
            bestDiff = err;
            priorVal = cand.value;
          }
        }
      }
    }

    if (priorVal === null) return p;
    const change = p.change ?? (p.value - priorVal);
    const growth = p.growth ?? (priorVal > 0 && p.value >= 0 ? ((p.value - priorVal) / priorVal) * 100 : null);
    return {
      date: p.date,
      value: p.value,
      change: Number.isFinite(change) ? change : null,
      growth: growth !== null && Number.isFinite(growth) ? growth : null,
    };
  });
}

function normalizeValueType(
  rawValueType: string | undefined,
  groupTitle: string,
  metricName: string,
  isGrowthRow: boolean
): 'CURRENCY' | 'PERCENT' | 'NUMBER' {
  if (isGrowthRow) return 'PERCENT';
  if (rawValueType === 'PERCENT') return 'PERCENT';
  if (/margin|rate|yield|share\s*\(%|\bpercent\b/i.test(groupTitle) || /margin|yield|rate\b/i.test(metricName)) {
    return 'PERCENT';
  }
  if (rawValueType === 'NUMBER') return 'NUMBER';
  if (/users|devices|iphones|subscribers|vehicles|delivered|transactions|employees|stores|restaurants|flights|passengers|customers|accounts/i.test(metricName) && !/revenue|income|profit|msrp|price|arpu|average revenue|spend|cost|expense/i.test(metricName)) {
    return 'NUMBER';
  }
  if (rawValueType === 'CURRENCY') return 'CURRENCY';
  return 'NUMBER';
}

function companyNamesCompatible(a: string | undefined | null, b: string | undefined | null): boolean {
  if (!a || !b) return true;
  const clean = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !['inc', 'corp', 'corporation', 'ltd', 'plc', 'se', 'nv', 'ag', 'sa', 'co', 'company', 'holdings', 'holding', 'group', 'class', 'the', 'and'].includes(w));
  const ta = clean(a);
  const tb = new Set(clean(b));
  if (ta.length === 0 || tb.size === 0) return true;
  return ta.some((t) => tb.has(t));
}

async function fetchPageHtml(url: string, timeoutMs = 4500): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: UA_HEADERS,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

async function fetchFromStockAnalysis(
  rawTicker: string,
  yahooFinance?: any,
  companyNameHint?: string
): Promise<StockMetricsResponse | null> {
  const cleanRaw = rawTicker.trim().toUpperCase();
  const hasExchange = cleanRaw.includes(':');
  const [exPrefix, rawSym] = hasExchange ? cleanRaw.split(':') : ['', cleanRaw];
  const lowerSym = rawSym.toLowerCase();

  // Build candidate URLs in priority order
  const candidates: Array<{ url: string; basePath: string; requiresNameCheck: boolean }> = [];
  if (hasExchange && !['NASDAQ', 'NYSE', 'AMEX', 'ARCA', 'BATS', 'OTC'].includes(exPrefix)) {
    const saEx = EXCHANGE_TO_SA[exPrefix];
    if (saEx) {
      candidates.push({
        url: `https://stockanalysis.com/quote/${saEx}/${encodeURIComponent(rawSym)}/metrics/`,
        basePath: `/quote/${saEx}/${encodeURIComponent(rawSym)}/metrics/`,
        requiresNameCheck: false,
      });
    }
    // Dual-listed / ADR fallback (e.g. ETR:SAP -> /stocks/sap/metrics/, AMS:ASML -> /stocks/asml/metrics/)
    if (/^[a-z]{1,5}$/.test(lowerSym)) {
      candidates.push({
        url: `https://stockanalysis.com/stocks/${encodeURIComponent(lowerSym)}/metrics/`,
        basePath: `/stocks/${encodeURIComponent(lowerSym)}/metrics/`,
        requiresNameCheck: true,
      });
    }
  } else if (!hasExchange && cleanRaw.includes('.')) {
    const dotIdx = cleanRaw.lastIndexOf('.');
    const base = cleanRaw.slice(0, dotIdx);
    const suffix = cleanRaw.slice(dotIdx + 1);
    const saEx = YAHOO_SUFFIX_TO_SA[suffix];
    if (saEx) {
      candidates.push({
        url: `https://stockanalysis.com/quote/${saEx}/${encodeURIComponent(base)}/metrics/`,
        basePath: `/quote/${saEx}/${encodeURIComponent(base)}/metrics/`,
        requiresNameCheck: false,
      });
      if (/^[a-z]{1,5}$/i.test(base)) {
        candidates.push({
          url: `https://stockanalysis.com/stocks/${encodeURIComponent(base.toLowerCase())}/metrics/`,
          basePath: `/stocks/${encodeURIComponent(base.toLowerCase())}/metrics/`,
          requiresNameCheck: true,
        });
      }
    } else {
      candidates.push({
        url: `https://stockanalysis.com/stocks/${encodeURIComponent(lowerSym)}/metrics/`,
        basePath: `/stocks/${encodeURIComponent(lowerSym)}/metrics/`,
        requiresNameCheck: false,
      });
    }
  } else {
    candidates.push({
      url: `https://stockanalysis.com/stocks/${encodeURIComponent(lowerSym)}/metrics/`,
      basePath: `/stocks/${encodeURIComponent(lowerSym)}/metrics/`,
      requiresNameCheck: false,
    });
  }

  let mainHtml: string | null = null;
  let mainUrl = '';
  let mainBasePath = '';
  let parsedMain: { info: any; data: any } | null = null;

  let expectedCompanyName = companyNameHint || '';

  for (const cand of candidates) {
    const html = await fetchPageHtml(cand.url, 5000);
    if (!html) continue;
    const parsed = parseSvelteKitPayload(html);
    if (!parsed?.data || !Array.isArray(parsed.data.groups) || parsed.data.groups.length === 0) continue;

    if (cand.requiresNameCheck) {
      if (!expectedCompanyName && yahooFinance) {
        try {
          const yq = await yahooFinance.quote(toYahooSym(rawTicker)).catch(() => null);
          expectedCompanyName = yq?.longName || yq?.shortName || '';
        } catch {}
      }
      const saName = parsed.info?.nameFull || parsed.info?.name || '';
      if (expectedCompanyName && saName && !companyNamesCompatible(expectedCompanyName, saName)) {
        continue;
      }
    }

    mainHtml = html;
    mainUrl = cand.url;
    mainBasePath = cand.basePath;
    parsedMain = parsed;
    break;
  }

  if (!mainHtml || !parsedMain?.data) return null;

  const info = parsedMain.info || {};
  const d = parsedMain.data;

  // Discover actual slug links in HTML so we never miss custom slugs
  const hrefSlugs = new Set<string>();
  const escapedBase = mainBasePath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const slugRe = new RegExp(`${escapedBase}([a-z0-9-]+)/`, 'gi');
  for (const m of mainHtml.matchAll(slugRe)) {
    if (m[1]) hrefSlugs.add(m[1].toLowerCase());
  }

  const navItems: string[] = Array.isArray(d.navigationItems) ? d.navigationItems : [];
  const rawSinglePages: Array<{ page_path: string; definition?: string; metric_name: string }> = Array.isArray(d.singlePages)
    ? d.singlePages
    : [];

  // Map navigation item title -> exact slug
  const groupTitleToSlug = new Map<string, string>();
  for (const title of navItems) {
    const slug = slugifyTitle(title);
    if (hrefSlugs.size === 0 || hrefSlugs.has(slug)) {
      groupTitleToSlug.set(title, slug);
    } else {
      // Try fuzzy match among hrefSlugs
      const found = Array.from(hrefSlugs).find((s) => s.includes(slug) || slug.includes(s));
      groupTitleToSlug.set(title, found || slug);
    }
  }

  // Parallel fetch of group detail pages + single metric pages (unlocks full 5Y / 20Q unmasked history!)
  const origin = 'https://stockanalysis.com';
  const groupSlugsToFetch = Array.from(groupTitleToSlug.entries()).slice(0, 10);
  const singlePagesToFetch = rawSinglePages.slice(0, 8);

  const groupDetailMap = new Map<string, { trailing: any[]; quarterly: any[]; valueType?: string; type?: string }>();
  const singleDetailMap = new Map<string, { definition: string | null; trailing: any; quarterly: any; type?: string }>();

  await Promise.all([
    ...groupSlugsToFetch.map(async ([title, slug]) => {
      const html = await fetchPageHtml(`${origin}${mainBasePath}${slug}/`, 4500);
      if (!html) return;
      const p = parseSvelteKitPayload(html);
      if (p?.data?.data) {
        groupDetailMap.set(title, {
          trailing: Array.isArray(p.data.data.trailing) ? p.data.data.trailing : [],
          quarterly: Array.isArray(p.data.data.quarterly) ? p.data.data.quarterly : [],
          valueType: p.data.valueType,
          type: p.data.type,
        });
      }
    }),
    ...singlePagesToFetch.map(async (sp) => {
      const cleanPath = String(sp.page_path || '').replace(/^\/+|\/+$/g, '');
      if (!cleanPath) return;
      const html = await fetchPageHtml(`${origin}${mainBasePath}${cleanPath}/`, 4500);
      if (!html) return;
      const p = parseSvelteKitPayload(html);
      if (p?.data?.data) {
        singleDetailMap.set(sp.metric_name, {
          definition: p.data.definition || sp.definition || null,
          trailing: p.data.data.trailing || null,
          quarterly: p.data.data.quarterly || null,
          type: p.data.type,
        });
      }
    }),
  ]);

  // Index overview metrics by (category, name) and fallback by name
  const indexMetrics = (arr: any[]) => {
    const byCatName = new Map<string, any>();
    const byName = new Map<string, any>();
    if (!Array.isArray(arr)) return { byCatName, byName };
    for (const item of arr) {
      if (!item || typeof item.name !== 'string') continue;
      if (item.category) byCatName.set(`${item.category}::${item.name}`, item);
      if (!byName.has(item.name)) byName.set(item.name, item);
    }
    return { byCatName, byName };
  };

  const trIdx = indexMetrics(d.trailingMetrics);
  const qtIdx = indexMetrics(d.quarterlyMetrics);
  const anIdx = indexMetrics(d.annualMetrics);

  const singlePageByMetricName = new Map<string, { slug: string; definition: string | null }>();
  for (const sp of rawSinglePages) {
    const slug = String(sp.page_path || '').replace(/^\/+|\/+$/g, '');
    if (slug && sp.metric_name) {
      singlePageByMetricName.set(sp.metric_name, {
        slug,
        definition: sp.definition || null,
      });
    }
  }

  // Helper: order rows so every base metric is immediately followed by its "<Base> Growth" row
  const orderGroupRowNames = (rowNames: string[]): string[] => {
    const set = new Set(rowNames);
    const bases = rowNames.filter((n) => !n.endsWith(' Growth'));
    const orphanGrowths = rowNames.filter((n) => n.endsWith(' Growth') && !set.has(n.slice(0, -7)));
    const ordered: string[] = [];
    for (const b of bases) {
      ordered.push(b);
      if (set.has(`${b} Growth`)) ordered.push(`${b} Growth`);
    }
    for (const og of orphanGrowths) ordered.push(og);
    return ordered;
  };

  const groups: MetricGroup[] = [];
  const singlePages: SingleMetricPage[] = [];

  for (const rawGroup of d.groups) {
    const title = String(rawGroup.title || '').trim();
    if (!title) continue;
    const rawRowNames: string[] = Array.isArray(rawGroup.rows) ? rawGroup.rows : [];
    const orderedNames = orderGroupRowNames(rawRowNames);
    const slug = groupTitleToSlug.get(title) || null;
    const isOperatingGroup = title.toLowerCase() === 'operating metrics';
    const isMarginGroup = /margin/i.test(title);
    const detailData = groupDetailMap.get(title);

    // Index detail page series by name
    const detailTrailingByName = new Map<string, any>();
    const detailQuarterlyByName = new Map<string, any>();
    if (detailData) {
      for (const s of detailData.trailing) {
        if (s?.name) detailTrailingByName.set(s.name, s);
      }
      for (const s of detailData.quarterly) {
        if (s?.name) detailQuarterlyByName.set(s.name, s);
      }
    }

    const rows: MetricSeries[] = [];
    const detailSeries: MetricSeries[] = [];
    let groupHasAnyQuarterlyOrTrailing = false;
    let groupHasAnyAnnual = false;

    for (const name of orderedNames) {
      const isGrowthRow = name.endsWith(' Growth');
      const baseName = isGrowthRow ? name.slice(0, -7) : name;
      const singleMeta = !isGrowthRow ? singlePageByMetricName.get(name) : undefined;
      const singleDetail = !isGrowthRow ? singleDetailMap.get(name) : undefined;

      const ovTr = trIdx.byCatName.get(`${title}::${name}`) || trIdx.byName.get(name);
      const ovQt = qtIdx.byCatName.get(`${title}::${name}`) || qtIdx.byName.get(name);
      const ovAn = anIdx.byCatName.get(`${title}::${name}`) || anIdx.byName.get(name);

      let trailingPts: MetricDataPoint[] = [];
      let quarterlyPts: MetricDataPoint[] = [];
      let annualPts: MetricDataPoint[] = [];

      if (isGrowthRow) {
        // Prefer full 5Y growth points from the base metric's detail page!
        const baseDetailTr = detailTrailingByName.get(baseName) || singleDetailMap.get(baseName)?.trailing;
        const baseDetailQt = detailQuarterlyByName.get(baseName) || singleDetailMap.get(baseName)?.quarterly;

        if (baseDetailTr?.values) {
          const parsedBase = enrichYoYChangeAndGrowth(parseRawValues(baseDetailTr.values));
          trailingPts = parsedBase
            .filter((p) => p.growth !== null)
            .map((p) => ({ date: p.date, value: p.growth, change: null, growth: null }));
        }
        if (trailingPts.length === 0 && ovTr?.values) {
          trailingPts = parseRawValues(ovTr.values);
        }

        if (baseDetailQt?.values) {
          const parsedBase = enrichYoYChangeAndGrowth(parseRawValues(baseDetailQt.values));
          quarterlyPts = parsedBase
            .filter((p) => p.growth !== null)
            .map((p) => ({ date: p.date, value: p.growth, change: null, growth: null }));
        }
        if (quarterlyPts.length === 0 && ovQt?.values) {
          quarterlyPts = parseRawValues(ovQt.values);
        }

        if (ovAn?.values) {
          annualPts = parseRawValues(ovAn.values);
        }
      } else {
        // Base metric: prefer full 5Y unmasked detail page series over 8Q overview series
        const detTr = detailTrailingByName.get(name) || singleDetail?.trailing;
        const detQt = detailQuarterlyByName.get(name) || singleDetail?.quarterly;

        trailingPts = enrichYoYChangeAndGrowth(
          parseRawValues(detTr?.values || ovTr?.values || [])
        );
        quarterlyPts = enrichYoYChangeAndGrowth(
          parseRawValues(detQt?.values || ovQt?.values || [])
        );
        annualPts = enrichYoYChangeAndGrowth(
          parseRawValues(ovAn?.values || []),
          true
        );

        // If snapshot single metric only populated quarterly (e.g. DAU), mirror into trailing
        if (trailingPts.length === 0 && quarterlyPts.length > 0 && (detQt?.type === 'snapshot' || ovQt?.type === 'snapshot')) {
          trailingPts = quarterlyPts;
        }
      }

      if (trailingPts.length > 0 || quarterlyPts.length > 0) groupHasAnyQuarterlyOrTrailing = true;
      if (annualPts.length > 0) groupHasAnyAnnual = true;

      if (trailingPts.length === 0 && quarterlyPts.length === 0 && annualPts.length === 0) {
        continue;
      }

      const rawType = (detailTrailingByName.get(baseName)?.type || singleDetail?.type || ovTr?.type || ovQt?.type || ovAn?.type) === 'snapshot'
        ? 'snapshot'
        : 'cumulative';
      const rawVt = detailTrailingByName.get(baseName)?.valueType || singleDetail?.trailing?.valueType || ovTr?.valueType || ovQt?.valueType || ovAn?.valueType;
      const valueType = normalizeValueType(rawVt, title, name, isGrowthRow);

      const series: MetricSeries = {
        name,
        category: title,
        type: rawType,
        valueType,
        isGrowthRow,
        singlePageSlug: singleMeta?.slug || null,
        definition: singleDetail?.definition || singleMeta?.definition || null,
        trailing: trailingPts,
        quarterly: quarterlyPts,
        ...(annualPts.length > 0 ? { annual: annualPts } : {}),
      };

      rows.push(series);
      if (!isGrowthRow) {
        detailSeries.push(series);
      }

      if (singleMeta && !isGrowthRow) {
        singlePages.push({
          slug: singleMeta.slug,
          name,
          category: title,
          definition: singleDetail?.definition || singleMeta.definition || null,
          type: rawType,
          valueType,
          trailing: trailingPts,
          quarterly: quarterlyPts,
        });
      }
    }

    if (rows.length === 0) continue;

    // Determine whether % of Total stacked area chart makes mathematical sense:
    // Must have >=2 base series, not a margin group, not mixed/unrelated metrics (e.g. Revenue + Operating Income), and no negative latest values
    const hasNegatives = detailSeries.some((s) => {
      const pts = s.trailing.length > 0 ? s.trailing : s.quarterly;
      return pts.slice(0, 8).some((p) => p.value !== null && p.value < 0);
    });
    const isAdditiveBreakdown =
      detailSeries.length >= 2 &&
      !isMarginGroup &&
      !isOperatingGroup &&
      !hasNegatives &&
      !/metrics$|per vehicle|msrp/i.test(title);

    groups.push({
      id: slug || slugifyTitle(title),
      title,
      slug,
      isOperatingGroup,
      isMarginGroup,
      supportsPctOfTotal: isAdditiveBreakdown,
      hasAnnualOnly: groupHasAnyAnnual && !groupHasAnyQuarterlyOrTrailing,
      rows,
      detailSeries,
    });
  }

  if (groups.length === 0) return null;

  const hasTrailing = groups.some((g) => g.rows.some((r) => r.trailing.length > 0));
  const hasQuarterly = groups.some((g) => g.rows.some((r) => r.quarterly.length > 0));
  const hasAnnual = groups.some((g) => g.rows.some((r) => (r.annual?.length || 0) > 0));

  const lastUpdatedRaw = d.trust?.lastUpdated || d.sourceLastUpdated || null;
  let lastUpdated: string | null = null;
  if (lastUpdatedRaw) {
    const dt = new Date(lastUpdatedRaw);
    if (!Number.isNaN(dt.getTime())) {
      lastUpdated = new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(dt);
    }
  }

  return {
    ticker: info.ticker || rawSym,
    companyName: info.nameFull || info.name || rawSym,
    exchange: info.exchange || exPrefix || 'NASDAQ',
    currency: info.curr?.financial || info.curr?.main || 'USD',
    source: 'stockanalysis-tipranks',
    sourceLabel: 'StockAnalysis.com / TipRanks (официални отчети на живо)',
    sourceUrl: mainUrl,
    lastUpdated,
    fetchedAt: new Date().toISOString(),
    hasQuarterly,
    hasTrailing,
    hasAnnual,
    groups,
    singlePages,
    notice: null,
  };
}

// ─── Real-Data-Only Yahoo Finance Fallback (for companies not covered by StockAnalysis /metrics/) ───
async function fetchFromYahooFundamentals(
  rawTicker: string,
  yahooFinance: any
): Promise<StockMetricsResponse> {
  const yahooSym = toYahooSym(rawTicker);
  const cleanSym = rawTicker.includes(':') ? rawTicker.split(':')[1] : rawTicker;

  const [quote, qs, tsAnnual, tsQuarterly, tsTrailing] = await Promise.all([
    yahooFinance.quote(yahooSym).catch(() => null),
    yahooFinance
      .quoteSummary(yahooSym, { modules: ['assetProfile', 'financialData', 'summaryDetail'] })
      .catch(() => null),
    yahooFinance
      .fundamentalsTimeSeries(yahooSym, { period1: '2020-01-01', type: 'annual', module: 'all' }, { validateResult: false })
      .catch(() => []),
    yahooFinance
      .fundamentalsTimeSeries(yahooSym, { period1: '2021-01-01', type: 'quarterly', module: 'all' }, { validateResult: false })
      .catch(() => []),
    yahooFinance
      .fundamentalsTimeSeries(yahooSym, { period1: '2021-01-01', type: 'trailing', module: 'all' }, { validateResult: false })
      .catch(() => []),
  ]);

  const rawQuoteCcy = String(quote?.currency || 'USD');
  const tradeCcy = rawQuoteCcy === 'GBp' || rawQuoteCcy === 'GBX' ? 'GBP' : rawQuoteCcy;
  const rawFinCcy = String(qs?.financialData?.financialCurrency || tradeCcy);
  const finCcy = rawFinCcy === 'GBp' || rawFinCcy === 'GBX' ? 'GBP' : rawFinCcy;
  let finToTradeFx = 1;
  if (finCcy && tradeCcy && finCcy !== tradeCcy) {
    try {
      const fxQ = await yahooFinance.quote(`${finCcy}${tradeCcy}=X`).catch(() => null);
      if (typeof fxQ?.regularMarketPrice === 'number' && fxQ.regularMarketPrice > 0) {
        finToTradeFx = fxQ.regularMarketPrice;
      }
    } catch {}
  }

  const toDateStr = (d: any): string | null => {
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
  };

  const extractSeries = (
    records: any[],
    keys: string[],
    isAnnual = false,
    scaleFactor = 1,
    customExtractor?: (r: any) => number | null
  ): MetricDataPoint[] => {
    if (!Array.isArray(records)) return [];
    const pts: MetricDataPoint[] = [];
    const seen = new Set<string>();
    for (const r of records) {
      const date = toDateStr(r?.date);
      if (!date || seen.has(date)) continue;
      let val: number | null = customExtractor ? customExtractor(r) : null;
      if (val === null) {
        for (const k of keys) {
          const v = toFiniteNumber(r?.[k]);
          if (v !== null) {
            val = v;
            break;
          }
        }
      }
      if (val === null) continue;
      seen.add(date);
      pts.push({ date, value: val * scaleFactor, change: null, growth: null });
    }
    pts.sort((a, b) => b.date.localeCompare(a.date));
    return enrichYoYChangeAndGrowth(pts, isAnnual);
  };

  const computeRollingTtm = (qPoints: MetricDataPoint[]): MetricDataPoint[] => {
    if (qPoints.length < 4) return [];
    // qPoints are newest -> oldest
    const ttm: MetricDataPoint[] = [];
    for (let i = 0; i <= qPoints.length - 4; i++) {
      const slice = qPoints.slice(i, i + 4);
      if (slice.some((p) => p.value === null)) continue;
      const sum = slice.reduce((acc, p) => acc + (p.value || 0), 0);
      ttm.push({ date: slice[0].date, value: sum, change: null, growth: null });
    }
    return enrichYoYChangeAndGrowth(ttm, false);
  };

  const canonicalFcfExtractor = (r: any): number | null => {
    const ocf = toFiniteNumber(r?.operatingCashFlow) ?? toFiniteNumber(r?.cashFlowFromContinuingOperatingActivities);
    const capex = toFiniteNumber(r?.capitalExpenditure) ?? toFiniteNumber(r?.purchaseOfPPE);
    if (ocf !== null && capex !== null) return ocf - Math.abs(capex);
    return toFiniteNumber(r?.freeCashFlow);
  };

  const makeRowAndGrowth = (
    name: string,
    category: string,
    keys: string[],
    valueType: 'CURRENCY' | 'PERCENT' | 'NUMBER' = 'CURRENCY',
    includeGrowth = true,
    customExtractor?: (r: any) => number | null
  ): MetricSeries[] => {
    const scale = valueType === 'CURRENCY' ? finToTradeFx : 1;
    const q = extractSeries(tsQuarterly, keys, false, scale, customExtractor);
    const trRaw = extractSeries(tsTrailing, keys, false, scale, customExtractor);
    const tr = trRaw.length >= 1 ? trRaw : computeRollingTtm(q);
    const an = extractSeries(tsAnnual, keys, true, scale, customExtractor);

    if (q.length === 0 && tr.length === 0 && an.length === 0) return [];

    const base: MetricSeries = {
      name,
      category,
      type: 'cumulative',
      valueType,
      isGrowthRow: false,
      trailing: tr.length > 0 ? tr : an,
      quarterly: q,
      ...(an.length > 0 ? { annual: an } : {}),
    };

    const res: MetricSeries[] = [base];
    if (includeGrowth) {
      const toGrowthPts = (pts: MetricDataPoint[]) =>
        pts
          .filter((p) => p.growth !== null)
          .map((p) => ({ date: p.date, value: p.growth, change: null, growth: null }));
      const trG = toGrowthPts(base.trailing);
      const qG = toGrowthPts(base.quarterly);
      const anG = toGrowthPts(an);
      if (trG.length > 0 || qG.length > 0 || anG.length > 0) {
        res.push({
          name: `${name} Growth`,
          category,
          type: 'snapshot',
          valueType: 'PERCENT',
          isGrowthRow: true,
          trailing: trG,
          quarterly: qG,
          ...(anG.length > 0 ? { annual: anG } : {}),
        });
      }
    }
    return res;
  };

  const groups: MetricGroup[] = [];

  // 1. Operating Expense Breakdown (real GAAP/IFRS reported R&D and SG&A)
  const opexRows = [
    ...makeRowAndGrowth('Research and Development', 'Operating Expense Breakdown', ['researchAndDevelopment']),
    ...makeRowAndGrowth('Selling, General and Administrative', 'Operating Expense Breakdown', ['sellingGeneralAndAdministration']),
    ...makeRowAndGrowth('Other Operating Expenses', 'Operating Expense Breakdown', ['otherOperatingExpenses']),
  ];
  const opexDetail = opexRows.filter((r) => !r.isGrowthRow);
  if (opexDetail.length > 0) {
    groups.push({
      id: 'operating-expense-breakdown',
      title: 'Operating Expense Breakdown',
      slug: 'operating-expense-breakdown',
      isOperatingGroup: false,
      isMarginGroup: false,
      supportsPctOfTotal: opexDetail.length >= 2 && !opexDetail.some((s) => s.trailing.some((p) => (p.value ?? 0) < 0)),
      hasAnnualOnly: opexDetail.every((s) => s.quarterly.length === 0 && (s.annual?.length || 0) > 0),
      rows: opexRows,
      detailSeries: opexDetail,
    });
  }

  // 2. Revenue & Profitability Breakdown
  const profRows = [
    ...makeRowAndGrowth('Total Revenue', 'Revenue & Profitability', ['totalRevenue', 'operatingRevenue']),
    ...makeRowAndGrowth('Gross Profit', 'Revenue & Profitability', ['grossProfit']),
    ...makeRowAndGrowth('Operating Income', 'Revenue & Profitability', ['operatingIncome', 'totalOperatingIncomeAsReported']),
    ...makeRowAndGrowth('EBITDA', 'Revenue & Profitability', ['EBITDA', 'normalizedEBITDA']),
    ...makeRowAndGrowth('Net Income', 'Revenue & Profitability', ['netIncome', 'netIncomeCommonStockholders', 'netIncomeContinuousOperations', 'netIncomeFromContinuingOperations']),
    ...makeRowAndGrowth('Free Cash Flow', 'Revenue & Profitability', ['freeCashFlow'], 'CURRENCY', true, canonicalFcfExtractor),
  ];
  const profDetail = profRows.filter((r) => !r.isGrowthRow);
  if (profDetail.length > 0) {
    groups.push({
      id: 'revenue-and-profitability',
      title: 'Revenue & Profitability',
      slug: 'revenue-and-profitability',
      isOperatingGroup: false,
      isMarginGroup: false,
      supportsPctOfTotal: false,
      hasAnnualOnly: profDetail.every((s) => s.quarterly.length === 0 && (s.annual?.length || 0) > 0),
      rows: profRows,
      detailSeries: profDetail,
    });
  }

  // 3. Operating Margins (computed strictly from paired real statements)
  const buildMarginSeries = (
    name: string,
    numKeys: string[],
    denKeys: string[] = ['totalRevenue', 'operatingRevenue']
  ): MetricSeries | null => {
    const calcMargin = (records: any[], isAnnual: boolean): MetricDataPoint[] => {
      if (!Array.isArray(records)) return [];
      const pts: MetricDataPoint[] = [];
      const seen = new Set<string>();
      for (const r of records) {
        const date = toDateStr(r?.date);
        if (!date || seen.has(date)) continue;
        let num: number | null = null;
        let den: number | null = null;
        for (const k of numKeys) {
          const v = toFiniteNumber(r?.[k]);
          if (v !== null) { num = v; break; }
        }
        for (const k of denKeys) {
          const v = toFiniteNumber(r?.[k]);
          if (v !== null && v > 0) { den = v; break; }
        }
        if (num === null || den === null) continue;
        seen.add(date);
        pts.push({ date, value: (num / den) * 100, change: null, growth: null });
      }
      pts.sort((a, b) => b.date.localeCompare(a.date));
      return enrichYoYChangeAndGrowth(pts, isAnnual);
    };
    const q = calcMargin(tsQuarterly, false);
    const trRaw = calcMargin(tsTrailing, false);
    const an = calcMargin(tsAnnual, true);
    if (q.length === 0 && trRaw.length === 0 && an.length === 0) return null;
    // Compute rolling 4Q TTM margin from quarterly num/den when tsTrailing only has 1 point
    const qNum = extractSeries(tsQuarterly, numKeys, false);
    const qDen = extractSeries(tsQuarterly, denKeys, false);
    const denByDate = new Map(qDen.map((p) => [p.date, p.value]));
    const pairedQ = qNum.filter((p) => p.value !== null && (denByDate.get(p.date) ?? 0) > 0);
    const rollingTtmMargin: MetricDataPoint[] = [];
    for (let i = 0; i <= pairedQ.length - 4; i++) {
      const slice = pairedQ.slice(i, i + 4);
      const sumNum = slice.reduce((acc, p) => acc + (p.value || 0), 0);
      const sumDen = slice.reduce((acc, p) => acc + (denByDate.get(p.date) || 0), 0);
      if (sumDen > 0) {
        rollingTtmMargin.push({ date: slice[0].date, value: (sumNum / sumDen) * 100, change: null, growth: null });
      }
    }
    const tr = trRaw.length >= 1
      ? trRaw
      : (rollingTtmMargin.length >= 1 ? enrichYoYChangeAndGrowth(rollingTtmMargin, false) : an);
    return {
      name,
      category: 'Profitability Margins',
      type: 'snapshot',
      valueType: 'PERCENT',
      isGrowthRow: false,
      trailing: tr,
      quarterly: q,
      ...(an.length > 0 ? { annual: an } : {}),
    };
  };

  const marginSeries = [
    buildMarginSeries('Gross Margin', ['grossProfit']),
    buildMarginSeries('Operating Margin', ['operatingIncome', 'totalOperatingIncomeAsReported']),
    buildMarginSeries('EBITDA Margin', ['EBITDA', 'normalizedEBITDA']),
    buildMarginSeries('Profit Margin', ['netIncome', 'netIncomeCommonStockholders', 'netIncomeContinuousOperations', 'netIncomeFromContinuingOperations']),
    buildMarginSeries('FCF Margin', ['freeCashFlow']),
  ].filter((s): s is MetricSeries => s !== null);

  if (marginSeries.length > 0) {
    groups.push({
      id: 'profitability-margins',
      title: 'Profitability Margins',
      slug: 'profitability-margins',
      isOperatingGroup: false,
      isMarginGroup: true,
      supportsPctOfTotal: false,
      hasAnnualOnly: marginSeries.every((s) => s.quarterly.length === 0 && (s.annual?.length || 0) > 0),
      rows: marginSeries,
      detailSeries: marginSeries,
    });
  }

  return {
    ticker: cleanSym.toUpperCase(),
    companyName: quote?.longName || quote?.shortName || cleanSym.toUpperCase(),
    exchange: quote?.fullExchangeName || quote?.exchange || (rawTicker.includes(':') ? rawTicker.split(':')[0] : ''),
    currency: tradeCcy,
    source: 'yahoo-fundamentals',
    sourceLabel: 'Yahoo Finance / официални финансови отчети (SEC / IFRS)',
    sourceUrl: null,
    lastUpdated: null,
    fetchedAt: new Date().toISOString(),
    hasQuarterly: groups.some((g) => g.rows.some((r) => r.quarterly.length > 0)),
    hasTrailing: groups.some((g) => g.rows.some((r) => r.trailing.length > 0)),
    hasAnnual: groups.some((g) => g.rows.some((r) => (r.annual?.length || 0) > 0)),
    groups,
    singlePages: [],
    notice:
      'За тази компания няма публикувана сегментна/географска разбивка от TipRanks. Показани са само реалните оперативни разходи, печалби и маржове от официалните финансови отчети.',
  };
}

export async function fetchStockMetricsData(
  rawTicker: string,
  yahooFinance?: any,
  companyNameHint?: string
): Promise<StockMetricsResponse> {
  const saData = await fetchFromStockAnalysis(rawTicker, yahooFinance, companyNameHint).catch(() => null);
  if (saData && saData.groups.length > 0) {
    return saData;
  }
  if (yahooFinance) {
    return fetchFromYahooFundamentals(rawTicker, yahooFinance);
  }
  throw new Error(`No live metrics available for ${rawTicker}`);
}
