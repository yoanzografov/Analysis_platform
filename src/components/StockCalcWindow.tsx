import React, { useEffect, useMemo, useState } from 'react';
import { Stock } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import LanguageToggle from './LanguageToggle';
import ThemeToggle from './ThemeToggle';
import FairValueCalculatorModal from './FairValueCalculatorModal';
import DcfCalculatorModal from './DcfCalculatorModal';
import {
  SavedStockCalculation,
  loadSavedStockCalc,
  loadStockCalcCloud,
  saveStockCalcLocal,
  saveStockCalcCloud,
  broadcastStockCalcSaved,
  normalizeCalcTicker,
} from '../utils/stockCalcStorage';
import { calculateBuySellStatus, calculateDifference } from '../utils/stockCalculations';
import {
  Calculator,
  Check,
  Cloud,
  FileText,
  Layers,
  Save,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';

export interface StockCalcWindowProps {
  ticker: string;
  stocks: Stock[];
  onUpdateStock: (oldTicker: string, updated: Stock) => void;
  currentUser: any;
  isDark: boolean;
  buyThreshold: number;
  sellThreshold: number;
}

type CalcTabId = 'pe' | 'dcf';

export default function StockCalcWindow({
  ticker,
  stocks,
  onUpdateStock,
  currentUser,
  isDark,
  buyThreshold,
  sellThreshold,
}: StockCalcWindowProps) {
  const { tx, locale } = useLanguage();
  const cleanTicker = normalizeCalcTicker(ticker);

  const matchedStock = useMemo(() => {
    if (!cleanTicker) return null;
    return stocks.find(s => normalizeCalcTicker(s.ticker) === cleanTicker) || null;
  }, [stocks, cleanTicker]);

  const [fetchedStock, setFetchedStock] = useState<Stock | null>(null);
  const [savedCalc, setSavedCalc] = useState<SavedStockCalculation | null>(() =>
    loadSavedStockCalc(cleanTicker)
  );
  const [activeTab, setActiveTab] = useState<CalcTabId>(() => {
    const existing = loadSavedStockCalc(cleanTicker);
    return existing?.activeModelId === 'dcf' ? 'dcf' : 'pe';
  });
  const [notes, setNotes] = useState<string>(() => loadSavedStockCalc(cleanTicker)?.notes || '');
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [isSavingCloud, setIsSavingCloud] = useState(false);

  const activeStock: Stock | null = matchedStock || fetchedStock;

  // Hydrate cloud calculation if signed in
  useEffect(() => {
    if (!cleanTicker) return;
    const local = loadSavedStockCalc(cleanTicker);
    setSavedCalc(local);
    setNotes(local?.notes || '');
    if (local?.activeModelId === 'dcf' || local?.activeModelId === 'pe') {
      setActiveTab(local.activeModelId);
    }

    let cancelled = false;
    if (currentUser?.uid) {
      loadStockCalcCloud(currentUser.uid, currentUser.email, cleanTicker).then(remote => {
        if (cancelled || !remote) return;
        const localTs = local?.updatedAt ? Date.parse(local.updatedAt) : 0;
        const remoteTs = remote.updatedAt ? Date.parse(remote.updatedAt) : 0;
        if (remoteTs > localTs) {
          saveStockCalcLocal(remote);
          setSavedCalc(remote);
          setNotes(remote.notes || '');
          if (remote.activeModelId === 'dcf' || remote.activeModelId === 'pe') {
            setActiveTab(remote.activeModelId);
          }
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [cleanTicker, currentUser?.uid, currentUser?.email]);

  // Fetch live quote/details if stock is not already hydrated in local stocks list
  useEffect(() => {
    if (!cleanTicker || matchedStock) return;
    let cancelled = false;
    fetch(`/api/stock-analysis-details?ticker=${encodeURIComponent(cleanTicker)}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (cancelled || !d?.overview) return;
        const cp = Number(d.overview.currentPrice || 0);
        const fp = savedCalc?.fairPrice ?? null;
        setFetchedStock({
          watch: '',
          ticker: cleanTicker,
          companyName: d.companyName || cleanTicker,
          date: '',
          priceOfCalc: savedCalc?.priceOfCalc ?? cp,
          dailyChangePct: Number(d.overview.dailyChangePct || 0),
          currentPrice: cp,
          fairPrice: fp,
          difference: calculateDifference(cp, fp),
          buySell: calculateBuySellStatus(cp, fp, buyThreshold, sellThreshold),
          marketCap: d.overview.marketCap ?? null,
          peRatio: d.overview.peRatio ?? null,
          eps: d.financials?.incomeStatement?.rows?.find((r: any) => r.key === 'eps_diluted')?.values?.['TTM'] ?? null,
          profileLink: d.overview.sector || '',
          dividend: d.overview.dividendAmount ? String(d.overview.dividendAmount) : '-',
          signal: '',
          low52: d.overview.week52Low ?? null,
          high52: d.overview.week52High ?? null,
          calcLink: '',
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [cleanTicker, matchedStock, savedCalc?.fairPrice, savedCalc?.priceOfCalc, buyThreshold, sellThreshold]);

  // Document title reflects the stock being valued
  useEffect(() => {
    const name = activeStock?.companyName || cleanTicker;
    document.title = `Calc: ${cleanTicker}${name && name !== cleanTicker ? ` (${name})` : ''} — RayVes Capital`;
  }, [cleanTicker, activeStock?.companyName]);

  const persistCalculation = async (
    nextFairPrice: number | null,
    modelId: string,
    extraModelState?: Record<string, any>
  ) => {
    const cp = activeStock?.currentPrice || 0;
    const nowIso = new Date().toISOString();
    const record: SavedStockCalculation = {
      ticker: cleanTicker,
      companyName: activeStock?.companyName || cleanTicker,
      activeModelId: modelId,
      fairPrice: nextFairPrice,
      priceOfCalc: cp > 0 ? cp : savedCalc?.priceOfCalc ?? null,
      notes,
      modelStates: {
        ...(savedCalc?.modelStates || {}),
        ...(extraModelState ? { [modelId]: extraModelState } : {}),
      },
      updatedAt: nowIso,
    };

    saveStockCalcLocal(record);
    setSavedCalc(record);
    broadcastStockCalcSaved(record);

    if (matchedStock && nextFairPrice != null) {
      const diff = calculateDifference(matchedStock.currentPrice, nextFairPrice);
      const status = calculateBuySellStatus(matchedStock.currentPrice, nextFairPrice, buyThreshold, sellThreshold);
      const dd = String(new Date().getDate()).padStart(2, '0');
      const mm = String(new Date().getMonth() + 1).padStart(2, '0');
      const yyyy = new Date().getFullYear();
      onUpdateStock(matchedStock.ticker, {
        ...matchedStock,
        fairPrice: nextFairPrice,
        priceOfCalc: matchedStock.currentPrice > 0 ? matchedStock.currentPrice : matchedStock.priceOfCalc,
        date: `${dd}.${mm}.${yyyy}`,
        difference: diff,
        buySell: status,
      });
    }

    setIsSavingCloud(true);
    await saveStockCalcCloud(currentUser?.uid, currentUser?.email, record);
    setIsSavingCloud(false);

    const fpLabel = nextFairPrice != null ? `$${nextFairPrice.toFixed(2)}` : '';
    setSaveToast(
      tx(
        `Запазено за ${cleanTicker}${fpLabel ? ` (${fpLabel})` : ''} и обновено в Interactive Table!`,
        `Saved for ${cleanTicker}${fpLabel ? ` (${fpLabel})` : ''} and synced to Interactive Table!`
      )
    );
    window.setTimeout(() => setSaveToast(null), 3500);
  };

  const handleSaveNotesOnly = () => {
    void persistCalculation(
      savedCalc?.fairPrice ?? activeStock?.fairPrice ?? null,
      activeTab
    );
  };

  const displayedFairPrice = savedCalc?.fairPrice ?? activeStock?.fairPrice ?? null;
  const currentPrice = activeStock?.currentPrice ?? 0;
  const upsidePct =
    displayedFairPrice != null && currentPrice > 0
      ? ((displayedFairPrice - currentPrice) / currentPrice) * 100
      : null;

  return (
    <div className={`min-h-screen bg-bg text-ink flex flex-col antialiased ${isDark ? 'dark' : ''}`}>
      {/* Sticky Top Header for Separate Calculator Window */}
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur-md">
        <div className="max-w-[1360px] mx-auto px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-3">
          {/* Left: Company Identity & Live Price */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 shrink-0">
              <Calculator className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm sm:text-base font-black tracking-tight text-ink">
                  {cleanTicker}
                </span>
                {activeStock?.companyName && activeStock.companyName !== cleanTicker && (
                  <span className="text-xs font-semibold text-ink-muted truncate max-w-[220px] sm:max-w-[320px]">
                    {activeStock.companyName}
                  </span>
                )}
                {currentPrice > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-bg border border-border/80 text-xs font-mono font-bold text-ink">
                    ${currentPrice.toFixed(2)}
                  </span>
                )}
                {displayedFairPrice != null && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-xs font-mono font-bold text-emerald-400">
                    <span>Fair: ${displayedFairPrice.toFixed(2)}</span>
                    {upsidePct != null && (
                      <span className={upsidePct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        ({upsidePct >= 0 ? '+' : ''}
                        {upsidePct.toFixed(1)}%)
                      </span>
                    )}
                  </span>
                )}
              </div>
              <div className="text-[10.5px] text-ink-faint flex items-center gap-2 mt-0.5">
                <span>
                  {tx(
                    'Отделен прозорец за калкулация — промените се запазват директно в Interactive Table',
                    'Separate calculation window — saves sync directly to Interactive Table'
                  )}
                </span>
                {savedCalc?.updatedAt && (
                  <span className="hidden md:inline text-emerald-400/90 font-medium">
                    · {tx('Последно:', 'Last saved:')}{' '}
                    {new Date(savedCalc.updatedAt).toLocaleDateString(locale, {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <LanguageToggle compact />
            <ThemeToggle />
            <button
              type="button"
              onClick={() => window.close()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-bg hover:bg-rose-500/15 border border-border hover:border-rose-500/40 text-xs font-bold text-ink-muted hover:text-rose-400 transition-colors cursor-pointer"
              title={tx('Затвори прозореца', 'Close window')}
            >
              <X className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{tx('Затвори', 'Close')}</span>
            </button>
          </div>
        </div>

        {/* Calculator Model Tabs Bar (ready for custom calculators!) */}
        <div className="max-w-[1360px] mx-auto px-3 sm:px-5 pb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('pe')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'pe'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-bg text-ink-muted hover:text-ink border border-border/70'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Fair Value (P/E Multiple)</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('dcf')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'dcf'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-bg text-ink-muted hover:text-ink border border-border/70'
              }`}
            >
              <Calculator className="w-3.5 h-3.5" />
              <span>DCF Calculator (FCF)</span>
            </button>
          </div>

          {saveToast && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 text-xs font-bold animate-in fade-in duration-150">
              <Check className="w-3.5 h-3.5" />
              <span>{saveToast}</span>
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1360px] w-full mx-auto px-3 sm:px-5 py-4 space-y-4">
        {/* Per-Company Notes & Quick Save Bar */}
        <div className="rounded-xl border border-border/80 bg-card/80 p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-ink-muted shrink-0">
            <FileText className="w-3.5 h-3.5 text-indigo-400" />
            <span>{tx(`Бележка за ${cleanTicker}:`, `Notes for ${cleanTicker}:`)}</span>
          </div>
          <input
            type="text"
            value={notes}
            onChange={e => setNotes(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') handleSaveNotesOnly();
            }}
            placeholder={tx(
              'Запиши ключови допускания, таргет мултипъл, рискове...',
              'Record key assumptions, target multiple, risks...'
            )}
            className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-bg border border-border text-xs text-ink placeholder:text-ink-faint focus:outline-none focus:border-indigo-500"
          />
          <button
            type="button"
            onClick={handleSaveNotesOnly}
            disabled={isSavingCloud}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/35 text-emerald-400 text-xs font-bold transition-colors cursor-pointer shrink-0"
          >
            {currentUser?.uid ? <Cloud className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
            <span>{tx('Запази бележка', 'Save Note')}</span>
          </button>
        </div>

        {/* Active Calculator */}
        {activeTab === 'pe' ? (
          <FairValueCalculatorModal
            isOpen={true}
            standalone={true}
            onClose={() => window.close()}
            stocks={activeStock ? [activeStock, ...stocks.filter(s => s.ticker !== activeStock.ticker)] : stocks}
            initialStock={activeStock}
            currentUser={currentUser}
            onSwitchToDcfModel={() => setActiveTab('dcf')}
            onUpdateFairPrice={(_t, fp) => {
              void persistCalculation(fp, 'pe');
            }}
          />
        ) : (
          <DcfCalculatorModal
            isOpen={true}
            standalone={true}
            onClose={() => window.close()}
            stocks={activeStock ? [activeStock, ...stocks.filter(s => s.ticker !== activeStock.ticker)] : stocks}
            initialStock={activeStock}
            currentUser={currentUser}
            onSwitchToPeModel={() => setActiveTab('pe')}
            onUpdateFairPrice={(_t, fp) => {
              void persistCalculation(fp, 'dcf');
            }}
          />
        )}

        {/* Quick Status Footer */}
        {upsidePct != null && (
          <div className="flex items-center justify-between text-[11px] text-ink-faint px-1">
            <span className="inline-flex items-center gap-1.5">
              {upsidePct >= 0 ? (
                <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <TrendingDown className="w-3.5 h-3.5 text-rose-400" />
              )}
              <span>
                {tx(
                  `Всяко запазване автоматично актуализира Fair Price, Difference и статуса на ${cleanTicker} в Interactive Table.`,
                  `Every save automatically updates Fair Price, Difference, and status for ${cleanTicker} in Interactive Table.`
                )}
              </span>
            </span>
          </div>
        )}
      </main>
    </div>
  );
}
