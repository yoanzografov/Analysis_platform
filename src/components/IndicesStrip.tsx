import { useEffect, useState, useRef } from 'react';
import { MarketIndex } from '../types';
import { Globe, ChevronDown, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import IndexDetailChartModal from './IndexDetailChartModal';
import { useLanguage } from '../contexts/LanguageContext';

interface Props {
  indices: MarketIndex[];
  isSimulating?: boolean;
  className?: string;
}

function IndexHoverChart({ changePct, name, dailyLabel }: { changePct?: number; name: string; dailyLabel: string }) {
  const safePct = typeof changePct === 'number' && !isNaN(changePct) ? changePct : 0;
  const isUp = safePct >= 0;
  let seed = name.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
  
  const steps = 24;
  const prices: number[] = new Array(steps + 1);
  let currentVal = 100;
  prices[0] = currentVal;
  
  for (let i = 1; i <= steps; i++) {
    seed = (seed * 9301 + 49297) % 233280;
    const rnd = (seed / 233280) - 0.5;
    const trend = (safePct / 100) / steps;
    currentVal = currentVal * (1 + rnd * 0.04 + trend);
    prices[i] = currentVal;
  }
  
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const range = maxPrice - minPrice || 1;
  
  const width = 160;
  const height = 50;
  const padding = 2;
  const scaleHeight = height - padding * 2;
  
  const points = prices.map((price, i) => {
    const x = (i / steps) * (width - padding * 2) + padding;
    const y = height - padding - ((price - minPrice) / range) * scaleHeight;
    return `${x},${y}`;
  }).join(' ');
  
  const strokeColor = isUp ? '#10b981' : '#f43f5e';
  const fillColor = isUp ? 'rgba(16, 185, 129, 0.1)' : 'rgba(244, 63, 94, 0.1)';

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-sans font-bold text-ink-muted">{dailyLabel}</span>
        <span className={`text-xs font-sans font-black tabular-nums ${isUp ? 'text-[#10b981]' : 'text-[#f43f5e]'}`}>
          {isUp ? '+' : ''}{safePct.toFixed(2)}%
        </span>
      </div>
      <svg width={width} height={height} className="overflow-visible">
        <polyline
          points={points}
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polygon
          points={`${padding},${height - padding} ${points} ${width - padding},${height - padding}`}
          fill={fillColor}
        />
      </svg>
    </div>
  );
}

export default function IndicesStrip({ indices, className }: Props) {
  const { tx, locale } = useLanguage();
  const [selectedCategory, setSelectedCategory] = useState<string>('US Markets');
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [flashStates, setFlashStates] = useState<Record<string, 'up' | 'down' | null>>({});
  const [activeChartIndex, setActiveChartIndex] = useState<MarketIndex | null>(null);

 useEffect(() => {
 // Detect index differences to apply visual highlight flash effect
 const newFlashes: Record<string, 'up' | 'down' | null> = {};
 indices.forEach(idx => {
 const prev = localStorage.getItem(`prev_idx_${idx.name}`);
 const valStr = idx.value.toString();
 if (prev && prev !== valStr) {
 newFlashes[idx.name] = parseFloat(prev) < idx.value ? 'up' : 'down';
 }
 localStorage.setItem(`prev_idx_${idx.name}`, valStr);
 });

 if (Object.keys(newFlashes).length > 0) {
 setFlashStates(prev => ({ ...prev, ...newFlashes }));
 const timer = setTimeout(() => {
 setFlashStates({});
 }, 1000);
 return () => clearTimeout(timer);
 }
 }, [indices]);

 // Click outside to close dropdown
 useEffect(() => {
 const handleOutsideClick = (e: MouseEvent) => {
 if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
 setIsOpen(false);
 }
 };
 window.addEventListener('mousedown', handleOutsideClick);
 return () => window.removeEventListener('mousedown', handleOutsideClick);
 }, []);

  const CATEGORIES = [
    'US Markets',
    'European Markets',
    'Asian Markets',
    'Commodities',
    'Currencies',
    'Crypto',
    'Bonds'
  ];

  const getCategoryLabel = (cat: string) =>
    cat === 'Bonds' ? tx('Bonds (Облигации)', 'Bonds') : cat;

  const FALLBACK_CRYPTO: MarketIndex[] = [
    { name: 'Bitcoin (BTC)', value: 82376.15, changePct: 0.79, ticker: 'BTC-USD', changeVal: 649.18, category: 'Crypto' },
    { name: 'Ethereum (ETH)', value: 2448.84, changePct: 0.86, ticker: 'ETH-USD', changeVal: 20.99, category: 'Crypto' },
    { name: 'Solana (SOL)', value: 105.95, changePct: 1.80, ticker: 'SOL-USD', changeVal: 1.87, category: 'Crypto' },
    { name: 'Binance Coin (BNB)', value: 733.36, changePct: 0.59, ticker: 'BNB-USD', changeVal: 4.28, category: 'Crypto' },
    { name: 'Ripple (XRP)', value: 1.45, changePct: 1.12, ticker: 'XRP-USD', changeVal: 0.02, category: 'Crypto' },
    { name: 'Cardano (ADA)', value: 0.72, changePct: 0.45, ticker: 'ADA-USD', changeVal: 0.00, category: 'Crypto' },
    { name: 'Dogecoin (DOGE)', value: 0.22, changePct: 2.30, ticker: 'DOGE-USD', changeVal: 0.01, category: 'Crypto' },
  ];

  const FALLBACK_CURRENCIES: MarketIndex[] = [
    { name: 'EUR/USD', value: 1.1212, changePct: 0.49, ticker: 'EURUSD=X', changeVal: 0.01, category: 'Currencies' },
    { name: 'GBP/USD', value: 1.3270, changePct: 0.61, ticker: 'GBPUSD=X', changeVal: 0.01, category: 'Currencies' },
    { name: 'USD/JPY', value: 158.14, changePct: -0.09, ticker: 'JPY=X', changeVal: -0.15, category: 'Currencies' },
    { name: 'USD/CAD', value: 1.4189, changePct: -0.31, ticker: 'USDCAD=X', changeVal: -0.00, category: 'Currencies' },
    { name: 'USD/AUD', value: 1.4448, changePct: 0.77, ticker: 'USDAUD=X', changeVal: 0.01, category: 'Currencies' },
    { name: 'USD/CHF', value: 0.9025, changePct: -0.20, ticker: 'USDCHF=X', changeVal: -0.00, category: 'Currencies' },
    { name: 'USD/MXN', value: 18.41, changePct: -0.33, ticker: 'USDMXN=X', changeVal: -0.06, category: 'Currencies' },
  ];

  const FALLBACK_BONDS: MarketIndex[] = [
    { name: 'US 10Y Yield', value: 5.09, changePct: -1.99, ticker: '^TNX', changeVal: -0.10, category: tx('Bonds (Облигации)', 'Bonds') },
    { name: 'US 30Y Yield', value: 5.43, changePct: -1.79, ticker: '^TYX', changeVal: -0.10, category: tx('Bonds (Облигации)', 'Bonds') },
    { name: 'US 5Y Yield', value: 4.90, changePct: -1.50, ticker: '^FVX', changeVal: -0.07, category: tx('Bonds (Облигации)', 'Bonds') },
    { name: 'US 13W T-Bill', value: 4.09, changePct: 0.07, ticker: '^IRX', changeVal: 0.00, category: tx('Bonds (Облигации)', 'Bonds') },
  ];

  // Filter indices based on active category with guaranteed item lists
  let filteredIndices: MarketIndex[] = [];

  if (selectedCategory.startsWith('Crypto') || selectedCategory === 'Crypto') {
    filteredIndices = FALLBACK_CRYPTO.map(fallback => {
      const live = indices.find(i => i.ticker?.toUpperCase() === fallback.ticker?.toUpperCase());
      return live ? { ...fallback, value: live.value, changePct: live.changePct, changeVal: live.changeVal } : fallback;
    });
  } else if (selectedCategory.startsWith('Currencies') || selectedCategory === 'Currencies') {
    filteredIndices = FALLBACK_CURRENCIES.map(fallback => {
      const live = indices.find(i => i.ticker?.toUpperCase() === fallback.ticker?.toUpperCase());
      return live ? { ...fallback, value: live.value, changePct: live.changePct, changeVal: live.changeVal } : fallback;
    });
  } else if (selectedCategory.startsWith('Bonds') || selectedCategory === 'Bonds') {
    filteredIndices = FALLBACK_BONDS.map(fallback => {
      const live = indices.find(i => i.ticker?.toUpperCase() === fallback.ticker?.toUpperCase());
      return live ? { ...fallback, value: live.value, changePct: live.changePct, changeVal: live.changeVal } : fallback;
    });
  } else {
    filteredIndices = indices.filter(idx => idx.category === selectedCategory);
  }

  // Pad to max 7 market index items + 1 Heat Map box on the right (Total = 8)
  const displayItems = [...filteredIndices].slice(0, 7);
  const emptyCount = 7 - displayItems.length;
  const placeholders = Array.from({ length: Math.max(0, emptyCount) });

  const formatPrice = (val: number, name: string) => {
    if (selectedCategory.startsWith('Bonds')) return `${val.toFixed(2)}%`;
    if (name.includes('/') || selectedCategory.startsWith('Currencies')) {
      if (val < 5) return val.toLocaleString(locale, { minimumFractionDigits: 4, maximumFractionDigits: 4 });
      return val.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    return val.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

 return (
    <div className={`w-full relative z-30 ${className || 'mb-2 mt-4'}`}>
      <div className="w-full bg-bg rounded-2xl border border-border shadow-sm flex items-center h-16 divide-x divide-border">
          
        {/* Category selector */}
        <div ref={dropdownRef} className="w-[160px] md:w-[230px] shrink-0 h-full px-2 md:px-4 flex flex-col justify-center relative z-20 rounded-l-2xl">
          <span className="text-xs md:text-xs text-ink/60 font-serif italic uppercase tracking-wider block mb-0.5 truncate">
              Index Markets
            </span>
            <button
              onClick={() => setIsOpen(!isOpen)}
              className="flex items-center justify-between w-full text-left font-sans tabular-nums font-bold text-xs uppercase tracking-tight hover:text-indigo-500 transition-colors focus:outline-none group cursor-pointer"
            >
              <div className="flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-ink-muted group-hover:text-indigo-500" />
                <span className="text-xs font-sans font-extrabold text-ink leading-tight tracking-tight group-hover:text-indigo-500">
                  {getCategoryLabel(selectedCategory)}
                </span>
              </div>
              <ChevronDown className={`w-3.5 h-3.5 text-ink-muted transition-transform duration-200 shrink-0 ${isOpen ? 'rotate-180 text-indigo-500' : ''}`} />
            </button>

            {/* Floating Dropdown */}
            {isOpen && (
              <div className="absolute left-0 top-[100%] mt-2 w-full bg-card rounded-xl border border-border shadow-xl py-1.5 flex flex-col z-50">
                {CATEGORIES.map(cat => (
                  <button
                    key={cat}
                    onClick={() => {
                      setSelectedCategory(cat);
                      setIsOpen(false);
                    }}
                    className={`w-full text-left px-4 py-2 text-xs font-sans font-bold transition-all mx-1 w-[calc(100%-8px)] rounded-md ${
                      selectedCategory === cat
                        ? 'bg-indigo-500/10 text-indigo-500'
                        : 'text-ink-muted hover:bg-card-hover hover:text-ink'
                    }`}
                  >
                    {getCategoryLabel(cat)}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Real-time Indices/Indicators Grid (8 columns) */}
          <div className="flex-1 h-full overflow-x-auto overflow-y-hidden custom-mini-scroll flex bg-bg rounded-r-2xl">
            <div className="min-w-[980px] flex-1 grid grid-cols-8 divide-x divide-border h-full">
            
            {/* Real items */}
            {displayItems.map((item, idx) => {
              const flash = flashStates[item.name];
              const safePct = typeof item.changePct === 'number' && !isNaN(item.changePct) ? item.changePct : 0;
              const safeVal = typeof item.changeVal === 'number' && !isNaN(item.changeVal) ? item.changeVal : 0;
              const isPositive = safePct >= 0;

              return (
                <div
                  key={`${item.name}-${item.ticker || idx}`}
                  onClick={() => setActiveChartIndex(item)}
                  className={`group relative h-full flex flex-col justify-center px-2.5 transition-all duration-300 cursor-pointer ${
                    flash === 'up'
                      ? 'bg-emerald-500/10'
                      : flash === 'down'
                      ? 'bg-red-500/10'
                      : 'hover:bg-card-hover'
                  }`}
                >
                  <span className="text-xs font-sans font-bold text-indigo-500 tracking-tight truncate uppercase mb-0.5" title={item.name}>
                    {item.name}
                  </span>
                  <span className="text-xs font-sans font-black text-ink leading-tight tracking-tight">
                    {formatPrice(item.value, item.name)}
                  </span>
                  <div
                    className={`flex items-center gap-1 text-[11px] font-sans tabular-nums font-black leading-none mt-1 whitespace-nowrap ${
                      isPositive ? 'text-[#10b981]' : 'text-red-500'
                    }`}
                  >
                    <span>
                      {isPositive ? '+' : ''}{safeVal.toFixed(2)} ({isPositive ? '+' : ''}{safePct.toFixed(2)}%)
                    </span>
                  </div>

                  {/* Hover Chart Popover */}
                  <div className="absolute top-[calc(100%+8px)] left-1/2 -translate-x-1/2 hidden group-hover:block p-4 bg-bg border-2 border-border rounded-xl shadow-[0_10px_40px_-10px_rgba(0,0,0,0.3)] z-[200] pointer-events-none origin-top animate-in fade-in zoom-in-95 duration-150">
                    <div className="absolute -top-2 left-1/2 -translate-x-1/2 w-4 h-4 bg-bg border-t-2 border-l-2 border-border rotate-45" />
                    <div className="relative z-10 bg-bg">
                      <IndexHoverChart changePct={safePct} name={item.name} dailyLabel={tx('Дневно движение', 'Daily Move')} />
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Empty placeholder containers */}
            {placeholders.map((_, i) => (
              <div key={`placeholder-${i}`} className="h-full bg-transparent hover:bg-card-hover transition-colors" />
            ))}

            {/* 8th Box (Far Right): TradingView Heat Map */}
            <a
              href="https://www.tradingview.com/heatmap/stock/#%7B%22dataSource%22%3A%22SPX500%22%2C%22blockColor%22%3A%22change%22%2C%22blockSize%22%3A%22market_cap_basic%22%2C%22grouping%22%3A%22sector%22%7D"
              target="_blank"
              rel="noopener noreferrer"
              className="group relative h-full flex flex-col justify-center px-2.5 bg-indigo-500/10 hover:bg-indigo-500/20 transition-all duration-200 cursor-pointer"
              title={tx('Отвори TradingView Stock Heat Map (Секторна карта)', 'Open TradingView Stock Heat Map (Sector Map)')}
            >
              <div className="flex items-center gap-2 mb-0.5 truncate">
                {/* Colorful Heatmap Grid Icon */}
                <div className="w-4 h-4 rounded bg-bg border border-border flex items-center justify-center shrink-0 p-0.5 shadow-2xs group-hover:scale-105 transition-transform">
                  <div className="grid grid-cols-2 gap-0.5 w-full h-full">
                    <div className="bg-emerald-500 rounded-[1px]" />
                    <div className="bg-rose-500 rounded-[1px]" />
                    <div className="bg-emerald-400 rounded-[1px]" />
                    <div className="bg-amber-500 rounded-[1px]" />
                  </div>
                </div>

                <span className="text-xs font-sans font-extrabold text-indigo-400 group-hover:text-indigo-300 tracking-tight truncate uppercase">
                  Heat Map ↗
                </span>
              </div>
              <span className="text-xs font-sans font-black text-ink leading-tight tracking-tight truncate">
                Heat Map
              </span>
              <span className="text-[10px] font-mono text-ink-faint leading-none mt-0.5">
                tradingview.com
              </span>
            </a>

          </div>
        </div>
      </div>
      
      {activeChartIndex && (
        <IndexDetailChartModal
          index={activeChartIndex}
          onClose={() => setActiveChartIndex(null)}
        />
      )}
    </div>
  );
}
