import React, { useState, useEffect, useMemo } from 'react';
import { Stock, TableFilter, PriceAlert } from '../types';
import { Search, Sparkles, TrendingUp, TrendingDown, Edit3, Check, X, ExternalLink, ArrowUpRight, Plus, Newspaper, Trash2, Calculator, Save, Bell, CheckSquare, Lock, Activity, BarChart2, Building2, Coins, DollarSign, History, LayoutDashboard, LineChart, Target } from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';
import StockDetailChartModal from './StockDetailChartModal';
import DividendModal from './DividendModal';
import EarningsModal from './EarningsModal';
import FinancialsModal from './FinancialsModal';
import CompanyProfileModal from './CompanyProfileModal';
import PriceAlertPlanner from './PriceAlertPlanner';
import StockChecklistModal, { loadSavedChecklist } from './StockChecklistModal';
import FairValueCalculatorModal from './FairValueCalculatorModal';
import DcfCalculatorModal from './DcfCalculatorModal';
import StockAnalysisExplorer from './StockAnalysisExplorer';
import { getSectorForStock, formatDividend } from '../utils/sectorHelper';
import { calculateBuySellStatus, calculateSignalStatus, calculateDifference } from '../utils/stockCalculations';
import { DisplayCurrency, FxRates, getStockNativeCurrency, getCurrencySymbol, convertCurrency, formatCurrencyMarketCap, getCachedFxRates } from '../utils/currencyConverter';
import { useLanguage } from '../contexts/LanguageContext';
import {
  SavedStockCalculation,
  loadAllSavedStockCalcs,
  normalizeCalcTicker,
  openStockCalcWindow,
  subscribeStockCalcSync,
} from '../utils/stockCalcStorage';

interface Props {
  stocks: Stock[];
  alerts?: PriceAlert[];
  currentUser?: FirebaseUser | null;
  onRequireAuth?: (featureName: string) => void;
  onAddAlert?: (ticker: string, criteria: 'ABOVE' | 'BELOW', target: number) => void;
  onUpdateAlert?: (id: string, ticker: string, criteria: 'ABOVE' | 'BELOW', target: number) => void;
  onDeleteAlert?: (id: string) => void;
  onUpdateStock: (oldTicker: string, updatedStock: Stock) => void;
  onDeleteStock: (ticker: string) => void;
  onSelectStockForAi: (stock: Stock) => void;
  onNavigateToStocksTab?: (stock: Stock) => void;
  onAddStock: (stock: Stock) => void;
  activeFilter: TableFilter;
  onSetActiveFilter: (filter: TableFilter) => void;
  buyThreshold: number;
  sellThreshold: number;
  signalThreshold?: number;
  displayCurrency?: DisplayCurrency;
  fxRates?: FxRates;
}

type SortField = 'ticker' | 'dailyChangePct' | 'currentPrice' | 'fairPrice' | 'difference' | 'marketCap';
type SortOrder = 'asc' | 'desc';

// Helper to render a miniature beautiful sparkline for the '365 Chart' column
function StockSparkline({ changePct, ticker }: { changePct: number; ticker: string }) {
 const isUp = changePct >= 0;
 
 // Clean deterministic seed from ticker name
 let seed = ticker.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
 
 const steps = 12;
 const prices: number[] = new Array(steps + 1);
 
 // Starting price is arbitrary, say 100
 let currentVal = 100;
 prices[0] = currentVal;
 
 // Run a deterministic random walk to generate 12 historical points
 for (let i = 1; i <= steps; i++) {
 // Deterministic pseudo-random number generator (LCG)
 seed = (seed * 9301 + 49297) % 233280;
 const rnd = (seed / 233280) - 0.5; // range -0.5 to 0.5
 
 // Trend towards changePct at the end
 const trend = (changePct / 100) / steps;
 currentVal = currentVal * (1 + rnd * 0.04 + trend);
 prices[i] = currentVal;
 }
 
 // Scale the prices to fit in the sparkline box (width: 50, height: 16)
 const minPrice = Math.min(...prices);
 const maxPrice = Math.max(...prices);
 const range = maxPrice - minPrice || 1;
 
 // Leave 1.5px padding at the top and bottom to avoid clipping
 const height = 16;
 const padding = 1.5;
 const scaleHeight = height - padding * 2;
 
 const points = prices.map((price, i) => {
 const x = (i / steps) * 46 + 2; // leave 2px padding on left/right
 const y = height - padding - ((price - minPrice) / range) * scaleHeight;
 return `${x.toFixed(1)},${y.toFixed(1)}`;
 });

 return (
 <svg className="w-14 h-4 min-w-[56px] shrink-0 overflow-visible inline-block opacity-85 hover:opacity-100 transition-opacity" viewBox="0 0 50 16">
 <polyline
 fill="none"
 stroke={isUp ? "#15803d" : "#b91c1c"}
 strokeWidth="1.5"
 strokeLinecap="round"
 strokeLinejoin="round"
 points={points.join(' ')}
 />
 </svg>
 );
}

// Helpers to parse and format dates between YYYY-MM-DD (RFC3339/ISO for calendar widgets) and Bulgarian spreadsheet standard DD.MM.YYYY г.
function toIsoDate(dateStr: string): string {
 if (!dateStr) return '';
 // Try matching DD.MM.YYYY
 const match = dateStr.match(/(\d{2})\.(\d{2})\.(\d{4})/);
 if (match) {
 return `${match[3]}-${match[2]}-${match[1]}`;
 }
 // If already standard ISO YYYY-MM-DD
 const isoMatch = dateStr.match(/^\d{4}-\d{2}-\d{2}$/);
 if (isoMatch) return dateStr;
 
 // Try falling back to a JS Date parsing
 try {
 const d = new Date(dateStr);
 if (!isNaN(d.getTime())) {
 return d.toISOString().split('T')[0];
 }
 } catch (e) {}
 
 return '';
}

function fromIsoDate(isoStr: string): string {
  if (!isoStr) return '';
  const parts = isoStr.replace(' г.', '').trim().split('-');
  if (parts.length === 3) {
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
  }
  return isoStr;
}

export function formatDateDDMMYYYY(dateStr?: string | number | null): string {
  if (!dateStr) return '-';
  if (typeof dateStr === 'number') {
    const d = new Date(dateStr > 1e11 ? dateStr : dateStr * 1000);
    if (!isNaN(d.getTime())) {
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      return `${day}.${month}.${year}`;
    }
  }
  const str = String(dateStr).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    const parts = str.split('T')[0].split('-');
    if (parts.length === 3) {
      return `${parts[2]}.${parts[1]}.${parts[0]}`;
    }
  }
  const match = str.match(/(\d{1,2})[\.\/-](\d{1,2})[\.\/-](\d{4})/);
  if (match) {
    const day = match[1].padStart(2, '0');
    const month = match[2].padStart(2, '0');
    const year = match[3];
    return `${day}.${month}.${year}`;
  }
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    const day = String(parsed.getDate()).padStart(2, '0');
    const month = String(parsed.getMonth() + 1).padStart(2, '0');
    const year = parsed.getFullYear();
    return `${day}.${month}.${year}`;
  }
  return str;
}

export interface Status52Week {
  is52Low: boolean;
  isNewLow: boolean;
  is52High: boolean;
  isNewHigh: boolean;
  distToLowPct: number | null;
  distToHighPct: number | null;
  rangePct: number | null;
}

export function check52WeekStatus(stock?: { currentPrice?: number; low52?: number | null; high52?: number | null } | null): Status52Week {
  if (!stock) {
    return {
      is52Low: false,
      isNewLow: false,
      is52High: false,
      isNewHigh: false,
      distToLowPct: null,
      distToHighPct: null,
      rangePct: null,
    };
  }

  const p = typeof stock.currentPrice === 'number' ? stock.currentPrice : parseFloat(String(stock.currentPrice || ''));
  const l = typeof stock.low52 === 'number' ? stock.low52 : parseFloat(String(stock.low52 || ''));
  const h = typeof stock.high52 === 'number' ? stock.high52 : parseFloat(String(stock.high52 || ''));

  if (isNaN(p) || isNaN(l) || isNaN(h) || l <= 0 || h <= l || p <= 0) {
    return {
      is52Low: false,
      isNewLow: false,
      is52High: false,
      isNewHigh: false,
      distToLowPct: null,
      distToHighPct: null,
      rangePct: null,
    };
  }

  const distToLowPct = ((p - l) / l) * 100;
  const distToHighPct = ((h - p) / h) * 100;
  const rangePct = Math.max(0, Math.min(100, Math.round(((p - l) / (h - l)) * 100)));

  const isNewLow = p <= l;
  const is52Low = p <= l * 1.03;

  const isNewHigh = p >= h;
  const is52High = p >= h * 0.97;

  return {
    is52Low,
    isNewLow,
    is52High,
    isNewHigh,
    distToLowPct: isFinite(distToLowPct) ? distToLowPct : null,
    distToHighPct: isFinite(distToHighPct) ? distToHighPct : null,
    rangePct: isFinite(rangePct) ? rangePct : null,
  };
}

const StockLogo = ({ ticker }: { ticker: string }) => {
  const [error, setError] = useState(false);
  
  if (error) {
    return (
      <div className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-xs font-bold text-ink-muted border border-white/20 shrink-0">
        {ticker.charAt(0)}
      </div>
    );
  }
  
  return (
    <img 
      src={`https://financialmodelingprep.com/image-stock/${ticker}.png`} 
      alt={ticker}
      onError={() => setError(true)}
      className="w-6 h-6 rounded-full bg-white/10 shrink-0 object-contain"
    />
  );
};

export default function StockTable({ 
  stocks, 
  alerts, 
  currentUser,
  onRequireAuth,
  onAddAlert, 
  onUpdateAlert, 
  onDeleteAlert, 
  onUpdateStock, 
  onDeleteStock, 
  onSelectStockForAi, 
  onNavigateToStocksTab,
  onAddStock, 
  activeFilter, 
  onSetActiveFilter, 
  buyThreshold, 
  sellThreshold,
  signalThreshold = 5,
  displayCurrency = 'AUTO',
  fxRates
}: Props) {
  const { locale, tx } = useLanguage();
  // Active live FX rates
  const activeFxRates: FxRates = useMemo(() => {
    if (fxRates) return fxRates;
    const eurUsdStock = stocks.find(s => s.ticker === 'EURUSD=X' || s.ticker === 'EURUSD');
    const eurUsdRate = eurUsdStock?.currentPrice || eurUsdStock?.priceOfCalc || 1.08;
    return {
      ...getCachedFxRates(),
      EUR_USD: eurUsdRate
    };
  }, [fxRates, stocks]);

  const isAutoCurrency = displayCurrency === 'AUTO';
  const globalHeaderSymbol = isAutoCurrency ? '' : ` (${getCurrencySymbol(displayCurrency)})`;

 // Search state
 const [search, setSearch] = useState('');

 // Sorting state
 const [sortField, setSortField] = useState<SortField | null>(null);
 const [sortOrder, setSortOrder] = useState<SortOrder>('desc');

 // Add stock modal state
 const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isChecklistOpen, setIsChecklistOpen] = useState(false);
  const [checklistModalStock, setChecklistModalStock] = useState<Stock | null>(null);
  const [isQuickAlertOpen, setIsQuickAlertOpen] = useState(false);
  const [alertModalTicker, setAlertModalTicker] = useState('AAPL');
  const [alertModalCriteria, setAlertModalCriteria] = useState<'ABOVE' | 'BELOW'>('ABOVE');
  const [alertModalTargetPrice, setAlertModalTargetPrice] = useState('400.00');

  const [activeChartStock, setActiveChartStock] = useState<Stock | null>(null);
  const [dividendModalStock, setDividendModalStock] = useState<Stock | null>(null);
  const [earningsModalStock, setEarningsModalStock] = useState<Stock | null>(null);
  const [financialsModalStock, setFinancialsModalStock] = useState<Stock | null>(null);
  const [isFairValueModalOpen, setIsFairValueModalOpen] = useState(false);
  const [fairValueModalStock, setFairValueModalStock] = useState<Stock | null>(null);
  const [savedCalcsMap, setSavedCalcsMap] = useState<Record<string, SavedStockCalculation>>(() => loadAllSavedStockCalcs());
  const openCalcAfterAddRef = React.useRef(false);

  useEffect(() => {
    setSavedCalcsMap(loadAllSavedStockCalcs());
    return subscribeStockCalcSync(() => {
      setSavedCalcsMap(loadAllSavedStockCalcs());
    });
  }, []);
  const [isDcfModalOpen, setIsDcfModalOpen] = useState(false);
  const [dcfModalStock, setDcfModalStock] = useState<Stock | null>(null);

 const [newTicker, setNewTicker] = useState('');
 const [newCompanyName, setNewCompanyName] = useState('');
 const [newDate, setNewDate] = useState('');
 const [newPriceOfCalc, setNewPriceOfCalc] = useState('');
 const [newFairPrice, setNewFairPrice] = useState('');
 const [newCalcLink, setNewCalcLink] = useState('');
 const [isFetchingNewTickerQuote, setIsFetchingNewTickerQuote] = useState(false);
 const [newLiveQuote, setNewLiveQuote] = useState<any | null>(null);

 const parseSmartStockInput = (raw: string): { ticker: string; companyName?: string } => {
   const trimmed = raw.trim();
   // Match patterns like "Samsung Electronics Co., Ltd. (KRX:005930)" or "Microsoft (NASDAQ: MSFT)"
   const parenMatch = trimmed.match(/^(.*?)\(\s*([A-Za-z0-9_.:\-\s]+)\s*\)\s*$/);
   if (parenMatch) {
     const namePart = parenMatch[1].trim().replace(/[-–—]+$/, '').trim();
     let symPart = parenMatch[2].trim().toUpperCase().replace(/\s+/g, '');
     if (/^\d{6}$/.test(symPart)) symPart = `KRX:${symPart}`;
     return {
       ticker: symPart,
       companyName: namePart || undefined,
     };
   }
   let sym = trimmed.toUpperCase().replace(/\s+/g, '');
   if (/^\d{6}$/.test(sym)) sym = `KRX:${sym}`;
   return { ticker: sym };
 };

 useEffect(() => {
   if (!isAddModalOpen) {
     setNewLiveQuote(null);
     setIsFetchingNewTickerQuote(false);
     return;
   }
   const parsed = parseSmartStockInput(newTicker);
   const sym = parsed.ticker;
   if (!sym || sym.length < 2) {
     setNewLiveQuote(null);
     return;
   }
   let cancelled = false;
   const timer = setTimeout(async () => {
     setIsFetchingNewTickerQuote(true);
     try {
       const res = await fetch(`/api/stock-quotes?symbols=${encodeURIComponent(sym)}`, { cache: 'no-store' });
       if (!res.ok || cancelled) return;
       const data = await res.json();
       const quotes = data?.quotes || {};
       const baseSym = sym.split('.')[0].split(':')[1] || sym.split('.')[0];
       const q = quotes[sym] || quotes[baseSym] || (Object.values(quotes)[0] as any);
       if (q && !cancelled && typeof q.currentPrice === 'number' && q.currentPrice > 0) {
         setNewLiveQuote(q);
         if (q.companyName && q.companyName !== sym) {
           setNewCompanyName(prev => prev.trim() ? prev : q.companyName);
         }
         setNewPriceOfCalc(prev => prev.trim() ? prev : String(q.currentPrice));
       }
     } catch {} finally {
       if (!cancelled) setIsFetchingNewTickerQuote(false);
     }
   }, 300);
   return () => {
     cancelled = true;
     clearTimeout(timer);
   };
 }, [newTicker, isAddModalOpen]);

 // Inline pricing edits state for all editable cells
 const [editingRow, setEditingRow] = useState<string | null>(null);
 const [selectedRow, setSelectedRow] = useState<string | null>(null);
 const [showConfirmFair, setShowConfirmFair] = useState<string | null>(null);
 const [editTicker, setEditTicker] = useState('');
 const [editWatch, setEditWatch] = useState('');
 const [editCompanyName, setEditCompanyName] = useState('');
 const [editDate, setEditDate] = useState('');
 const [editPriceOfCalc, setEditPriceOfCalc] = useState('');
 const [editCurrentPrice, setEditCurrentPrice] = useState('');
 const [editFair, setEditFair] = useState('');
 const [editProfileLink, setEditProfileLink] = useState('');
 const [editDividend, setEditDividend] = useState('');
 const [editSignal, setEditSignal] = useState('');
 const [editLow52, setEditLow52] = useState('');
 const [editHigh52, setEditHigh52] = useState('');
 const [editCalcLink, setEditCalcLink] = useState('');
 const [editAiAnalysis, setEditAiAnalysis] = useState('');

 // Pagination
 const [currentPage, setCurrentPage] = useState(1);
 const itemsPerPage = 15;

 const handleSort = (field: SortField) => {
 if (sortField === field) {
 if (sortOrder === 'desc') {
 setSortOrder('asc');
 } else {
 setSortField(null);
 }
 } else {
 setSortField(field);
 setSortOrder('desc');
 }
 };

 const startInlineEdit = (stock: Stock) => {
 setEditingRow(stock.ticker);
 setEditTicker(stock.ticker);
 const normalizedWatch = (stock.watch || '').toLowerCase() === 'atten' ? 'Attn' : (stock.watch || '');
 setEditWatch(normalizedWatch);
 setEditCompanyName(stock.companyName);
 setEditDate(toIsoDate(stock.date || ''));
 setEditPriceOfCalc(stock.priceOfCalc !== null ? stock.priceOfCalc.toString() : '');
 setEditCurrentPrice(stock.currentPrice.toString());
 setEditFair(stock.fairPrice !== null ? stock.fairPrice.toString() : '');
 setEditProfileLink(getSectorForStock(stock.ticker, stock.profileLink, stock.companyName));
 setEditDividend(stock.dividend || '');
 setEditSignal(stock.signal || '');
 setEditLow52(stock.low52 !== null ? stock.low52.toString() : '');
 setEditHigh52(stock.high52 !== null ? stock.high52.toString() : '');
 setEditCalcLink(stock.calcLink || '');
 setEditAiAnalysis(stock.aiAnalysis || '');
 };

  useEffect(() => {
    if (!editingRow) return;
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        handleSaveClick(editingRow);
      } else if (e.key === 'Escape') {
        cancelInlineEdit();
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  });

 const handleSaveClick = (ticker: string) => {
    const original = stocks.find(s => s.ticker === ticker);
    if (!original) return;

    executeSave(ticker, true);
  };

  const executeSave = (ticker: string, confirmUpdate: boolean, overrides?: Partial<Stock>) => {
  const original = stocks.find(s => s.ticker === ticker);
  if (!original) return;

  const parsedFair = editFair === '' ? null : parseFloat(editFair.replace(',', '.'));
  const parsedPriceOfCalc = editPriceOfCalc === '' ? null : parseFloat(editPriceOfCalc.replace(',', '.'));
 const parsedLow52 = editLow52 === '' ? null : parseFloat(editLow52.replace(',', '.'));
 const parsedHigh52 = editHigh52 === '' ? null : parseFloat(editHigh52.replace(',', '.'));
 const parsedCurrentPrice = editCurrentPrice === '' ? original.currentPrice : parseFloat(editCurrentPrice.replace(',', '.'));

 if (parsedFair !== null && isNaN(parsedFair)) {
 alert(tx('Моля, въведете валидна справедлива цена.', 'Please enter a valid Fair Value price.'));
 return;
 }

 if (parsedPriceOfCalc !== null && isNaN(parsedPriceOfCalc)) {
 alert(tx('Моля, въведете валидна цена на изчисление (Calculated Price).', 'Please enter a valid Calculated Price.'));
 return;
 }

 if (parsedLow52 !== null && isNaN(parsedLow52)) {
 alert(tx('Моля, въведете валидна 52 Low стойност.', 'Please enter a valid 52-Week Low value.'));
 return;
 }

 if (parsedHigh52 !== null && isNaN(parsedHigh52)) {
 alert(tx('Моля, въведете валидна 52 High стойност.', 'Please enter a valid 52-Week High value.'));
 return;
 }

 if (isNaN(parsedCurrentPrice) || parsedCurrentPrice <= 0) {
 alert(tx('Моля, въведете валидна текуща цена (по-голяма от 0).', 'Please enter a valid current price (greater than 0).'));
 return;
 }

 let finalFair = parsedFair;
 if (original.fairPrice !== parsedFair && !confirmUpdate) {
 finalFair = original.fairPrice;
 }

  // Recalculate based on central calculation logic:
  const difference = calculateDifference(parsedCurrentPrice, finalFair);
  const buySell = calculateBuySellStatus(parsedCurrentPrice, finalFair, buyThreshold, sellThreshold);
  const finalSignal = calculateSignalStatus(parsedCurrentPrice, parsedLow52, parsedHigh52, signalThreshold);

 onUpdateStock(ticker, {
 ...original,
 ticker: editTicker.trim().toUpperCase() || original.ticker,
 watch: overrides?.watch !== undefined ? overrides.watch : editWatch,
 companyName: editCompanyName,
 date: fromIsoDate(editDate),
 priceOfCalc: parsedPriceOfCalc,
 currentPrice: parsedCurrentPrice,
 fairPrice: finalFair,
 difference,
 buySell,
 profileLink: editProfileLink,
 dividend: editDividend,
 signal: finalSignal,
 low52: parsedLow52,
 high52: parsedHigh52,
 calcLink: editCalcLink,
 aiAnalysis: editAiAnalysis
 });

 setEditingRow(null);
 setShowConfirmFair(null);
 };

 const cancelInlineEdit = () => {
 setEditingRow(null);
 setShowConfirmFair(null);
 };

 const handleAddNewStockSubmit = async (e: React.FormEvent) => {
 e.preventDefault();
 const parsedTicker = parseSmartStockInput(newTicker);
 const parsedFromName = !parsedTicker.companyName && newCompanyName.includes('(') ? parseSmartStockInput(newCompanyName) : null;
 const tickerUpper = (parsedFromName?.ticker && parsedFromName.ticker.includes(':') ? parsedFromName.ticker : parsedTicker.ticker).trim().toUpperCase();
 const resolvedCompanyName = parsedTicker.companyName || parsedFromName?.companyName || newCompanyName.trim();

 if (!tickerUpper) {
 alert(tx('Моля, въведете валиден тикер.', 'Please enter a valid ticker.'));
 return;
 }

 if (stocks.some(s => s.ticker.toUpperCase() === tickerUpper)) {
 alert(tx(`Акция с тикер ${tickerUpper} вече съществува в списъка!`, `A stock with ticker ${tickerUpper} already exists in the list!`));
 return;
 }

 let quote = newLiveQuote;
 if (!quote || !(quote.currentPrice > 0)) {
   try {
     setIsFetchingNewTickerQuote(true);
     const res = await fetch(`/api/stock-quotes?symbols=${encodeURIComponent(tickerUpper)}`, { cache: 'no-store' });
     if (res.ok) {
       const data = await res.json();
       const quotes = data?.quotes || {};
       const baseSym = tickerUpper.split('.')[0].split(':')[1] || tickerUpper.split('.')[0];
       quote = quotes[tickerUpper] || quotes[baseSym] || (Object.values(quotes)[0] as any);
     }
   } catch {} finally {
     setIsFetchingNewTickerQuote(false);
   }
 }

 const priceOfCalcNum = newPriceOfCalc.trim() === ''
   ? (quote?.currentPrice > 0 ? Number(quote.currentPrice) : null)
   : parseFloat(newPriceOfCalc);
 const fairPriceNum = newFairPrice.trim() === '' ? null : parseFloat(newFairPrice);

 if (priceOfCalcNum !== null && isNaN(priceOfCalcNum)) {
 alert(tx('Моля, въведете валидна цена на изчисление.', 'Please enter a valid Calculated Price.'));
 return;
 }
 if (fairPriceNum !== null && isNaN(fairPriceNum)) {
 alert(tx('Моля, въведете валидна справедлива цена.', 'Please enter a valid Fair Value price.'));
 return;
 }

 // Default current price to live quote or priceOfCalcNum or 100 if none given
 const initialPrice = (quote?.currentPrice && quote.currentPrice > 0)
   ? Number(quote.currentPrice)
   : (priceOfCalcNum !== null ? priceOfCalcNum : 100.0);

  // Calculate difference & status
  const diffPercent = calculateDifference(initialPrice, fairPriceNum);
  const buySellValue = calculateBuySellStatus(initialPrice, fairPriceNum, buyThreshold, sellThreshold);
  const low52Default = (quote?.low52 && quote.low52 > 0)
    ? Number(quote.low52)
    : (initialPrice ? parseFloat((initialPrice * 0.78).toFixed(2)) : 80.0);
  const high52Default = (quote?.high52 && quote.high52 > 0)
    ? Number(quote.high52)
    : (initialPrice ? parseFloat((initialPrice * 1.25).toFixed(2)) : 125.0);
  const autoSignal = calculateSignalStatus(initialPrice, low52Default, high52Default, signalThreshold);

 const finalName = resolvedCompanyName || quote?.companyName || tickerUpper;
 const resolvedDate = newDate ? fromIsoDate(newDate) : fromIsoDate(new Date().toISOString().split('T')[0]);

 const newStock: Stock = {
 watch: '',
 ticker: tickerUpper,
 companyName: finalName,
 date: resolvedDate,
 priceOfCalc: priceOfCalcNum !== null ? priceOfCalcNum : initialPrice,
 dailyChangePct: typeof quote?.dailyChangePct === 'number' ? quote.dailyChangePct : 0.0,
 currentPrice: initialPrice,
 fairPrice: fairPriceNum,
 difference: diffPercent,
 buySell: buySellValue,
 marketCap: (quote?.marketCap && quote.marketCap > 0) ? quote.marketCap : null,
 peRatio: (quote?.peRatio && quote.peRatio > 0) ? quote.peRatio : null,
 eps: (typeof quote?.eps === 'number') ? quote.eps : null,
 profileLink: getSectorForStock(tickerUpper, undefined, finalName),
 dividend: quote?.dividend ? String(quote.dividend) : '-',
 dividendYield: typeof quote?.dividendYield === 'number' ? quote.dividendYield : undefined,
 signal: autoSignal,
 low52: low52Default,
 high52: high52Default,
 calcLink: newCalcLink,
 };

 onAddStock(newStock);
 setIsAddModalOpen(false);
 setSearch('');

 if (openCalcAfterAddRef.current) {
   openCalcAfterAddRef.current = false;
   openStockCalcWindow(tickerUpper);
 }

 // Reset states
 setNewTicker('');
 setNewCompanyName('');
 setNewDate('');
 setNewPriceOfCalc('');
 setNewFairPrice('');
 setNewCalcLink('');
 setNewLiveQuote(null);
 };

  // Count of 52W Low & High stocks
  const { count52Low, count52High } = useMemo(() => {
    let lowCount = 0;
    let highCount = 0;
    stocks.forEach(s => {
      const st = check52WeekStatus(s);
      if (st.is52Low) lowCount++;
      if (st.is52High) highCount++;
    });
    return { count52Low: lowCount, count52High: highCount };
  }, [stocks]);

 // Filter logic
 const filteredStocks = stocks.filter(stock => {
 const matchesSearch =
 stock.ticker.toLowerCase().includes(search.toLowerCase()) ||
 stock.companyName.toLowerCase().includes(search.toLowerCase());

 if (!matchesSearch) return false;

 if (activeFilter.type === 'all') return true;
 
 // Support filtering exactly by watch column values (case-insensitive & Attn/Atten alias-safe)
 if (activeFilter.type === 'watch') {
   const fVal = (activeFilter.value || '').toLowerCase();
   const wVal = (stock.watch || '').toLowerCase();
   if (fVal === 'attn' || fVal === 'atten') {
     return wVal === 'attn' || wVal === 'atten';
   }
   return wVal === fVal;
 }

 if (activeFilter.type === 'signal') {
 const sig = stock.signal?.trim().toLowerCase();
 if (activeFilter.value === 'buy') {
 return sig === 'buy';
 }
 if (activeFilter.value === 'sell') {
 return sig === 'sell';
 }
 if (activeFilter.value === 'hold') {
 return sig === 'hold' || sig === 'изчакай' || !sig || sig === '-';
 }
 }

 if (activeFilter.type === 'buySell') {
 return stock.buySell === activeFilter.value;
 }

 if (activeFilter.type === 'ticker') {
 return (stock.ticker || '').toLowerCase() === (activeFilter.value || '').toLowerCase();
 }

 if (activeFilter.type === 'range52') {
   const st = check52WeekStatus(stock);
   if (activeFilter.value === 'low') {
     return st.is52Low;
   }
   if (activeFilter.value === 'high') {
     return st.is52High;
   }
 }

 return true;
 });

 // Sort logic
 const sortedStocks = !sortField
 ? [...filteredStocks]
 : [...filteredStocks].sort((a, b) => {
 let valA = a[sortField];
 let valB = b[sortField];

 if (valA === null || valA === undefined) return sortOrder === 'asc' ? 1 : -1;
 if (valB === null || valB === undefined) return sortOrder === 'asc' ? -1 : 1;

 if (typeof valA === 'string' && typeof valB === 'string') {
 return sortOrder === 'asc'
 ? valA.localeCompare(valB)
 : valB.localeCompare(valA);
 }

 if (sortField === 'currentPrice' || sortField === 'fairPrice' || sortField === 'marketCap') {
   const natA = getStockNativeCurrency(a);
   const natB = getStockNativeCurrency(b);
   const targetSortCurr = displayCurrency === 'AUTO' ? 'USD' : displayCurrency;
   const numA = convertCurrency(Number(valA || 0), natA, targetSortCurr, activeFxRates);
   const numB = convertCurrency(Number(valB || 0), natB, targetSortCurr, activeFxRates);
   return sortOrder === 'asc' ? numA - numB : numB - numA;
 }

 return sortOrder === 'asc'
 ? (valA as number) - (valB as number)
 : (valB as number) - (valA as number);
 });

 // Direct non-paginated output to support continuous scrolling
 const pageStocks = sortedStocks;

 const getCleanTicker = (rawTicker: string) => {
   if (!rawTicker) return '';
   const clean = rawTicker.includes(':') ? rawTicker.split(':')[1] : rawTicker;
   return clean.trim().replace(/\./g, '-');
 };

 const activeSelectedStock = useMemo(() => {
   if (selectedRow) {
     const found = stocks.find(s => s.ticker === selectedRow);
     if (found) return found;
   }
   return pageStocks.length > 0 ? pageStocks[0] : (stocks.length > 0 ? stocks[0] : null);
 }, [selectedRow, stocks, pageStocks]);

 const stockAnalysisTabs = useMemo(() => {
   if (!activeSelectedStock) return [];
   const clean = getCleanTicker(activeSelectedStock.ticker);
   const sym = clean.toLowerCase();
   const chartSym = clean.toUpperCase();
   return [
     { id: 'overview',   label: 'Overview',   url: `https://stockanalysis.com/stocks/${sym}/`,            icon: LayoutDashboard, desc: tx('Общ преглед, коефициенти и ключова статистика', 'Overview, multiples, and key statistics') },
     { id: 'financials', label: 'Financials', url: `https://stockanalysis.com/stocks/${sym}/financials/`,  icon: DollarSign,     desc: tx('Финансови отчети, баланс и парични потоци', 'Income statement, balance sheet, and cash flows') },
     { id: 'forecast',   label: 'Forecast',   url: `https://stockanalysis.com/stocks/${sym}/forecast/`,    icon: Target,         desc: tx('Прогнози и ценови таргети от Уолстрийт', 'Wall Street price targets and estimates') },
     { id: 'statistics', label: 'Statistics', url: `https://stockanalysis.com/stocks/${sym}/statistics/`,  icon: BarChart2,      desc: tx('Подробни пазарни мултипликатори и маржове', 'Detailed valuation ratios and margins') },
     { id: 'metrics',    label: 'Metrics',    url: `https://stockanalysis.com/stocks/${sym}/metrics/`,     icon: Activity,       desc: tx('Ключови финансови показатели за ефективност', 'Key operating and efficiency KPIs') },
     { id: 'dividends',  label: 'Dividends',  url: `https://stockanalysis.com/stocks/${sym}/dividend/`,    icon: Coins,          desc: tx('Дивидентна история, доходност и дати', 'Dividend history, yield, and payout dates') },
     { id: 'history',    label: 'History',    url: `https://stockanalysis.com/stocks/${sym}/history/`,     icon: History,        desc: tx('Исторически цени, обеми и корекции', 'Historical prices, volume, and returns') },
     { id: 'profile',    label: 'Profile',    url: `https://stockanalysis.com/stocks/${sym}/company/`,     icon: Building2,      desc: tx('Бизнес модел, сектор, служители и борд', 'Business model, sector, and leadership') },
     { id: 'chart',      label: 'Chart',      url: `https://stockanalysis.com/chart/${chartSym}/`,         icon: LineChart,      desc: tx('Пълна интерактивна техническа графика', 'Full interactive price chart') },
   ];
 }, [activeSelectedStock, tx]);

 const formatLargeNum = (num: number | null | undefined) => {
 if (num == null || isNaN(Number(num))) return '-';
 if (num >= 1e9) return `${(num / 1e9).toFixed(2)}B`;
 if (num >= 1e6) return `${(num / 1e6).toFixed(2)}M`;
 return num.toLocaleString();
 };

 return (
 <div className="w-full bg-bg rounded-2xl border border-border overflow-hidden shadow-xs">
 
 {/* Search & Filters */}
 <div className="p-3 bg-bg border-b border-border flex flex-col md:flex-row md:items-center justify-between gap-3">
 <div className="flex flex-wrap items-center gap-2">
 
 <div className="relative w-full md:w-64">
 <Search className="absolute left-2.5 top-2 w-3.5 h-3.5 text-ink-faint" />
 <input
 type="text"
 placeholder={tx('Търсене по тикер или име...', 'Search by ticker or name...')}
 value={search}
 onChange={e => { setSearch(e.target.value); setCurrentPage(1); }}
 className="w-full bg-bg rounded-2xl border border-border pl-8 pr-3 py-1 text-xs text-ink focus:outline-none focus:border-border font-sans tabular-nums"
 />
 </div>

        <select
          value={`${activeFilter.type}|${activeFilter.value}`}
          onChange={(e) => {
            const [type, value] = e.target.value.split('|');
            onSetActiveFilter({ type: type as any, value });
            setCurrentPage(1);
          }}
          className="px-2.5 py-1 text-xs font-sans tabular-nums font-extrabold uppercase transition-all rounded-xl border border-border-hover bg-bg text-ink cursor-pointer focus:outline-none focus:border-indigo-500 h-[26px]"
        >
          <option value="all|all">{tx('Всички', 'All')} ({stocks.length})</option>
          <option value="range52|low">{tx('52W Дъно', '52W Low')} ({count52Low})</option>
          <option value="range52|high">{tx('52W Връх', '52W High')} ({count52High})</option>
          <option value="watch|Buy">Buy ({stocks.filter(s => s.watch === 'Buy').length})</option>
          <option value="watch|Sell">Sell ({stocks.filter(s => s.watch === 'Sell').length})</option>
          <option value="watch|Watch">Watch ({stocks.filter(s => s.watch === 'Watch').length})</option>
          <option value="watch|Attn">Attn ({stocks.filter(s => s.watch === 'Attn' || s.watch === 'Atten').length})</option>
          <option value="watch|Interesting">Interesting ({stocks.filter(s => s.watch === 'Interesting').length})</option>
          <option value="watch|Not interesting">Not interesting ({stocks.filter(s => s.watch === 'Not interesting').length})</option>
        </select>


  <button
    onClick={() => {
      if (!currentUser) {
        onRequireAuth?.(tx('Добавяне на нова акция', 'Add New Stock'));
        return;
      }
      // Pre-fill today's ISO date
      const todayStr = new Date().toISOString().split('T')[0];
      setNewDate(todayStr);
      setNewTicker('');
      setNewCompanyName('');
      setNewPriceOfCalc('');
      setNewFairPrice('');
      setIsAddModalOpen(true);
    }}
    className="px-2.5 py-1 text-xs font-sans tabular-nums font-extrabold uppercase transition-all rounded-md border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500 text-indigo-400 hover:text-white flex items-center gap-1 cursor-pointer shrink-0"
    title={currentUser ? tx('Добави нова акция в таблицата', 'Add a new stock to the table') : tx('Добавяне (Изисква регистрация)', 'Add Stock (Sign in required)')}
  >
    <Plus className="w-3.5 h-3.5" />
    <span>{tx('Добавяне', 'Add Stock')}</span>
    {!currentUser && <Lock className="w-2.5 h-2.5 text-amber-400 shrink-0" />}
  </button>

  {/* Price Alert Button */}
  <button
    onClick={() => {
      if (!currentUser) {
        onRequireAuth?.(tx('Ценови известия', 'Price Alerts'));
        return;
      }
      setAlertModalTicker('AAPL');
      setAlertModalCriteria('ABOVE');
      setAlertModalTargetPrice('400.00');
      setIsQuickAlertOpen(true);
    }}
    className="px-2.5 py-1 text-xs font-sans tabular-nums font-extrabold uppercase transition-all rounded-md border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500 text-indigo-400 hover:text-white flex items-center gap-1 cursor-pointer shrink-0"
    title={currentUser ? tx('Планиране на персонализирани известия за цена', 'Set custom price alerts') : tx('Известие (Изисква регистрация)', 'Price Alert (Sign in required)')}
  >
    <Bell className="w-3.5 h-3.5" />
    <span>{tx('Известие', 'Alert')}</span>
    {!currentUser && <Lock className="w-2.5 h-2.5 text-amber-400 shrink-0" />}
  </button>

  {/* Check List Button */}
  <button
    onClick={(e) => {
      e.preventDefault();
      if (!currentUser) {
        onRequireAuth?.('Stock Analysis Check List');
        return;
      }
      setChecklistModalStock(null);
      setIsChecklistOpen(true);
    }}
    className="px-2.5 py-1 text-xs font-sans tabular-nums font-extrabold uppercase transition-all rounded-md border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500 text-cyan-400 hover:text-white flex items-center gap-1.5 cursor-pointer shrink-0 shadow-xs"
    title={currentUser ? tx('Отвори Check List за анализ на акции', 'Open Stock Analysis Checklist') : tx('Check List (Изисква регистрация)', 'Check List (Sign in required)')}
  >
    <CheckSquare className="w-3.5 h-3.5" />
    <span>Check List</span>
    {!currentUser && <Lock className="w-2.5 h-2.5 text-amber-400 shrink-0" />}
  </button>

  {/* DCF Calculator Button */}
  <button
    onClick={(e) => {
      e.preventDefault();
      if (!currentUser) {
        onRequireAuth?.('DCF Calculator');
        return;
      }
      setDcfModalStock(null);
      setIsDcfModalOpen(true);
    }}
    className="px-2.5 py-1 text-xs font-sans tabular-nums font-extrabold uppercase transition-all rounded-md border border-blue-500/40 bg-blue-500/10 hover:bg-blue-500 text-blue-400 hover:text-white flex items-center gap-1.5 cursor-pointer shrink-0 shadow-xs"
    title={currentUser ? tx('Отвори DCF Calculator (Discounted Cash Flow)', 'Open DCF Calculator (Discounted Cash Flow)') : tx('DCF Calculator (Изисква регистрация)', 'DCF Calculator (Sign in required)')}
  >
    <Calculator className="w-3.5 h-3.5" />
    <span>DCF Calculator</span>
    {!currentUser && <Lock className="w-2.5 h-2.5 text-amber-400 shrink-0" />}
  </button>

  {/* Fair Value Calculator Button */}
  <button
    onClick={(e) => {
      e.preventDefault();
      if (!currentUser) {
        onRequireAuth?.('Fair Value Calculator');
        return;
      }
      setFairValueModalStock(null);
      setIsFairValueModalOpen(true);
    }}
    className="px-2.5 py-1 text-xs font-sans tabular-nums font-extrabold uppercase transition-all rounded-md border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500 text-indigo-400 hover:text-white flex items-center gap-1.5 cursor-pointer shrink-0 shadow-xs"
    title={currentUser ? tx('Отвори Fair Value Calculator', 'Open Fair Value Calculator') : tx('Fair Value Calculator (Изисква регистрация)', 'Fair Value Calculator (Sign in required)')}
  >
    <Calculator className="w-3.5 h-3.5" />
    <span>Fair Value</span>
    {!currentUser && <Lock className="w-2.5 h-2.5 text-amber-400 shrink-0" />}
  </button>

 {/* Special badges when filtering by signals or buy/sell from the charts */}
 {activeFilter.type === 'signal' && activeFilter.value === 'buy' && (
 <span className="px-2.5 py-1 text-xs font-sans tabular-nums font-extrabold uppercase rounded-md border bg-[#10b981] text-black border-[#10b981]/50 flex items-center gap-1 shrink-0 shadow-sm">
 {tx('Активен Сигнал: BUY', 'Signal: BUY')} ({stocks.filter(s => s.signal?.trim().toLowerCase() === 'buy').length})
 <button onClick={() => { onSetActiveFilter({ type: 'all', value: 'all' }); setCurrentPage(1); }} className="hover:text-red-900 ml-1 font-bold cursor-pointer">×</button>
 </span>
 )}
 {activeFilter.type === 'signal' && activeFilter.value === 'sell' && (
 <span className="px-2.5 py-1 text-xs font-sans tabular-nums font-extrabold uppercase rounded-md border bg-[#f43f5e] text-white border-[#f43f5e]/50 flex items-center gap-1 shrink-0 shadow-sm">
 {tx('Активен Сигнал: SELL', 'Signal: SELL')} ({stocks.filter(s => s.signal?.trim().toLowerCase() === 'sell').length})
 <button onClick={() => { onSetActiveFilter({ type: 'all', value: 'all' }); setCurrentPage(1); }} className="hover:text-red-200 ml-1 font-bold cursor-pointer">×</button>
 </span>
 )}
 {activeFilter.type === 'signal' && activeFilter.value === 'hold' && (
 <span className="px-2.5 py-1 text-xs font-sans tabular-nums font-extrabold uppercase rounded-md border bg-amber-500/20 text-amber-400 border-amber-500/40 flex items-center gap-1 shrink-0 shadow-sm">
 {tx('Активен Сигнал: HOLD', 'Signal: HOLD')} ({stocks.filter(s => {
   const val = s.signal?.trim().toLowerCase();
   return val === 'hold' || val === 'изчакай' || !val || val === '-';
 }).length})
 <button onClick={() => { onSetActiveFilter({ type: 'all', value: 'all' }); setCurrentPage(1); }} className="hover:text-red-300 ml-1 font-bold cursor-pointer">×</button>
 </span>
 )}

 {activeFilter.type === 'buySell' && activeFilter.value === 'UNDERVALUED' && (
 <span className="px-2.5 py-1 text-xs font-sans tabular-nums font-extrabold uppercase rounded-md border bg-emerald-500/20 text-emerald-400 border-emerald-500/40 flex items-center gap-1 shrink-0 shadow-sm">
 {tx('Оценка: UNDERVALUED', 'Valuation: UNDERVALUED')} ({stocks.filter(s => s.buySell === 'UNDERVALUED').length})
 <button onClick={() => { onSetActiveFilter({ type: 'all', value: 'all' }); setCurrentPage(1); }} className="hover:text-red-300 ml-1 font-bold cursor-pointer">×</button>
 </span>
 )}
 {activeFilter.type === 'buySell' && activeFilter.value === 'OVERVALUED' && (
 <span className="px-2.5 py-1 text-xs font-sans tabular-nums font-extrabold uppercase rounded-md border bg-rose-500/20 text-rose-400 border-rose-500/40 flex items-center gap-1 shrink-0 shadow-sm">
 {tx('Оценка: OVERVALUED', 'Valuation: OVERVALUED')} ({stocks.filter(s => s.buySell === 'OVERVALUED').length})
 <button onClick={() => { onSetActiveFilter({ type: 'all', value: 'all' }); setCurrentPage(1); }} className="hover:text-red-300 ml-1 font-bold cursor-pointer">×</button>
 </span>
 )}
 {activeFilter.type === 'buySell' && activeFilter.value === 'ДРУГИ' && (
 <span className="px-2.5 py-1 text-xs font-sans tabular-nums font-extrabold uppercase rounded-md border bg-slate-500/20 text-slate-300 border-slate-500/40 flex items-center gap-1 shrink-0 shadow-sm">
 {tx('Оценка: ДРУГИ', 'Valuation: OTHER')} ({stocks.filter(s => s.buySell === 'ДРУГИ').length})
 <button onClick={() => { onSetActiveFilter({ type: 'all', value: 'all' }); setCurrentPage(1); }} className="hover:text-red-300 ml-1 font-bold cursor-pointer">×</button>
 </span>
 )}

 {activeFilter.type === 'ticker' && (
 <span className="px-2.5 py-1 text-xs font-sans tabular-nums font-extrabold uppercase rounded-md border bg-indigo-600 text-ink border-indigo-950 flex items-center gap-1 shrink-0">
 {tx('Активен актив:', 'Active Ticker:')} {activeFilter.value}
 <button onClick={() => { onSetActiveFilter({ type: 'all', value: 'all' }); setCurrentPage(1); }} className="hover:text-indigo-200 ml-1 font-bold cursor-pointer">×</button>
 </span>
 )}

 {activeFilter.type === 'range52' && activeFilter.value === 'low' && (
 <span className="px-2.5 py-1 text-xs font-sans tabular-nums font-extrabold uppercase rounded-md border bg-emerald-700 text-white border-emerald-500/50 flex items-center gap-1 shrink-0">
 🎯 {tx('52-седмично дъно', '52-Week Low')} ({count52Low})
 <button onClick={() => { onSetActiveFilter({ type: 'all', value: 'all' }); setCurrentPage(1); }} className="hover:text-red-200 ml-1 font-bold cursor-pointer">×</button>
 </span>
 )}

 {activeFilter.type === 'range52' && activeFilter.value === 'high' && (
 <span className="px-2.5 py-1 text-xs font-sans tabular-nums font-extrabold uppercase rounded-md border bg-amber-700 text-white border-amber-500/50 flex items-center gap-1 shrink-0">
 🔥 {tx('52-седмичен връх', '52-Week High')} ({count52High})
 <button onClick={() => { onSetActiveFilter({ type: 'all', value: 'all' }); setCurrentPage(1); }} className="hover:text-red-200 ml-1 font-bold cursor-pointer">×</button>
 </span>
 )}
 </div>
 </div>

  {/* Main Grid Responsive Table with exactly 21 columns and scrollbar view */}
  <div 
    className="w-full max-h-[65vh] md:max-h-[520px] overflow-auto border-b border-border/15 touch-pan-x touch-pan-y scroll-smooth"
    style={{ WebkitOverflowScrolling: 'touch' }}
  >
  <table className="w-full text-left border-collapse min-w-[2000px] table-auto">

 <thead className="sticky top-0 z-20 bg-bg rounded-2xl">
          <tr className="bg-bg rounded-2xl text-ink/90 border-b-2 border-border text-xs uppercase font-medium font-sans tabular-nums tracking-wider">
 <th className="py-3 px-4 whitespace-nowrap">Watch</th>
 <th className="py-3 px-4 cursor-pointer hover:bg-white/10/50 whitespace-nowrap" onClick={() => handleSort('ticker')}>
 Ticker{sortField === 'ticker' ? (sortOrder === 'asc' ? ' ▲' : ' ▼') : ''}
 </th>
 <th className="py-2.5 px-4 whitespace-nowrap">
   <div className="flex flex-col leading-tight">
     <span>Company Name</span>
     <span className="text-[10px] font-semibold normal-case tracking-normal text-indigo-400/90 mt-0.5">
       {tx('2× клик → Stocks', '2× click → Stocks')}
     </span>
   </div>
 </th>
 <th className="py-3 px-4 text-center whitespace-nowrap">Calc</th>
 <th className="py-3 px-4 text-center whitespace-nowrap">Statistics</th>
 <th className="py-3 px-4 text-center whitespace-nowrap">365 Chart</th>
 <th className="py-3 px-4 whitespace-nowrap">Date</th>
 <th className="py-3 px-4 text-right whitespace-nowrap">Price of Calc.{globalHeaderSymbol}</th>
 <th className="py-3 px-4 text-right cursor-pointer hover:bg-white/10/50 whitespace-nowrap" onClick={() => handleSort('dailyChangePct')}>
 Daily Change %{sortField === 'dailyChangePct' ? (sortOrder === 'asc' ? ' ▲' : ' ▼') : ''}
 </th>
 <th className="py-3 px-4 text-right cursor-pointer hover:bg-white/10/50 whitespace-nowrap" onClick={() => handleSort('currentPrice')}>
 Current Price{globalHeaderSymbol}{sortField === 'currentPrice' ? (sortOrder === 'asc' ? ' ▲' : ' ▼') : ''}
 </th>
 <th className="py-3 px-4 text-right cursor-pointer hover:bg-white/10/50 whitespace-nowrap" onClick={() => handleSort('fairPrice')}>
 Fair Price{globalHeaderSymbol}{sortField === 'fairPrice' ? (sortOrder === 'asc' ? ' ▲' : ' ▼') : ''}
 </th>
 <th className="py-3 px-4 text-right cursor-pointer hover:bg-white/10/50 whitespace-nowrap" onClick={() => handleSort('difference')}>
 Difference{sortField === 'difference' ? (sortOrder === 'asc' ? ' ▲' : ' ▼') : ''}
 </th>
 <th className="py-3 px-4 text-center whitespace-nowrap">Over/Under</th>
 <th className="py-3 px-4 text-right cursor-pointer hover:bg-white/10/50 whitespace-nowrap" onClick={() => handleSort('marketCap')}>
 Market Cap{globalHeaderSymbol}{sortField === 'marketCap' ? (sortOrder === 'asc' ? ' ▲' : ' ▼') : ''}
 </th>
 <th className="py-3 px-4 text-right whitespace-nowrap">P/E Ratio</th>
 <th className="py-3 px-4 text-right whitespace-nowrap">EPS{globalHeaderSymbol}</th>
 <th className="py-3 px-4 text-center whitespace-nowrap">Sector</th>
 <th className="py-3 px-4 whitespace-nowrap">Signal</th>
 <th className="py-3 px-4 text-right whitespace-nowrap">52 Low{globalHeaderSymbol}</th>
 <th className="py-3 px-4 text-right whitespace-nowrap">52 High{globalHeaderSymbol}</th>
 <th className="py-3 px-4 text-center whitespace-nowrap">{tx('AI Анализ', 'AI Analysis')}</th>
 <th className="py-3 px-4 text-center whitespace-nowrap">{tx('Важни Новини', 'News')}</th>
 </tr>
 </thead>

 <tbody className="divide-y divide-white/10 font-sans tabular-nums text-xs text-ink">
 {pageStocks.map(stock => {
 const isEditing = editingRow === stock.ticker;
 const isPositiveChange = stock.dailyChangePct >= 0;
 const isUndervalued = stock.difference !== null && stock.difference > 0;
 const st52 = check52WeekStatus(stock);

 const nativeCurr = getStockNativeCurrency(stock);
 const targetRowCurr = displayCurrency === 'AUTO' ? nativeCurr : displayCurrency;
 const rowSymbol = getCurrencySymbol(targetRowCurr);

 const convCurrentPrice = convertCurrency(stock.currentPrice, nativeCurr, targetRowCurr, activeFxRates);
 const convFairPrice = stock.fairPrice != null && !isNaN(Number(stock.fairPrice))
   ? convertCurrency(Number(stock.fairPrice), nativeCurr, targetRowCurr, activeFxRates)
   : null;
 const convPriceOfCalc = stock.priceOfCalc != null && !isNaN(Number(stock.priceOfCalc))
   ? convertCurrency(Number(stock.priceOfCalc), nativeCurr, targetRowCurr, activeFxRates)
   : null;
 const convLow52 = stock.low52 != null && !isNaN(Number(stock.low52))
   ? convertCurrency(Number(stock.low52), nativeCurr, targetRowCurr, activeFxRates)
   : null;
 const convHigh52 = stock.high52 != null && !isNaN(Number(stock.high52))
   ? convertCurrency(Number(stock.high52), nativeCurr, targetRowCurr, activeFxRates)
   : null;
 const convEps = stock.eps != null && !isNaN(Number(stock.eps))
   ? convertCurrency(Number(stock.eps), nativeCurr, targetRowCurr, activeFxRates)
   : null;

 return (
 <tr
 key={stock.ticker}
 onClick={(e) => {
   // Avoid selecting row when clicking on buttons, links or selects inside the row
   if ((e.target as HTMLElement).tagName !== 'BUTTON' && (e.target as HTMLElement).tagName !== 'A' && (e.target as HTMLElement).tagName !== 'SELECT') {
     setSelectedRow(stock.ticker);
     onSelectStockForAi?.(stock);
   }
 }}
 className={`transition-all duration-150 group cursor-pointer ${
    isEditing ? 'bg-bg' : ''
  } ${
    selectedRow === stock.ticker 
      ? 'bg-indigo-500/20 text-ink ring-2 ring-indigo-500/50 shadow-md font-bold' 
      : 'hover:bg-indigo-500/10'
  }`}
 onKeyDown={isEditing ? (e) => {
 if (e.key === 'Enter') {
 handleSaveClick(stock.ticker);
 } else if (e.key === 'Escape') {
 cancelInlineEdit();
 }
 } : undefined}
 >
 {/* 1. WATCH */}
 <td className="py-3 px-4 font-sans overflow-hidden text-ellipsis whitespace-nowrap">
 {isEditing ? (
 <select
 value={(editWatch.toLowerCase() === 'atten' || editWatch.toLowerCase() === 'attn') ? 'Attn' : editWatch}
 onChange={e => {
    const newVal = e.target.value;
    setEditWatch(newVal);
    executeSave(stock.ticker, true, { watch: newVal });
  }}
 onKeyDown={(e) => {
    if (e.key === 'Enter') e.stopPropagation();
  }}
 className="bg-bg rounded-2xl text-xs text-ink border border-border p-0.5 rounded-md font-sans tabular-nums w-full"
 >
 <option value="">-</option>
 <option value="Buy">Buy</option>
 <option value="Sell">Sell</option>
 <option value="Watch">Watch</option>
 <option value="Attn">Attn</option>
 <option value="Interesting">Interesting</option>
 <option value="Not interesting">Not interesting</option>
 </select>
 ) : (stock.watch || '').toLowerCase() === 'attn' || (stock.watch || '').toLowerCase() === 'atten' ? (
 <span className="inline-block w-20 text-center bg-amber-500 text-white font-extrabold py-0.5 text-xs uppercase rounded-full shadow-sm">
 Attn
 </span>
 ) : stock.watch === 'Watch' ? (
 <span className="inline-block w-20 text-center bg-indigo-500 text-white font-extrabold py-0.5 text-xs uppercase rounded-full shadow-sm">
 Watch
 </span>
 ) : stock.watch === 'Sell' ? (
 <span className="inline-block w-20 text-center bg-[#f43f5e] text-white font-extrabold py-0.5 text-xs uppercase rounded-full shadow-sm">
 Sell
 </span>
 ) : stock.watch === 'Buy' ? (
 <span className="inline-block w-20 text-center bg-[#10b981] text-white font-extrabold py-0.5 text-xs uppercase rounded-full shadow-sm">
 Buy
 </span>
 ) : stock.watch === 'Interesting' ? (
 <span className="inline-block w-24 text-center bg-purple-500 text-white font-extrabold py-0.5 text-xs uppercase rounded-full shadow-sm">
 Interesting
 </span>
 ) : stock.watch === 'Not interesting' ? (
 <span className="inline-block w-24 text-center bg-white/10 text-ink-muted font-bold py-0.5 border border-border text-xs uppercase rounded-full">
 Not interesting
 </span>
 ) : (
 <span className="text-ink-faint">-</span>
 )}
 </td>

  {/* 2. TICKER */}
  <td className="py-3 px-4 text-ink overflow-hidden text-ellipsis">
    {isEditing ? (
      <input
        type="text"
        value={editTicker}
        onChange={e => setEditTicker(e.target.value)}
        className="w-16 bg-bg rounded-2xl text-left font-sans text-xs font-extrabold text-ink border border-border px-1 py-0.5 focus:outline-none"
      />
    ) : (
      <div className="flex flex-col gap-1 items-start">
        <span className="font-extrabold">{stock.ticker}</span>
      {stock.earningsTimestamp && (() => {
        const daysLeft = Math.ceil((stock.earningsTimestamp * 1000 - Date.now()) / (1000 * 60 * 60 * 24));
        if (daysLeft >= 0 && daysLeft <= 14) {
          return (
            <span className="animate-pulse bg-amber-500/10 text-amber-500 text-xs font-bold px-1.5 py-0.5 rounded-md border border-amber-500/30 flex items-center gap-1 shadow-sm shadow-amber-500/10" title={tx('Наближаващ финансов отчет', 'Upcoming earnings release')}>
              ⚠️ {daysLeft === 0 ? tx('ДНЕС', 'TODAY') : tx(`ОТЧЕТ: ${daysLeft} ДНИ`, `EARNINGS: ${daysLeft}D`)}
            </span>
          );
        }
        return null;
      })()}
    </div>
    )}
  </td>

  {/* 3. COMPANY NAME */}
  <td className="py-3 px-4 text-ink font-sans font-medium hover:text-ink transition-colors overflow-hidden text-ellipsis whitespace-nowrap min-w-[220px]">
  {isEditing ? (
  <div className="flex items-center gap-2">
    <StockLogo ticker={stock.ticker} />
    <input
    type="text"
    value={editCompanyName}
    onChange={e => setEditCompanyName(e.target.value)}
    className="w-full bg-bg rounded-2xl text-left font-sans text-xs text-ink border border-border px-1 py-0.5 rounded-md focus:outline-none"
    />
  </div>
  ) : (
  <div className="flex items-center justify-between gap-2 w-full">
    <div
      onDoubleClick={(e) => {
        e.stopPropagation();
        onNavigateToStocksTab?.(stock);
      }}
      title={tx('Двоен клик за отваряне в Stocks', 'Double-click to open in Stocks')}
      className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer select-none hover:text-indigo-400 transition-colors"
    >
      <StockLogo ticker={stock.ticker} />
      <span className="truncate">{stock.companyName}</span>
    </div>
    <div className="flex items-center gap-0.5 shrink-0">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onNavigateToStocksTab?.(stock);
        }}
        onDoubleClick={(e) => e.stopPropagation()}
        className="p-1 rounded-md text-indigo-400 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 hover:text-indigo-300 hover:bg-indigo-500/20 transition-all cursor-pointer shrink-0"
        title={tx('Отвори в Stocks (или двоен клик)', 'Open in Stocks (or double-click)')}
        aria-label={tx(`Отвори ${stock.companyName} в Stocks`, `Open ${stock.companyName} in Stocks`)}
      >
        <ArrowUpRight className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          startInlineEdit(stock);
        }}
        onDoubleClick={(e) => e.stopPropagation()}
        className="p-1 rounded-md text-indigo-400 opacity-70 group-hover:opacity-100 hover:text-indigo-300 hover:bg-indigo-500/20 transition-all cursor-pointer shrink-0"
        title={tx('Редактирай ред', 'Edit row')}
      >
        <Edit3 className="w-3.5 h-3.5 text-indigo-400" />
      </button>
    </div>
  </div>
  )}
  </td>

  {/* 4. CALC (Separate Window Calculator — Saved Per Company) */}
  <td className="py-3 px-4 text-center whitespace-nowrap">
  {isEditing ? (
    <input
      type="text"
      placeholder={tx('Линк (опц.)...', 'Link (opt.)...')}
      value={editCalcLink}
      onChange={e => setEditCalcLink(e.target.value)}
      className="w-28 bg-bg rounded-lg text-xs text-ink border border-border px-2 py-1 focus:outline-none focus:border-indigo-500 font-sans tabular-nums"
    />
  ) : (() => {
    const savedCalc = savedCalcsMap[normalizeCalcTicker(stock.ticker)];
    const hasSavedCalc = Boolean(savedCalc || (stock.fairPrice != null && Number.isFinite(Number(stock.fairPrice))));
    const savedFair = savedCalc?.fairPrice ?? stock.fairPrice;
    return (
      <div className="inline-flex items-center justify-center gap-1">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openStockCalcWindow(stock.ticker);
          }}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap ${
            hasSavedCalc
              ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-400 shadow-2xs'
              : 'bg-indigo-500/15 hover:bg-indigo-500/25 border-indigo-500/35 text-indigo-400'
          }`}
          title={
            hasSavedCalc && savedFair != null
              ? tx(
                  `Отвори запазената калкулация за ${stock.ticker} (Fair Price: ${rowSymbol}${Number(savedFair).toFixed(2)}) в отделен прозорец`,
                  `Open saved calculation for ${stock.ticker} (Fair Price: ${rowSymbol}${Number(savedFair).toFixed(2)}) in a separate window`
                )
              : tx(
                  `Направи калкулация за ${stock.ticker} в отделен прозорец`,
                  `Run calculation for ${stock.ticker} in a separate window`
                )
          }
        >
          <Calculator className="w-3 h-3 shrink-0" />
          <span>Calc</span>
          {hasSavedCalc && <Check className="w-3 h-3 shrink-0" />}
        </button>
        {hasSavedCalc && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openStockCalcWindow(stock.ticker, 'edit');
            }}
            className="inline-flex items-center justify-center p-1 rounded-md bg-bg hover:bg-indigo-500/15 text-ink-faint hover:text-indigo-400 border border-border/70 transition-colors cursor-pointer"
            title={tx(`Редактирай калкулацията за ${stock.ticker}`, `Edit calculation for ${stock.ticker}`)}
          >
            <Edit3 className="w-3 h-3" />
          </button>
        )}
        {stock.calcLink && (
          <a
            href={stock.calcLink}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center justify-center p-1 rounded-md bg-bg hover:bg-emerald-500/15 text-ink-faint hover:text-emerald-400 border border-border/70 transition-colors"
            title={tx('Отвори външен линк за калкулация', 'Open external calculation link')}
          >
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>
    );
  })()}
  </td>

  {/* 5. STATISTICS */}
  <td className="py-3 px-4 text-ink whitespace-nowrap text-center">
    <div className="flex items-center justify-center gap-1.5">
      {stock.ticker && !stock.ticker.startsWith('^') && (
        <>
          {/* TradingView Financials Badge [$] */}
          <button
            onClick={() => setFinancialsModalStock(stock)}
            className="w-5 h-5 rounded-full bg-amber-500/10 hover:bg-amber-500 text-amber-400 hover:text-white border border-amber-500/30 font-black text-[11px] leading-none transition-all flex items-center justify-center shadow-2xs cursor-pointer"
            title="TradingView Financial Statements & Statistics ($)"
          >
            $
          </button>

          {/* TradingView Earnings Badge [E] */}
          <button
            onClick={() => setEarningsModalStock(stock)}
            className="w-5 h-5 rounded-full bg-blue-500/10 hover:bg-blue-500 text-blue-400 hover:text-white border border-blue-500/30 font-black text-[10px] leading-none transition-all flex items-center justify-center shadow-2xs cursor-pointer"
            title={`Earnings Date & Schedule: ${stock.earningsTimestamp ? new Date(stock.earningsTimestamp * 1000).toLocaleDateString(locale) : tx('Отвори TradingView отчети', 'Open TradingView earnings')}`}
          >
            E
          </button>

          {/* TradingView Dividend Badge [D] */}
          <button
            onClick={() => setDividendModalStock(stock)}
            className="w-5 h-5 rounded-full bg-emerald-500/10 hover:bg-emerald-500 text-emerald-400 hover:text-white border border-emerald-500/30 font-black text-[10px] leading-none transition-all flex items-center justify-center shadow-2xs cursor-pointer"
            title={`Dividends & Payment History: ${stock.dividend || 'TradingView'}`}
          >
            D
          </button>

          {/* Stock Valuation Checklist Badge [C] */}
          {(() => {
            const hasSaved = Boolean(stock.ticker && loadSavedChecklist(stock.ticker));
            return (
              <button
                onClick={() => {
                  if (!currentUser) {
                    onRequireAuth?.('Stock Valuation Checklist');
                    return;
                  }
                  setChecklistModalStock(stock);
                  setIsChecklistOpen(true);
                }}
                className={`w-5 h-5 rounded-full font-black text-[10px] leading-none transition-all flex items-center justify-center cursor-pointer ${
                  hasSaved
                    ? 'bg-purple-600 hover:bg-purple-500 text-white border border-purple-400 ring-1 ring-purple-400/50 shadow-xs'
                    : 'bg-purple-500/10 hover:bg-purple-500 text-purple-400 hover:text-white border border-purple-500/30 shadow-2xs'
                }`}
                title={
                  currentUser
                    ? (hasSaved
                        ? tx(`Checklist (C) - Отвори попълнен Checklist за ${stock.ticker}`, `Checklist (C) - Open completed Checklist for ${stock.ticker}`)
                        : tx(`Checklist (C) - Отвори Stock Valuation Checklist за ${stock.ticker}`, `Checklist (C) - Open Stock Valuation Checklist for ${stock.ticker}`))
                    : tx('Checklist (C) (Изисква регистрация)', 'Checklist (C) (Sign in required)')
                }
              >
                C
              </button>
            );
          })()}


          {/* Quick Price Alert Badge [🔔] */}
          <button
            onClick={() => {
              if (!currentUser) {
                onRequireAuth?.(tx('Ценови известия', 'Price Alerts'));
                return;
              }
              setAlertModalTicker(stock.ticker);
              setAlertModalCriteria('ABOVE');
              const defaultVal = stock.currentPrice || stock.priceOfCalc || 400;
              setAlertModalTargetPrice(defaultVal.toFixed(2));
              setIsQuickAlertOpen(true);
            }}
            className="w-5 h-5 rounded-full bg-indigo-500/10 hover:bg-indigo-500 text-indigo-400 hover:text-white border border-indigo-500/30 font-black text-[10px] leading-none transition-all flex items-center justify-center shadow-2xs cursor-pointer"
            title={currentUser ? tx('Заложи персонализирано известие за цена за тази акция', 'Set a custom price alert for this stock') : tx('Известие (Изисква регистрация)', 'Price Alert (Sign in required)')}
          >
            🔔
          </button>
        </>
      )}
    </div>
  </td>

 {/* 4. 365 CHART */}
 <td className="py-3 px-4 text-center">
 <button
 onClick={() => setActiveChartStock(stock)}
 className="inline-flex items-center justify-center p-1 rounded-md hover:bg-stone-100 border border-transparent hover:border-border transition-all cursor-pointer shrink-0 min-w-[64px]"
 title={tx('Кликнете за детайлна интерактивна графика', 'Click for interactive price chart')}
 >
 <StockSparkline changePct={stock.dailyChangePct} ticker={stock.ticker} />
 </button>
 </td>

 {/* 5. DATE */}
 <td className="py-3 px-4 text-ink-faint text-xs overflow-hidden text-ellipsis whitespace-nowrap">
 {isEditing ? (
 <input
 type="date"
 value={editDate}
 onChange={e => setEditDate(e.target.value)}
 className="w-full bg-bg rounded-2xl text-left font-sans tabular-nums text-xs text-ink border border-border px-1 py-0.5 rounded-md focus:outline-none cursor-pointer"
 />
 ) : (
 <span>{formatDateDDMMYYYY(stock.date)}</span>
 )}
 </td>

 {/* 6. PRICE OF CALC. */}
 <td className="py-3 px-4 text-right text-ink-faint">
 {isEditing ? (
 <input
 type="text"
 value={editPriceOfCalc}
 onChange={e => setEditPriceOfCalc(e.target.value)}
 className="w-full bg-bg rounded-2xl text-right font-sans tabular-nums text-xs text-ink border border-border p-0.5 rounded-md focus:outline-none"
 placeholder="-"
 />
 ) : (
 <span>{convPriceOfCalc != null ? `${rowSymbol}${convPriceOfCalc.toFixed(2)}` : '-'}</span>
 )}
 </td>

 {/* 7. DAILY CHANGE % */}
 <td className="py-3 px-4 text-right font-extrabold">
 <span
 className={`flex items-center justify-end gap-0.5 ${
 isPositiveChange ? 'text-[#10b981]' : 'text-[#f43f5e]'
 }`}
 >
 {isPositiveChange ? (
 <TrendingUp className="w-3 h-3 shrink-0" />
 ) : (
 <TrendingDown className="w-3 h-3 shrink-0" />
 )}
 <span>{stock.dailyChangePct ? `${isPositiveChange ? '+' : ''}${stock.dailyChangePct.toFixed(2)}%` : '0.00%'}</span>
 </span>
 </td>

 {/* 8. CURRENT PRICE */}
 <td className="py-3 px-4 text-right font-extrabold text-ink">
 {isEditing ? (
 <input
 type="text"
 value={editCurrentPrice}
 onChange={e => setEditCurrentPrice(e.target.value)}
 className="w-full bg-bg rounded-2xl text-right font-bold text-ink border border-border p-0.5 rounded-md font-sans tabular-nums text-xs focus:outline-none"
 />
 ) : (
 <span>{rowSymbol}{convCurrentPrice.toFixed(2)}</span>
 )}
 </td>

 {/* 9. FAIR PRICE */}
 <td className="py-3 px-4 text-right font-extrabold text-[#10b981] ">
 {isEditing ? (
 <input
 type="text"
 value={editFair}
 onChange={e => setEditFair(e.target.value)}
 className="w-full bg-bg rounded-2xl text-right font-bold text-ink border border-border p-0.5 rounded-md font-sans tabular-nums text-xs focus:outline-none"
 placeholder="-"
 />
 ) : (
 <span>{convFairPrice != null ? `${rowSymbol}${convFairPrice.toFixed(2)}` : 'N/A'}</span>
 )}
 </td>

 {/* 10. DIFFERENCE */}
 <td className={`py-3 px-4 text-right font-extrabold ${isUndervalued ? 'text-[#10b981]' : 'text-[#f43f5e]'}`}>
 {stock.difference != null && !isNaN(Number(stock.difference)) ? (
 <span>{stock.difference > 0 ? '▲ +' : '▼ '}{Number(stock.difference).toFixed(2)}%</span>
 ) : (
 <span className="text-ink0">#N/A</span>
 )}
 </td>

 {/* 11. BUY / SELL */}
 <td className="py-3 px-4 text-center">
 {stock.buySell === 'UNDERVALUED' ? (
  <span className="inline-block w-28 text-center bg-[#10b981]/10 text-[#10b981] border border-[#10b981]/20 py-0.5 text-xs font-extrabold uppercase tracking-wide rounded-full">
  UNDERVALUED
  </span>
 ) : stock.buySell === 'OVERVALUED' ? (
  <span className="inline-block w-28 text-center bg-[#f43f5e]/10 text-[#f43f5e] border border-[#f43f5e]/20 py-0.5 text-xs font-extrabold uppercase tracking-wide rounded-full">
  OVERVALUED
  </span>
 ) : (
 <span className="bg-[#D9D8D5] text-ink border border-border/30 px-2.5 py-0.5 text-xs font-bold uppercase rounded-full">
 {stock.buySell === 'ДРУГИ' ? tx('ДРУГИ', 'OTHER') : stock.buySell}
 </span>
 )}
 </td>

 {/* 12. MARKET CAP [LOCKED] */}
 <td className="py-3 px-4 text-right text-ink-muted font-sans tabular-nums ">
 {formatCurrencyMarketCap(stock.marketCap, nativeCurr, targetRowCurr, activeFxRates)}
 </td>

 {/* 13. P/E RATIO [LOCKED] */}
 <td className="py-3 px-4 text-right text-ink-muted font-sans tabular-nums ">
 {stock.peRatio ? stock.peRatio.toFixed(2) : '-'}
 </td>

 {/* 14. EPS [LOCKED] */}
 <td className="py-3 px-4 text-right text-ink font-bold ">
 {convEps != null ? `${rowSymbol}${convEps.toFixed(2)}` : '-'}
 </td>

 {/* 15. SECTOR */}
 <td className="py-3 px-4 text-center whitespace-nowrap">
 {isEditing ? (
 <input
 type="text"
 value={editProfileLink}
 onChange={e => setEditProfileLink(e.target.value)}
 className="w-full bg-bg rounded-2xl text-left font-sans text-xs text-ink border border-border px-1 py-0.5 rounded-md focus:outline-none"
 placeholder={tx('Сектор', 'Sector')}
 />
 ) : (
 <span className="inline-block px-1.5 py-0.5 text-xs font-sans font-medium text-ink bg-border rounded-sm whitespace-nowrap">
 {getSectorForStock(stock.ticker, stock.profileLink, stock.companyName)}
 </span>
 )}
 </td>


 {/* 17. SIGNAL */}
 <td className="py-3 px-4 text-center overflow-hidden text-ellipsis whitespace-nowrap">
 {isEditing ? (
 <input
 type="text"
 value={editSignal}
 onChange={e => setEditSignal(e.target.value)}
 className="w-full bg-bg rounded-2xl text-left font-sans tabular-nums text-xs text-ink border border-border px-1 py-0.5 rounded-md focus:outline-none"
 />
 ) : (
   (() => {
     const sig = stock.signal?.trim().toLowerCase();
     if (sig === 'buy') {
       return (
         <span className="inline-block w-24 text-center bg-[#10b981]/15 text-[#10b981] border border-[#10b981]/30 py-0.5 text-xs font-extrabold uppercase tracking-wide rounded-full shadow-2xs">
           BUY
         </span>
       );
     }
     if (sig === 'sell') {
       return (
         <span className="inline-block w-24 text-center bg-[#f43f5e]/15 text-[#f43f5e] border border-[#f43f5e]/30 py-0.5 text-xs font-extrabold uppercase tracking-wide rounded-full shadow-2xs">
           SELL
         </span>
       );
     }
     if (sig === 'hold' || sig === 'изчакай') {
       return (
         <span className="inline-block w-24 text-center bg-amber-500/15 text-amber-400 border border-amber-500/30 py-0.5 text-xs font-extrabold uppercase tracking-wide rounded-full shadow-2xs">
           HOLD
         </span>
       );
     }
     return (
       <span className="text-ink-muted text-xs font-semibold">
         {stock.signal || '-'}
       </span>
     );
   })()
 )}
 </td>

 {/* 18. 52 LOW */}
 <td className={`py-3 px-4 text-right transition-colors ${
 st52.is52Low 
   ? 'bg-emerald-500/15 text-emerald-400 font-extrabold border-l-2 border-emerald-500' 
   : 'text-gray-650'
 }`}>
 {isEditing ? (
 <input
 type="text"
 value={editLow52}
 onChange={e => setEditLow52(e.target.value)}
 className="w-full bg-bg rounded-2xl text-right font-sans tabular-nums text-xs text-ink border border-border p-0.5 rounded-md focus:outline-none"
 placeholder="-"
 />
 ) : (
 <div className="flex flex-col items-end leading-tight">
 <span>{convLow52 != null ? `${rowSymbol}${convLow52.toFixed(2)}` : '-'}</span>
 {st52.distToLowPct !== null && (
 <span className={`text-[10px] ${st52.is52Low ? 'text-emerald-400 font-bold' : 'text-ink-faint'}`}>
 {st52.distToLowPct <= 0 ? '0.0%' : `+${st52.distToLowPct.toFixed(1)}%`}
 </span>
 )}
 </div>
 )}
 </td>

 {/* 19. 52 HIGH */}
 <td className={`py-3 px-4 text-right transition-colors ${
 st52.is52High 
   ? 'bg-amber-500/15 text-amber-400 font-extrabold border-r-2 border-amber-500' 
   : 'text-gray-650'
 }`}>
 {isEditing ? (
 <input
 type="text"
 value={editHigh52}
 onChange={e => setEditHigh52(e.target.value)}
 className="w-full bg-bg rounded-2xl text-right font-sans tabular-nums text-xs text-ink border border-border p-0.5 rounded-md focus:outline-none"
 placeholder="-"
 />
 ) : (
 <div className="flex flex-col items-end leading-tight">
 <div className="flex items-center justify-end gap-1 group/cell">
 <span>{convHigh52 != null ? `${rowSymbol}${convHigh52.toFixed(2)}` : '-'}</span>
 <button
 onClick={() => startInlineEdit(stock)}
 className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-hover/cell:opacity-100 text-ink-faint hover:text-ink transition-opacity p-0.5 shrink-0"
 title={tx('Редактирай 52W High', 'Edit 52W High')}
 >
  <span />
 </button>
 </div>
 {st52.distToHighPct !== null && (
 <span className={`text-[10px] ${st52.is52High ? 'text-amber-400 font-bold' : 'text-ink-faint'}`}>
 {st52.distToHighPct <= 0 ? '0.0%' : `-${st52.distToHighPct.toFixed(1)}%`}
 </span>
 )}
 </div>
 )}
 </td>

 {/* 20. AI ANALYSIS LINK */}
 <td className="py-3 px-4 text-center">
 {isEditing ? (
 <input
 type="text"
 placeholder={tx('AI Линк...', 'AI Link...')}
 value={editAiAnalysis}
 onChange={e => setEditAiAnalysis(e.target.value)}
 className="w-full bg-bg rounded-2xl text-xs text-ink border border-border p-1 focus:outline-none focus:border-indigo-500 font-sans tabular-nums"
 />
 ) : stock.aiAnalysis ? (
 <a
 href={stock.aiAnalysis}
 target="_blank"
 rel="noopener noreferrer"
 className="inline-flex items-center justify-center p-1.5 rounded-full bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 transition-colors"
 title={tx('Отвори AI Анализа', 'Open AI Analysis')}
 >
 <Sparkles className="w-3.5 h-3.5" />
 </a>
 ) : (
 <button
 type="button"
 onClick={(e) => {
   e.stopPropagation();
   onSelectStockForAi(stock);
 }}
 className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-400 text-[10.5px] font-bold transition-colors cursor-pointer"
 title={tx(`Стартирай AI Анализ за ${stock.ticker}`, `Run AI Analysis for ${stock.ticker}`)}
 >
 <Sparkles className="w-3 h-3" />
 <span>AI</span>
 </button>
 )}
 </td>

 {/* 22. AI ANALIS */}
 <td className="py-3 px-4 text-center">
 {isEditing ? (
  <div className="flex items-center justify-center gap-1 shrink-0">
 <button
 onClick={() => handleSaveClick(stock.ticker)}
 className="p-1 rounded-md bg-emerald-700 text-ink hover:bg-[#10b981] duration-100 border border-emerald-800 cursor-pointer"
 title={tx('Запази', 'Save')}
 >
 <Check className="w-3 h-3" />
 </button>
 <button
 onClick={cancelInlineEdit}
 className="p-1 rounded-md bg-red-700 text-ink hover:bg-red-800 duration-100 border border-red-850 cursor-pointer"
 title={tx('Отказ', 'Cancel')}
 >
 <X className="w-3 h-3" />
 </button>
 </div>
 ) : (
 <div className="flex items-center justify-center gap-1.5 shrink-0">
 <button
 onClick={() => onSelectStockForAi(stock)}
 className="inline-flex items-center gap-1 text-xs font-bold py-0.5 px-2.5 border border-border bg-bg hover:bg-[#10b981] hover:text-ink hover:border-emerald-900 text-ink transition-all rounded-md"
 title={tx('Прочетете най-новите достоверни новини за компанията', 'Read latest company news')}
 >
 <Newspaper className="w-2.5 h-2.5 text-[#10b981] group-hover:text-ink" />
 <span>{tx('Новини', 'News')}</span>
 </button>
 <button
 onClick={() => onDeleteStock(stock.ticker)}
 className="p-1 rounded-md border border-transparent hover:border-[#f43f5e]/20 hover:bg-red-50 text-gray-550 hover:text-red-700 transition-all cursor-pointer"
 title={tx('Изтриване на този ред', 'Delete row')}
 >
 <Trash2 className="w-3.5 h-3.5" />
 </button>
 </div>
 )}
 </td>

 </tr>
 );
 })}

 {pageStocks.length === 0 && (
 <tr>
 <td colSpan={22} className="py-12 text-center text-gray-650 font-sans text-xs">
 {tx(`Няма намерени резултати за "${search}". Проверете вашето търсене.`, `No results found for "${search}". Try a different search.`)}
 </td>
 </tr>
 )}
 </tbody>
 </table>
 </div>

 {/* table status footer */}
 <div className="p-3 bg-bg border-t border-border flex flex-col sm:flex-row sm:items-center justify-between font-sans tabular-nums text-xs text-ink/90 gap-1.5">
 <span>
 {tx('Показване на всички', 'Showing all')} <span className="font-extrabold underline">{sortedStocks.length}</span> {tx('намерени акции', 'stocks')}
 </span>
 <span className="text-xs text-ink-faint italic">
 {tx('Използвайте скрол лентата за нагоре и надолу, за да прегледате пълната таблица', 'Scroll vertically and horizontally to explore all columns')}
 </span>
 </div>

 {/* Selected Stock Quick Bar & Switch to STOCKS Tab */}
 {activeSelectedStock && (
   <div className="p-3 bg-card/70 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 font-sans">
     <div className="flex flex-wrap items-center gap-2 min-w-0">
       <span className="text-xs font-bold text-ink-faint">{tx('Избран актив:', 'Selected:')}</span>
       <span className="font-extrabold text-xs text-ink">{activeSelectedStock.companyName || activeSelectedStock.ticker}</span>
       <span className="px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400 font-mono text-[11px] font-bold">
         {activeSelectedStock.ticker}
       </span>
       <span className="text-xs font-bold text-ink">
         {activeSelectedStock.currentPrice > 0 ? (() => {
           const selNat = getStockNativeCurrency(activeSelectedStock);
           const selTarget = displayCurrency === 'AUTO' ? selNat : displayCurrency;
           const selSym = getCurrencySymbol(selTarget);
           return `${selSym}${convertCurrency(activeSelectedStock.currentPrice, selNat, selTarget, activeFxRates).toFixed(2)}`;
         })() : '-'}
       </span>
       <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded ${
         activeSelectedStock.dailyChangePct >= 0 ? 'bg-emerald-500/15 text-emerald-500' : 'bg-rose-500/15 text-rose-500'
       }`}>
         {activeSelectedStock.dailyChangePct >= 0 ? '+' : ''}{activeSelectedStock.dailyChangePct.toFixed(2)}%
       </span>
     </div>

     <button
       type="button"
       onClick={() => {
         onNavigateToStocksTab?.(activeSelectedStock);
       }}
       className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition-all cursor-pointer shadow-md shadow-indigo-600/20 active:scale-95 shrink-0"
     >
       <BarChart2 className="w-3.5 h-3.5" />
       <span>{tx('Отвори в STOCKS (9 Раздела) ➔', 'Open in STOCKS (9 Tabs) ➔')}</span>
     </button>
   </div>
 )}

 {/* Modern Retro Modal for adding a new Stock */}
 {isAddModalOpen && (
 <div className="fixed inset-0 bg-bg/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
 <div className="bg-bg border-2 border-border rounded-md shadow-[6px_6px_0px_0px_rgba(20,20,20,1)] w-full max-w-md p-5 relative font-sans tabular-nums text-xs">
 
 {/* Header */}
 <div className="flex items-center justify-between border-b-2 border-border pb-2.5 mb-4">
 <h3 className="text-xs uppercase font-extrabold text-ink flex items-center gap-1.5">
 <Plus className="w-4 h-4 text-blue-800 animate-pulse" />
 <span>{tx('Добави нов актив', 'Add New Stock')}</span>
 </h3>
 <button 
 onClick={() => setIsAddModalOpen(false)} 
 className="text-ink-faint hover:text-ink p-0.5 cursor-pointer"
 type="button"
 >
 <X className="w-4 h-4" />
 </button>
 </div>

 <form onSubmit={handleAddNewStockSubmit} className="space-y-3.5">
 
 <div className="grid grid-cols-2 gap-3.5">
 {/* Ticker */}
 <div>
 <label className="block text-xs font-bold uppercase text-ink/90 mb-1">
 {tx('Тикер / Ticker *', 'Ticker *')}
 </label>
 <input
 type="text"
 required
 placeholder={tx('напр. MSFT или KRX:005930', 'e.g. MSFT or KRX:005930')}
 value={newTicker}
 onChange={e => {
   const val = e.target.value;
   if (val.includes('(') && val.includes(')')) {
     const parsed = parseSmartStockInput(val);
     setNewTicker(parsed.ticker);
     if (parsed.companyName) {
       setNewCompanyName(parsed.companyName);
     }
   } else {
     setNewTicker(val);
   }
 }}
 className="w-full bg-bg rounded-2xl border border-border font-bold uppercase p-2 focus:outline-none focus:border-blue-900"
 />
 </div>

 {/* Company Name */}
 <div>
 <label className="block text-xs font-bold uppercase text-ink/90 mb-1">
 {tx('Компания / Name', 'Company Name')}
 </label>
 <input
 type="text"
 placeholder={tx('напр. Samsung Electronics', 'e.g. Samsung Electronics')}
 value={newCompanyName}
 onChange={e => {
   const val = e.target.value;
   if (val.includes('(') && val.includes(')')) {
     const parsed = parseSmartStockInput(val);
     if (parsed.companyName) {
       setNewCompanyName(parsed.companyName);
       if (!newTicker.trim()) setNewTicker(parsed.ticker);
       return;
     }
   }
   setNewCompanyName(val);
 }}
 className="w-full bg-bg rounded-2xl border border-border p-2 focus:outline-none focus:border-blue-900"
 />
 </div>
 </div>

 {(isFetchingNewTickerQuote || newLiveQuote) && (
   <div className="px-3 py-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 text-[11px] flex items-center justify-between gap-2">
     {isFetchingNewTickerQuote ? (
       <span className="text-indigo-400 font-bold animate-pulse">{tx('Зареждане на пазарна котировка на живо...', 'Fetching live market quote...')}</span>
     ) : newLiveQuote ? (
       <>
         <span className="text-emerald-400 font-bold truncate">
           ✓ {newLiveQuote.companyName || newTicker.toUpperCase()}
         </span>
         <span className="font-mono font-extrabold text-ink shrink-0">
           {tx('Цена:', 'Price:')} {Number(newLiveQuote.currentPrice).toLocaleString('en-US', { maximumFractionDigits: 2 })}
         </span>
       </>
     ) : null}
   </div>
 )}

 {/* DATE Calendar widget */}
 <div>
 <label className="block text-xs font-bold uppercase text-ink/90 mb-1">
 {tx('Дата / Date', 'Date')}
 </label>
 <input
 type="date"
 value={newDate}
 onChange={e => setNewDate(e.target.value)}
 onClick={(e) => { try { (e.target as any).showPicker(); } catch (err) {} }}
 className="w-full bg-bg rounded-2xl border border-border p-2 focus:outline-none focus:border-blue-900 cursor-pointer"
 />
 </div>

 <div className="grid grid-cols-2 gap-3.5">
 {/* Price of Calc */}
 <div>
 <label className="block text-xs font-bold uppercase text-ink/90 mb-1">
 {tx('Цена на калкулация (Авто)', 'Calculation Price (Auto)')}
 </label>
 <input
 type="number"
 step="any"
 placeholder={tx('Автоматично от борсата', 'Auto from live market')}
 value={newPriceOfCalc}
 onChange={e => setNewPriceOfCalc(e.target.value)}
 className="w-full bg-bg rounded-2xl border border-border p-2 focus:outline-none focus:border-blue-900"
 />
 </div>

 {/* Fair Price */}
 <div>
 <label className="block text-xs font-bold uppercase text-ink/90 mb-1">
 {tx('Справедлива цена (Опц.)', 'Fair Value (Optional)')}
 </label>
 <input
 type="number"
 step="any"
 placeholder={tx('напр. 410.00 (по избор)', 'e.g. 410.00 (optional)')}
 value={newFairPrice}
 onChange={e => setNewFairPrice(e.target.value)}
 className="w-full bg-bg rounded-2xl border border-border p-2 focus:outline-none focus:border-blue-900"
 />
 </div>
 </div>

 {/* Calc Link */}
 <div className="mt-3.5">
 <label className="block text-xs font-bold uppercase text-ink/90 mb-1">
 {tx('Линк към калкулация (Опционално)', 'Valuation Link (Optional)')}
 </label>
 <input
 type="url"
 placeholder="https://docs.google.com/spreadsheets/d/..."
 value={newCalcLink}
 onChange={e => setNewCalcLink(e.target.value)}
 className="w-full bg-bg rounded-2xl border border-border p-2 focus:outline-none focus:border-blue-900"
 />
 </div>

 <div className="text-xs text-ink-faint italic pt-1 text-right leading-tight">
 {tx('* Разликата, Сигналът и Over/Under се изчисляват автоматично на база цена и качество.', '* Difference, Signal, and Over/Under are calculated automatically.')}
 </div>

 {/* Footer Buttons */}
 <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/15 pt-3.5 mt-4">
 <button
 type="button"
 onClick={() => setIsAddModalOpen(false)}
 className="px-3.5 py-2 font-bold uppercase bg-bg rounded-2xl hover:bg-white/10/50 border border-border rounded-md text-ink cursor-pointer"
 >
 {tx('Отказ', 'Cancel')}
 </button>
 <button
 type="submit"
 onClick={() => { openCalcAfterAddRef.current = false; }}
 className="px-4 py-2 font-extrabold uppercase bg-emerald-700 hover:bg-[#10b981] border border-[#10b981]/50 text-ink rounded-md shadow-sm cursor-pointer"
 >
 {tx('Запази & Добави', 'Save & Add')}
 </button>
 <button
 type="submit"
 onClick={() => { openCalcAfterAddRef.current = true; }}
 className="inline-flex items-center gap-1.5 px-4 py-2 font-extrabold uppercase bg-indigo-600 hover:bg-indigo-500 border border-indigo-400/50 text-white rounded-md shadow-sm cursor-pointer"
 title={tx('Добави компанията и веднага отвори калкулатора в отделен прозорец', 'Add company and open calculator in a separate window')}
 >
 <Calculator className="w-3.5 h-3.5" />
 <span>{tx('Добави + Calc', 'Add + Calc')}</span>
 </button>
 </div>

 </form>

 </div>
 </div>
 )}

 {/* Modern Interactive Detail Chart Modal */}
 {activeChartStock && (
 <StockDetailChartModal 
 stock={activeChartStock} 
 onClose={() => setActiveChartStock(null)} 
 />
 )}

 {/* Dividend Fundamental Data Modal */}
 {dividendModalStock && (
 <DividendModal 
 stock={dividendModalStock} 
 onClose={() => setDividendModalStock(null)} 
 onUpdateStockDividend={(ticker, newDiv, yieldVal) => {
 const target = stocks.find(s => s.ticker === ticker);
 if (target && onUpdateStock) {
 onUpdateStock(ticker, {
 ...target,
 dividend: newDiv,
 dividendYield: yieldVal !== undefined ? yieldVal : target.dividendYield
 });
 }
 }}
 />
 )}

 {/* Earnings Fundamental Data Modal */}
 {earningsModalStock && (
 <EarningsModal 
 stock={earningsModalStock} 
 onClose={() => setEarningsModalStock(null)} 
 />
 )}

 {/* Financials Statements Data Modal ($) */}
 {financialsModalStock && (
 <FinancialsModal 
 stock={financialsModalStock} 
 onClose={() => setFinancialsModalStock(null)} 
 />
 )}

 {/* Quick Price Alert Planner Modal */}
 {isQuickAlertOpen && (
 <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn font-sans">
 <div className="bg-bg border border-border rounded-2xl p-5 max-w-md w-full shadow-2xl relative">
 <div className="flex items-center justify-between border-b border-border pb-3 mb-4">
 <h3 className="text-xs uppercase font-extrabold text-ink tracking-tight flex items-center gap-2">
 <Bell className="w-4 h-4 text-indigo-400" />
 {tx('Планиране на персонализирани известия за цена', 'Custom Price Alert Planner')}
 </h3>
 <button
 onClick={() => setIsQuickAlertOpen(false)}
 className="text-ink-faint hover:text-ink transition-colors p-1 cursor-pointer"
 >
 <X className="w-4 h-4" />
 </button>
 </div>

 <p className="text-xs text-ink-faint mb-4">
 {tx('Конфигурирайте известия при пресичане на таргета.', 'Configure alerts when the target price is crossed.')}
 </p>

 <form
 onSubmit={(e) => {
 e.preventDefault();
 if (!alertModalTicker.trim() || !alertModalTargetPrice) return;
 if (onAddAlert) {
 onAddAlert(alertModalTicker.trim().toUpperCase(), alertModalCriteria, Number(alertModalTargetPrice));
 }
 setIsQuickAlertOpen(false);
 }}
 className="space-y-4"
 >
 <div>
 <label className="block text-[10px] text-ink-faint font-bold uppercase mb-1">
 {tx('ТИКЕР', 'TICKER')}
 </label>
 <input
 type="text"
 placeholder="AAPL..."
 value={alertModalTicker}
 onChange={e => setAlertModalTicker(e.target.value.toUpperCase())}
 className="w-full bg-card rounded-xl border border-border px-3 py-2 text-xs text-ink uppercase font-bold focus:outline-none focus:border-indigo-500 font-sans tabular-nums"
 required
 />
 </div>

 <div>
 <label className="block text-[10px] text-ink-faint font-bold uppercase mb-1">
 {tx('СИГНАЛ ПРИ', 'TRIGGER WHEN')}
 </label>
 <select
 value={alertModalCriteria}
 onChange={e => setAlertModalCriteria(e.target.value as any)}
 className="w-full bg-card rounded-xl border border-border px-3 py-2 text-xs font-extrabold text-ink focus:outline-none focus:border-indigo-500"
 >
 <option value="ABOVE">{tx('ЦЕНА НАД (▲)', 'PRICE ABOVE (▲)')}</option>
 <option value="BELOW">{tx('ЦЕНА ПОД (▼)', 'PRICE BELOW (▼)')}</option>
 </select>
 </div>

 <div>
 <label className="block text-[10px] text-ink-faint font-bold uppercase mb-1">
 {tx('ТАРГЕТ ЦЕНА ($)', 'TARGET PRICE ($)')}
 </label>
 <input
 type="number"
 step="0.01"
 placeholder="400.00"
 value={alertModalTargetPrice}
 onChange={e => setAlertModalTargetPrice(e.target.value)}
 className="w-full bg-card rounded-xl border border-border px-3 py-2 text-xs text-ink font-sans tabular-nums font-bold focus:outline-none focus:border-indigo-500"
 required
 />
 </div>

 <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
 <button
 type="button"
 onClick={() => setIsQuickAlertOpen(false)}
 className="px-3.5 py-1.5 rounded-xl border border-border text-xs font-bold uppercase text-ink-muted hover:bg-white/5 transition-all cursor-pointer"
 >
 {tx('Отказ', 'Cancel')}
 </button>
 <button
 type="submit"
 className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold text-xs uppercase shadow-md transition-all cursor-pointer flex items-center gap-1.5"
 >
 <Plus className="w-4 h-4" />
 {tx('Добави известие', 'Add Alert')}
 </button>
 </div>
 </form>
 </div>
 </div>
 )}

  <StockChecklistModal
    isOpen={isChecklistOpen}
    onClose={() => {
      setIsChecklistOpen(false);
      setChecklistModalStock(null);
    }}
    stock={checklistModalStock || undefined}
    stocks={stocks}
    onSaveToTable={onAddStock}
  />

  <DcfCalculatorModal
    isOpen={isDcfModalOpen}
    onClose={() => {
      setIsDcfModalOpen(false);
      setDcfModalStock(null);
    }}
    stocks={stocks}
    initialStock={dcfModalStock}
    currentUser={currentUser}
    onSwitchToPeModel={() => {
      setIsDcfModalOpen(false);
      setIsFairValueModalOpen(true);
    }}
    onUpdateFairPrice={(ticker, fairPrice) => {
      const original = stocks.find(s => s.ticker === ticker);
      if (!original) return;
      const cp = original.currentPrice;
      const difference = calculateDifference(cp, fairPrice);
      const buySell = calculateBuySellStatus(cp, fairPrice, buyThreshold, sellThreshold);
      onUpdateStock(ticker, {
        ...original,
        fairPrice,
        difference,
        buySell
      });
    }}
  />

  <FairValueCalculatorModal
    isOpen={isFairValueModalOpen}
    onClose={() => {
      setIsFairValueModalOpen(false);
      setFairValueModalStock(null);
    }}
    stocks={stocks}
    initialStock={fairValueModalStock}
    currentUser={currentUser}
    onSwitchToDcfModel={() => {
      setIsFairValueModalOpen(false);
      setIsDcfModalOpen(true);
    }}
    onUpdateFairPrice={(ticker, fairPrice) => {
      const original = stocks.find(s => s.ticker === ticker);
      if (!original) return;
      const cp = original.currentPrice;
      const difference = calculateDifference(cp, fairPrice);
      const buySell = calculateBuySellStatus(cp, fairPrice, buyThreshold, sellThreshold);
      onUpdateStock(ticker, {
        ...original,
        fairPrice,
        difference,
        buySell
      });
    }}
  />
 
 </div>
 );
}
