export type StocksHubSubView =
  | 'explorer'
  | 'all'
  | 'screener'
  | 'exchanges'
  | 'countries'
  | 'compare'
  | 'earnings'
  | 'releases'
  | 'industry'
  | 'lists'
  | 'top'
  | 'actions';

export interface HubStockRow {
  symbol: string;
  rawTicker: string;
  tvSymbol: string;
  name: string;
  exchange: string;
  country: string;
  currency: string;
  sector: string;
  industry: string;
  price: number | null;
  changePct: number | null;
  volume: number | null;
  marketCap: number | null;
  pe: number | null;
  ps: number | null;
  pb: number | null;
  pfcf: number | null;
  ev: number | null;
  revenue: number | null;
  netIncome: number | null;
  fcf: number | null;
  eps: number | null;
  operMargin: number | null;
  netMargin: number | null;
  roe: number | null;
  debtToEquity: number | null;
  revGrowth: number | null;
  divYield: number | null;
  dividend: number | null;
  payoutRatio: number | null;
  perf1W: number | null;
  perf1M: number | null;
  perf6M: number | null;
  perfYtd: number | null;
  perf1Y: number | null;
  perf5Y: number | null;
  low52: number | null;
  high52: number | null;
  recommend: number | null;
  priceTarget: number | null;
  ptUpsidePct: number | null;
  employees: number | null;
  nextEarningsDate: number | null;
  lastEarningsDate: number | null;
  epsForecast: number | null;
  revForecast: number | null;
}

export const HUB_MARKETS: Array<{ value: string; label: string }> = [
  { value: 'america', label: '🇺🇸 САЩ (US)' },
  { value: 'germany', label: '🇩🇪 Германия (XETRA)' },
  { value: 'france', label: '🇫🇷 Франция (Euronext)' },
  { value: 'uk', label: '🇬🇧 Великобритания (LSE)' },
  { value: 'switzerland', label: '🇨🇭 Швейцария (SIX)' },
  { value: 'netherlands', label: '🇳🇱 Нидерландия (AMS)' },
  { value: 'sweden', label: '🇸🇪 Швеция (STO)' },
  { value: 'japan', label: '🇯🇵 Япония (TSE)' },
  { value: 'canada', label: '🇨🇦 Канада (TSX)' },
  { value: 'italy', label: '🇮🇹 Италия (MIL)' },
  { value: 'spain', label: '🇪🇸 Испания (BME)' },
  { value: 'australia', label: '🇦🇺 Австралия (ASX)' },
  { value: 'hongkong', label: '🇭🇰 Хонконг (HKEX)' },
];

export function currSym(currency?: string): string {
  switch ((currency || 'USD').toUpperCase()) {
    case 'EUR': return '€';
    case 'GBP': return '£';
    case 'CHF': return 'CHF ';
    case 'JPY':
    case 'CNY': return '¥';
    case 'SEK': return 'kr ';
    case 'CAD': return 'C$';
    case 'AUD': return 'A$';
    case 'HKD': return 'HK$';
    default: return '$';
  }
}

export function fmtCompactMoney(val: number | null | undefined, currency?: string): string {
  if (val == null || !Number.isFinite(val)) return '—';
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);
  const sym = currency ? currSym(currency) : '$';
  if (abs >= 1e12) return `${sign}${sym}${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}${sym}${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}${sym}${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}${sym}${(abs / 1e3).toFixed(1)}K`;
  return `${sign}${sym}${abs.toFixed(0)}`;
}

export function fmtCompactNum(val: number | null | undefined): string {
  if (val == null || !Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(1)}K`;
  return `${sign}${abs.toLocaleString('en-US')}`;
}

export function fmtPrice(val: number | null | undefined, currency?: string): string {
  if (val == null || !Number.isFinite(val)) return '—';
  return `${currSym(currency)}${val.toFixed(2)}`;
}

export function fmtPct(val: number | null | undefined, showPlus = true): string {
  if (val == null || !Number.isFinite(val)) return '—';
  const prefix = showPlus && val > 0 ? '+' : '';
  return `${prefix}${val.toFixed(2)}%`;
}

export function fmtRatio(val: number | null | undefined, suffix = ''): string {
  if (val == null || !Number.isFinite(val)) return '—';
  return `${val.toFixed(2)}${suffix}`;
}

export function analystBadge(rec: number | null | undefined): { label: string; cls: string } {
  if (rec == null || !Number.isFinite(rec)) return { label: '—', cls: 'text-ink-faint' };
  if (rec >= 0.5) return { label: 'Strong Buy', cls: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' };
  if (rec >= 0.1) return { label: 'Buy', cls: 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20' };
  if (rec > -0.1) return { label: 'Hold', cls: 'bg-amber-500/10 text-amber-300 border border-amber-500/20' };
  if (rec > -0.5) return { label: 'Sell', cls: 'bg-rose-500/10 text-rose-300 border border-rose-500/20' };
  return { label: 'Strong Sell', cls: 'bg-rose-500/15 text-rose-400 border border-rose-500/30' };
}

export function exportCsv(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>) {
  const escape = (v: any) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map(r => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
