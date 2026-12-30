import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Calculator,
  PieChart,
  TrendingUp,
  Layers,
  BarChart3,
  Award,
  Activity,
  DollarSign,
  Maximize2,
  Minimize2,
  Sparkles,
  Table as TableIcon,
  LayoutGrid,
  Check,
  Sliders,
  X,
  Sun,
  Moon,
  Compass,
  Scale,
  BookOpen,
  Search,
  Loader2,
  Save,
  ExternalLink,
} from 'lucide-react';
import { LiveTickerData, fetchLiveTickerData } from './engine/tickerLookup';
import { SuiteState, createDefaultSuiteState, createEmptySuiteState } from './engine/defaults';
import {
  computeDcf10,
  computeEvEbitda,
  computeFcfMultiple,
  computeMultipleModels,
  computePeSheet,
  computePeterLynch,
  computeStockValuation,
} from './engine/models';
import {
  Dcf10View,
  DividendsView,
  EvEbitdaView,
  FcfMultipleView,
  MultipleModelsView,
  OverviewView,
  PeView,
  PeterLynchView,
  RandomMultipleView,
  StockValuationView,
} from './components/SheetViews';
import {
  YellowNumberInput,
  YellowPercentInput,
  YellowTextInput,
} from './components/SpreadsheetWidgets';
import { fmtNum, fmtPct } from './utils/format';
import { INITIAL_SHEETS_DATA, SheetData } from './engine/googleSheetsData';
import { evaluateWorkbook } from './engine/formulaEngine';
import { DEFAULT_SYK_PRICE_HISTORY } from './engine/priceHistoryData';
import { GoogleSheetGrid } from './components/GoogleSheetGrid';

export type SheetTabId =
  | 'overview'
  | 'dcf10'
  | 'fcfMultiple'
  | 'evEbitda'
  | 'pe'
  | 'dividends'
  | 'peterLynch'
  | 'multipleModels'
  | 'randomMultiple'
  | 'stockValuation';

const STORAGE_KEY_SUITE = 'aed_fair_value_suite_state_2026_v4';
const STORAGE_KEY_GS = 'fair_value_google_sheets_2026_v3';

export interface FairValueSuiteProps {
  initialTab?: SheetTabId;
  embedded?: boolean;
  selectedTicker?: string;
  onSaveFairValue?: (ticker: string, fairValue: number, priceOfCalc: number) => void;
  onFairValueChange?: (summary: { ticker: string; fairValue: number | null; currentPrice: number | null }) => void;
  onClose?: () => void;
}

const TABS: {
  id: SheetTabId;
  title: string;
  shortTitle: string;
  subtitle: string;
  iconColor: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  {
    id: 'overview',
    title: 'Overview & 10Y Price',
    shortTitle: 'Overview',
    subtitle: 'Пазарен профил и 10-годишна графика на цената',
    iconColor: 'text-emerald-400',
    icon: Activity,
  },
  {
    id: 'dcf10',
    title: 'DCF 10 Years',
    shortTitle: 'DCF 10Y',
    subtitle: 'Дисконтирани свободни парични потоци (10 г.)',
    iconColor: 'text-indigo-400',
    icon: Calculator,
  },
  {
    id: 'fcfMultiple',
    title: 'FCF Multiple',
    shortTitle: 'FCF Multiple',
    subtitle: 'Оценка чрез множител на свободния паричен поток',
    iconColor: 'text-emerald-400',
    icon: DollarSign,
  },
  {
    id: 'evEbitda',
    title: 'EV / EBITDA',
    shortTitle: 'EV/EBITDA',
    subtitle: 'Оценка чрез множител EV към EBITDA',
    iconColor: 'text-sky-400',
    icon: BarChart3,
  },
  {
    id: 'pe',
    title: 'P/E Multiple',
    shortTitle: 'P/E Model',
    subtitle: 'Оценка чрез EPS и терминален P/E множител',
    iconColor: 'text-indigo-400',
    icon: TrendingUp,
  },
  {
    id: 'dividends',
    title: 'Dividends Model',
    shortTitle: 'Dividends Model',
    subtitle: 'Дисконтирани дивиденти и дивидент мултипъл',
    iconColor: 'text-cyan-400',
    icon: Sparkles,
  },
  {
    id: 'peterLynch',
    title: 'Peter Lynch',
    shortTitle: 'Peter Lynch',
    subtitle: 'Формула на Питър Линч (Growth × EPS × PEG)',
    iconColor: 'text-purple-400',
    icon: Award,
  },
  {
    id: 'multipleModels',
    title: 'Peers Comps (EV/Rev • EV/EBITDA • P/E)',
    shortTitle: 'Peers Comps',
    subtitle: 'Wall Street сравнителна оценка по EV/Revenue, EV/EBITDA и P/E',
    iconColor: 'text-amber-400',
    icon: Layers,
  },
  {
    id: 'randomMultiple',
    title: 'Random Multiple',
    shortTitle: 'Random Multiple',
    subtitle: 'Универсален модел с избран мултипъл (P/S, P/FCF)',
    iconColor: 'text-amber-400',
    icon: Sliders,
  },
  {
    id: 'stockValuation',
    title: 'Stock Valuation (Табло)',
    shortTitle: 'Stock Valuation',
    subtitle: 'Комбинирана оценка + 47 фундаментални показателя',
    iconColor: 'text-indigo-400',
    icon: PieChart,
  },
];

function cloneInitialSheets(): SheetData[] {
  return JSON.parse(JSON.stringify(INITIAL_SHEETS_DATA));
}

export const FairValueSuiteApp: React.FC<FairValueSuiteProps> = ({
  initialTab = 'overview',
  embedded = false,
  selectedTicker,
  onSaveFairValue,
  onFairValueChange,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<SheetTabId>(initialTab);
  const [viewMode, setViewMode] = useState<'app' | 'spreadsheet'>('app');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [showQuickSync, setShowQuickSync] = useState<boolean>(false);
  const [showGuide, setShowGuide] = useState<boolean>(false);
  const [syncToast, setSyncToast] = useState<string | null>(null);
  const [quickLoading, setQuickLoading] = useState<boolean>(false);
  const lastAutoLoadedTickerRef = useRef<string>('');
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      if (typeof document !== 'undefined' && embedded) {
        return document.documentElement.classList.contains('dark');
      }
      const saved = localStorage.getItem('theme');
      return saved !== 'light';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (embedded) return; // Inherit main RayVes Capital platform theme seamlessly
    if (isDark) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [isDark, embedded]);

  // Main Structured Investor State (1:1 verified with all 10 Excel sheets)
  const [state, setState] = useState<SuiteState>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SUITE);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.dcf10 && parsed.stockValuation) {
          const def = createDefaultSuiteState();
          return {
            ...def,
            ...parsed,
            overview: {
              ...def.overview,
              ...(parsed.overview || {}),
              priceHistory:
                (parsed.overview?.symbol || '').toUpperCase() === 'SYK'
                  ? DEFAULT_SYK_PRICE_HISTORY
                  : [],
            },
            multipleModels: {
              ...def.multipleModels,
              ...(parsed.multipleModels || {}),
              enabledMultiples: {
                ...def.multipleModels.enabledMultiples!,
                ...(parsed.multipleModels?.enabledMultiples || {}),
              },
            },
            stockValuation: {
              ...def.stockValuation,
              ...(parsed.stockValuation || {}),
              manualModels: {
                ...def.stockValuation.manualModels,
                ...(parsed.stockValuation?.manualModels || {}),
              },
              modelWeights: {
                ...def.stockValuation.modelWeights,
                ...(parsed.stockValuation?.modelWeights || {}),
              },
            },
          };
        }
      }
    } catch {
      // ignore storage errors
    }
    return createDefaultSuiteState();
  });

  // Quick-Sync Drawer Form State
  const [quickTicker, setQuickTicker] = useState(state.overview.symbol);
  const [quickName, setQuickName] = useState(state.overview.companyName);
  const [quickPrice, setQuickPrice] = useState<number | null>(state.dcf10.marketPrice);
  const [quickShares, setQuickShares] = useState<number | null>(state.dcf10.sharesOutstanding);
  const [quickEps, setQuickEps] = useState<number | null>(state.pe.baseValue);
  const [quickFcf, setQuickFcf] = useState<number | null>(state.fcfMultiple.baseValue);
  const [quickEbitda, setQuickEbitda] = useState<number | null>(
    state.evEbitda.scenarios.optimistic.baseMetric ?? 6082000
  );
  const [quickDividend, setQuickDividend] = useState<number | null>(state.dividends.baseValue);
  const [quickCash, setQuickCash] = useState<number | null>(state.dcf10.cash ?? 0);
  const [quickDebt, setQuickDebt] = useState<number | null>(state.dcf10.totalDebt ?? 0);
  const [quickShareChange, setQuickShareChange] = useState<number | null>(
    state.dcf10.shareChangeRate ?? 0
  );

  // Secondary Raw Spreadsheet State
  const [sheets, setSheets] = useState<SheetData[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_GS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length === INITIAL_SHEETS_DATA.length) {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return cloneInitialSheets();
  });

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    try {
      const toSave = {
        ...state,
        overview: { ...state.overview, priceHistory: [] },
      };
      localStorage.setItem(STORAGE_KEY_SUITE, JSON.stringify(toSave));
    } catch {
      // ignore quota
    }
  }, [state]);

  const openQuickSync = () => {
    setShowQuickSync((prev) => {
      const next = !prev;
      if (next) {
        setQuickTicker(state.overview.symbol || state.dcf10.company);
        setQuickName(state.overview.companyName || state.stockValuation.company);
        setQuickPrice(state.stockValuation.currentPrice ?? state.dcf10.marketPrice);
        setQuickShares(state.dcf10.sharesOutstanding);
        setQuickEps(state.pe.baseValue);
        setQuickFcf(state.fcfMultiple.baseValue);
        setQuickEbitda(state.evEbitda.scenarios.optimistic.baseMetric ?? 6082000);
        setQuickDividend(state.dividends.baseValue);
        setQuickCash(state.dcf10.cash ?? 0);
        setQuickDebt(state.dcf10.totalDebt ?? 0);
        setQuickShareChange(state.dcf10.shareChangeRate ?? 0);
      }
      return next;
    });
    setShowGuide(false);
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  // Real-time live results across all models
  const liveSummary = useMemo(() => {
    const dcf = computeDcf10(state.dcf10);
    const fcf = computeFcfMultiple(state.fcfMultiple);
    const ev = computeEvEbitda(state.evEbitda);
    const pe = computePeSheet(state.pe, false);
    const div = computeFcfMultiple(state.dividends);
    const lynch = computePeterLynch(state.peterLynch);
    const peers = computeMultipleModels(state.multipleModels);

    const linked = {
      dcf: dcf.perShareTable.averageIntrinsicValue,
      fcfMultiple: fcf.perShareTable.averageIntrinsicValue,
      evEbitda: ev.perShareTable.averageIntrinsicValue,
      pe: pe.summaryTable.averageIntrinsicValue,
      dividend: div.primaryTable.averageIntrinsicValue,
      peterLynch: lynch.fairPrice,
      peersMultiple: peers.impliedStockPrice,
    };

    const master = computeStockValuation(state.stockValuation, linked);

    return {
      dcf,
      fcf,
      ev,
      pe,
      div,
      lynch,
      peers,
      linked,
      master,
    };
  }, [state]);

  // Quick badge values per tab for sidebar (exact to 2 decimal places)
  const tabBadges: Partial<Record<SheetTabId, string>> = {
    dcf10: `$${fmtNum(liveSummary.dcf.perShareTable.averageIntrinsicValue, 2)}`,
    fcfMultiple: `$${fmtNum(liveSummary.fcf.perShareTable.averageIntrinsicValue, 2)}`,
    evEbitda: `$${fmtNum(liveSummary.ev.perShareTable.averageIntrinsicValue, 2)}`,
    pe: `$${fmtNum(liveSummary.pe.summaryTable.averageIntrinsicValue, 2)}`,
    dividends: `$${fmtNum(liveSummary.div.primaryTable.averageIntrinsicValue, 2)}`,
    peterLynch: `$${fmtNum(liveSummary.lynch.fairPrice, 2)}`,
    multipleModels: `$${fmtNum(liveSummary.peers.impliedStockPrice, 2)}`,
    stockValuation: `$${fmtNum(liveSummary.master.averageFairValue, 2)}`,
  };

  const handleApplyLiveTicker = (data: LiveTickerData) => {
    setState((prev) => {
      const p = data.currentPrice ?? prev.overview.currentPrice ?? 0;
      const sh = data.sharesK ?? prev.overview.shares ?? 0;
      const mcap = data.marketCapK ?? (p && sh ? Number((p * sh).toFixed(2)) : prev.overview.marketCap);
      const eps = data.eps ?? prev.overview.eps;
      const pe =
        data.peRatio ??
        (p && eps && eps > 0 ? Number((p / eps).toFixed(2)) : prev.overview.peRatio);
      const fcf = data.fcfK ?? prev.fcfMultiple.baseValue;
      const ebitda = data.ebitdaK ?? prev.evEbitda.scenarios.optimistic.baseMetric;
      const divPerShare = data.dividendPerShare ?? prev.dividends.baseValue ?? 0;
      const cashVal = data.cashK ?? 0;
      const debtVal = data.totalDebtK ?? 0;

      return {
        ...prev,
        overview: {
          ...prev.overview,
          symbol: data.symbol,
          companyName: data.companyName,
          exchange: data.exchange,
          dataDate: data.dataDate,
          currentPrice: p,
          change: data.change ?? prev.overview.change,
          changePct: data.changePct ?? prev.overview.changePct,
          low52: data.low52 ?? prev.overview.low52,
          high52: data.high52 ?? prev.overview.high52,
          marketCap: mcap,
          shares: sh,
          peRatio: pe,
          eps,
          beta: data.beta ?? prev.overview.beta,
          dividendYield: data.dividendYield || prev.overview.dividendYield,
          return1Y: data.return1Y ?? prev.overview.return1Y,
          return3Y: data.return3Y ?? prev.overview.return3Y,
          return5Y: data.return5Y ?? prev.overview.return5Y,
          return10Y: data.return10Y ?? prev.overview.return10Y,
          priceHistory:
            data.priceHistory.length > 1 ? data.priceHistory : prev.overview.priceHistory,
        },
        stockValuation: {
          ...prev.stockValuation,
          ticker: data.symbol,
          company: data.companyName,
          dataDate: data.dataDate,
          sector: data.sector || prev.stockValuation.sector,
          industry: data.industry || prev.stockValuation.industry,
          currentPrice: p,
          low52: data.low52 ?? prev.stockValuation.low52,
          high52: data.high52 ?? prev.stockValuation.high52,
          marketCap: mcap,
          sharesOutstanding: sh,
          peRatio: pe,
          eps,
          dividendYield: data.dividendYield || prev.stockValuation.dividendYield,
          freeCashFlow: fcf ?? prev.stockValuation.freeCashFlow,
        },
        dcf10: {
          ...prev.dcf10,
          company: data.symbol,
          dataDate: data.dataDate,
          marketPrice: p,
          sharesOutstanding: sh,
          cash: cashVal,
          totalDebt: debtVal,
          marketCapDcf: mcap,
          scenarios: {
            optimistic: { ...prev.dcf10.scenarios.optimistic, baseMetric: fcf },
            average: { ...prev.dcf10.scenarios.average, baseMetric: fcf },
            worst: { ...prev.dcf10.scenarios.worst, baseMetric: fcf },
          },
        },
        fcfMultiple: {
          ...prev.fcfMultiple,
          company: data.symbol,
          dataDate: data.dataDate,
          marketCap: mcap,
          baseValue: fcf,
          cash: cashVal,
          totalDebt: debtVal,
          sharesOutstanding: sh,
          marketPrice: p,
        },
        evEbitda: {
          ...prev.evEbitda,
          company: data.symbol,
          dataDate: data.dataDate,
          marketPrice: p,
          sharesOutstanding: sh,
          cash: cashVal,
          totalDebt: debtVal,
          marketCapDcf: mcap,
          scenarios: {
            optimistic: { ...prev.evEbitda.scenarios.optimistic, baseMetric: ebitda },
            average: { ...prev.evEbitda.scenarios.average, baseMetric: ebitda },
            worst: { ...prev.evEbitda.scenarios.worst, baseMetric: ebitda },
          },
        },
        pe: {
          ...prev.pe,
          company: data.symbol,
          dataDate: data.dataDate,
          marketPrice: p,
          baseValue: eps,
        },
        dividends: {
          ...prev.dividends,
          company: data.symbol,
          dataDate: data.dataDate,
          marketCap: p,
          baseValue: divPerShare,
          sharesOutstanding: sh,
          marketPrice: p,
        },
        peterLynch: {
          ...prev.peterLynch,
          ticker: data.symbol,
          dataDate: data.dataDate,
          epsTtm: eps,
          stockPrice: p,
        },
        multipleModels: {
          ...prev.multipleModels,
          targetTicker: data.symbol,
          targetCompany: data.companyName,
          targetCurrentPrice: p,
          targetShares: sh,
          targetNetDebt: data.netDebtK ?? ((debtVal ?? 0) - (cashVal ?? 0)),
          targetRevenue: data.revenueK ?? prev.multipleModels.targetRevenue,
          targetEbitda: ebitda ?? prev.multipleModels.targetEbitda,
          targetNetIncome:
            data.netIncomeK ??
            (eps !== null && sh > 0 ? Math.round(eps * sh) : prev.multipleModels.targetNetIncome),
          targetEps: eps,
        },
        randomMultiple: {
          ...prev.randomMultiple,
          company: data.symbol,
          dataDate: data.dataDate,
          marketPrice: mcap,
          baseValue: fcf,
        },
      };
    });

    setQuickTicker(data.symbol);
    setQuickName(data.companyName);
    if (data.currentPrice !== null) setQuickPrice(data.currentPrice);
    if (data.sharesK !== null) setQuickShares(data.sharesK);
    if (data.eps !== null) setQuickEps(data.eps);
    if (data.fcfK !== null) setQuickFcf(data.fcfK);
    if (data.ebitdaK !== null) setQuickEbitda(data.ebitdaK);
    if (data.dividendPerShare !== null) setQuickDividend(data.dividendPerShare);
    if (data.cashK !== null) setQuickCash(data.cashK);
    if (data.totalDebtK !== null) setQuickDebt(data.totalDebtK);

    setSyncToast(
      `✓ Заредени реални данни за ${data.symbol} (${data.companyName}) и синхронизирани във всички 10 модела!`
    );
    setTimeout(() => setSyncToast(null), 4500);
  };

  // Auto-load live data when selectedTicker prop is passed (e.g. from Interactive Table "Calc" or Stocks header)
  useEffect(() => {
    const clean = (selectedTicker || '').trim().toUpperCase();
    if (!clean || lastAutoLoadedTickerRef.current === clean) return;
    lastAutoLoadedTickerRef.current = clean;
    let active = true;
    const controller = new AbortController();
    setQuickLoading(true);
    fetchLiveTickerData(clean, controller.signal)
      .then((data) => {
        if (!active) return;
        handleApplyLiveTicker(data);
      })
      .catch(() => {
        // Silently keep existing state if lookup fails or aborted
      })
      .finally(() => {
        if (active) setQuickLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [selectedTicker]);

  // Continuously notify parent (e.g. StockCalcWindow) of current composite Fair Value & Market Price
  useEffect(() => {
    if (!onFairValueChange) return;
    const fv = liveSummary.master.averageFairValue;
    const px = state.stockValuation.currentPrice ?? state.overview.currentPrice;
    const sym = (state.overview.symbol || selectedTicker || '').trim().toUpperCase();
    onFairValueChange({
      ticker: sym,
      fairValue: typeof fv === 'number' && Number.isFinite(fv) && fv > 0 ? fv : null,
      currentPrice: typeof px === 'number' && Number.isFinite(px) && px > 0 ? px : null,
    });
  }, [
    onFairValueChange,
    liveSummary.master.averageFairValue,
    state.stockValuation.currentPrice,
    state.overview.currentPrice,
    state.overview.symbol,
    selectedTicker,
  ]);

  const handleQuickFetchTicker = async () => {
    const sym = quickTicker.trim().toUpperCase();
    if (!sym) return;
    setQuickLoading(true);
    try {
      const data = await fetchLiveTickerData(sym);
      handleApplyLiveTicker(data);
    } catch (err: any) {
      setSyncToast(`⚠️ ${err?.message || `Не успях да заредя ${sym}`}`);
      setTimeout(() => setSyncToast(null), 4500);
    } finally {
      setQuickLoading(false);
    }
  };

  const handleApplyQuickCompany = () => {
    const p = quickPrice ?? 100;
    const sh = quickShares ?? 100000;
    const eps = quickEps ?? 5;
    const fcf = quickFcf ?? 1000000;
    const ebitda = quickEbitda ?? 1500000;
    const divPerShare = quickDividend ?? 0;
    const cashVal = quickCash ?? 0;
    const debtVal = quickDebt ?? 0;
    const shRate = quickShareChange ?? 0;
    const mcap = p * sh;

    setState((prev) => ({
      ...prev,
      overview: {
        ...prev.overview,
        symbol: quickTicker,
        companyName: quickName,
        currentPrice: p,
        shares: sh,
        marketCap: mcap,
        eps,
        peRatio: eps > 0 ? Number((p / eps).toFixed(2)) : prev.overview.peRatio,
      },
      stockValuation: {
        ...prev.stockValuation,
        company: quickName,
        ticker: quickTicker,
        currentPrice: p,
        marketCap: mcap,
        sharesOutstanding: sh,
        eps,
        peRatio: eps > 0 ? Number((p / eps).toFixed(2)) : prev.stockValuation.peRatio,
        freeCashFlow: fcf,
      },
      dcf10: {
        ...prev.dcf10,
        company: quickTicker,
        marketPrice: p,
        sharesOutstanding: sh,
        cash: cashVal,
        totalDebt: debtVal,
        shareChangeRate: shRate,
        marketCapDcf: mcap,
        scenarios: {
          optimistic: { ...prev.dcf10.scenarios.optimistic, baseMetric: fcf },
          average: { ...prev.dcf10.scenarios.average, baseMetric: fcf },
          worst: { ...prev.dcf10.scenarios.worst, baseMetric: fcf },
        },
      },
      fcfMultiple: {
        ...prev.fcfMultiple,
        company: quickTicker,
        marketCap: mcap,
        baseValue: fcf,
        cash: cashVal,
        totalDebt: debtVal,
        shareChangeRate: shRate,
        sharesOutstanding: sh,
        marketPrice: p,
      },
      evEbitda: {
        ...prev.evEbitda,
        company: quickTicker,
        marketPrice: p,
        sharesOutstanding: sh,
        cash: cashVal,
        totalDebt: debtVal,
        shareChangeRate: shRate,
        marketCapDcf: mcap,
        scenarios: {
          optimistic: { ...prev.evEbitda.scenarios.optimistic, baseMetric: ebitda },
          average: { ...prev.evEbitda.scenarios.average, baseMetric: ebitda },
          worst: { ...prev.evEbitda.scenarios.worst, baseMetric: ebitda },
        },
      },
      pe: {
        ...prev.pe,
        company: quickTicker,
        marketPrice: p,
        baseValue: eps,
      },
      dividends: {
        ...prev.dividends,
        company: quickTicker,
        marketCap: p,
        baseValue: divPerShare,
        sharesOutstanding: sh,
        marketPrice: p,
      },
      peterLynch: {
        ...prev.peterLynch,
        ticker: quickTicker,
        epsTtm: eps,
        stockPrice: p,
      },
      multipleModels: {
        ...prev.multipleModels,
        targetTicker: quickTicker,
        targetCompany: quickName,
        targetCurrentPrice: p,
        targetShares: sh,
        targetNetDebt: (debtVal ?? 0) - (cashVal ?? 0),
        targetEbitda: ebitda,
        targetNetIncome: Math.round(eps * sh),
        targetEps: eps,
      },
      randomMultiple: {
        ...prev.randomMultiple,
        company: quickTicker,
        marketPrice: mcap,
        baseValue: fcf,
      },
    }));

    setShowQuickSync(false);
    setSyncToast(
      `✓ Данните за ${quickTicker} (${quickName}) бяха синхронизирани във всички 10 модела!`
    );
    setTimeout(() => setSyncToast(null), 4000);
  };

  const syncAcrossAllTabs = (
    nextState: SuiteState,
    opts: { ticker?: string; dataDate?: string }
  ): SuiteState => {
    const { ticker, dataDate } = opts;
    if (ticker === undefined && dataDate === undefined) return nextState;
    return {
      ...nextState,
      overview: {
        ...nextState.overview,
        ...(ticker !== undefined ? { symbol: ticker } : {}),
        ...(dataDate !== undefined ? { dataDate } : {}),
      },
      dcf10: {
        ...nextState.dcf10,
        ...(ticker !== undefined ? { company: ticker } : {}),
        ...(dataDate !== undefined ? { dataDate } : {}),
      },
      fcfMultiple: {
        ...nextState.fcfMultiple,
        ...(ticker !== undefined ? { company: ticker } : {}),
        ...(dataDate !== undefined ? { dataDate } : {}),
      },
      evEbitda: {
        ...nextState.evEbitda,
        ...(ticker !== undefined ? { company: ticker } : {}),
        ...(dataDate !== undefined ? { dataDate } : {}),
      },
      pe: {
        ...nextState.pe,
        ...(ticker !== undefined ? { company: ticker } : {}),
        ...(dataDate !== undefined ? { dataDate } : {}),
      },
      dividends: {
        ...nextState.dividends,
        ...(ticker !== undefined ? { company: ticker } : {}),
        ...(dataDate !== undefined ? { dataDate } : {}),
      },
      peterLynch: {
        ...nextState.peterLynch,
        ...(ticker !== undefined ? { ticker } : {}),
        ...(dataDate !== undefined ? { dataDate } : {}),
      },
      multipleModels: {
        ...nextState.multipleModels,
        ...(ticker !== undefined ? { targetTicker: ticker } : {}),
      },
      randomMultiple: {
        ...nextState.randomMultiple,
        ...(ticker !== undefined ? { company: ticker } : {}),
        ...(dataDate !== undefined ? { dataDate } : {}),
      },
      stockValuation: {
        ...nextState.stockValuation,
        ...(ticker !== undefined ? { ticker } : {}),
        ...(dataDate !== undefined ? { dataDate } : {}),
      },
    };
  };

  const resetAllCalculators = () => {
    const empty = createEmptySuiteState();
    setState(empty);
    setQuickTicker('');
    setQuickName('');
    setQuickPrice(null);
    setQuickShares(null);
    setQuickEps(null);
    setQuickFcf(null);
    setQuickEbitda(null);
    setQuickDividend(null);
    setQuickCash(0);
    setQuickDebt(0);
    setQuickShareChange(0);
    setSyncToast('✓ Всички 10 калкулатора бяха нулирани.');
    setTimeout(() => setSyncToast(null), 3500);
  };

  const evaluatedWorkbook = useMemo(
    () =>
      viewMode === 'spreadsheet'
        ? evaluateWorkbook(sheets, DEFAULT_SYK_PRICE_HISTORY)
        : {},
    [sheets, viewMode]
  );

  const currentRawSheet = useMemo(
    () => sheets.find((s) => s.id === activeTab) ?? sheets[0],
    [sheets, activeTab]
  );

  const handleUpdateRawCell = (
    ref: string,
    newVal: string | number,
    isFormula = false
  ) => {
    setSheets((prev) =>
      prev.map((sh) => {
        if (sh.id !== currentRawSheet.id) return sh;
        const existing = sh.cells[ref] ?? {};
        const updatedCell = { ...existing };
        if (isFormula) {
          updatedCell.f = String(newVal);
        } else {
          delete updatedCell.f;
          updatedCell.v = newVal;
        }
        return {
          ...sh,
          cells: {
            ...sh.cells,
            [ref]: updatedCell,
          },
        };
      })
    );
  };

  return (
    <div className={`${embedded ? 'min-h-0 rounded-2xl border border-border/70' : 'min-h-screen'} bg-bg text-ink flex flex-col font-sans selection:bg-indigo-600/25 selection:text-slate-950 dark:selection:bg-indigo-500/40 dark:selection:text-white`}>
      <div className={`w-full max-w-[1680px] mx-auto ${embedded ? 'px-3 md:px-5 pt-3 pb-6' : 'px-4 md:px-6 pt-4 pb-8'} flex-1 flex flex-col`}>
        {/* 1. RAYVES CAPITAL DASHBOARD HEADER BAR (1:1 with Main Platform) */}
        <header className="flex flex-col gap-3 border-b border-border pb-4 mb-5">
          <div className="flex items-center justify-between w-full flex-wrap gap-3">
            {/* Brand Logo + Title */}
            <div className="flex items-center gap-3 max-w-full select-none">
              <img
                src="/rayves-logo.jpg"
                alt="RayVes Capital"
                className="h-11 w-auto rounded-xl border border-amber-500/30 object-contain shadow-xs bg-white p-0.5 shrink-0"
              />
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h1 className="text-lg sm:text-2xl font-black text-indigo-400 font-sans tracking-tight uppercase leading-none">
                    RAYVES CAPITAL
                  </h1>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
                    Fair Value platform
                  </span>
                  <span className="px-2.5 py-0.5 rounded-lg text-xs font-black tabular-nums bg-card border border-border text-emerald-400 shadow-2xs">
                    {state.overview.symbol || '—'} • ${fmtNum(state.stockValuation.currentPrice ?? state.overview.currentPrice, 2)}
                  </span>
                </div>
                <span className="text-[11px] font-bold text-ink-muted tracking-wide block mt-0.5">
                  Investing Today. Building Tomorrow. • 10 Модела за Оценка на Справедлива Стойност
                </span>
              </div>
            </div>

            {/* Right Controls matching RayVes Capital Top Bar */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onSaveFairValue && (
                <button
                  type="button"
                  onClick={() => {
                    const sym = (state.overview.symbol || selectedTicker || '').trim().toUpperCase();
                    const fv = liveSummary.master.averageFairValue;
                    const px = state.stockValuation.currentPrice ?? state.overview.currentPrice ?? 0;
                    if (sym && typeof fv === 'number' && Number.isFinite(fv) && fv > 0) {
                      onSaveFairValue(sym, Number(fv.toFixed(2)), Number((px || 0).toFixed(2)));
                      setSyncToast(`✓ Fair Value ($${fmtNum(fv, 2)}) за ${sym} е запазено в Interactive Table!`);
                      setTimeout(() => setSyncToast(null), 3500);
                    } else {
                      setSyncToast('⚠️ Заредете компания и валидна Fair Value стойност преди запис.');
                      setTimeout(() => setSyncToast(null), 3500);
                    }
                  }}
                  className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-sm transition-all"
                  title="Запази изчислената Fair Value директно в Interactive Table"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Запази в таблицата</span>
                </button>
              )}

              {embedded && !onSaveFairValue && (
                <a
                  href={`${typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/'}#fair-value-suite${state.overview.symbol ? `?ticker=${encodeURIComponent(state.overview.symbol)}` : ''}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-9 px-3 rounded-xl bg-card hover:bg-card-hover border border-border text-xs font-bold text-ink-muted hover:text-indigo-400 flex items-center gap-1.5 cursor-pointer shadow-xs"
                  title="Отвори Fair Value platform в отделен прозорец"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">Нов прозорец</span>
                </a>
              )}

              {/* Filling Instructions Button */}
              <button
                type="button"
                onClick={() => {
                  setShowGuide((prev) => !prev);
                  setShowQuickSync(false);
                }}
                className={`h-9 px-3 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer border shadow-xs ${
                  showGuide
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-indigo-500 shadow-md shadow-indigo-600/30'
                    : 'bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400 border-indigo-500/30'
                }`}
                title="Точни инструкции къде какво се попълва и откъде се взимат числата"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Инструкция</span>
              </button>

              {/* Quick Company Sync Button */}
              <button
                type="button"
                onClick={openQuickSync}
                className={`h-9 px-3.5 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer border shadow-xs ${
                  showQuickSync
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-indigo-500 shadow-md shadow-indigo-600/30'
                    : 'bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-400 border-indigo-500/30'
                }`}
                title="Въведи нова компания и синхронизирай основните ѝ данни във всички 10 модела едновременно"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Нова компания</span>
              </button>

              {/* View Mode Toggle: App vs Spreadsheet */}
              <div className="h-9 flex items-center bg-card border border-border rounded-xl p-0.5 shadow-xs">
                <button
                  type="button"
                  onClick={() => setViewMode('app')}
                  className={`h-full px-2.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                    viewMode === 'app'
                      ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-600/30'
                      : 'text-ink-muted hover:text-indigo-400'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Приложение</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('spreadsheet')}
                  className={`h-full px-2.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                    viewMode === 'spreadsheet'
                      ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-600/30'
                      : 'text-ink-muted hover:text-indigo-400'
                  }`}
                  title="Превключи към табличен изглед (Google Sheets клетки)"
                >
                  <TableIcon className="w-3.5 h-3.5" />
                  <span>Таблица</span>
                </button>
              </div>

              {/* Theme Toggle (standalone only — embedded inherits main platform theme) */}
              {!embedded && (
                <button
                  type="button"
                  onClick={() => setIsDark((prev) => !prev)}
                  className="h-9 w-9 rounded-xl bg-card border border-border hover:bg-card-hover hover:border-indigo-500/30 text-ink-muted hover:text-ink transition-all duration-150 inline-flex items-center justify-center cursor-pointer shadow-xs shrink-0"
                  aria-label="Toggle theme"
                  title={isDark ? 'Превключи към светла тема' : 'Превключи към тъмна тема'}
                >
                  {isDark ? (
                    <Sun className="w-4 h-4 text-amber-400" />
                  ) : (
                    <Moon className="w-4 h-4 text-indigo-400" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={toggleFullscreen}
                className="h-9 px-3 rounded-xl bg-card hover:bg-card-hover border border-border text-xs font-bold text-ink-muted hover:text-ink flex items-center gap-1.5 cursor-pointer shadow-xs"
                title="Цял екран"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
                <span className="hidden xl:inline">
                  {isFullscreen ? 'Изход' : 'Цял екран'}
                </span>
              </button>

              {embedded && onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 w-9 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-400 inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* QUICK COMPANY SYNC DRAWER */}
          {showQuickSync && (
            <div className="bg-card border border-indigo-500/40 rounded-2xl p-4 shadow-lg space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-indigo-400" />
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wide text-ink">
                    Бърза Синхронизация на Компания във Всички 10 Модела
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowQuickSync(false)}
                  className="text-ink-faint hover:text-ink text-xs font-bold cursor-pointer"
                >
                  ✕ Затвори
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 text-xs">
                <div>
                  <span className="text-[11px] font-semibold text-ink-faint block mb-1">Тикър (Symbol)</span>
                  <div className="flex items-center gap-1.5">
                    <YellowTextInput
                      value={quickTicker}
                      onChange={(val) => setQuickTicker(val.toUpperCase())}
                      className="w-full"
                    />
                    <button
                      type="button"
                      disabled={quickLoading || !quickTicker.trim()}
                      onClick={handleQuickFetchTicker}
                      title="Зареди автоматично от Yahoo Finance"
                      className="h-[30px] px-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-bold flex items-center justify-center cursor-pointer shrink-0"
                    >
                      {quickLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Search className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
                <div>
                  <span className="text-[11px] font-semibold text-ink-faint block mb-1">Име на компания</span>
                  <YellowTextInput
                    value={quickName}
                    onChange={setQuickName}
                    className="w-full"
                  />
                </div>
                <div>
                  <span className="text-[11px] font-semibold text-ink-faint block mb-1">Текуща цена ($)</span>
                  <YellowNumberInput
                    value={quickPrice}
                    onChange={setQuickPrice}
                    prefix="$"
                    className="w-full"
                  />
                </div>
                <div>
                  <span className="text-[11px] font-semibold text-ink-faint block mb-1">Акции (Shares в хил. K)</span>
                  <YellowNumberInput
                    value={quickShares}
                    onChange={setQuickShares}
                    className="w-full"
                  />
                </div>
                <div>
                  <span className="text-[11px] font-semibold text-ink-faint block mb-1">EPS (TTM $)</span>
                  <YellowNumberInput
                    value={quickEps}
                    onChange={setQuickEps}
                    prefix="$"
                    className="w-full"
                  />
                </div>
                <div>
                  <span className="text-[11px] font-semibold text-ink-faint block mb-1">Дивидент / акция ($)</span>
                  <YellowNumberInput
                    value={quickDividend}
                    onChange={setQuickDividend}
                    prefix="$"
                    className="w-full"
                  />
                </div>
                <div>
                  <span className="text-[11px] font-semibold text-ink-faint block mb-1">Free Cash Flow (в хил. K)</span>
                  <YellowNumberInput
                    value={quickFcf}
                    onChange={setQuickFcf}
                    className="w-full"
                  />
                </div>
                <div>
                  <span className="text-[11px] font-semibold text-ink-faint block mb-1">EBITDA (в хил. K)</span>
                  <YellowNumberInput
                    value={quickEbitda}
                    onChange={setQuickEbitda}
                    className="w-full"
                  />
                </div>
                <div>
                  <span className="text-[11px] font-semibold text-emerald-400 block mb-1">Кеш / Cash (в хил. K)</span>
                  <YellowNumberInput
                    value={quickCash}
                    onChange={setQuickCash}
                    className="w-full"
                  />
                </div>
                <div>
                  <span className="text-[11px] font-semibold text-rose-400 block mb-1">Общ дълг / Debt (K)</span>
                  <YellowNumberInput
                    value={quickDebt}
                    onChange={setQuickDebt}
                    className="w-full"
                  />
                </div>
                <div className="col-span-2">
                  <span className="text-[11px] font-semibold text-indigo-400 block mb-1">Промяна акции / год. (− Buyback / + Dilution)</span>
                  <YellowPercentInput
                    value={quickShareChange}
                    onChange={setQuickShareChange}
                    className="w-full"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-ink-faint">
                  💡 Всички обемни числа (Акции, FCF, EBITDA, Кеш, Дълг) се въвеждат в <strong>хиляди (K)</strong> — точно както са в Yahoo Finance!
                </span>
                <button
                  type="button"
                  onClick={handleApplyQuickCompany}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs uppercase tracking-wider cursor-pointer shadow-md shadow-indigo-600/30"
                >
                  ⚡ Приложи във всички 10 модела
                </button>
              </div>
            </div>
          )}

          {/* STEP-BY-STEP FILLING GUIDE DRAWER */}
          {showGuide && (
            <div className="bg-card border border-emerald-500/40 rounded-2xl p-4 sm:p-5 shadow-lg space-y-3.5 text-xs">
              <div className="flex items-center justify-between border-b border-border pb-2.5">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-emerald-400" />
                  <h3 className="text-sm font-black uppercase tracking-wide text-ink">
                    Точна Инструкция: Къде какво се попълва (Стъпка по стъпка)
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="text-ink-faint hover:text-ink font-bold cursor-pointer"
                >
                  ✕ Затвори
                </button>
              </div>

              <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-ink-muted leading-relaxed">
                <strong className="text-indigo-400">Златно правило за мерните единици:</strong> Всички цени на акция (<strong className="text-ink">Цена, EPS, Дивидент</strong>) се въвеждат в <strong className="text-ink">долари ($)</strong>. Всички общи суми (<strong className="text-ink">Акции, Market Cap, FCF, EBITDA, Кеш, Дълг</strong>) се въвеждат в <strong className="text-ink">хиляди (K)</strong> — точно както излизат в <em>Yahoo Finance → Financials</em> (ако взимате от <em>StockAnalysis</em>, където са в милиони, просто добавете <code>000</code>).
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                <div className="bg-bg/70 border border-border rounded-xl p-3 space-y-1.5">
                  <div className="font-black text-indigo-400 uppercase text-[11px]">Стъпка 1 — Бутон „Нова компания“</div>
                  <p className="text-ink-muted leading-relaxed">
                    Въвеждаш веднъж: <strong>Тикър, Цена ($), Акции (K), EPS ($), Дивидент ($), FCF (K), EBITDA (K)</strong> + опционално <strong>Кеш (K), Дълг (K) и Промяна акции %</strong>. С 1 клик се попълват всички 10 модела!
                  </p>
                </div>
                <div className="bg-bg/70 border border-border rounded-xl p-3 space-y-1.5">
                  <div className="font-black text-emerald-400 uppercase text-[11px]">1. DCF 10Y & 2. FCF Multiple</div>
                  <p className="text-ink-muted leading-relaxed">
                    • <strong>FCF (K):</strong> Yahoo Finance → Cash Flow → <em>Free Cash Flow (TTM)</em>.<br />
                    • <strong>Discount Rate:</strong> <code>10%–12%</code> (желаната ти годишна доходност).<br />
                    • <strong>Growth 1–5Y / 5–10Y:</strong> реалистичен темп на растеж.<br />
                    • <strong>Perpetual Growth (DCF):</strong> <code>2.5%–3%</code> (ръст на БВП).<br />
                    • <strong>FCF Multiple:</strong> историческия <em>Price/FCF</em> (напр. <code>15x / 12x / 8x</code>).
                  </p>
                </div>
                <div className="bg-bg/70 border border-border rounded-xl p-3 space-y-1.5">
                  <div className="font-black text-sky-400 uppercase text-[11px]">3. EV/EBITDA & Баланс (Кеш / Дълг)</div>
                  <p className="text-ink-muted leading-relaxed">
                    • <strong>EBITDA (K):</strong> Yahoo Finance → Income Statement → <em>EBITDA (TTM)</em>.<br />
                    • <strong>Кеш & Общ дълг (K):</strong> Balance Sheet → <em>Cash & Short Term Inv.</em> и <em>Total Debt</em> (изключително важно при EV/EBITDA!).<br />
                    • <strong>EBITDA Multiple:</strong> историческия <em>EV/EBITDA</em> (напр. <code>20x / 16x / 12x</code>).
                  </p>
                </div>
                <div className="bg-bg/70 border border-border rounded-xl p-3 space-y-1.5">
                  <div className="font-black text-indigo-400 uppercase text-[11px]">4. P/E Model & 5. Dividends Model</div>
                  <p className="text-ink-muted leading-relaxed">
                    • <strong>P/E Model:</strong> попълваш <strong>EPS (TTM $)</strong> и очаквани P/E множители след 10 г. (напр. <code>25x / 18x / 12x</code>).<br />
                    • <strong>Dividends Model:</strong> попълваш <strong>Годишен дивидент / акция ($)</strong> и <em>Dividend Multiple = 100 / среден Div Yield %</em> (напр. при 2.5% yield → <code>40x</code>).
                  </p>
                </div>
                <div className="bg-bg/70 border border-border rounded-xl p-3 space-y-1.5">
                  <div className="font-black text-amber-400 uppercase text-[11px]">Промяна на акциите (Buybacks %)</div>
                  <p className="text-ink-muted leading-relaxed">
                    От <em>StockAnalysis → Income Statement → Shares Change (YoY)</em>:<br />
                    • <strong>Отрицателно (−2%)</strong> = компанията изкупува обратно акции (вдига справедливата цена).<br />
                    • <strong>Положително (+2%)</strong> = печата нови акции (сваля цената).
                  </p>
                </div>
                <div className="bg-bg/70 border border-border rounded-xl p-3 space-y-1.5">
                  <div className="font-black text-purple-400 uppercase text-[11px]">Финал — Stock Valuation (Тегла)</div>
                  <p className="text-ink-muted leading-relaxed">
                    Отваряш <strong>Stock Valuation</strong> (последен таб), включваш моделите, които пасват на сектора, нагласяш теглата да са <strong>100%</strong> (или ползваш <strong>Пресети</strong>) и получаваш крайната претеглена справедлива цена!
                  </p>
                </div>
              </div>
            </div>
          )}

          {syncToast && (
            <div className="px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-bold flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{syncToast}</span>
            </div>
          )}
        </header>

        {/* 2. RAYVES CAPITAL MAIN BODY: LEFT SIDEBAR + RIGHT CONTENT AREA */}
        <div className="flex flex-col lg:flex-row items-stretch w-full gap-0 flex-1">
          {/* LEFT SIDEBAR NAVIGATION (1:1 with RayVes Capital App.tsx Sidebar) */}
          <aside className="w-full lg:w-64 xl:w-72 shrink-0 z-30 flex flex-col gap-3 lg:pr-5 lg:self-start lg:sticky lg:top-4 mb-4 lg:mb-0">
            <div className="bg-transparent border border-border rounded-2xl p-2 sm:p-3 lg:p-3.5 shadow-xs flex flex-col gap-1.5 lg:gap-2">
              {/* Sidebar Header */}
              <div className="px-2 py-1.5 flex items-center justify-between border-b border-border/50 text-[11px] font-black uppercase tracking-wider text-ink-muted">
                <span className="flex items-center gap-1.5">
                  <Compass className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Калкулатори</span>
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-indigo-500/10 text-indigo-400 font-mono font-bold">
                  10
                </span>
              </div>

              {/* Vertical Navigation Menu on Desktop / Horizontal Scroll on Mobile */}
              <nav className="flex lg:flex-col items-center lg:items-stretch gap-1 lg:gap-1.5 overflow-x-auto lg:overflow-x-visible pb-0.5 lg:pb-0 no-scrollbar">
                {TABS.map((t) => {
                  const Icon = t.icon;
                  const active = activeTab === t.id;
                  const badgeVal = tabBadges[t.id];
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id)}
                      className={`px-3.5 py-2.5 rounded-xl text-xs uppercase font-sans tabular-nums transition-all cursor-pointer flex items-center justify-between gap-2 border shrink-0 lg:w-full group ${
                        active
                          ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-indigo-500 shadow-md shadow-indigo-600/30 font-black'
                          : 'bg-transparent hover:bg-indigo-500/10 text-ink-muted hover:text-ink border-transparent hover:border-indigo-500/30 font-bold'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 transition-transform ${
                            active
                              ? 'text-white'
                              : `${t.iconColor} group-hover:scale-110`
                          }`}
                        />
                        <span className="truncate">{t.shortTitle}</span>
                      </div>
                      {badgeVal && (
                        <span
                          className={`hidden lg:inline-block text-[10px] font-bold px-1.5 py-0.5 rounded-md shrink-0 ${
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-card border border-border text-ink-faint'
                          }`}
                        >
                          {badgeVal}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Compact Composite Valuation Mini Card in Sidebar (Desktop) */}
            <div className="hidden lg:block bg-card border border-border rounded-2xl p-3.5 shadow-xs space-y-2">
              <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-ink-faint">
                <span className="flex items-center gap-1.5">
                  <Scale className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Composite Fair Value</span>
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                    liveSummary.master.buySell === 'BUY'
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : 'bg-rose-500/15 text-rose-400'
                  }`}
                >
                  {liveSummary.master.buySell}
                </span>
              </div>
              <div className="flex items-baseline justify-between tabular-nums">
                <span className="text-2xl font-black text-ink">
                  ${fmtNum(liveSummary.master.averageFairValue, 2)}
                </span>
                <span
                  className={`text-xs font-bold ${
                    (liveSummary.master.underOverValued ?? 0) >= 0
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                  }`}
                >
                  {fmtPct(liveSummary.master.underOverValued, 2)}
                </span>
              </div>
              <div className="text-[11px] text-ink-faint flex items-center justify-between pt-1.5 border-t border-border/60 tabular-nums">
                <span>Пазарна цена:</span>
                <strong className="text-ink-muted">
                  ${fmtNum(state.stockValuation.currentPrice, 2)}
                </strong>
              </div>
            </div>
          </aside>

          {/* RIGHT MAIN CONTENT AREA with Vertical Divider */}
          <main className="flex-1 min-w-0 lg:border-l lg:border-border/70 lg:pl-5 space-y-5">
            {viewMode === 'spreadsheet' ? (
              <div className="rounded-2xl overflow-hidden border border-border bg-[#f8f9fa] text-slate-900 shadow-xs">
                <GoogleSheetGrid
                  sheet={currentRawSheet}
                  evaluated={evaluatedWorkbook[currentRawSheet.id] ?? {}}
                  onUpdateCell={handleUpdateRawCell}
                  priceHistory={DEFAULT_SYK_PRICE_HISTORY}
                />
              </div>
            ) : (
              <div>
                  {activeTab === 'overview' && (
                    <OverviewView
                      state={state.overview}
                      onChange={(overview) =>
                        setState((prev) =>
                          syncAcrossAllTabs(
                            { ...prev, overview },
                            {
                              ticker:
                                overview.symbol !== prev.overview.symbol
                                  ? overview.symbol
                                  : undefined,
                              dataDate:
                                overview.dataDate !== prev.overview.dataDate
                                  ? overview.dataDate
                                  : undefined,
                            }
                          )
                        )
                      }
                      onReset={resetAllCalculators}
                      onLiveTickerLoaded={handleApplyLiveTicker}
                    />
                  )}

                  {activeTab === 'dcf10' && (
                    <Dcf10View
                      state={state.dcf10}
                      onChange={(dcf10) =>
                        setState((prev) =>
                          syncAcrossAllTabs(
                            { ...prev, dcf10 },
                            {
                              ticker:
                                dcf10.company !== prev.dcf10.company
                                  ? dcf10.company
                                  : undefined,
                              dataDate:
                                dcf10.dataDate !== prev.dcf10.dataDate
                                  ? dcf10.dataDate
                                  : undefined,
                            }
                          )
                        )
                      }
                      onReset={resetAllCalculators}
                    />
                  )}

                  {activeTab === 'fcfMultiple' && (
                    <FcfMultipleView
                      state={state.fcfMultiple}
                      onChange={(fcfMultiple) =>
                        setState((prev) =>
                          syncAcrossAllTabs(
                            { ...prev, fcfMultiple },
                            {
                              ticker:
                                fcfMultiple.company !== prev.fcfMultiple.company
                                  ? fcfMultiple.company
                                  : undefined,
                              dataDate:
                                fcfMultiple.dataDate !== prev.fcfMultiple.dataDate
                                  ? fcfMultiple.dataDate
                                  : undefined,
                            }
                          )
                        )
                      }
                      onReset={resetAllCalculators}
                    />
                  )}

                  {activeTab === 'evEbitda' && (
                    <EvEbitdaView
                      state={state.evEbitda}
                      onChange={(evEbitda) =>
                        setState((prev) =>
                          syncAcrossAllTabs(
                            { ...prev, evEbitda },
                            {
                              ticker:
                                evEbitda.company !== prev.evEbitda.company
                                  ? evEbitda.company
                                  : undefined,
                              dataDate:
                                evEbitda.dataDate !== prev.evEbitda.dataDate
                                  ? evEbitda.dataDate
                                  : undefined,
                            }
                          )
                        )
                      }
                      onReset={resetAllCalculators}
                    />
                  )}

                  {activeTab === 'pe' && (
                    <PeView
                      state={state.pe}
                      onChange={(pe) =>
                        setState((prev) =>
                          syncAcrossAllTabs(
                            { ...prev, pe },
                            {
                              ticker:
                                pe.company !== prev.pe.company
                                  ? pe.company
                                  : undefined,
                              dataDate:
                                pe.dataDate !== prev.pe.dataDate
                                  ? pe.dataDate
                                  : undefined,
                            }
                          )
                        )
                      }
                      onReset={resetAllCalculators}
                    />
                  )}

                  {activeTab === 'dividends' && (
                    <DividendsView
                      state={state.dividends}
                      onChange={(dividends) =>
                        setState((prev) =>
                          syncAcrossAllTabs(
                            { ...prev, dividends },
                            {
                              ticker:
                                dividends.company !== prev.dividends.company
                                  ? dividends.company
                                  : undefined,
                              dataDate:
                                dividends.dataDate !== prev.dividends.dataDate
                                  ? dividends.dataDate
                                  : undefined,
                            }
                          )
                        )
                      }
                      onReset={resetAllCalculators}
                    />
                  )}

                  {activeTab === 'peterLynch' && (
                    <PeterLynchView
                      state={state.peterLynch}
                      onChange={(peterLynch) =>
                        setState((prev) =>
                          syncAcrossAllTabs(
                            { ...prev, peterLynch },
                            {
                              ticker:
                                peterLynch.ticker !== prev.peterLynch.ticker
                                  ? peterLynch.ticker
                                  : undefined,
                              dataDate:
                                peterLynch.dataDate !== prev.peterLynch.dataDate
                                  ? peterLynch.dataDate
                                  : undefined,
                            }
                          )
                        )
                      }
                      onReset={resetAllCalculators}
                    />
                  )}

                  {activeTab === 'multipleModels' && (
                    <MultipleModelsView
                      state={state.multipleModels}
                      onChange={(multipleModels) =>
                        setState((prev) =>
                          syncAcrossAllTabs(
                            { ...prev, multipleModels },
                            {
                              ticker:
                                multipleModels.targetTicker !==
                                prev.multipleModels.targetTicker
                                  ? multipleModels.targetTicker
                                  : undefined,
                            }
                          )
                        )
                      }
                      onReset={resetAllCalculators}
                    />
                  )}

                  {activeTab === 'randomMultiple' && (
                    <RandomMultipleView
                      state={state.randomMultiple}
                      onChange={(randomMultiple) =>
                        setState((prev) =>
                          syncAcrossAllTabs(
                            { ...prev, randomMultiple },
                            {
                              ticker:
                                randomMultiple.company !==
                                prev.randomMultiple.company
                                  ? randomMultiple.company
                                  : undefined,
                              dataDate:
                                randomMultiple.dataDate !==
                                prev.randomMultiple.dataDate
                                  ? randomMultiple.dataDate
                                  : undefined,
                            }
                          )
                        )
                      }
                      onReset={resetAllCalculators}
                    />
                  )}

                  {activeTab === 'stockValuation' && (
                    <StockValuationView
                      state={state.stockValuation}
                      linkedModels={liveSummary.linked}
                      onChange={(stockValuation) =>
                        setState((prev) =>
                          syncAcrossAllTabs(
                            { ...prev, stockValuation },
                            {
                              ticker:
                                stockValuation.ticker !==
                                prev.stockValuation.ticker
                                  ? stockValuation.ticker
                                  : undefined,
                              dataDate:
                                stockValuation.dataDate !==
                                prev.stockValuation.dataDate
                                  ? stockValuation.dataDate
                                  : undefined,
                            }
                          )
                        )
                      }
                      onReset={resetAllCalculators}
                      onNavigateTab={(tabId) => setActiveTab(tabId)}
                    />
                  )}
                </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
};

export default FairValueSuiteApp;
