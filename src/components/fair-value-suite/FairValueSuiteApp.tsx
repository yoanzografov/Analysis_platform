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
  Check,
  Sliders,
  X,
  Sun,
  Moon,
  Scale,
  BookOpen,
  Search,
  Loader2,
  Save,
  PlusCircle,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  CheckSquare,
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
import { DEFAULT_SYK_PRICE_HISTORY } from './engine/priceHistoryData';
import StockChecklistModal from '../StockChecklistModal';
import type { Stock } from '../../types';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  SavedStockCalculation,
  broadcastStockCalcSaved,
  formatCalcDateBg,
  loadSavedStockCalc,
  loadStockCalcCloud,
  normalizeCalcTicker,
  saveStockCalcCloud,
  saveStockCalcLocal,
} from '../../utils/stockCalcStorage';

export function stripSuiteForStorage(s: SuiteState): SuiteState {
  return {
    ...s,
    overview: {
      ...s.overview,
      priceHistory: [],
    },
  };
}

export function hydrateSavedSuiteState(raw: any): SuiteState {
  const def = createDefaultSuiteState();
  if (!raw || typeof raw !== 'object') return def;
  return {
    ...def,
    ...raw,
    overview: {
      ...def.overview,
      ...(raw.overview || {}),
      priceHistory: Array.isArray(raw.overview?.priceHistory)
        ? raw.overview.priceHistory
        : [],
    },
    dcf10: {
      ...def.dcf10,
      ...(raw.dcf10 || {}),
      scenarios: {
        optimistic: { ...def.dcf10.scenarios.optimistic, ...(raw.dcf10?.scenarios?.optimistic || {}) },
        average: { ...def.dcf10.scenarios.average, ...(raw.dcf10?.scenarios?.average || {}) },
        worst: { ...def.dcf10.scenarios.worst, ...(raw.dcf10?.scenarios?.worst || {}) },
      },
      weights: { ...def.dcf10.weights, ...(raw.dcf10?.weights || {}) },
      mcWeights: { ...def.dcf10.mcWeights, ...(raw.dcf10?.mcWeights || {}) },
    },
    fcfMultiple: {
      ...def.fcfMultiple,
      ...(raw.fcfMultiple || {}),
      scenarios: {
        optimistic: { ...def.fcfMultiple.scenarios.optimistic, ...(raw.fcfMultiple?.scenarios?.optimistic || {}) },
        average: { ...def.fcfMultiple.scenarios.average, ...(raw.fcfMultiple?.scenarios?.average || {}) },
        worst: { ...def.fcfMultiple.scenarios.worst, ...(raw.fcfMultiple?.scenarios?.worst || {}) },
      },
      weights: { ...def.fcfMultiple.weights, ...(raw.fcfMultiple?.weights || {}) },
      perShareWeights: { ...def.fcfMultiple.perShareWeights, ...(raw.fcfMultiple?.perShareWeights || {}) },
    },
    evEbitda: {
      ...def.evEbitda,
      ...(raw.evEbitda || {}),
      scenarios: {
        optimistic: { ...def.evEbitda.scenarios.optimistic, ...(raw.evEbitda?.scenarios?.optimistic || {}) },
        average: { ...def.evEbitda.scenarios.average, ...(raw.evEbitda?.scenarios?.average || {}) },
        worst: { ...def.evEbitda.scenarios.worst, ...(raw.evEbitda?.scenarios?.worst || {}) },
      },
      weights: { ...def.evEbitda.weights, ...(raw.evEbitda?.weights || {}) },
    },
    pe: {
      ...def.pe,
      ...(raw.pe || {}),
      scenarios: {
        optimistic: { ...def.pe.scenarios.optimistic, ...(raw.pe?.scenarios?.optimistic || {}) },
        average: { ...def.pe.scenarios.average, ...(raw.pe?.scenarios?.average || {}) },
        worst: { ...def.pe.scenarios.worst, ...(raw.pe?.scenarios?.worst || {}) },
      },
      weights: { ...def.pe.weights, ...(raw.pe?.weights || {}) },
    },
    dividends: {
      ...def.dividends,
      ...(raw.dividends || {}),
      scenarios: {
        optimistic: { ...def.dividends.scenarios.optimistic, ...(raw.dividends?.scenarios?.optimistic || {}) },
        average: { ...def.dividends.scenarios.average, ...(raw.dividends?.scenarios?.average || {}) },
        worst: { ...def.dividends.scenarios.worst, ...(raw.dividends?.scenarios?.worst || {}) },
      },
      weights: { ...def.dividends.weights, ...(raw.dividends?.weights || {}) },
      perShareWeights: { ...def.dividends.perShareWeights, ...(raw.dividends?.perShareWeights || {}) },
    },
    peterLynch: {
      ...def.peterLynch,
      ...(raw.peterLynch || {}),
    },
    multipleModels: {
      ...def.multipleModels,
      ...(raw.multipleModels || {}),
      enabledMultiples: {
        ...def.multipleModels.enabledMultiples!,
        ...(raw.multipleModels?.enabledMultiples || {}),
      },
    },
    randomMultiple: {
      ...def.randomMultiple,
      ...(raw.randomMultiple || {}),
      scenarios: {
        optimistic: { ...def.randomMultiple.scenarios.optimistic, ...(raw.randomMultiple?.scenarios?.optimistic || {}) },
        average: { ...def.randomMultiple.scenarios.average, ...(raw.randomMultiple?.scenarios?.average || {}) },
        worst: { ...def.randomMultiple.scenarios.worst, ...(raw.randomMultiple?.scenarios?.worst || {}) },
      },
      weights: { ...def.randomMultiple.weights, ...(raw.randomMultiple?.weights || {}) },
    },
    stockValuation: {
      ...def.stockValuation,
      ...(raw.stockValuation || {}),
      useLinkedModels: true,
      manualModels: {
        ...def.stockValuation.manualModels,
        ...(raw.stockValuation?.manualModels || {}),
      },
      modelWeights: {
        ...def.stockValuation.modelWeights,
        ...(raw.stockValuation?.modelWeights || {}),
      },
    },
  };
}

export type SheetTabId =
  | 'checklist'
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

export interface FairValueSuiteProps {
  initialTab?: SheetTabId;
  embedded?: boolean;
  startEmpty?: boolean;
  selectedTicker?: string;
  savedSuiteState?: Record<string, any> | null;
  currentUser?: any;
  platformStocks?: Stock[];
  baseCurrency?: 'USD' | 'EUR';
  onSaveFairValue?: (
    ticker: string,
    fairValue: number,
    priceOfCalc: number,
    suiteState?: SuiteState
  ) => void;
  onFairValueChange?: (summary: {
    ticker: string;
    fairValue: number | null;
    currentPrice: number | null;
    suiteState?: SuiteState;
  }) => void;
  onSaveChecklistToTable?: (stockData: Partial<Stock>) => void;
  onClose?: () => void;
}

const TABS: {
  id: SheetTabId;
  title: string;
  titleEn: string;
  shortTitle: string;
  subtitle: string;
  subtitleEn: string;
  iconColor: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  {
    id: 'overview',
    title: 'Overview & 10Y Price',
    titleEn: 'Overview & 10Y Price',
    shortTitle: 'Overview',
    subtitle: 'Пазарен профил и 10-годишна графика на цената',
    subtitleEn: 'Market profile & 10-year price chart',
    iconColor: 'text-emerald-400',
    icon: Activity,
  },
  {
    id: 'checklist',
    title: 'Check List',
    titleEn: 'Check List',
    shortTitle: 'Check List',
    subtitle: 'Качествен и фундаментален чеклист преди оценка',
    subtitleEn: 'Qualitative & fundamental pre-valuation checklist',
    iconColor: 'text-cyan-400',
    icon: CheckSquare,
  },
  {
    id: 'dcf10',
    title: 'DCF 10 Years',
    titleEn: 'DCF 10 Years',
    shortTitle: 'DCF 10Y',
    subtitle: 'Дисконтирани свободни парични потоци (10 г.)',
    subtitleEn: '10-year discounted free cash flow model',
    iconColor: 'text-indigo-400',
    icon: Calculator,
  },
  {
    id: 'fcfMultiple',
    title: 'FCF Multiple',
    titleEn: 'FCF Multiple',
    shortTitle: 'FCF Multiple',
    subtitle: 'Оценка чрез множител на свободния паричен поток',
    subtitleEn: 'Valuation via Free Cash Flow exit multiple',
    iconColor: 'text-emerald-400',
    icon: DollarSign,
  },
  {
    id: 'evEbitda',
    title: 'EV / EBITDA',
    titleEn: 'EV / EBITDA',
    shortTitle: 'EV/EBITDA',
    subtitle: 'Оценка чрез множител EV към EBITDA',
    subtitleEn: 'Valuation via EV to EBITDA multiple',
    iconColor: 'text-sky-400',
    icon: BarChart3,
  },
  {
    id: 'pe',
    title: 'P/E Multiple',
    titleEn: 'P/E Multiple',
    shortTitle: 'P/E Model',
    subtitle: 'Оценка чрез EPS и терминален P/E множител',
    subtitleEn: 'Valuation via EPS & terminal P/E multiple',
    iconColor: 'text-indigo-400',
    icon: TrendingUp,
  },
  {
    id: 'dividends',
    title: 'Dividends Model',
    titleEn: 'Dividends Model',
    shortTitle: 'Dividends Model',
    subtitle: 'Дисконтирани дивиденти и дивидент мултипъл',
    subtitleEn: 'Discounted dividends & dividend exit multiple',
    iconColor: 'text-cyan-400',
    icon: Sparkles,
  },
  {
    id: 'peterLynch',
    title: 'Peter Lynch',
    titleEn: 'Peter Lynch',
    shortTitle: 'Peter Lynch',
    subtitle: 'Формула на Питър Линч (Growth × EPS × PEG)',
    subtitleEn: 'Peter Lynch formula (Growth × EPS × PEG)',
    iconColor: 'text-purple-400',
    icon: Award,
  },
  {
    id: 'multipleModels',
    title: 'Peers Comps (EV/Rev • EV/EBITDA • P/E)',
    titleEn: 'Peers Comps (EV/Rev • EV/EBITDA • P/E)',
    shortTitle: 'Peers Comps',
    subtitle: 'Wall Street сравнителна оценка по EV/Revenue, EV/EBITDA и P/E',
    subtitleEn: 'Wall Street comparable company multiples (EV/Revenue, EV/EBITDA, P/E)',
    iconColor: 'text-amber-400',
    icon: Layers,
  },
  {
    id: 'randomMultiple',
    title: 'Random Multiple',
    titleEn: 'Random Multiple',
    shortTitle: 'Random Multiple',
    subtitle: 'Универсален модел с избран мултипъл (P/S, P/FCF)',
    subtitleEn: 'Universal custom multiple model (P/S, P/FCF)',
    iconColor: 'text-amber-400',
    icon: Sliders,
  },
  {
    id: 'stockValuation',
    title: 'Stock Valuation (Табло)',
    titleEn: 'Stock Valuation (Dashboard)',
    shortTitle: 'Stock Valuation',
    subtitle: 'Комбинирана оценка + 47 фундаментални показателя',
    subtitleEn: 'Composite Fair Value + weighted model dashboard',
    iconColor: 'text-indigo-400',
    icon: PieChart,
  },
];

export const FairValueSuiteApp: React.FC<FairValueSuiteProps> = ({
  initialTab = 'overview',
  embedded = false,
  startEmpty = false,
  selectedTicker,
  savedSuiteState,
  currentUser,
  platformStocks = [],
  baseCurrency = 'USD',
  onSaveFairValue,
  onFairValueChange,
  onSaveChecklistToTable,
  onClose,
}) => {
  const { tx, lang } = useLanguage();
  const [activeTab, setActiveTab] = useState<SheetTabId>(initialTab);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [showQuickSync, setShowQuickSync] = useState<boolean>(false);
  const [showGuide, setShowGuide] = useState<boolean>(false);
  const [syncToast, setSyncToast] = useState<string | null>(null);
  const [quickLoading, setQuickLoading] = useState<boolean>(false);
  const [lastLiveTickerData, setLastLiveTickerData] = useState<LiveTickerData | null>(null);
  const [checklistClearSignal, setChecklistClearSignal] = useState<number>(0);
  const [savedRecordForActive, setSavedRecordForActive] = useState<SavedStockCalculation | null>(() => {
    const sym = normalizeCalcTicker(selectedTicker || '');
    return sym ? loadSavedStockCalc(sym) : null;
  });
  const [checklistViewMode, setChecklistViewMode] = useState<'cards' | 'table'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'cards' : 'table'
  );
  const lastAutoLoadedTickerRef = useRef<string>('');
  const restoredSavedTickerRef = useRef<string>('');
  const tabsScrollRef = useRef<HTMLElement | null>(null);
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

  // Main Structured Investor State (prefers per-ticker saved calculation if available!)
  const [state, setState] = useState<SuiteState>(() => {
    if (startEmpty) {
      return createEmptySuiteState();
    }
    const targetSym = normalizeCalcTicker(selectedTicker || '');
    if (savedSuiteState && typeof savedSuiteState === 'object' && savedSuiteState.dcf10) {
      return hydrateSavedSuiteState(savedSuiteState);
    }
    if (targetSym) {
      const savedPerTicker = loadSavedStockCalc(targetSym);
      if (savedPerTicker?.modelStates?.suite && savedPerTicker.modelStates.suite.dcf10) {
        return hydrateSavedSuiteState(savedPerTicker.modelStates.suite);
      }
      return createEmptySuiteState();
    }
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SUITE);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.dcf10 && parsed.stockValuation) {
          const hydrated = hydrateSavedSuiteState(parsed);
          if ((parsed.overview?.symbol || '').toUpperCase() === 'SYK') {
            hydrated.overview.priceHistory = DEFAULT_SYK_PRICE_HISTORY;
          }
          return hydrated;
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
    state.evEbitda.scenarios.optimistic.baseMetric ?? null
  );
  const [quickDividend, setQuickDividend] = useState<number | null>(state.dividends.baseValue);
  const [quickCash, setQuickCash] = useState<number | null>(state.dcf10.cash ?? 0);
  const [quickDebt, setQuickDebt] = useState<number | null>(state.dcf10.totalDebt ?? 0);
  const [quickShareChange, setQuickShareChange] = useState<number | null>(
    state.dcf10.shareChangeRate ?? 0
  );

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
        setQuickEbitda(state.evEbitda.scenarios.optimistic.baseMetric ?? null);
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

  const handleApplyLiveTicker = (data: LiveTickerData) => {
    setLastLiveTickerData(data);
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
        peterLynch: (() => {
          const annualNi = Array.isArray(data.annualNetIncome)
            ? data.annualNetIncome
                .filter(
                  (r) =>
                    r &&
                    typeof r.year === 'number' &&
                    Number.isFinite(r.year) &&
                    typeof r.netIncomeK === 'number' &&
                    Number.isFinite(r.netIncomeK)
                )
                .sort((a, b) => a.year - b.year)
            : [];

          let years5 = prev.peterLynch.years5;
          let netIncome5: (number | null)[] = Array(6).fill(null);
          let growthRateInput: number | null = null;
          let netIncome10 = {
            startYear: new Date().getFullYear() - 10,
            values: Array<number | null>(11).fill(null),
          };

          if (annualNi.length >= 2) {
            const last6 = annualNi.slice(-6);
            const endYr = last6[last6.length - 1].year;
            const startYr5 = endYr - 5;
            const niMap = new Map<number, number>(annualNi.map((r) => [r.year, r.netIncomeK]));
            years5 = Array.from({ length: 6 }, (_, idx) => startYr5 + idx);
            netIncome5 = years5.map((yr) => (niMap.has(yr) ? niMap.get(yr)! : null));

            // Compute 5Y average YoY growth rate (matching ValueInvesting.io Peter Lynch 5%–25% cap)
            const yoyList: number[] = [];
            for (let i = 1; i < 6; i++) {
              const prevVal = netIncome5[i - 1];
              const curVal = netIncome5[i];
              if (prevVal !== null && prevVal !== 0 && curVal !== null) {
                yoyList.push((curVal - prevVal) / Math.abs(prevVal));
              }
            }
            if (yoyList.length > 0) {
              const rawAvgPct = (yoyList.reduce((acc, g) => acc + g, 0) / yoyList.length) * 100;
              // Classic Peter Lynch / ValueInvesting.io guardrails: floor 5%, cap 25%
              const clamped = Math.min(25, Math.max(5, rawAvgPct));
              growthRateInput = Number(clamped.toFixed(2));
            }

            // Also auto-fill 10Y Net Income history table (11 slots)
            const startYr10 = endYr - 10;
            netIncome10 = {
              startYear: startYr10,
              values: Array.from({ length: 11 }, (_, idx) => {
                const yr = startYr10 + idx;
                return niMap.has(yr) ? niMap.get(yr)! : null;
              }),
            };
          }

          return {
            ...prev.peterLynch,
            ticker: data.symbol,
            dataDate: data.dataDate,
            years5,
            netIncome5,
            growthRateInput,
            epsTtm: eps,
            peg: prev.peterLynch.peg && prev.peterLynch.peg > 0 ? prev.peterLynch.peg : 1,
            stockPrice: p,
            netIncome10,
          };
        })(),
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
  };

  // Keep saved-record indicator in sync whenever active ticker changes
  useEffect(() => {
    const sym = normalizeCalcTicker(state.overview.symbol || selectedTicker || '');
    if (!sym) {
      setSavedRecordForActive(null);
      return;
    }
    const localRec = loadSavedStockCalc(sym);
    setSavedRecordForActive(localRec);
  }, [state.overview.symbol, selectedTicker]);

  // Auto-restore saved calculation (local or Firestore cloud) when selectedTicker is passed;
  // only fetch fresh live defaults from Yahoo/SEC if NO saved calculation exists for that ticker yet.
  useEffect(() => {
    const clean = normalizeCalcTicker(selectedTicker || '');
    if (!clean) {
      if (startEmpty) {
        lastAutoLoadedTickerRef.current = '';
        restoredSavedTickerRef.current = '';
        setLastLiveTickerData(null);
        setSavedRecordForActive(null);
        setState(createEmptySuiteState());
        setChecklistClearSignal((n) => n + 1);
      }
      return;
    }

    // 1. If parent (StockCalcWindow) provided a newer savedSuiteState from cloud, hydrate it immediately
    if (savedSuiteState && typeof savedSuiteState === 'object' && savedSuiteState.dcf10) {
      const savedKey = `${clean}:${JSON.stringify(savedSuiteState.overview?.dataDate || '')}:${savedSuiteState.stockValuation?.currentPrice || ''}`;
      if (restoredSavedTickerRef.current !== savedKey) {
        restoredSavedTickerRef.current = savedKey;
        lastAutoLoadedTickerRef.current = clean;
        setState(hydrateSavedSuiteState(savedSuiteState));
        const localRec = loadSavedStockCalc(clean);
        if (localRec) setSavedRecordForActive(localRec);
      }
      return;
    }

    if (lastAutoLoadedTickerRef.current === clean) return;
    lastAutoLoadedTickerRef.current = clean;

    let active = true;
    const controller = new AbortController();

    const loadOrHydrate = async () => {
      // 2. Check localStorage per-ticker saved calculation first
      let bestSaved = loadSavedStockCalc(clean);

      // 3. Check Firestore cloud for a newer saved calculation across devices
      if (currentUser?.uid) {
        const remote = await loadStockCalcCloud(currentUser.uid, currentUser.email, clean);
        if (!active) return;
        if (remote?.modelStates?.suite && remote.modelStates.suite.dcf10) {
          const localTs = bestSaved?.updatedAt ? Date.parse(bestSaved.updatedAt) : 0;
          const remoteTs = remote.updatedAt ? Date.parse(remote.updatedAt) : 0;
          if (!bestSaved || remoteTs >= localTs) {
            saveStockCalcLocal(remote);
            bestSaved = remote;
          }
        }
      }

      if (!active) return;

      if (bestSaved?.modelStates?.suite && bestSaved.modelStates.suite.dcf10) {
        setSavedRecordForActive(bestSaved);
        setState(hydrateSavedSuiteState(bestSaved.modelStates.suite));
        const dtStr = bestSaved.updatedAt ? formatCalcDateBg(new Date(bestSaved.updatedAt)) : '';
        setSyncToast(
          tx(
            `📂 Заредена запазена калкулация за ${clean}${dtStr ? ` (от ${dtStr})` : ''} — готова за редакция`,
            `📂 Restored saved calculation for ${clean}${dtStr ? ` (${dtStr})` : ''} — ready to edit`
          )
        );
        setTimeout(() => setSyncToast(null), 4000);
        return;
      }

      // 4. No saved calculation yet — fetch live market data to populate fresh analysis
      setQuickLoading(true);
      try {
        const data = await fetchLiveTickerData(clean, controller.signal);
        if (!active) return;
        handleApplyLiveTicker(data);
      } catch {
        // Silently keep existing state if lookup fails or aborted
      } finally {
        if (active) setQuickLoading(false);
      }
    };

    void loadOrHydrate();

    return () => {
      active = false;
      controller.abort();
    };
  }, [selectedTicker, startEmpty, savedSuiteState, currentUser?.uid, currentUser?.email]);

  // Continuously notify parent (e.g. StockCalcWindow) of current composite Fair Value, Market Price & full SuiteState
  useEffect(() => {
    if (!onFairValueChange) return;
    const fv = liveSummary.master.averageFairValue;
    const px = state.stockValuation.currentPrice ?? state.overview.currentPrice;
    const sym = (state.overview.symbol || selectedTicker || '').trim().toUpperCase();
    onFairValueChange({
      ticker: sym,
      fairValue: typeof fv === 'number' && Number.isFinite(fv) && fv > 0 ? fv : null,
      currentPrice: typeof px === 'number' && Number.isFinite(px) && px > 0 ? px : null,
      suiteState: stripSuiteForStorage(state),
    });
  }, [
    onFairValueChange,
    liveSummary.master.averageFairValue,
    state,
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
      setSyncToast(`⚠️ ${err?.message || tx(`Не успях да заредя ${sym}`, `Failed to load ${sym}`)}`);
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
      tx(
        `✓ Данните за ${quickTicker} (${quickName}) бяха синхронизирани във всички 10 модела!`,
        `✓ Data for ${quickTicker} (${quickName}) synced across all 10 models!`
      )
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
    setLastLiveTickerData(null);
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
    setSyncToast(tx('✓ Всички 10 калкулатора бяха нулирани.', '✓ All 10 calculators have been reset.'));
    setTimeout(() => setSyncToast(null), 3500);
  };

  const activeChecklistStock = useMemo<Stock | null>(() => {
    const sym = (state.overview.symbol || selectedTicker || '').trim().toUpperCase();
    if (!sym) return null;
    const found = platformStocks.find((s) => s.ticker.toUpperCase() === sym);
    return {
      ...(found || ({} as Stock)),
      ticker: sym,
      companyName: state.overview.companyName || found?.companyName || sym,
      currentPrice: state.overview.currentPrice ?? found?.currentPrice ?? 0,
      low52: state.overview.low52 ?? found?.low52 ?? null,
      high52: state.overview.high52 ?? found?.high52 ?? null,
      marketCap:
        state.overview.marketCap != null && state.overview.marketCap > 0
          ? state.overview.marketCap * 1000
          : (found?.marketCap ?? null),
      peRatio: state.overview.peRatio ?? found?.peRatio ?? null,
      eps: state.overview.eps ?? found?.eps ?? null,
      sector: state.stockValuation.sector || found?.sector || '',
      industry: state.stockValuation.industry || found?.industry,
    } as Stock;
  }, [
    state.overview.symbol,
    state.overview.companyName,
    state.overview.currentPrice,
    state.overview.low52,
    state.overview.high52,
    state.overview.marketCap,
    state.overview.peRatio,
    state.overview.eps,
    state.stockValuation.sector,
    state.stockValuation.industry,
    selectedTicker,
    platformStocks,
  ]);

  return (
    <div className={`${embedded ? 'min-h-0' : 'min-h-screen'} bg-bg text-ink flex flex-col font-sans selection:bg-indigo-600/25 selection:text-slate-950 dark:selection:bg-indigo-500/40 dark:selection:text-white`}>
      <div className={`w-full max-w-[1680px] mx-auto ${embedded ? 'px-0 pt-0 pb-6' : 'px-4 md:px-6 pt-4 pb-8'} flex-1 flex flex-col space-y-3`}>
        {/* 1. TOP ACTION BAR (replaces Index Markets strip in embedded mode) */}
        <header className="flex flex-col gap-3">
          <div className="bg-card border border-border rounded-2xl px-3.5 py-2.5 shadow-xs flex items-center justify-between w-full flex-wrap gap-2.5">
            {/* Compact Live Composite Fair Value Pill */}
            <div className="flex items-center gap-2.5 flex-wrap text-xs tabular-nums">
              <span className="inline-flex items-center gap-1.5 font-mono font-extrabold uppercase tracking-wider text-xs text-ink dark:text-white">
                <Scale className="w-3.5 h-3.5 text-indigo-400" />
                <span>{state.overview.symbol || '—'}</span>
              </span>
              <span className="text-border">|</span>
              <span className="text-ink dark:text-white text-xs font-bold">Composite Fair Value:</span>
              {liveSummary.master.averageFairValue > 0 ? (
                <>
                  <span className="text-sm font-mono font-extrabold text-ink">
                    ${fmtNum(liveSummary.master.averageFairValue, 2)}
                  </span>
                  {liveSummary.master.underOverValued !== null && (
                    <span
                      className={`text-xs font-extrabold ${
                        liveSummary.master.underOverValued >= 0
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                      }`}
                    >
                      {fmtPct(liveSummary.master.underOverValued, 2)}
                    </span>
                  )}
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold ${
                      liveSummary.master.buySell === 'BUY'
                        ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                        : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                    }`}
                  >
                    {liveSummary.master.buySell}
                  </span>
                </>
              ) : (
                <span className="text-sm font-extrabold text-ink-faint">—</span>
              )}
              {savedRecordForActive?.modelStates?.suite && (
                <button
                  type="button"
                  onClick={() => {
                    if (savedRecordForActive?.modelStates?.suite) {
                      setState(hydrateSavedSuiteState(savedRecordForActive.modelStates.suite));
                      setSyncToast(
                        tx(
                          `📂 Заредена е запазената калкулация за ${savedRecordForActive.ticker}`,
                          `📂 Restored saved calculation for ${savedRecordForActive.ticker}`
                        )
                      );
                      setTimeout(() => setSyncToast(null), 3000);
                    }
                  }}
                  title={tx(
                    'Кликни, за да заредиш последно запазената калкулация за тази компания',
                    'Click to restore the last saved calculation for this company'
                  )}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-[10px] font-bold text-emerald-500 dark:text-emerald-300 cursor-pointer transition-colors"
                >
                  <Save className="w-3 h-3" />
                  <span>
                    {tx('Запазена', 'Saved')} ({formatCalcDateBg(new Date(savedRecordForActive.updatedAt))})
                  </span>
                </button>
              )}
            </div>

            {/* Action Controls */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onSaveFairValue ? (
                <button
                  type="button"
                  onClick={() => {
                    const sym = (state.overview.symbol || selectedTicker || '').trim().toUpperCase();
                    const fv = liveSummary.master.averageFairValue;
                    const px = state.stockValuation.currentPrice ?? state.overview.currentPrice ?? 0;
                    if (sym && typeof fv === 'number' && Number.isFinite(fv) && fv > 0) {
                      const cleanSuite = stripSuiteForStorage(state);
                      onSaveFairValue(sym, Number(fv.toFixed(2)), Number((px || 0).toFixed(2)), cleanSuite);
                      setSyncToast(
                        tx(
                          `✓ Fair Value ($${fmtNum(fv, 2)}) + всички 10 калкулатора за ${sym} са запазени!`,
                          `✓ Fair Value ($${fmtNum(fv, 2)}) + all 10 calculators for ${sym} saved!`
                        )
                      );
                      setTimeout(() => setSyncToast(null), 3500);
                    } else {
                      setSyncToast(
                        tx(
                          '⚠️ Заредете компания и валидна Fair Value стойност преди запис.',
                          '⚠️ Load a company and a valid Fair Value before saving.'
                        )
                      );
                      setTimeout(() => setSyncToast(null), 3500);
                    }
                  }}
                  className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-sm transition-all"
                  title={tx(
                    'Запази изчислената Fair Value и всички 10 калкулатора директно в Interactive Table и облака',
                    'Save the calculated Fair Value and all 10 calculators directly to Interactive Table and cloud'
                  )}
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{tx('Запази в таблицата', 'Save to Table')}</span>
                </button>
              ) : onSaveChecklistToTable ? (
                <button
                  type="button"
                  onClick={() => {
                    const sym = (state.overview.symbol || selectedTicker || '').trim().toUpperCase();
                    if (!sym) {
                      setSyncToast(
                        tx(
                          '⚠️ Моля, първо въведете тикер на компания.',
                          '⚠️ Please enter a company ticker first.'
                        )
                      );
                      setTimeout(() => setSyncToast(null), 3500);
                      return;
                    }
                    const px = state.stockValuation.currentPrice ?? state.overview.currentPrice ?? 0;
                    const fv =
                      typeof liveSummary.master.averageFairValue === 'number' &&
                      Number.isFinite(liveSummary.master.averageFairValue) &&
                      liveSummary.master.averageFairValue > 0
                        ? Number(liveSummary.master.averageFairValue.toFixed(2))
                        : null;
                    const diffPct = fv !== null && px > 0 ? Number((((fv - px) / px) * 100).toFixed(2)) : null;
                    const divYieldNum = parseFloat(String(state.overview.dividendYield || '').replace('%', '').trim());

                    // 1. Save/Update the summary row in Interactive Table
                    onSaveChecklistToTable({
                      ticker: sym,
                      companyName: state.overview.companyName || sym,
                      date: state.overview.dataDate || new Date().toISOString().split('T')[0],
                      currentPrice: px > 0 ? Number(px.toFixed(2)) : undefined,
                      priceOfCalc: px > 0 ? Number(px.toFixed(2)) : null,
                      fairPrice: fv,
                      difference: diffPct,
                      buySell:
                        diffPct !== null
                          ? diffPct >= 15
                            ? 'ПОКУПКА'
                            : diffPct <= -15
                            ? 'ПРОДАЖБА'
                            : 'ЗАДРЪЖ'
                          : 'ДРУГИ',
                      low52: state.overview.low52 ?? null,
                      high52: state.overview.high52 ?? null,
                      marketCap:
                        state.overview.marketCap != null && state.overview.marketCap > 0
                          ? Math.round(state.overview.marketCap * 1000)
                          : null,
                      peRatio: state.overview.peRatio ?? null,
                      eps: state.overview.eps ?? null,
                      sector: state.stockValuation.sector || undefined,
                      dividendYield: Number.isFinite(divYieldNum) ? divYieldNum : 0,
                    });

                    // 2. Persist the complete 10-model calculation snapshot per ticker (local + Firestore cloud)
                    const existingCalc = loadSavedStockCalc(sym);
                    const fullCalcRecord: SavedStockCalculation = {
                      ticker: sym,
                      companyName: state.overview.companyName || sym,
                      activeModelId: 'suite',
                      fairPrice: fv,
                      priceOfCalc: px > 0 ? Number(px.toFixed(2)) : null,
                      notes: existingCalc?.notes || '',
                      modelStates: {
                        ...(existingCalc?.modelStates || {}),
                        suite: stripSuiteForStorage(state),
                      },
                      updatedAt: new Date().toISOString(),
                    };
                    const savedLocal = saveStockCalcLocal(fullCalcRecord);
                    setSavedRecordForActive(savedLocal);
                    broadcastStockCalcSaved(savedLocal);
                    void saveStockCalcCloud(currentUser?.uid, currentUser?.email, savedLocal);

                    setSyncToast(
                      tx(
                        `✓ ${sym}${fv ? ` (Fair Value: $${fmtNum(fv, 2)})` : ''} + всички 10 калкулатора са запазени в Interactive Table!`,
                        `✓ ${sym}${fv ? ` (Fair Value: $${fmtNum(fv, 2)})` : ''} + all 10 calculators saved to Interactive Table!`
                      )
                    );
                    setTimeout(() => setSyncToast(null), 4000);
                  }}
                  className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-sm transition-all"
                  title={tx(
                    'Добави текущата компания и изчислената Fair Value в Interactive Table',
                    'Add the current company and calculated Fair Value to Interactive Table'
                  )}
                >
                  <PlusCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{tx('Добави към Таблицата', 'Add to Table')}</span>
                </button>
              ) : null}

              {/* Quick Company Sync Button */}
              <button
                type="button"
                onClick={openQuickSync}
                className={`h-9 px-3.5 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer border shadow-xs ${
                  showQuickSync
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-indigo-500 shadow-md shadow-indigo-600/30'
                    : 'bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-400 border-indigo-500/30'
                }`}
                title={tx(
                  'Въведи нова компания и синхронизирай основните ѝ данни във всички 10 модела едновременно',
                  'Enter a new company and sync its key data across all 10 models at once'
                )}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{tx('Нова компания', 'New Company')}</span>
              </button>

              {/* Global Clear All Button */}
              <button
                type="button"
                onClick={() => {
                  const sym = (state.overview.symbol || '').trim().toUpperCase();
                  if (
                    !sym ||
                    window.confirm(
                      tx(
                        `Сигурни ли сте, че искате да изчистите данните за ${sym} (Check List + всички 10 калкулатора)?`,
                        `Are you sure you want to clear all data for ${sym} (Check List + all 10 calculators)?`
                      )
                    )
                  ) {
                    resetAllCalculators();
                    setChecklistClearSignal((n) => n + 1);
                  }
                }}
                className="h-9 px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-400 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition-all"
                title={tx('Изчисти Check List и всички 10 калкулатора', 'Clear Check List and all 10 calculators')}
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>{tx('Изчисти', 'Clear')}</span>
              </button>

              {/* Theme Toggle (standalone only — embedded inherits main platform theme) */}
              {!embedded && (
                <button
                  type="button"
                  onClick={() => setIsDark((prev) => !prev)}
                  className="h-9 w-9 rounded-xl bg-card border border-border hover:bg-card-hover hover:border-indigo-500/30 text-ink-muted hover:text-ink transition-all duration-150 inline-flex items-center justify-center cursor-pointer shadow-xs shrink-0"
                  aria-label="Toggle theme"
                  title={
                    isDark
                      ? tx('Превключи към светла тема', 'Switch to light theme')
                      : tx('Превключи към тъмна тема', 'Switch to dark theme')
                  }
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
                title={tx('Цял екран', 'Fullscreen')}
              >
                {isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">
                  {isFullscreen ? tx('Изход', 'Exit') : tx('Цял екран', 'Fullscreen')}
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
                  <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wide text-ink">
                    {tx(
                      'Бърза Синхронизация на Компания във Всички 10 Модела',
                      'Quick Company Sync Across All 10 Models'
                    )}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowQuickSync(false)}
                  className="text-ink-faint hover:text-ink text-xs font-bold cursor-pointer"
                >
                  {tx('✕ Затвори', '✕ Close')}
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 text-xs">
                <div>
                  <span className="text-xs font-bold text-ink dark:text-white block mb-1">
                    {tx('Тикър (Symbol)', 'Ticker (Symbol)')}
                  </span>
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
                      title={tx('Зареди автоматично от Yahoo Finance', 'Auto-load from Yahoo Finance')}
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
                  <span className="text-xs font-bold text-ink dark:text-white block mb-1">
                    {tx('Име на компания', 'Company Name')}
                  </span>
                  <YellowTextInput
                    value={quickName}
                    onChange={setQuickName}
                    className="w-full"
                  />
                </div>
                <div>
                  <span className="text-xs font-bold text-ink dark:text-white block mb-1">
                    {tx('Текуща цена ($)', 'Current Price ($)')}
                  </span>
                  <YellowNumberInput
                    value={quickPrice}
                    onChange={setQuickPrice}
                    prefix="$"
                    className="w-full"
                  />
                </div>
                <div>
                  <span className="text-xs font-bold text-ink dark:text-white block mb-1">
                    {tx('Акции (Shares в хил. K)', 'Shares (in thousands K)')}
                  </span>
                  <YellowNumberInput
                    value={quickShares}
                    onChange={setQuickShares}
                    className="w-full"
                  />
                </div>
                <div>
                  <span className="text-xs font-bold text-ink dark:text-white block mb-1">EPS (TTM $)</span>
                  <YellowNumberInput
                    value={quickEps}
                    onChange={setQuickEps}
                    prefix="$"
                    className="w-full"
                  />
                </div>
                <div>
                  <span className="text-xs font-bold text-ink dark:text-white block mb-1">
                    {tx('Дивидент / акция ($)', 'Dividend / Share ($)')}
                  </span>
                  <YellowNumberInput
                    value={quickDividend}
                    onChange={setQuickDividend}
                    prefix="$"
                    className="w-full"
                  />
                </div>
                <div>
                  <span className="text-xs font-bold text-ink dark:text-white block mb-1">
                    {tx('Free Cash Flow (в хил. K)', 'Free Cash Flow (in K)')}
                  </span>
                  <YellowNumberInput
                    value={quickFcf}
                    onChange={setQuickFcf}
                    className="w-full"
                  />
                </div>
                <div>
                  <span className="text-xs font-bold text-ink dark:text-white block mb-1">
                    {tx('EBITDA (в хил. K)', 'EBITDA (in K)')}
                  </span>
                  <YellowNumberInput
                    value={quickEbitda}
                    onChange={setQuickEbitda}
                    className="w-full"
                  />
                </div>
                <div>
                  <span className="text-xs font-bold text-emerald-400 block mb-1">
                    {tx('Кеш / Cash (в хил. K)', 'Cash (in K)')}
                  </span>
                  <YellowNumberInput
                    value={quickCash}
                    onChange={setQuickCash}
                    className="w-full"
                  />
                </div>
                <div>
                  <span className="text-xs font-bold text-rose-400 block mb-1">
                    {tx('Общ дълг / Debt (K)', 'Total Debt (in K)')}
                  </span>
                  <YellowNumberInput
                    value={quickDebt}
                    onChange={setQuickDebt}
                    className="w-full"
                  />
                </div>
                <div className="col-span-2">
                  <span className="text-xs font-bold text-indigo-400 block mb-1">
                    {tx(
                      'Промяна акции / год. (− Buyback / + Dilution)',
                      'Share Change / yr (− Buyback / + Dilution)'
                    )}
                  </span>
                  <YellowPercentInput
                    value={quickShareChange}
                    onChange={setQuickShareChange}
                    className="w-full"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-ink-faint">
                  {lang === 'en' ? (
                    <>
                      💡 All volume figures (Shares, FCF, EBITDA, Cash, Debt) are entered in <strong>thousands (K)</strong> — just like in Yahoo Finance!
                    </>
                  ) : (
                    <>
                      💡 Всички обемни числа (Акции, FCF, EBITDA, Кеш, Дълг) се въвеждат в <strong>хиляди (K)</strong> — точно както са в Yahoo Finance!
                    </>
                  )}
                </span>
                <button
                  type="button"
                  onClick={handleApplyQuickCompany}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold text-xs uppercase tracking-wider cursor-pointer shadow-md shadow-indigo-600/30"
                >
                  {tx('⚡ Приложи във всички 10 модела', '⚡ Apply to All 10 Models')}
                </button>
              </div>
            </div>
          )}

          {syncToast && (
            <div className="px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-bold flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{syncToast}</span>
            </div>
          )}

          {/* 2. SINGLE-ROW HORIZONTAL CALCULATORS BAR (Stock Check List -> Overview -> 10 models left-to-right with scroll) */}
          <div className="bg-card border border-border rounded-2xl px-2.5 py-2 shadow-xs flex items-center gap-2">
            <button
              type="button"
              onClick={() => tabsScrollRef.current?.scrollBy({ left: -260, behavior: 'smooth' })}
              className="h-7 w-7 rounded-lg bg-bg hover:bg-card-hover border border-border/70 text-ink-muted hover:text-ink inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              title={tx('Превърти наляво', 'Scroll left')}
              aria-label="Scroll calculators left"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            <nav
              ref={tabsScrollRef}
              onWheel={(e) => {
                if (tabsScrollRef.current && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                  tabsScrollRef.current.scrollLeft += e.deltaY;
                }
              }}
              className="flex-1 min-w-0 flex items-center flex-nowrap gap-1.5 overflow-x-auto scroll-smooth pb-0.5"
            >
              {TABS.map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                const hasEvEbitdaMissingMultiple =
                  t.id === 'evEbitda' &&
                  (['optimistic', 'average', 'worst'] as const).some((k) => {
                    const m = state.evEbitda.scenarios[k]?.terminalParam;
                    return m === null || m === undefined || m <= 0;
                  });
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    title={
                      hasEvEbitdaMissingMultiple
                        ? tx(
                            'Сигнал: Полето EBITDA Multiple (EV/EBITDA) не е попълнено!',
                            'Alert: EBITDA Multiple (EV/EBITDA) field is not filled!'
                          )
                        : tx(t.subtitle, t.subtitleEn)
                    }
                    className={`px-3 py-1.5 rounded-xl text-xs uppercase font-sans transition-all cursor-pointer flex items-center gap-1.5 border shrink-0 group ${
                      active
                        ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-indigo-500 shadow-sm shadow-indigo-600/30 font-extrabold'
                        : 'bg-bg/60 hover:bg-indigo-500/10 text-ink-muted hover:text-ink border-border/60 hover:border-indigo-500/30 font-bold'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                        active
                          ? 'text-white'
                          : `${t.iconColor} group-hover:scale-110`
                      }`}
                    />
                    <span className="whitespace-nowrap">{t.shortTitle}</span>
                    {hasEvEbitdaMissingMultiple && (
                      <span
                        className="w-2 h-2 rounded-full bg-rose-500 ring-2 ring-rose-500/30 animate-pulse shrink-0"
                        aria-label={tx('Липсва EBITDA Multiple', 'Missing EBITDA Multiple')}
                      />
                    )}
                  </button>
                );
              })}
            </nav>

            <button
              type="button"
              onClick={() => tabsScrollRef.current?.scrollBy({ left: 260, behavior: 'smooth' })}
              className="h-7 w-7 rounded-lg bg-bg hover:bg-card-hover border border-border/70 text-ink-muted hover:text-ink inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              title={tx('Превърти надясно', 'Scroll right')}
              aria-label="Scroll calculators right"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* 3. FULL-WIDTH CALCULATOR CONTENT AREA */}
        <div className="flex flex-col w-full flex-1">
          <main className="w-full min-w-0 space-y-5">
              <div>
                  {activeTab === 'checklist' && (
                    <StockChecklistModal
                      isOpen={true}
                      embedded={true}
                      onClose={() => setActiveTab('overview')}
                      stock={activeChecklistStock}
                      liveTickerData={lastLiveTickerData}
                      clearSignal={checklistClearSignal}
                      externalViewMode={checklistViewMode}
                      stocks={platformStocks}
                      baseCurrency={baseCurrency === 'EUR' ? 'EUR' : 'USD'}
                      onSaveToTable={onSaveChecklistToTable}
                      onLiveTickerLoaded={handleApplyLiveTicker}
                    />
                  )}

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
          </main>

          {/* 4. BOTTOM INSTRUCTIONS SECTION */}
          <section className="mt-5 pt-4 border-t border-border/70 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowGuide((prev) => !prev);
                    setShowQuickSync(false);
                  }}
                  className={`h-9 px-3.5 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer border shadow-xs ${
                    showGuide
                      ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-indigo-500 shadow-md shadow-indigo-600/30'
                      : 'bg-card hover:bg-indigo-500/10 text-indigo-400 border-indigo-500/30'
                  }`}
                  title={tx(
                    'Точни инструкции къде какво се попълва и откъде се взимат числата',
                    'Step-by-step instructions on what to fill in and where to find the numbers'
                  )}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>
                    {showGuide
                      ? tx('Скрий Инструкция', 'Hide Guide')
                      : tx('Инструкция: Къде какво се попълва', 'Guide: What to Fill In')}
                  </span>
                </button>

                {activeTab === 'checklist' && (
                  <div className="h-9 flex items-center bg-card border border-border rounded-xl p-0.5 text-xs font-bold shrink-0 shadow-xs">
                    <button
                      type="button"
                      onClick={() => setChecklistViewMode('cards')}
                      className={`h-full px-2.5 rounded-lg transition-all cursor-pointer flex items-center gap-1 ${
                        checklistViewMode === 'cards'
                          ? 'bg-indigo-600 text-white font-extrabold shadow-xs'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                      title={tx(
                        'Преглед като адаптивни мобилни карти (без скрити елементи)',
                        'View as responsive cards (no hidden elements)'
                      )}
                    >
                      <span>📱</span>
                      <span className="text-xs">{tx('Карти', 'Cards')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setChecklistViewMode('table')}
                      className={`h-full px-2.5 rounded-lg transition-all cursor-pointer flex items-center gap-1 ${
                        checklistViewMode === 'table'
                          ? 'bg-indigo-600 text-white font-extrabold shadow-xs'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                      title={tx(
                        'Преглед като класическа електронна таблица',
                        'View as classic spreadsheet table'
                      )}
                    >
                      <span>📊</span>
                      <span className="text-xs">{tx('Таблица', 'Table')}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {showGuide && (
              <div className="bg-card border border-emerald-500/40 rounded-2xl p-4 sm:p-5 shadow-lg space-y-3.5 text-xs">
                <div className="flex items-center justify-between border-b border-border pb-2.5">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-sm font-extrabold uppercase tracking-wide text-ink">
                      {tx(
                        'Точна Инструкция: Къде какво се попълва (Стъпка по стъпка)',
                        'Step-by-Step Guide: What to Fill In & Where to Find the Data'
                      )}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowGuide(false)}
                    className="text-ink-faint hover:text-ink font-bold cursor-pointer"
                  >
                    {tx('✕ Затвори', '✕ Close')}
                  </button>
                </div>

                <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-ink-muted leading-relaxed">
                  {lang === 'en' ? (
                    <>
                      <strong className="text-indigo-400">Golden Rule for Units:</strong> All per-share figures (<strong className="text-ink">Price, EPS, Dividend</strong>) are entered in <strong className="text-ink">dollars ($)</strong>. All total amounts (<strong className="text-ink">Shares, Market Cap, FCF, EBITDA, Cash, Debt</strong>) are entered in <strong className="text-ink">thousands (K)</strong> — exactly as shown in <em>Yahoo Finance → Financials</em> (if taking numbers from <em>StockAnalysis</em> in millions, simply append <code>000</code>).
                    </>
                  ) : (
                    <>
                      <strong className="text-indigo-400">Златно правило за мерните единици:</strong> Всички цени на акция (<strong className="text-ink">Цена, EPS, Дивидент</strong>) се въвеждат в <strong className="text-ink">долари ($)</strong>. Всички общи суми (<strong className="text-ink">Акции, Market Cap, FCF, EBITDA, Кеш, Дълг</strong>) се въвеждат в <strong className="text-ink">хиляди (K)</strong> — точно както излизат в <em>Yahoo Finance → Financials</em> (ако взимате от <em>StockAnalysis</em>, където са в милиони, просто добавете <code>000</code>).
                    </>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div className="bg-bg/70 border border-border rounded-xl p-3 space-y-1.5">
                    <div className="font-extrabold text-indigo-400 uppercase text-xs">
                      {tx('Стъпка 1 — Бутон „Нова компания“', 'Step 1 — "New Company" Button')}
                    </div>
                    <p className="text-ink-muted leading-relaxed">
                      {lang === 'en' ? (
                        <>
                          Enter once: <strong>Ticker, Price ($), Shares (K), EPS ($), Dividend ($), FCF (K), EBITDA (K)</strong> + optional <strong>Cash (K), Debt (K), and Share Change %</strong>. One click populates all 10 models!
                        </>
                      ) : (
                        <>
                          Въвеждаш веднъж: <strong>Тикър, Цена ($), Акции (K), EPS ($), Дивидент ($), FCF (K), EBITDA (K)</strong> + опционално <strong>Кеш (K), Дълг (K) и Промяна акции %</strong>. С 1 клик се попълват всички 10 модела!
                        </>
                      )}
                    </p>
                  </div>
                  <div className="bg-bg/70 border border-border rounded-xl p-3 space-y-1.5">
                    <div className="font-extrabold text-emerald-400 uppercase text-xs">1. DCF 10Y & 2. FCF Multiple</div>
                    <p className="text-ink-muted leading-relaxed">
                      {lang === 'en' ? (
                        <>
                          • <strong>FCF (K):</strong> Yahoo Finance → Cash Flow → <em>Free Cash Flow (TTM)</em>.<br />
                          • <strong>Discount Rate:</strong> <code>10%–12%</code> (your required annual return).<br />
                          • <strong>Growth 1–5Y / 5–10Y:</strong> realistic growth rate.<br />
                          • <strong>Perpetual Growth (DCF):</strong> <code>2.5%–3%</code> (GDP growth).<br />
                          • <strong>FCF Multiple:</strong> historical <em>Price/FCF</em> (e.g. <code>15x / 12x / 8x</code>).
                        </>
                      ) : (
                        <>
                          • <strong>FCF (K):</strong> Yahoo Finance → Cash Flow → <em>Free Cash Flow (TTM)</em>.<br />
                          • <strong>Discount Rate:</strong> <code>10%–12%</code> (желаната ти годишна доходност).<br />
                          • <strong>Growth 1–5Y / 5–10Y:</strong> реалистичен темп на растеж.<br />
                          • <strong>Perpetual Growth (DCF):</strong> <code>2.5%–3%</code> (ръст на БВП).<br />
                          • <strong>FCF Multiple:</strong> историческия <em>Price/FCF</em> (напр. <code>15x / 12x / 8x</code>).
                        </>
                      )}
                    </p>
                  </div>
                  <div className="bg-bg/70 border border-border rounded-xl p-3 space-y-1.5">
                    <div className="font-extrabold text-sky-400 uppercase text-xs">
                      {tx('3. EV/EBITDA & Баланс (Кеш / Дълг)', '3. EV/EBITDA & Balance Sheet (Cash / Debt)')}
                    </div>
                    <p className="text-ink-muted leading-relaxed">
                      {lang === 'en' ? (
                        <>
                          • <strong>EBITDA (K):</strong> Yahoo Finance → Income Statement → <em>EBITDA (TTM)</em>.<br />
                          • <strong>Cash & Total Debt (K):</strong> Balance Sheet → <em>Cash & Short Term Inv.</em> and <em>Total Debt</em> (crucial for EV/EBITDA!).<br />
                          • <strong>EBITDA Multiple:</strong> historical <em>EV/EBITDA</em> (e.g. <code>20x / 16x / 12x</code>).
                        </>
                      ) : (
                        <>
                          • <strong>EBITDA (K):</strong> Yahoo Finance → Income Statement → <em>EBITDA (TTM)</em>.<br />
                          • <strong>Кеш & Общ дълг (K):</strong> Balance Sheet → <em>Cash & Short Term Inv.</em> и <em>Total Debt</em> (изключително важно при EV/EBITDA!).<br />
                          • <strong>EBITDA Multiple:</strong> историческия <em>EV/EBITDA</em> (напр. <code>20x / 16x / 12x</code>).
                        </>
                      )}
                    </p>
                  </div>
                  <div className="bg-bg/70 border border-border rounded-xl p-3 space-y-1.5">
                    <div className="font-extrabold text-indigo-400 uppercase text-xs">4. P/E Model & 5. Dividends Model</div>
                    <p className="text-ink-muted leading-relaxed">
                      {lang === 'en' ? (
                        <>
                          • <strong>P/E Model:</strong> enter <strong>EPS (TTM $)</strong> and expected P/E multiples in Year 10 (e.g. <code>25x / 18x / 12x</code>).<br />
                          • <strong>Dividends Model:</strong> enter <strong>Annual Dividend / Share ($)</strong> and <em>Dividend Multiple = 100 / avg Div Yield %</em> (e.g. at 2.5% yield → <code>40x</code>).
                        </>
                      ) : (
                        <>
                          • <strong>P/E Model:</strong> попълваш <strong>EPS (TTM $)</strong> и очаквани P/E множители след 10 г. (напр. <code>25x / 18x / 12x</code>).<br />
                          • <strong>Dividends Model:</strong> попълваш <strong>Годишен дивидент / акция ($)</strong> и <em>Dividend Multiple = 100 / среден Div Yield %</em> (напр. при 2.5% yield → <code>40x</code>).
                        </>
                      )}
                    </p>
                  </div>
                  <div className="bg-bg/70 border border-border rounded-xl p-3 space-y-1.5">
                    <div className="font-extrabold text-amber-400 uppercase text-xs">
                      {tx('Промяна на акциите (Buybacks %)', 'Share Count Change (Buybacks %)')}
                    </div>
                    <p className="text-ink-muted leading-relaxed">
                      {lang === 'en' ? (
                        <>
                          From <em>StockAnalysis → Income Statement → Shares Change (YoY)</em>:<br />
                          • <strong>Negative (−2%)</strong> = company buys back shares (raises Fair Value per share).<br />
                          • <strong>Positive (+2%)</strong> = company issues new shares / dilution (lowers Fair Value per share).
                        </>
                      ) : (
                        <>
                          От <em>StockAnalysis → Income Statement → Shares Change (YoY)</em>:<br />
                          • <strong>Отрицателно (−2%)</strong> = компанията изкупува обратно акции (вдига справедливата цена).<br />
                          • <strong>Положително (+2%)</strong> = печата нови акции (сваля цената).
                        </>
                      )}
                    </p>
                  </div>
                  <div className="bg-bg/70 border border-border rounded-xl p-3 space-y-1.5">
                    <div className="font-extrabold text-purple-400 uppercase text-xs">
                      {tx('Финал — Stock Valuation (Тегла)', 'Final — Stock Valuation (Weights)')}
                    </div>
                    <p className="text-ink-muted leading-relaxed">
                      {lang === 'en' ? (
                        <>
                          Open <strong>Stock Valuation</strong> (last tab), toggle on the models that fit the sector, adjust weights to total <strong>100%</strong> (or use <strong>Presets</strong>), and get the final weighted Fair Value!
                        </>
                      ) : (
                        <>
                          Отваряш <strong>Stock Valuation</strong> (последен таб), включваш моделите, които пасват на сектора, нагласяш теглата да са <strong>100%</strong> (или ползваш <strong>Пресети</strong>) и получаваш крайната претеглена справедлива цена!
                        </>
                      )}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

export default FairValueSuiteApp;
