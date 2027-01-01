import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Stock } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import LanguageToggle from './LanguageToggle';
import ThemeToggle from './ThemeToggle';
import FairValueCalculatorModal from './FairValueCalculatorModal';
import DcfCalculatorModal from './DcfCalculatorModal';
const FairValueSuiteApp = lazy(() =>
  import('./fair-value-suite/FairValueSuiteApp').then((m) => ({ default: m.FairValueSuiteApp }))
);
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
  Edit3,
  FileText,
  Layers,
  Save,
  Scale,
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

type CalcTabId = 'suite' | 'pe' | 'dcf';

function detectInitialEditMode(saved: SavedStockCalculation | null): boolean {
  if (typeof window !== 'undefined') {
    const raw = window.location.hash || '';
    const qIdx = raw.indexOf('?');
    if (qIdx !== -1) {
      const params = new URLSearchParams(raw.slice(qIdx + 1));
      if (params.get('mode') === 'edit') return true;
    }
  }
  return !saved;
}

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
    if (existing?.activeModelId === 'dcf') return 'dcf';
    if (existing?.activeModelId === 'pe') return 'pe';
    return 'suite';
  });
  const suiteSummaryRef = useRef<{
    ticker: string;
    fairValue: number | null;
    currentPrice: number | null;
    suiteState?: Record<string, any>;
  }>({
    ticker: cleanTicker,
    fairValue: null,
    currentPrice: null,
  });
  const handleSuiteFairValueChange = useCallback(
    (summary: {
      ticker: string;
      fairValue: number | null;
      currentPrice: number | null;
      suiteState?: Record<string, any>;
    }) => {
      suiteSummaryRef.current = summary;
    },
    []
  );
  const [isEditing, setIsEditing] = useState<boolean>(() =>
    detectInitialEditMode(loadSavedStockCalc(cleanTicker))
  );
  const [draftFairPrice, setDraftFairPrice] = useState<string>(() => {
    const existing = loadSavedStockCalc(cleanTicker);
    return existing?.fairPrice != null ? String(existing.fairPrice) : '';
  });
  const [draftPriceOfCalc, setDraftPriceOfCalc] = useState<string>(() => {
    const existing = loadSavedStockCalc(cleanTicker);
    return existing?.priceOfCalc != null ? String(existing.priceOfCalc) : '';
  });
  const [notes, setNotes] = useState<string>(() => loadSavedStockCalc(cleanTicker)?.notes || '');
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [isSavingCloud, setIsSavingCloud] = useState(false);

  const activeStock: Stock | null = matchedStock || fetchedStock;

  // Hydrate saved local + cloud calculation when ticker or user changes
  useEffect(() => {
    if (!cleanTicker) return;
    const local = loadSavedStockCalc(cleanTicker);
    setSavedCalc(local);
    setNotes(local?.notes || '');
    setDraftFairPrice(
      local?.fairPrice != null
        ? String(local.fairPrice)
        : matchedStock?.fairPrice != null
          ? String(matchedStock.fairPrice)
          : ''
    );
    setDraftPriceOfCalc(
      local?.priceOfCalc != null
        ? String(local.priceOfCalc)
        : matchedStock?.currentPrice
          ? String(matchedStock.currentPrice)
          : ''
    );
    setIsEditing(detectInitialEditMode(local));
    if (local?.activeModelId === 'dcf' || local?.activeModelId === 'pe' || local?.activeModelId === 'suite') {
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
          setDraftFairPrice(remote.fairPrice != null ? String(remote.fairPrice) : '');
          setDraftPriceOfCalc(remote.priceOfCalc != null ? String(remote.priceOfCalc) : '');
          if (remote.activeModelId === 'dcf' || remote.activeModelId === 'pe' || remote.activeModelId === 'suite') {
            setActiveTab(remote.activeModelId);
          }
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [cleanTicker, currentUser?.uid, currentUser?.email]);

  // Fill priceOfCalc default once live price arrives if still empty
  useEffect(() => {
    if (activeStock?.currentPrice && activeStock.currentPrice > 0 && !draftPriceOfCalc) {
      setDraftPriceOfCalc(activeStock.currentPrice.toFixed(2));
    }
    if (activeStock?.fairPrice != null && !draftFairPrice && !savedCalc) {
      setDraftFairPrice(Number(activeStock.fairPrice).toFixed(2));
    }
  }, [activeStock?.currentPrice, activeStock?.fairPrice]);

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
    explicitPriceOfCalc?: number | null,
    extraModelState?: Record<string, any>
  ) => {
    const cp = activeStock?.currentPrice || 0;
    const resolvedPriceOfCalc =
      explicitPriceOfCalc !== undefined
        ? explicitPriceOfCalc
        : cp > 0
          ? cp
          : savedCalc?.priceOfCalc ?? null;

    const nowIso = new Date().toISOString();
    const record: SavedStockCalculation = {
      ticker: cleanTicker,
      companyName: activeStock?.companyName || cleanTicker,
      activeModelId: modelId,
      fairPrice: nextFairPrice,
      priceOfCalc: resolvedPriceOfCalc,
      notes,
      modelStates: {
        ...(savedCalc?.modelStates || {}),
        ...(extraModelState ? { [modelId]: extraModelState } : {}),
      },
      updatedAt: nowIso,
    };

    saveStockCalcLocal(record);
    setSavedCalc(record);
    setDraftFairPrice(nextFairPrice != null ? String(nextFairPrice) : '');
    setDraftPriceOfCalc(resolvedPriceOfCalc != null ? String(resolvedPriceOfCalc) : '');
    setIsEditing(false);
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
        priceOfCalc: resolvedPriceOfCalc ?? (matchedStock.currentPrice > 0 ? matchedStock.currentPrice : matchedStock.priceOfCalc),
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

  const handleManualSave = () => {
    const parsedFair =
      draftFairPrice.trim() === ''
        ? (activeTab === 'suite' ? suiteSummaryRef.current.fairValue : null)
        : parseFloat(draftFairPrice.replace(',', '.'));
    const parsedPoc =
      draftPriceOfCalc.trim() === ''
        ? (activeTab === 'suite' ? suiteSummaryRef.current.currentPrice : null)
        : parseFloat(draftPriceOfCalc.replace(',', '.'));
    if (parsedFair !== null && (!Number.isFinite(parsedFair) || parsedFair <= 0)) {
      alert(tx('Моля, въведете валидна Fair Price стойност.', 'Please enter a valid Fair Price value.'));
      return;
    }
    if (parsedPoc !== null && (!Number.isFinite(parsedPoc) || parsedPoc <= 0)) {
      alert(tx('Моля, въведете валидна Price of Calc стойност.', 'Please enter a valid Price of Calc value.'));
      return;
    }
    void persistCalculation(
      parsedFair !== null ? parseFloat(parsedFair.toFixed(2)) : null,
      activeTab,
      parsedPoc !== null ? parseFloat(parsedPoc.toFixed(2)) : undefined,
      activeTab === 'suite' ? suiteSummaryRef.current.suiteState : undefined
    );
  };

  const handleStartEdit = () => {
    setDraftFairPrice(
      savedCalc?.fairPrice != null
        ? String(savedCalc.fairPrice)
        : activeStock?.fairPrice != null
          ? String(activeStock.fairPrice)
          : ''
    );
    setDraftPriceOfCalc(
      savedCalc?.priceOfCalc != null
        ? String(savedCalc.priceOfCalc)
        : activeStock?.currentPrice
          ? activeStock.currentPrice.toFixed(2)
          : ''
    );
    setNotes(savedCalc?.notes || '');
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setDraftFairPrice(savedCalc?.fairPrice != null ? String(savedCalc.fairPrice) : '');
    setDraftPriceOfCalc(savedCalc?.priceOfCalc != null ? String(savedCalc.priceOfCalc) : '');
    setNotes(savedCalc?.notes || '');
    if (savedCalc) {
      setIsEditing(false);
    }
  };

  // Keyboard shortcuts: Esc cancels edit when saved record exists
  useEffect(() => {
    if (!isEditing || !savedCalc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleCancelEdit();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isEditing, savedCalc]);

  const displayedFairPrice = savedCalc?.fairPrice ?? activeStock?.fairPrice ?? null;
  const displayedPriceOfCalc = savedCalc?.priceOfCalc ?? activeStock?.priceOfCalc ?? null;
  const currentPrice = activeStock?.currentPrice ?? 0;
  const upsidePct =
    displayedFairPrice != null && currentPrice > 0
      ? ((displayedFairPrice - currentPrice) / currentPrice) * 100
      : null;

  const modelLabel = (id: string | undefined) => {
    if (id === 'suite') return 'Fair Value platform';
    if (id === 'dcf') return 'DCF Calculator';
    return 'Fair Value (P/E)';
  };

  return (
    <div className={`min-h-screen bg-bg text-ink flex flex-col antialiased ${isDark ? 'dark' : ''}`}>
      {/* Sticky Top Header for Separate Calculator Window */}
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur-md">
        <div className="max-w-[1680px] mx-auto px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-3">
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
                    'Отделен прозорец за калкулация — запазва се за компанията и обновява Interactive Table',
                    'Separate calculation window — saves per company and syncs to Interactive Table'
                  )}
                </span>
                {savedCalc?.updatedAt && (
                  <span className="hidden md:inline text-emerald-400/90 font-medium">
                    · {tx('Запазено:', 'Saved:')}{' '}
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

          {/* Right: Primary Save / Edit Action + Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {isEditing ? (
              <>
                <button
                  type="button"
                  onClick={handleManualSave}
                  disabled={isSavingCloud}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                  title={tx('Запази калкулацията за компанията', 'Save calculation for this company')}
                >
                  {currentUser?.uid ? <Cloud className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{tx('Запази', 'Save')}</span>
                </button>
                {savedCalc && (
                  <button
                    type="button"
                    onClick={handleCancelEdit}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-bg hover:bg-card-hover border border-border text-xs font-bold text-ink-muted hover:text-ink transition-colors cursor-pointer"
                  >
                    <span>{tx('Отказ', 'Cancel')}</span>
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={handleStartEdit}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                title={tx('Редактирай запазената калкулация', 'Edit saved calculation')}
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{tx('Редактирай', 'Edit')}</span>
              </button>
            )}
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

        {/* Calculator Model Tabs Bar */}
        <div className="max-w-[1680px] mx-auto px-3 sm:px-5 pb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('suite')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'suite'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-600/30'
                  : 'bg-bg text-ink-muted hover:text-ink border border-border/70'
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
              <span>Fair Value platform</span>
            </button>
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
      <main className="flex-1 max-w-[1680px] w-full mx-auto px-3 sm:px-5 py-4 space-y-4">
        {/* Per-Company Saved Calculation / Edit Bar */}
        {isEditing ? (
          <div className="rounded-xl border border-indigo-500/40 bg-card p-3.5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-indigo-400">
                <Edit3 className="w-3.5 h-3.5" />
                <span>
                  {savedCalc
                    ? tx(`Редакция на калкулация за ${cleanTicker}`, `Editing Calculation for ${cleanTicker}`)
                    : tx(`Нова калкулация за ${cleanTicker}`, `New Calculation for ${cleanTicker}`)}
                </span>
              </div>
              <span className="text-[11px] text-ink-faint">
                {tx(
                  'Можеш да изчислиш с калкулаторите долу или да въведеш стойностите директно и да натиснеш „Запази“',
                  'Use the calculators below or enter values directly and click "Save"'
                )}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-2">
                <label className="block text-[10.5px] font-bold uppercase text-ink-muted mb-1">
                  Fair Price ($)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={draftFairPrice}
                  onChange={e => setDraftFairPrice(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') handleManualSave();
                  }}
                  placeholder="0.00"
                  className="w-full px-3 py-1.5 rounded-lg bg-bg border border-border text-xs font-mono font-bold text-ink focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[10.5px] font-bold uppercase text-ink-muted mb-1">
                  Price of Calc ($)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={draftPriceOfCalc}
                  onChange={e => setDraftPriceOfCalc(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') handleManualSave();
                  }}
                  placeholder={currentPrice > 0 ? currentPrice.toFixed(2) : '0.00'}
                  className="w-full px-3 py-1.5 rounded-lg bg-bg border border-border text-xs font-mono font-bold text-ink focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="sm:col-span-5">
                <label className="block text-[10.5px] font-bold uppercase text-ink-muted mb-1">
                  {tx('Бележка / Допускания', 'Notes / Assumptions')}
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') handleManualSave();
                  }}
                  placeholder={tx(
                    'Таргет мултипъл, ръст, маржин на безопасност...',
                    'Target multiple, growth, margin of safety...'
                  )}
                  className="w-full px-3 py-1.5 rounded-lg bg-bg border border-border text-xs text-ink placeholder:text-ink-faint focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="sm:col-span-3 flex items-center justify-end gap-2">
                {savedCalc && (
                  <button
                    type="button"
                    onClick={handleCancelEdit}
                    className="px-3 py-1.5 rounded-lg bg-bg hover:bg-card-hover border border-border text-xs font-bold text-ink-muted hover:text-ink transition-colors cursor-pointer"
                  >
                    {tx('Отказ', 'Cancel')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleManualSave}
                  disabled={isSavingCloud}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                >
                  {currentUser?.uid ? <Cloud className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{tx('Запази', 'Save')}</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-black uppercase text-emerald-400">
                <Check className="w-4 h-4" />
                <span>{tx('Запазена калкулация', 'Saved Calculation')}</span>
              </span>
              <div>
                <span className="text-ink-faint mr-1">Fair Price:</span>
                <span className="font-mono font-black text-emerald-400">
                  {displayedFairPrice != null ? `$${displayedFairPrice.toFixed(2)}` : '—'}
                </span>
              </div>
              <div>
                <span className="text-ink-faint mr-1">Price of Calc:</span>
                <span className="font-mono font-bold text-ink">
                  {displayedPriceOfCalc != null ? `$${Number(displayedPriceOfCalc).toFixed(2)}` : '—'}
                </span>
              </div>
              <div>
                <span className="text-ink-faint mr-1">{tx('Модел:', 'Model:')}</span>
                <span className="font-bold text-ink">{modelLabel(savedCalc?.activeModelId)}</span>
              </div>
              {savedCalc?.notes && (
                <div className="inline-flex items-center gap-1 text-ink-muted max-w-md truncate">
                  <FileText className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                  <span className="truncate">{savedCalc.notes}</span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={handleStartEdit}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer shrink-0"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{tx('Редактирай', 'Edit')}</span>
            </button>
          </div>
        )}

        {/* Active Calculator */}
        {activeTab === 'suite' ? (
          <Suspense
            fallback={
              <div className="flex items-center justify-center py-24">
                <div className="w-8 h-8 border-4 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin" />
              </div>
            }
          >
            <FairValueSuiteApp
              embedded={true}
              initialTab="overview"
              selectedTicker={cleanTicker}
              savedSuiteState={savedCalc?.modelStates?.suite ?? null}
              currentUser={currentUser}
              platformStocks={stocks}
              onFairValueChange={handleSuiteFairValueChange}
              onSaveFairValue={(_t, fv, poc, suiteState) => {
                setDraftFairPrice(fv.toFixed(2));
                if (poc > 0) setDraftPriceOfCalc(poc.toFixed(2));
                void persistCalculation(
                  fv,
                  'suite',
                  poc > 0 ? poc : undefined,
                  suiteState ?? suiteSummaryRef.current.suiteState
                );
              }}
            />
          </Suspense>
        ) : activeTab === 'pe' ? (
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
                  `Всяко запазване автоматично актуализира Fair Price, Price of Calc, Difference и статуса на ${cleanTicker} в Interactive Table.`,
                  `Every save automatically updates Fair Price, Price of Calc, Difference, and status for ${cleanTicker} in Interactive Table.`
                )}
              </span>
            </span>
          </div>
        )}
      </main>
    </div>
  );
}
