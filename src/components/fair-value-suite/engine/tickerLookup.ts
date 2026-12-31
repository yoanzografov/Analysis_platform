import { PriceBar } from './models';

export interface LiveTickerData {
  symbol: string;
  companyName: string;
  exchange: string;
  dataDate: string;
  currentPrice: number | null;
  change: number | null;
  changePct: number | null;
  low52: number | null;
  high52: number | null;
  marketCapK: number | null;
  sharesK: number | null;
  peRatio: number | null;
  eps: number | null;
  beta: number | null;
  dividendYield: string;
  dividendPerShare: number | null;
  fcfK: number | null;
  revenueK: number | null;
  ebitdaK: number | null;
  netIncomeK: number | null;
  cashK: number | null;
  totalDebtK: number | null;
  netDebtK: number | null;
  sector: string | null;
  industry: string | null;
  return1Y: number | null;
  return3Y: number | null;
  return5Y: number | null;
  return10Y: number | null;
  annualNetIncome?: Array<{ year: number; netIncomeK: number }>;
  priceHistory: PriceBar[];
}

export async function fetchLiveTickerData(
  rawSymbol: string,
  signal?: AbortSignal,
  options?: { fast?: boolean }
): Promise<LiveTickerData> {
  const symbol = rawSymbol.trim().toUpperCase();
  if (!symbol) {
    throw new Error('Въведете валиден тикър (напр. META, AAPL, MSFT).');
  }

  const fastParam = options?.fast ? '&fast=1' : '';
  const res = await fetch(
    `/api/ticker-lookup?symbol=${encodeURIComponent(symbol)}${fastParam}`,
    { signal }
  );

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    throw new Error('Невалиден отговор от сървъра при зареждане на данните.');
  }

  if (!res.ok || !data || data.error) {
    throw new Error(
      data?.error || `Не успях да намеря данни за тикър "${symbol}".`
    );
  }

  return data as LiveTickerData;
}
