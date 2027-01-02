import React, { useState, useEffect, useRef, useMemo, Suspense, lazy } from 'react';
import { Stock, MarketIndex, PriceAlert, NotificationLog, TableFilter, PortfolioPosition, PortfolioTransaction, PortfolioDividendRecord } from './types';
import { consolidatePositions } from './utils/portfolioCalculations';
import { RAW_SPREADSHEET_CSV, parseCSVData } from './data/initialStocks';
import IndicesStrip from './components/IndicesStrip';
import { getSectorForStock, formatDividend } from './utils/sectorHelper';
import CsvUploader from './components/CsvUploader';
import BentoCharts from './components/BentoCharts';
const PriceAlertPlanner = lazy(() => import('./components/PriceAlertPlanner'));
const PortfolioTracker = lazy(() => import('./components/PortfolioTracker'));
import MarketSummaryWidgets from './components/MarketSummaryWidgets';
import MorningBriefingCard from './components/MorningBriefingCard';
import HomeLandingView from './components/HomeLandingView';
const EtfExplorerView = lazy(() => import('./components/EtfExplorerView'));
const AiEquityResearchView = lazy(() => import('./components/AiEquityResearchView'));
const StockTable = lazy(() => import('./components/StockTable'));
const CompanyNewsContainer = lazy(() => import('./components/CompanyNewsContainer'));
import ThemeToggle from './components/ThemeToggle';
import LanguageToggle from './components/LanguageToggle';
import { useLanguage } from './contexts/LanguageContext';
import { DisplayCurrency, FxRates, DEFAULT_FX_RATES, fetchLiveFxRates } from './utils/currencyConverter';
import { db, auth } from './lib/firebase';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { AuthModal } from './components/AuthModal';
import { LandingAuthGate } from './components/LandingAuthGate';
const EconomicCalendarModal = lazy(() => import('./components/EconomicCalendarModal'));
import DataSourcesStatusPill from './components/DataSourcesStatusPill';
const CommandPaletteModal = lazy(() => import('./components/CommandPaletteModal'));
const RoiCalculatorModal = lazy(() => import('./components/RoiCalculatorModal'));
const InvestmentCalculatorModal = lazy(() => import('./components/InvestmentCalculatorModal'));
const ProfitCalculatorModal = lazy(() => import('./components/ProfitCalculatorModal'));
const FairValueCalculatorModal = lazy(() => import('./components/FairValueCalculatorModal'));
const FairValueSuiteApp = lazy(() =>
  import('./components/fair-value-suite/FairValueSuiteApp').then((m) => ({ default: m.FairValueSuiteApp }))
);
const DcfCalculatorModal = lazy(() => import('./components/DcfCalculatorModal'));
const DividendCalculatorModal = lazy(() => import('./components/DividendCalculatorModal'));
const InflationCalculatorModal = lazy(() => import('./components/InflationCalculatorModal'));
import StockChecklistModal, { syncChecklistsWithCloud } from './components/StockChecklistModal';
const FinancialFlagsModal = lazy(() => import('./components/FinancialFlagsModal'));
const PercentCalculatorModal = lazy(() => import('./components/PercentCalculatorModal'));
import WelcomeQuoteModal from './components/WelcomeQuoteModal';
const StockAnalysisExplorer = lazy(() => import('./components/StockAnalysisExplorer'));
const StocksHubContainer = lazy(() => import('./components/stocks-hub/StocksHubContainer'));
const StockComparisonView = lazy(() => import('./components/stocks-hub/StockComparisonView'));
const StockCalcWindow = lazy(() => import('./components/StockCalcWindow'));
import type { StocksHubSubView } from './components/stocks-hub/types';
import StockAnalysisSearchCombobox from './components/StockAnalysisSearchCombobox';
import { calculateBuySellStatus, calculateSignalStatus, calculateDifference } from './utils/stockCalculations';
import { subscribeStockCalcSync, normalizeCalcTicker, loadAllStockCalcsCloud } from './utils/stockCalcStorage';
import { 
  Home,
  Table,
  Save,
  Building2, 
  Download, 
  Bell, 
  Briefcase,
  Newspaper,
  Sparkles,
  ShieldCheck,
  Play, 
  Calendar,
  Square, 
  CheckSquare,
  RefreshCw,
  Settings2,
  ChevronDown,
  ArchiveRestore,
  Trash2,
  Layers,
  Info,
  FileSpreadsheet,
  X,
  ExternalLink,
  ArrowLeft,
  Wrench,
  Cloud,
  Lock,
  LogOut,
  User as UserIcon,
  HelpCircle,
  Calculator,
  TrendingUp,
  PieChart,
  Database,
  Compass,
  Percent,
  Scale,
  BarChart2,
  Flame,
  Search,
  DollarSign,
  ArrowLeftRight
} from 'lucide-react';

export default function App() {
  const { lang, locale, tx } = useLanguage();
  // Primary datasets
  const [stocks, setStocks] = useState<Stock[]>(() => {
    try {
      const saved = localStorage.getItem('user_portfolio_stocks');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.error('Error loading stocks from localStorage', e);
    }
    return [];
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);

 const [indices, setIndices] = useState<MarketIndex[]>([]);
 const [isLoaded, setIsLoaded] = useState(false);
 const [showNewUserModal, setShowNewUserModal] = useState(false);
 const [confirmRestore, setConfirmRestore] = useState(false);
 
 // Real-time Simulation & Tick Engine
 const [isSimulating, setIsSimulating] = useState(false);
 
 // Real-time Live Quotes Auto-Update Engine
 const [isFetchingLivePrices, setIsFetchingLivePrices] = useState(false);
 const [isAutoLiveRefresh, setIsAutoLiveRefresh] = useState(true);
 const [lastQuotesUpdatedAt, setLastQuotesUpdatedAt] = useState<Date | null>(null);
 const [quotesVerifiedCount, setQuotesVerifiedCount] = useState<number>(0);
 const [quotesSyncError, setQuotesSyncError] = useState<string | null>(null);
 const [isSettingsMenuOpen, setIsSettingsMenuOpen] = useState(false);
 const [isUsefulLinksMenuOpen, setIsUsefulLinksMenuOpen] = useState(false);
 const settingsMenuRef = useRef<HTMLDivElement>(null);
 const usefulLinksMenuRef = useRef<HTMLDivElement>(null);

 useEffect(() => {
   const handleClickOutside = (e: MouseEvent) => {
     const target = e.target as HTMLElement | null;
     if (
       settingsMenuRef.current &&
       !settingsMenuRef.current.contains(e.target as Node) &&
       !target?.closest?.('[data-settings-menu="true"]')
     ) {
       setIsSettingsMenuOpen(false);
     }
     if (usefulLinksMenuRef.current && !usefulLinksMenuRef.current.contains(e.target as Node)) {
       setIsUsefulLinksMenuOpen(false);
     }
   };
   document.addEventListener('mousedown', handleClickOutside);
   return () => document.removeEventListener('mousedown', handleClickOutside);
 }, []);

 const [showEconomicCalendarModal, setShowEconomicCalendarModal] = useState(false);
 const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);

 useEffect(() => {
   const onGlobalKey = (e: KeyboardEvent) => {
     if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
       e.preventDefault();
       setIsCommandPaletteOpen(prev => !prev);
     }
   };
   window.addEventListener('keydown', onGlobalKey);
   return () => window.removeEventListener('keydown', onGlobalKey);
 }, []);
 const [isCsvUploaderOpen, setIsCsvUploaderOpen] = useState(false);
 const [isSidebarToolsOpen, setIsSidebarToolsOpen] = useState(false);
 const [isSidebarFairValueOpen, setIsSidebarFairValueOpen] = useState(false);
 const [isSidebarOtherOpen, setIsSidebarOtherOpen] = useState(false);

 type StandaloneToolId = 'percent' | 'profit' | 'roi' | 'investment' | 'dividend' | 'inflation';
 const detectStandaloneTool = (rawHash: string): StandaloneToolId | null => {
   const h = (rawHash || '').toLowerCase();
   if (h.includes('percent-calculator') || h.includes('percentage-calculator') || h.includes('pctdifference')) return 'percent';
   if (h.includes('stock-profit-calculator')) return 'profit';
   if (h.includes('cagr-calculator') || h.includes('roi-calculator')) return 'roi';
   if (h.includes('investment-calculator')) return 'investment';
   if (h.includes('dividend-calculator')) return 'dividend';
   if (h.includes('inflation-calculator')) return 'inflation';
   return null;
 };
 const detectStockCalcTicker = (rawHash: string): string | null => {
   const raw = (rawHash || '').replace(/^#/, '');
   if (!raw.toLowerCase().startsWith('stock-calc')) return null;
   const qIdx = raw.indexOf('?');
   if (qIdx !== -1) {
     const params = new URLSearchParams(raw.slice(qIdx + 1));
     const t = params.get('ticker');
     if (t && t.trim()) return normalizeCalcTicker(t);
   }
   const slashParts = raw.split('?')[0].split('/');
   if (slashParts[1] && slashParts[1].trim()) return normalizeCalcTicker(decodeURIComponent(slashParts[1]));
   return null;
 };
 const [stockCalcTicker, setStockCalcTicker] = useState<string | null>(() =>
   typeof window !== 'undefined' ? detectStockCalcTicker(window.location.hash) : null
 );
 const [standaloneTool, setStandaloneTool] = useState<StandaloneToolId | null>(() =>
   typeof window !== 'undefined' ? detectStandaloneTool(window.location.hash) : null
 );

 useEffect(() => {
   const onHash = () => {
     setStandaloneTool(detectStandaloneTool(window.location.hash));
     setStockCalcTicker(detectStockCalcTicker(window.location.hash));
   };
   window.addEventListener('hashchange', onHash);
   return () => window.removeEventListener('hashchange', onHash);
 }, []);

 useEffect(() => {
   if (standaloneTool) {
     const titles: Record<StandaloneToolId, string> = {
       percent: 'Percent Calculator — RayVes Capital',
       profit: 'Stock Profit Calculator — RayVes Capital',
       roi: 'CAGR Calculator (ROI) — RayVes Capital',
       investment: lang === 'en' ? 'Compound Interest Calculator — RayVes Capital' : 'Сложна Лихва — Инвестиционен Калкулатор — RayVes Capital',
       dividend: 'Dividend Calculator — RayVes Capital',
       inflation: lang === 'en' ? 'Inflation Calculator — RayVes Capital' : 'Inflation Calculator — Калкулатор за Инфлация — RayVes Capital',
     };
     document.title = titles[standaloneTool];
     return;
   }
   document.title = lang === 'en'
     ? 'RayVes Capital — Investment & Equity Research Platform'
     : 'RayVes Capital — Инвестиционна Платформа';
 }, [standaloneTool, lang]);

 const [showPercentCalculatorModal, setShowPercentCalculatorModal] = useState(false);
 const [showDividendCalculatorModal, setShowDividendCalculatorModal] = useState(false);
 const [showBentoAnalytics, setShowBentoAnalytics] = useState<boolean>(() => {
   try {
     return localStorage.getItem('show_bento_analytics') === 'true';
   } catch {
     return false;
   }
 });
  const [showRoiCalculatorModal, setShowRoiCalculatorModal] = useState(false);
  const [showInvestmentCalculatorModal, setShowInvestmentCalculatorModal] = useState(false);
  const [showProfitCalculatorModal, setShowProfitCalculatorModal] = useState(false);
  const [showFairValueModal, setShowFairValueModal] = useState(() => {
    const h = typeof window !== 'undefined' ? window.location.hash.toLowerCase().split('?')[0] : '';
    return h === '#fair-value' || h === '#fair-value-calculator';
  });
  const [fairValueSuiteTicker, setFairValueSuiteTicker] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    const raw = window.location.hash || '';
    if (!raw.toLowerCase().startsWith('#fair-value-suite')) return '';
    const qIdx = raw.indexOf('?');
    if (qIdx === -1) return '';
    return (new URLSearchParams(raw.slice(qIdx + 1)).get('ticker') || '').trim().toUpperCase();
  });
  const [showDcfModal, setShowDcfModal] = useState(() => {
    const h = typeof window !== 'undefined' ? window.location.hash.toLowerCase() : '';
    return h.includes('dcf');
  });
  const [showChecklistModal, setShowChecklistModal] = useState(() => {
    const h = typeof window !== 'undefined' ? window.location.hash.toLowerCase() : '';
    return h.includes('checklist') || h.includes('check-list');
  });
  const [checklistSelectedStock, setChecklistSelectedStock] = useState<Stock | null>(null);
  const [showFinancialFlagsModal, setShowFinancialFlagsModal] = useState(false);
  const [showLogoModal, setShowLogoModal] = useState(false);

  // User Auth & Cloud Sync State
  const [currentUser, setCurrentUser] = useState<FirebaseUser | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const currentUserRef = useRef<FirebaseUser | null>(null);
  currentUserRef.current = currentUser;
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authFeatureNotice, setAuthFeatureNotice] = useState<string>('');

  const handleRequireAuth = (featureName: string) => {
    setAuthFeatureNotice(
      tx(
        `Достъпът до "${featureName}" е само за регистрирани потребители. Моля, влезте в профила си или се регистрирайте.`,
        `Access to "${featureName}" is available for registered users only. Please sign in or create an account.`
      )
    );
    setAuthModalInitialTab('register');
    setIsAuthModalOpen(true);
  };

  // Theme State
  const [isDark, setIsDark] = useState(() => {
    const saved = localStorage.getItem('theme');
    return saved !== 'light';
  });

  const toggleTheme = () => {
    if (isDark) {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
      setIsDark(false);
    } else {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
      setIsDark(true);
    }
  };

  const STOCKS_SUBVIEWS: StocksHubSubView[] = ['explorer', 'all', 'screener', 'exchanges', 'countries', 'compare', 'earnings', 'releases', 'industry', 'lists', 'top', 'actions'];

  const getInitialStocksSubView = (): StocksHubSubView => {
    const hash = window.location.hash.toLowerCase().replace('#', '').split('?')[0];
    if (hash.startsWith('stocks/')) {
      const sub = hash.slice('stocks/'.length) as StocksHubSubView;
      if (STOCKS_SUBVIEWS.includes(sub)) return sub;
    }
    return 'explorer';
  };

  const getInitialTab = (): 'home' | 'table' | 'stocks' | 'etf' | 'compare' | 'alerts' | 'portfolio' | 'news' | 'ai' | 'fair-value-suite' | 'other' => {
    const hash = window.location.hash.toLowerCase().replace('#', '').split('?')[0];
    if (hash === 'compare' || hash === 'stocks/compare') return 'compare';
    if (hash === 'fair-value-suite' || hash === 'fair-value-platform') return 'fair-value-suite';
    if (hash.startsWith('stocks/')) return 'stocks';
    if (hash === 'home' || hash === 'table' || hash === 'stocks' || hash === 'etf' || hash === 'compare' || hash === 'alerts' || hash === 'portfolio' || hash === 'news' || hash === 'ai' || hash === 'other') return hash;
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab')?.toLowerCase();
    if (tabParam === 'home' || tabParam === 'table' || tabParam === 'stocks' || tabParam === 'etf' || tabParam === 'compare' || tabParam === 'alerts' || tabParam === 'portfolio' || tabParam === 'news' || tabParam === 'ai' || tabParam === 'fair-value-suite' || tabParam === 'other') return tabParam;
    return 'home';
  };

  const [activeMainTab, setActiveMainTab] = useState<'home' | 'table' | 'stocks' | 'etf' | 'compare' | 'alerts' | 'portfolio' | 'news' | 'ai' | 'fair-value-suite' | 'other'>(getInitialTab);
  const [stocksSubView, setStocksSubView] = useState<StocksHubSubView>(getInitialStocksSubView);
  const [isStocksMenuOpen, setIsStocksMenuOpen] = useState<boolean>(() => {
    const isDesktop = typeof window !== 'undefined' ? window.innerWidth >= 1024 : true;
    return isDesktop && getInitialTab() === 'stocks';
  });
  const activeMainTabRef = useRef<'home' | 'table' | 'stocks' | 'etf' | 'compare' | 'alerts' | 'portfolio' | 'news' | 'ai' | 'fair-value-suite' | 'other'>(activeMainTab);
  activeMainTabRef.current = activeMainTab;

  const [selectedStockForStocksTab, setSelectedStockForStocksTab] = useState<Stock | null>(null);

  const openStocksSubView = (sub: StocksHubSubView) => {
    setActiveMainTab('stocks');
    activeMainTabRef.current = 'stocks';
    setStocksSubView(sub);
    const isDesktop = typeof window !== 'undefined' ? window.innerWidth >= 1024 : true;
    setIsStocksMenuOpen(isDesktop);
    const targetHash = sub === 'explorer' ? '#stocks' : `#stocks/${sub}`;
    const targetUrl = `${window.location.pathname}${window.location.search}${targetHash}`;
    if (window.location.hash !== targetHash) {
      if (window.history.pushState) {
        window.history.pushState(null, '', targetUrl);
      } else {
        window.location.hash = targetHash;
      }
    }
  };

  const openSymbolInExplorer = (
    symbol: string,
    meta?: { name?: string; price?: number | null; changePct?: number | null; currency?: string; sector?: string }
  ) => {
    const clean = symbol.trim().toUpperCase();
    const match = stocks.find(s => s.ticker.toUpperCase() === clean);
    if (match) {
      setSelectedStockForStocksTab(match);
    } else {
      setSelectedStockForStocksTab({
        watch: '',
        ticker: clean,
        companyName: meta?.name || clean,
        date: '',
        priceOfCalc: null,
        dailyChangePct: meta?.changePct ?? 0,
        currentPrice: meta?.price ?? 0,
        fairPrice: null,
        difference: null,
        buySell: 'ДРУГИ',
        marketCap: 0,
        peRatio: null,
        eps: null,
        profileLink: '',
        dividend: '-',
        signal: 'Hold',
        low52: null,
        high52: null,
        currency: meta?.currency,
      });
    }
    openStocksSubView('explorer');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const switchTab = (tab: 'home' | 'table' | 'stocks' | 'etf' | 'compare' | 'alerts' | 'portfolio' | 'news' | 'ai' | 'fair-value-suite' | 'other') => {
    setActiveMainTab(tab);
    activeMainTabRef.current = tab;
    const isDesktop = typeof window !== 'undefined' ? window.innerWidth >= 1024 : true;
    if (tab === 'stocks') {
      setStocksSubView('explorer');
      setIsStocksMenuOpen(isDesktop);
    } else if (!isDesktop) {
      setIsStocksMenuOpen(false);
    }
    if (!isDesktop && tab !== 'other') {
      setIsSidebarFairValueOpen(false);
      setIsSidebarToolsOpen(false);
      setIsSettingsMenuOpen(false);
      setIsSidebarOtherOpen(false);
    }
    const targetHash = tab === 'home' ? '' : `#${tab}`;
    const targetUrl = tab === 'home' 
      ? window.location.pathname + window.location.search 
      : `${window.location.pathname}${window.location.search}#${tab}`;
    
    if (window.location.hash !== targetHash) {
      if (window.history.pushState) {
        window.history.pushState(null, '', targetUrl);
      } else {
        window.location.hash = targetHash;
      }
    }
  };

  const clearHashUrl = () => {
    const currentTab = activeMainTabRef.current;
    const targetUrl = currentTab === 'home' 
      ? window.location.pathname + window.location.search 
      : `${window.location.pathname}${window.location.search}#${currentTab}`;
    try {
      history.replaceState(null, '', targetUrl);
    } catch (e) {
      window.location.hash = currentTab === 'home' ? '' : `#${currentTab}`;
    }
  };

  useEffect(() => {
    const handleHashChange = () => {
      const rawHash = window.location.hash.toLowerCase().replace('#', '');
      const hash = rawHash.split('?')[0];
      const params = new URLSearchParams(window.location.hash.includes('?') ? window.location.hash.split('?')[1] : window.location.search);
      const tickerParam = params.get('ticker')?.toUpperCase();
      const user = currentUser;

      if (hash === 'dcf' || hash === 'dcf-calculator') {
        setShowDcfModal(true);
      } else if (hash === 'fair-value' || hash === 'fair-value-calculator') {
        setShowFairValueModal(true);
      } else if (hash === 'stock-profit-calculator') {
        setShowProfitCalculatorModal(true);
      } else if (hash === 'cagr-calculator' || hash === 'roi-calculator') {
        setShowRoiCalculatorModal(true);
      } else if (hash === 'investment-calculator') {
        setShowInvestmentCalculatorModal(true);
      } else if (hash === 'checklist' || hash === 'check-list' || hash === 'stock-checklist') {
        if (tickerParam) {
          const found = stocks.find(s => s.ticker.toUpperCase() === tickerParam);
          setChecklistSelectedStock(found || ({ ticker: tickerParam, companyName: tickerParam, currentPrice: 100 } as Stock));
        } else {
          setChecklistSelectedStock(null);
        }
        setShowChecklistModal(true);
      } else if (hash === 'flags' || hash === 'financial-flags') {
        setShowFinancialFlagsModal(true);
      } else if (hash === 'percent-calculator' || hash === 'percentage-calculator' || hash === 'pctdifference') {
        setShowPercentCalculatorModal(true);
      } else {
        // Modal hash no longer present in URL (e.g. user pressed back button in browser)
        setShowDcfModal(false);
        setShowFairValueModal(false);
        setShowProfitCalculatorModal(false);
        setShowRoiCalculatorModal(false);
        setShowPercentCalculatorModal(false);
        setShowInvestmentCalculatorModal(false);
        setShowChecklistModal(false);
        setShowFinancialFlagsModal(false);

        if (hash === 'alerts' || hash === 'price-alerts') {
          if (isAuthChecking) return;
          if (!user) {
            handleRequireAuth('PRICE ALERTS SCHEDULE');
            clearHashUrl();
            setActiveMainTab('home');
            activeMainTabRef.current = 'home';
            return;
          }
          setActiveMainTab('alerts');
          activeMainTabRef.current = 'alerts';
        } else if (hash === 'compare' || hash === 'stocks/compare') {
          setActiveMainTab('compare');
          activeMainTabRef.current = 'compare';
        } else if (hash === 'stocks' || hash.startsWith('stocks/')) {
          setActiveMainTab('stocks');
          activeMainTabRef.current = 'stocks';
          const sub = hash.startsWith('stocks/') ? (hash.slice('stocks/'.length) as StocksHubSubView) : 'explorer';
          setStocksSubView(STOCKS_SUBVIEWS.includes(sub) ? sub : 'explorer');
          setIsStocksMenuOpen(window.innerWidth >= 1024);
        } else if (hash === 'etf') {
          setActiveMainTab('etf');
          activeMainTabRef.current = 'etf';
        } else if (hash === 'portfolio') {
          setActiveMainTab('portfolio');
          activeMainTabRef.current = 'portfolio';
        } else if (hash === 'news') {
          setActiveMainTab('news');
          activeMainTabRef.current = 'news';
        } else if (hash === 'ai') {
          setActiveMainTab('ai');
          activeMainTabRef.current = 'ai';
        } else if (hash === 'fair-value-suite' || hash === 'fair-value-platform') {
          setFairValueSuiteTicker(tickerParam || '');
          setActiveMainTab('fair-value-suite');
          activeMainTabRef.current = 'fair-value-suite';
        } else if (hash === 'other') {
          setActiveMainTab('other');
          activeMainTabRef.current = 'other';
        } else if (hash === 'table') {
          setActiveMainTab('table');
          activeMainTabRef.current = 'table';
        } else if (hash === 'home' || hash === '') {
          setActiveMainTab('home');
          activeMainTabRef.current = 'home';
        } else {
          const tab = getInitialTab();
          if (tab === 'alerts' && !user) {
            setActiveMainTab('home');
            activeMainTabRef.current = 'home';
          } else {
            setActiveMainTab(tab);
            activeMainTabRef.current = tab;
          }
        }
      }
    };

    handleHashChange();
    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('popstate', handleHashChange);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('popstate', handleHashChange);
    };
  }, [isAuthChecking, currentUser]);

  // Guest / Direct preview mode support for devices without mandatory lock
  const [isGuestMode, setIsGuestMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('app_guest_mode') === 'true';
    } catch (e) {
      return false;
    }
  });
  const [authModalInitialTab, setAuthModalInitialTab] = useState<'login' | 'register'>('login');

  const [isQuoteModalOpen, setIsQuoteModalOpen] = useState(false);

  useEffect(() => {
    try {
      const hidden = localStorage.getItem('hideWelcomeQuote_v1');
      if (!hidden) {
        setIsQuoteModalOpen(true);
      }
    } catch (e) {}
  }, []);

  // Price Alert targets & Portfolio Positions persisted to localStorage
  const [alerts, setAlerts] = useState<PriceAlert[]>(() => {
    try {
      const saved = localStorage.getItem('user_portfolio_alerts');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error('Error loading alerts from localStorage', e);
    }
    return [];
  });

  const [positions, setPositions] = useState<PortfolioPosition[]>(() => {
    try {
      const saved = localStorage.getItem('user_portfolio_positions');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return consolidatePositions(parsed);
      }
    } catch (e) {
      console.error('Error loading positions from localStorage', e);
    }
    return [];
  });

  useEffect(() => {
    // Deduplicate any positions if identical tickers were previously added
    if (positions.length > 1) {
      const consolidated = consolidatePositions(positions);
      if (consolidated.length !== positions.length) {
        setPositions(consolidated);
        return;
      }
    }
    try {
      localStorage.setItem('user_portfolio_positions', JSON.stringify(positions));
    } catch (e) {
      console.error('Error saving positions to localStorage', e);
    }
  }, [positions]);

  // Real-time Firestore Synced Portfolio State (across phone, laptop, desktop)
  const [transactions, setTransactions] = useState<PortfolioTransaction[]>(() => {
    try {
      const saved = localStorage.getItem('user_portfolio_transactions');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.error('Error loading transactions from localStorage', e);
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem('user_portfolio_transactions', JSON.stringify(transactions));
    } catch (e) {
      console.error('Error saving transactions to localStorage', e);
    }
  }, [transactions]);

  const [dividends, setDividends] = useState<PortfolioDividendRecord[]>(() => {
    try {
      const saved = localStorage.getItem('user_portfolio_dividends');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.error('Error loading dividends from localStorage', e);
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem('user_portfolio_dividends', JSON.stringify(dividends));
    } catch (e) {
      console.error('Error saving dividends to localStorage', e);
    }
  }, [dividends]);

  const [cashBalance, setCashBalance] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('user_portfolio_cash');
      if (saved !== null) return parseFloat(saved) || 0;
    } catch (e) {}
    return 0;
  });

  useEffect(() => {
    try {
      localStorage.setItem('user_portfolio_cash', cashBalance.toString());
    } catch (e) {}
  }, [cashBalance]);

  const [baseCurrency, setBaseCurrency] = useState<'EUR' | 'USD'>(() => {
    try {
      const saved = localStorage.getItem('user_portfolio_base_currency');
      if (saved === 'EUR' || saved === 'USD') return saved;
    } catch (e) {}
    return 'EUR';
  });

  // Independent display currency for MarketSummaryWidgets, Interactive Table & Stocks
  // Default 'AUTO' = native currency (US stocks in USD $, European stocks in EUR €, UK in GBP £, Swiss in CHF, Swedish in SEK)
  const [stockDisplayCurrency, setStockDisplayCurrency] = useState<DisplayCurrency>(() => {
    try {
      const saved = localStorage.getItem('stock_display_currency') as DisplayCurrency;
      if (['AUTO', 'EUR', 'USD', 'CNY', 'GBP'].includes(saved)) return saved;
    } catch (e) {}
    return 'AUTO';
  });

  useEffect(() => {
    try {
      localStorage.setItem('stock_display_currency', stockDisplayCurrency);
    } catch (e) {}
  }, [stockDisplayCurrency]);

  const [fxRates, setFxRates] = useState<FxRates>(DEFAULT_FX_RATES);

  // Live real-time FX rates auto-fetcher
  useEffect(() => {
    fetchLiveFxRates().then(rates => {
      setFxRates(rates);
    });
    const interval = setInterval(() => {
      fetchLiveFxRates().then(rates => setFxRates(rates));
    }, 120000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('user_portfolio_base_currency', baseCurrency);
    } catch (e) {}
  }, [baseCurrency]);

  const eurUsdStock = useMemo(() => {
    return stocks.find(s => s.ticker === 'EURUSD=X' || s.ticker === 'EURUSD');
  }, [stocks]);
  const eurUsdRate = eurUsdStock?.currentPrice || eurUsdStock?.priceOfCalc || fxRates.EUR_USD || 1.08;

  const [portfolioPrices, setPortfolioPrices] = useState<Record<string, { currentPrice: number; dailyChangePct: number; companyName?: string; currency?: string }>>(() => {
    try {
      const saved = localStorage.getItem('user_portfolio_prices');
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('user_portfolio_prices', JSON.stringify(portfolioPrices));
    } catch (e) {}
  }, [portfolioPrices]);

  useEffect(() => {
    try {
      localStorage.setItem('user_portfolio_alerts', JSON.stringify(alerts));
    } catch (e) {
      console.error('Error saving alerts to localStorage', e);
    }
  }, [alerts]);

  useEffect(() => {
    if (stocks.length > 0) {
      try {
        localStorage.setItem('user_portfolio_stocks', JSON.stringify(stocks));
      } catch (e) {
        console.error('Error saving stocks to localStorage', e);
      }
    }
  }, [stocks]);

  const [deletedStockTickers, setDeletedStockTickers] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('user_portfolio_deleted_tickers');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('user_portfolio_deleted_tickers', JSON.stringify(deletedStockTickers));
    } catch (e) {}
  }, [deletedStockTickers]);
  const [logs, setLogs] = useState<NotificationLog[]>([]);
  const [activeAlertToast, setActiveAlertToast] = useState<string | null>(null);

  // Filter state for the Stock Table, customizable by Bento charts
  const [activeFilter, setActiveFilter] = useState<TableFilter>({ type: 'all', value: 'all' });

  const handleGoHome = (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    try {
      window.history.pushState(null, '', window.location.pathname + window.location.search);
    } catch (err) {
      // fallback
    }
    setActiveMainTab('home');
    activeMainTabRef.current = 'home';
    setActiveFilter({ type: 'all', value: 'all' });
    setSearchQuery('');
    setSelectedStockForAi(null);
    setShowProfitCalculatorModal(false);
    setShowRoiCalculatorModal(false);
    setShowPercentCalculatorModal(false);
    setShowInvestmentCalculatorModal(false);
    setShowChecklistModal(false);
    setShowFinancialFlagsModal(false);
    setShowEconomicCalendarModal(false);
    setShowLogoModal(false);
    setShowNewUserModal(false);
    setIsSettingsMenuOpen(false);
    setIsSidebarFairValueOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };



 // Selected Stock for deep AI Analyst drawer and News Container
 const [selectedStockForAi, setSelectedStockForAi] = useState<Stock | null>(null);

 // Sync activeFilter with selectedStockForAi so the news container updates
 useEffect(() => {
   if (activeFilter.type === 'ticker' && activeFilter.value) {
     const stock = stocks.find(s => s.ticker === activeFilter.value);
     if (stock) {
       setSelectedStockForAi(stock);
     }
   }
 }, [activeFilter, stocks]);

 // Per-field Firestore sync tracking (prevents stock price refreshes from overwriting portfolio positions/transactions)
 type SyncField =
   | 'stocks'
   | 'indices'
   | 'alerts'
   | 'positions'
   | 'transactions'
   | 'dividends'
   | 'cashBalance'
   | 'baseCurrency'
   | 'deletedStockTickers'
   | 'settings';
 const lastSyncedFieldsRef = useRef<Partial<Record<SyncField, string>>>({});
 const isUserDocLoadedRef = useRef(false);
 const isLoadedRef = useRef(false);
 isLoadedRef.current = isLoaded;
 const stocksRef = useRef<Stock[]>(stocks);
 stocksRef.current = stocks;
 const positionsRef = useRef<PortfolioPosition[]>(positions);
 positionsRef.current = positions;
 const deletedStockTickersRef = useRef<string[]>(deletedStockTickers);
 deletedStockTickersRef.current = deletedStockTickers;

  const [buyThreshold, setBuyThreshold] = useState<number>(10);
  const [sellThreshold, setSellThreshold] = useState<number>(10);
  const [signalThreshold, setSignalThreshold] = useState<number>(5);
  
  const buyThresholdRef = useRef(10);
  const sellThresholdRef = useRef(10);
  const signalThresholdRef = useRef(5);
  useEffect(() => { 
    buyThresholdRef.current = buyThreshold;
    sellThresholdRef.current = sellThreshold; 
    signalThresholdRef.current = signalThreshold;
  }, [buyThreshold, sellThreshold, signalThreshold]);

  // Live cross-window sync: whenever a separate StockCalcWindow saves a calculation,
  // immediately update the matching row in Interactive Table without requiring a refresh!
  useEffect(() => {
    return subscribeStockCalcSync((msg) => {
      if (!msg?.ticker) return;
      const targetTicker = normalizeCalcTicker(msg.ticker);
      setStocks(prev => prev.map(s => {
        if (normalizeCalcTicker(s.ticker) !== targetTicker) return s;
        const nextFair = msg.fairPrice !== null && Number.isFinite(msg.fairPrice) ? msg.fairPrice : s.fairPrice;
        const cp = s.currentPrice;
        const diff = calculateDifference(cp, nextFair);
        const status = calculateBuySellStatus(cp, nextFair, buyThresholdRef.current, sellThresholdRef.current);
        return {
          ...s,
          fairPrice: nextFair,
          priceOfCalc: msg.priceOfCalc ?? (cp > 0 ? cp : s.priceOfCalc),
          date: msg.date || s.date,
          difference: diff,
          buySell: status,
        };
      }));
    });
  }, []);

  const handleUpdateSignalThreshold = (newVal: number) => {
    setSignalThreshold(newVal);
    setStocks(prev => prev.map(stock => ({
      ...stock,
      signal: calculateSignalStatus(stock.currentPrice, stock.low52, stock.high52, newVal)
    })));
  };

  const handleUpdateThresholds = (newBuy: number, newSell: number) => {
    setBuyThreshold(newBuy);
    setSellThreshold(newSell);
    setStocks(prev => prev.map(s => ({
      ...s,
      buySell: calculateBuySellStatus(s.currentPrice, s.fairPrice, newBuy, newSell)
    })));
  };

  // Yahoo Finance Ticker Mapping for European & Global ETFs/Stocks
  const TICKER_YAHOO_MAP: Record<string, string> = {
    'BRK.B': 'BRK-B',
    'BRK/B': 'BRK-B',
    'BRK B': 'BRK-B',
    'BRK.A': 'BRK-A',
    'BRK/A': 'BRK-A',
    'BRK A': 'BRK-A',
    'BF.B': 'BF-B',
    'BF.A': 'BF-A',
    'HEI.A': 'HEI-A',
    'STMPA': 'STMPA.PA',
    'SWX:ROG': 'RO.SW',
    'BRBY': 'BRBY.L',
    'VU': 'VU.PA',
    'XNAS': 'XNAS.DE',
    'XNAS.DE': 'XNAS.DE',
    'VHYL': 'VHYL.AS',
    'VHYL.DE': 'VHYL.AS',
    'VGWD': 'VGWD.DE',
    'VGWD.DE': 'VGWD.DE',
    'JGPI': 'JGPI.DE',
    'JGPI.DE': 'JGPI.DE',
    'SXR8': 'SXR8.DE',
    'SXR8.DE': 'SXR8.DE',
    'EUNL': 'EUNL.DE',
    'VWCE': 'VWCE.DE',
    'QDVE': 'QDVE.DE',
    'IS3N': 'IS3N.DE',
    'CSPX': 'CSPX.L',
    'VUSA': 'VUSA.DE',
    'MEUD': 'MEUD.PA',
    '4GLD': '4GLD.DE'
  };

  // Live direct quotes sync from Yahoo Finance backend proxy
  const fetchRealStockPricesDirect = async (stocksList?: Stock[], positionsList?: PortfolioPosition[]) => {
    const targetList = stocksList || stocksRef.current;
    const targetPositions = positionsList || positionsRef.current;
    const stockTickers = targetList ? targetList.map(s => s.ticker).filter(Boolean) : [];
    const portfolioTickers = targetPositions ? targetPositions.map(p => p.ticker).filter(Boolean) : [];
    const combinedTickers = Array.from(new Set([...stockTickers, ...portfolioTickers]));
    if (combinedTickers.length === 0 && (!indices || indices.length === 0)) return;

    setIsFetchingLivePrices(true);
    try {
      const mappedStockTickers = combinedTickers.map(t => TICKER_YAHOO_MAP[t.trim().toUpperCase()] || t);
      const defaultIndexTickers = [
        '^GSPC', '^NDX', '^IXIC', '^DJI', '^RUT', '^VIX', 'DX-Y.NYB',
        '^STOXX', '^FTSE', '^FCHI', '^GDAXI', '^N100', '^STOXX50E', '^IBEX', '^SSMI',
        '000001.SS', '^N225', '^HSI', '^AXJO', '^KS11',
        'CL=F', 'BZ=F', 'GC=F', 'SI=F', 'HG=F', 'NG=F', 'PL=F',
        'EURUSD=X', 'JPY=X', 'GBPUSD=X', 'USDAUD=X', 'USDCAD=X', 'USDMXN=X', 'USDHKD=X', 'USDCHF=X',
        'BTC-USD', 'ETH-USD', 'SOL-USD', 'BNB-USD', 'XRP-USD', 'ADA-USD', 'DOGE-USD',
        '^TNX', '^TYX', '^FVX', '^IRX'
      ];
      const indexTickers = Array.from(new Set([
        ...defaultIndexTickers,
        ...(indices.map(idx => idx.ticker).filter(Boolean) as string[])
      ]));
      const allSymbols = Array.from(new Set([...combinedTickers, ...mappedStockTickers, ...indexTickers]));

      const response = await fetch(`/api/stock-quotes?symbols=${encodeURIComponent(allSymbols.join(','))}`, { cache: 'no-store' });
      if (!response.ok) {
        throw new Error(tx('Грешка при комуникация със сървъра за котировки', 'Error communicating with quote server'));
      }

      const data = await response.json();
      if (data && data.quotes) {
        // Also update portfolioPrices for all fetched quotes (preserve currency and reject ETP substitutions)
        const newPrices: Record<string, { currentPrice: number; dailyChangePct: number; companyName?: string; currency?: string }> = {};
        for (const [sym, quote] of Object.entries(data.quotes) as [string, any][]) {
          if (!quote || typeof quote.currentPrice !== 'number' || quote.currentPrice <= 0) continue;
          const qName = String(quote.companyName || '');
          if (/Leverage Shares|LS 1x|Tracker ETP/i.test(qName)) continue;
          newPrices[sym.trim().toUpperCase()] = {
            currentPrice: quote.currentPrice,
            dailyChangePct: quote.dailyChangePct || 0,
            companyName: quote.companyName,
            currency: quote.currency
          };
        }
        setPortfolioPrices(prev => ({ ...prev, ...newPrices }));

        const low52List: string[] = [];
        const high52List: string[] = [];

        setStocks(prevStocks => {
          return prevStocks.map(stock => {
            const sym = stock.ticker.trim().toUpperCase();
            const mappedSym = TICKER_YAHOO_MAP[sym] || (sym.startsWith('KRX:') ? `${sym.slice(4)}.KS` : sym.startsWith('KOSDAQ:') ? `${sym.slice(7)}.KQ` : sym);
            const baseSym = sym.split('.')[0].split(':')[1] || sym.split('.')[0];
            const rawQuote = data.quotes[sym] || data.quotes[mappedSym] || (data.quotes[baseSym] && !data.quotes[baseSym]?.companyName?.includes('ETP') ? data.quotes[baseSym] : undefined);
            const isEtpSub = rawQuote?.companyName && /Leverage Shares|LS 1x|Tracker ETP/i.test(rawQuote.companyName) && !(stock.companyName && /ETP|Tracker/i.test(stock.companyName));
            const quote = isEtpSub ? undefined : rawQuote;
            if (quote && typeof quote.currentPrice === 'number' && quote.currentPrice > 0) {
              const nextPrice = quote.currentPrice;
              let difference = stock.difference;
              if (stock.fairPrice !== null && nextPrice > 0) {
                difference = calculateDifference(nextPrice, stock.fairPrice);
              }
              const l52 = (typeof quote.low52 === 'number' && quote.low52 > 0) ? quote.low52 : stock.low52;
              const h52 = (typeof quote.high52 === 'number' && quote.high52 > 0) ? quote.high52 : stock.high52;
              
              const buySell = calculateBuySellStatus(nextPrice, stock.fairPrice, buyThresholdRef.current, sellThresholdRef.current);
              const signal = calculateSignalStatus(nextPrice, l52, h52, signalThresholdRef.current);

              if (nextPrice > 0 && typeof l52 === 'number' && typeof h52 === 'number') {
                if (l52 > 0 && nextPrice <= l52 * 1.03) {
                  low52List.push(stock.ticker);
                }
                if (h52 > 0 && nextPrice >= h52 * 0.97) {
                  high52List.push(stock.ticker);
                }
              }

              const isEtpName = quote.companyName && (quote.companyName.includes('ETP') || quote.companyName.includes('Tracker') || quote.companyName.includes('Leverage Shares'));
              const finalCompanyName = (isEtpName && stock.companyName && !stock.companyName.includes('ETP'))
                ? stock.companyName
                : (quote.companyName || stock.companyName);

              return {
                ...stock,
                currentPrice: nextPrice,
                companyName: finalCompanyName,
                currency: quote.currency || stock.currency,
                dailyChangePct: typeof quote.dailyChangePct === 'number' ? quote.dailyChangePct : stock.dailyChangePct,
                low52: l52,
                high52: h52,
                peRatio: (typeof quote.peRatio === 'number' && quote.peRatio > 0) ? quote.peRatio : stock.peRatio,
                eps: typeof quote.eps === 'number' ? quote.eps : stock.eps,
                marketCap: (typeof quote.marketCap === 'number' && quote.marketCap > 0) ? quote.marketCap : stock.marketCap,
                dividend: quote.dividend !== undefined && quote.dividend !== null
                  ? quote.dividend.toString()
                  : stock.dividend,
                dividendYield: typeof quote.dividendYield === 'number' ? quote.dividendYield : stock.dividendYield,
                difference,
                buySell,
                signal,
                earningsTimestamp: quote.earningsTimestamp !== undefined ? quote.earningsTimestamp : stock.earningsTimestamp
              };
            }
            return stock;
          });
 });

 // Set indexes to real financial values 
 setIndices(currentIndexs => {
   return currentIndexs.map(idx => {
     const relatedTicker = idx.ticker || '';
     const quote = relatedTicker ? data.quotes[relatedTicker.trim().toUpperCase()] : null;
     
     let currentPrice = idx.value;
     let dailyChangePct = idx.changePct ?? 0;
     let changeVal = idx.changeVal ?? 0;

     if (quote) {
       if (typeof quote.currentPrice === 'number' && quote.currentPrice > 0) {
         currentPrice = quote.currentPrice;
       }
       if (typeof quote.dailyChangePct === 'number' && !isNaN(quote.dailyChangePct)) {
         dailyChangePct = quote.dailyChangePct;
       }
       if (typeof quote.changeVal === 'number' && !isNaN(quote.changeVal)) {
         changeVal = quote.changeVal;
       } else if (currentPrice > 0 && typeof quote.dailyChangePct === 'number') {
         const prevPrice = currentPrice / (1 + quote.dailyChangePct / 100);
         changeVal = currentPrice - prevPrice;
       }
     }

     // Mathematical consistency guard: ensure changeVal matches dailyChangePct
     if (changeVal === 0 && currentPrice > 0 && dailyChangePct !== 0) {
       const prevPrice = currentPrice / (1 + dailyChangePct / 100);
       changeVal = currentPrice - prevPrice;
     }

     // Strict sign consistency guard: changeVal must NEVER contradict dailyChangePct
     if (dailyChangePct > 0 && changeVal < 0) {
       changeVal = Math.abs(changeVal);
     } else if (dailyChangePct < 0 && changeVal > 0) {
       changeVal = -Math.abs(changeVal);
     } else if (dailyChangePct === 0) {
       changeVal = 0;
     }

     return {
       ...idx,
       value: currentPrice,
       changePct: parseFloat((dailyChangePct || 0).toFixed(2)),
       changeVal: parseFloat((changeVal || 0).toFixed(2))
     };
   });
 });

 const newLog: NotificationLog = {
 id: `${Date.now()}-${Math.random()}`,
 timestamp: new Date().toLocaleTimeString(),
 ticker: 'YAHOO',
 message: tx('Пазарната таблица и индексите се опресниха с реални данни в реално време от Yahoo Finance!', 'Market table and indices refreshed with live Yahoo Finance data!'),
 type: 'success'
 };
        const logsToAdd: NotificationLog[] = [newLog];
        if (low52List.length > 0 || high52List.length > 0) {
          const detailParts: string[] = [];
          if (low52List.length > 0) {
            detailParts.push(tx(
              `🎯 52W Дъно (${low52List.length}): ${low52List.slice(0, 4).join(', ')}${low52List.length > 4 ? '...' : ''}`,
              `🎯 52W Low (${low52List.length}): ${low52List.slice(0, 4).join(', ')}${low52List.length > 4 ? '...' : ''}`
            ));
          }
          if (high52List.length > 0) {
            detailParts.push(tx(
              `🔥 52W Връх (${high52List.length}): ${high52List.slice(0, 4).join(', ')}${high52List.length > 4 ? '...' : ''}`,
              `🔥 52W High (${high52List.length}): ${high52List.slice(0, 4).join(', ')}${high52List.length > 4 ? '...' : ''}`
            ));
          }
          logsToAdd.unshift({
            id: `${Date.now()}-52w`,
            timestamp: new Date().toLocaleTimeString(),
            ticker: '52W ALERT',
            message: tx(`Отчетени 52W екстремуми: ${detailParts.join(' | ')}`, `52W Extremes detected: ${detailParts.join(' | ')}`),
            type: 'alert'
          });
        }
        setLogs(prev => [...logsToAdd, ...prev]);
        setLastQuotesUpdatedAt(new Date());
        if (typeof data.verifiedCount === 'number') setQuotesVerifiedCount(data.verifiedCount);
        setQuotesSyncError(null);
      }
    } catch (err: any) {
      console.error(err);
      setQuotesSyncError(tx('Временен проблем при обновяване на котировките.', 'Temporary issue refreshing live quotes.'));
    } finally {
      setIsFetchingLivePrices(false);
    }
  };

  const [isUserDocLoaded, setIsUserDocLoaded] = useState(false);

  useEffect(() => {
    // Safety timeout: prevent hanging forever on slow or restricted mobile networks
    const safetyTimeout = setTimeout(() => {
      setIsAuthChecking(false);
    }, 2500);

    const unsub = onAuthStateChanged(auth, (user) => {
      clearTimeout(safetyTimeout);
      lastSyncedFieldsRef.current = {};
      isUserDocLoadedRef.current = false;
      setCurrentUser(user);
      setIsUserDocLoaded(false);
      setIsAuthChecking(false);
      if (user) {
        setIsAuthModalOpen(false);
        setAuthFeatureNotice('');
      }
      if (!user) {
        setPositions([]);
        setTransactions([]);
        setDividends([]);
        setCashBalance(0);
        setAlerts([]);
        setDeletedStockTickers([]);
        try {
          localStorage.removeItem('user_portfolio_positions');
          localStorage.removeItem('user_portfolio_transactions');
          localStorage.removeItem('user_portfolio_dividends');
          localStorage.removeItem('user_portfolio_cash');
          localStorage.removeItem('user_portfolio_stocks');
          localStorage.removeItem('user_portfolio_alerts');
          localStorage.removeItem('user_portfolio_deleted_tickers');
          localStorage.removeItem('user_portfolio_base_currency');
        } catch {}
      }
    });
    return () => {
      clearTimeout(safetyTimeout);
      unsub();
    };
  }, []);

  // Real-time Firestore Cloud Sync for Stock Valuation Checklists & Saved Calculations across devices (mobile & desktop)
  useEffect(() => {
    if (!currentUser) return;
    const unsubChecklists = syncChecklistsWithCloud(currentUser);
    void loadAllStockCalcsCloud(currentUser.uid, currentUser.email);
    return () => {
      unsubChecklists();
    };
  }, [currentUser]);

  // Load and listen to Firebase Firestore (User-Scoped Privacy & Per-Field Cloud Sync)
  useEffect(() => {
    // If not logged in, operate in Guest / Public mode with empty user portfolio
    if (!currentUser) {
      isUserDocLoadedRef.current = false;
      setIsUserDocLoaded(false);
      if (!isLoadedRef.current) {
        const { stocks: parsedStocks, indices: parsedIndices } = parseCSVData(RAW_SPREADSHEET_CSV);
        let localStocks: Stock[] = [];
        try {
          const raw = localStorage.getItem('user_portfolio_stocks');
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) localStocks = parsed;
          }
        } catch (e) {}

        const guestMap = new Map<string, Stock>();
        parsedStocks.forEach(s => guestMap.set(s.ticker.toUpperCase(), s));
        localStocks.forEach(s => {
          if (s && s.ticker) {
            const sym = s.ticker.toUpperCase();
            if (guestMap.has(sym)) {
              const base = guestMap.get(sym)!;
              const effectiveFair = (s.fairPrice !== null && s.fairPrice !== undefined && s.fairPrice > 0) ? s.fairPrice : base.fairPrice;
              const cp = s.currentPrice > 0 ? s.currentPrice : base.currentPrice;
              const effectiveDiff = calculateDifference(cp, effectiveFair);
              const effectiveBuySell = calculateBuySellStatus(cp, effectiveFair, buyThresholdRef.current, sellThresholdRef.current);
              const effectiveSignal = calculateSignalStatus(cp, s.low52 ?? base.low52, s.high52 ?? base.high52, signalThresholdRef.current);
              guestMap.set(sym, {
                ...base,
                ...s,
                currentPrice: cp,
                fairPrice: effectiveFair,
                difference: effectiveDiff,
                buySell: effectiveBuySell,
                signal: effectiveSignal
              });
            } else {
              guestMap.set(sym, s);
            }
          }
        });

        const deletedSet = new Set(deletedStockTickersRef.current.map(t => t.toUpperCase()));
        const guestStocks = Array.from(guestMap.values()).filter(s => !deletedSet.has(s.ticker.toUpperCase()));
        setStocks(guestStocks);
        setIndices(parsedIndices);

        let guestPositions: PortfolioPosition[] = [];
        let guestTransactions: PortfolioTransaction[] = [];
        let guestDividends: PortfolioDividendRecord[] = [];
        let guestCash = 0;
        let guestBaseCurr: 'EUR' | 'USD' = 'EUR';
        try {
          const savedPos = localStorage.getItem('user_portfolio_positions');
          if (savedPos) {
            const p = JSON.parse(savedPos);
            if (Array.isArray(p) && p.length > 0) guestPositions = consolidatePositions(p);
          }
          const savedTx = localStorage.getItem('user_portfolio_transactions');
          if (savedTx) {
            const t = JSON.parse(savedTx);
            if (Array.isArray(t) && t.length > 0) guestTransactions = t;
          }
          const savedDiv = localStorage.getItem('user_portfolio_dividends');
          if (savedDiv) {
            const d = JSON.parse(savedDiv);
            if (Array.isArray(d) && d.length > 0) guestDividends = d;
          }
          const savedCash = localStorage.getItem('user_portfolio_cash');
          if (savedCash !== null) guestCash = parseFloat(savedCash) || 0;
          const savedCurr = localStorage.getItem('user_portfolio_base_currency');
          if (savedCurr === 'EUR' || savedCurr === 'USD') guestBaseCurr = savedCurr;
        } catch (e) {}

        setPositions(guestPositions);
        setTransactions(guestTransactions);
        setDividends(guestDividends);
        setCashBalance(guestCash);
        setBaseCurrency(guestBaseCurr);
        setIsLoaded(true);
        setTimeout(() => {
          fetchRealStockPricesDirect(guestStocks, guestPositions);
        }, 300);
      }
      return;
    }

    // When user IS logged in, target their private user document in Firestore: portfolio/user_{uid}
    const userDocId = `user_${currentUser.uid}`;
    const userDocRef = doc(db, "portfolio", userDocId);
    let isCancelled = false;

    // UI-only safety timeout: unblock public table if Firestore is slow, but NEVER enable cloud writes before real snapshot arrives!
    const safetyDocTimeout = setTimeout(() => {
      if (isCancelled) return;
      if (!isLoadedRef.current) {
        const { stocks: fallbackStocks, indices: fallbackIndices } = parseCSVData(RAW_SPREADSHEET_CSV);
        setStocks(fallbackStocks);
        setIndices(fallbackIndices);
        setIsLoaded(true);
      }
    }, 4000);

    const unsub = onSnapshot(userDocRef, (docSnap) => {
      if (isCancelled) return;
      clearTimeout(safetyDocTimeout);

      const isFromCache = docSnap.metadata.fromCache;

      // Skip local optimistic echo snapshots once initial cloud state is loaded
      if (isUserDocLoadedRef.current && docSnap.metadata.hasPendingWrites) {
        return;
      }

      if (docSnap.exists()) {
        const data = docSnap.data();
        const isFirstLoad = !isUserDocLoadedRef.current;

        const remoteDeleted: string[] = Array.isArray(data.deletedStockTickers) ? data.deletedStockTickers : [];
        const remoteDeletedStr = JSON.stringify(remoteDeleted);
        if (isFirstLoad || lastSyncedFieldsRef.current.deletedStockTickers !== remoteDeletedStr) {
          lastSyncedFieldsRef.current.deletedStockTickers = remoteDeletedStr;
          setDeletedStockTickers(remoteDeleted);
        }
        const deletedSet = new Set(remoteDeleted.map(t => t.toUpperCase()));

        // Rebuild reference stocks + THIS user's Firestore stocks overlay (never mix localStorage)
        const { stocks: defaultRefStocks, indices: fallbackIndices } = parseCSVData(RAW_SPREADSHEET_CSV);
        const defaultWatchMap = new Map<string, string>();
        defaultRefStocks.forEach(st => {
          if (st.watch) defaultWatchMap.set(st.ticker.toUpperCase(), st.watch);
        });

        const currentBuyThreshold = data.settings?.buyThreshold ?? data.settings?.buySellThreshold ?? 10;
        const currentSellThreshold = data.settings?.sellThreshold ?? data.settings?.buySellThreshold ?? 10;
        const currentSignalThreshold = data.settings?.signalThreshold ?? 5;

        const stocksMap = new Map<string, Stock>();
        defaultRefStocks.forEach(s => stocksMap.set(s.ticker.toUpperCase(), s));

        if (Array.isArray(data.stocks) && data.stocks.length > 0) {
          data.stocks.forEach((s: any) => {
            if (!s || !s.ticker) return;
            const sym = s.ticker.toUpperCase();
            let watchVal = (s.watch || '').trim();
            if (!watchVal && defaultWatchMap.has(sym)) {
              watchVal = defaultWatchMap.get(sym) || '';
            }
            if (watchVal.toLowerCase() === 'atten' || watchVal.toLowerCase() === 'attn') {
              watchVal = 'Attn';
            } else if (watchVal === 'UNDERVALUED') {
              watchVal = 'Buy';
            } else if (watchVal === 'OVERVALUED') {
              watchVal = 'Sell';
            }

            const existingBase = stocksMap.get(sym);
            const effectiveFair = (s.fairPrice !== null && s.fairPrice !== undefined && s.fairPrice > 0)
              ? s.fairPrice
              : (existingBase?.fairPrice ?? null);

            const currentP = (typeof s.currentPrice === 'number' && s.currentPrice > 0)
              ? s.currentPrice
              : (existingBase?.currentPrice ?? 100);

            const effectiveDiff = calculateDifference(currentP, effectiveFair);
            const effectiveBuySell = calculateBuySellStatus(currentP, effectiveFair, currentBuyThreshold, currentSellThreshold);
            const effectiveSignal = calculateSignalStatus(currentP, s.low52 ?? existingBase?.low52, s.high52 ?? existingBase?.high52, currentSignalThreshold);

            const processedStock: Stock = {
              ...s,
              currentPrice: currentP,
              fairPrice: effectiveFair,
              difference: effectiveDiff,
              buySell: effectiveBuySell,
              watch: watchVal,
              signal: effectiveSignal,
            };

            if (stocksMap.has(sym)) {
              stocksMap.set(sym, { ...stocksMap.get(sym)!, ...processedStock });
            } else {
              stocksMap.set(sym, processedStock);
            }
          });
        }

        const migratedStocks = Array.from(stocksMap.values()).filter(s => !deletedSet.has(s.ticker.toUpperCase()));
        const stocksStr = JSON.stringify(migratedStocks);
        if (isFirstLoad || lastSyncedFieldsRef.current.stocks !== stocksStr) {
          lastSyncedFieldsRef.current.stocks = stocksStr;
          setStocks(migratedStocks);
        }

        let resolvedIndices: MarketIndex[];
        if (data.indices && Array.isArray(data.indices) && data.indices.length >= fallbackIndices.length) {
          resolvedIndices = data.indices;
        } else {
          const userIndexMap = new Map<string, MarketIndex>(
            ((data.indices || []) as MarketIndex[]).map((idx) => [idx.ticker || idx.name, idx])
          );
          resolvedIndices = fallbackIndices.map(defIdx => {
            const key = defIdx.ticker || defIdx.name;
            return userIndexMap.get(key) || defIdx;
          });
        }
        const indicesStr = JSON.stringify(resolvedIndices);
        if (isFirstLoad || lastSyncedFieldsRef.current.indices !== indicesStr) {
          lastSyncedFieldsRef.current.indices = indicesStr;
          setIndices(resolvedIndices);
        }

        const incomingAlerts: PriceAlert[] = Array.isArray(data.alerts) ? data.alerts : [];
        const alertsStr = JSON.stringify(incomingAlerts);
        if (isFirstLoad || lastSyncedFieldsRef.current.alerts !== alertsStr) {
          lastSyncedFieldsRef.current.alerts = alertsStr;
          setAlerts(incomingAlerts);
        }

        const incomingPositions: PortfolioPosition[] = Array.isArray(data.positions) ? consolidatePositions(data.positions) : [];
        const posStr = JSON.stringify(incomingPositions);
        if (isFirstLoad || lastSyncedFieldsRef.current.positions !== posStr) {
          lastSyncedFieldsRef.current.positions = posStr;
          setPositions(incomingPositions);
        }

        const incomingTransactions: PortfolioTransaction[] = Array.isArray(data.transactions) ? data.transactions : [];
        const txStr = JSON.stringify(incomingTransactions);
        if (isFirstLoad || lastSyncedFieldsRef.current.transactions !== txStr) {
          lastSyncedFieldsRef.current.transactions = txStr;
          setTransactions(incomingTransactions);
        }

        const incomingDividends: PortfolioDividendRecord[] = Array.isArray(data.dividends) ? data.dividends : [];
        const divStr = JSON.stringify(incomingDividends);
        if (isFirstLoad || lastSyncedFieldsRef.current.dividends !== divStr) {
          lastSyncedFieldsRef.current.dividends = divStr;
          setDividends(incomingDividends);
        }

        const incomingCash = typeof data.cashBalance === 'number' && Number.isFinite(data.cashBalance) ? data.cashBalance : 0;
        const cashStr = JSON.stringify(incomingCash);
        if (isFirstLoad || lastSyncedFieldsRef.current.cashBalance !== cashStr) {
          lastSyncedFieldsRef.current.cashBalance = cashStr;
          setCashBalance(incomingCash);
        }

        const incomingBaseCurr: 'EUR' | 'USD' = (data.baseCurrency === 'EUR' || data.baseCurrency === 'USD') ? data.baseCurrency : 'EUR';
        const currStr = JSON.stringify(incomingBaseCurr);
        if (isFirstLoad || lastSyncedFieldsRef.current.baseCurrency !== currStr) {
          lastSyncedFieldsRef.current.baseCurrency = currStr;
          setBaseCurrency(incomingBaseCurr);
        }

        const settingsObj = { buyThreshold: currentBuyThreshold, sellThreshold: currentSellThreshold };
        const settingsStr = JSON.stringify(settingsObj);
        if (isFirstLoad || lastSyncedFieldsRef.current.settings !== settingsStr) {
          lastSyncedFieldsRef.current.settings = settingsStr;
          setBuyThreshold(currentBuyThreshold);
          setSellThreshold(currentSellThreshold);
        }

        isUserDocLoadedRef.current = true;
        setIsUserDocLoaded(true);

        if (!isLoadedRef.current || isFirstLoad) {
          setIsLoaded(true);
          setLogs([
            { id: Date.now().toString(), timestamp: new Date().toLocaleTimeString(), ticker: 'SYS', message: tx(`Успешен вход като ${currentUser.email}! Личното ви портфолио е синхронизирано.`, `Signed in as ${currentUser.email}! Your personal portfolio is synced.`), type: 'info' },
          ]);
          setTimeout(() => {
            fetchRealStockPricesDirect(migratedStocks, incomingPositions);
          }, 300);
        }
      } else {
        // CRITICAL SAFETY GUARD: Never initialize or overwrite a user document from an offline cache miss!
        if (isFromCache) {
          return;
        }

        // Brand-new user initialization (server-confirmed non-existent): ALWAYS start strictly isolated and clean.
        const { stocks: parsedStocks, indices: parsedIndices } = parseCSVData(RAW_SPREADSHEET_CSV);
        const initialStocksList = [...parsedStocks];
        const emptyPositions: PortfolioPosition[] = [];
        const emptyTransactions: PortfolioTransaction[] = [];
        const emptyDividends: PortfolioDividendRecord[] = [];
        const emptyAlerts: PriceAlert[] = [];
        const initialCash = 0;
        const initialBaseCurr: 'EUR' | 'USD' = 'EUR';
        const initialDeleted: string[] = [];
        const initialSettings = { buyThreshold: 10, sellThreshold: 10 };

        const initialUserData: Record<SyncField, unknown> = {
          stocks: initialStocksList,
          indices: parsedIndices,
          alerts: emptyAlerts,
          positions: emptyPositions,
          transactions: emptyTransactions,
          dividends: emptyDividends,
          cashBalance: initialCash,
          baseCurrency: initialBaseCurr,
          deletedStockTickers: initialDeleted,
          settings: initialSettings
        };

        (Object.keys(initialUserData) as SyncField[]).forEach((key) => {
          lastSyncedFieldsRef.current[key] = JSON.stringify(initialUserData[key]);
        });

        setStocks(initialStocksList);
        setIndices(parsedIndices);
        setAlerts(emptyAlerts);
        setPositions(emptyPositions);
        setTransactions(emptyTransactions);
        setDividends(emptyDividends);
        setCashBalance(initialCash);
        setBaseCurrency(initialBaseCurr);
        setDeletedStockTickers(initialDeleted);
        setBuyThreshold(10);
        setSellThreshold(10);

        isUserDocLoadedRef.current = true;
        setIsUserDocLoaded(true);
        setIsLoaded(true);

        // Save strictly to this user's private document in Firestore: portfolio/user_{uid}
        setDoc(userDocRef, JSON.parse(JSON.stringify(initialUserData)))
          .catch(err => console.error("Error setting user document data", err));

        setTimeout(() => {
          fetchRealStockPricesDirect(initialStocksList, emptyPositions);
        }, 300);
      }
    }, (error) => {
      if (isCancelled) return;
      console.error("Firebase User Snapshot Error:", error);
      clearTimeout(safetyDocTimeout);
      // NEVER set isUserDocLoaded(true) on snapshot error — keep cloud writes locked to prevent overwriting cloud data!
      if (!isLoadedRef.current) {
        const { stocks: fallbackStocks, indices: fallbackIndices } = parseCSVData(RAW_SPREADSHEET_CSV);
        setStocks(fallbackStocks);
        setIndices(fallbackIndices);
        setIsLoaded(true);
      }
    });

    return () => {
      isCancelled = true;
      clearTimeout(safetyDocTimeout);
      unsub();
    };
  }, [currentUser]);

  // Automatic Per-Field Cloud Sync for Logged-In User
  // Only writes the exact field(s) that changed locally — live stock price refreshes NEVER touch positions, transactions, dividends, or cashBalance!
  useEffect(() => {
    if (!isLoaded || !currentUser || !isUserDocLoaded || !isUserDocLoadedRef.current) return;
    if (stocks.length === 0) return; // CRITICAL: NEVER overwrite cloud data with empty stocks

    const userDocId = `user_${currentUser.uid}`;
    const fieldValues: Record<SyncField, unknown> = {
      stocks,
      indices,
      alerts,
      positions,
      transactions,
      dividends,
      cashBalance,
      baseCurrency,
      deletedStockTickers,
      settings: { buyThreshold, sellThreshold }
    };

    const patch: Record<string, unknown> = {};
    const nextSerialized: Partial<Record<SyncField, string>> = {};

    (Object.keys(fieldValues) as SyncField[]).forEach((key) => {
      const serialized = JSON.stringify(fieldValues[key]);
      if (lastSyncedFieldsRef.current[key] !== serialized) {
        patch[key] = JSON.parse(serialized);
        nextSerialized[key] = serialized;
      }
    });

    if (Object.keys(patch).length > 0) {
      const prevSynced = { ...lastSyncedFieldsRef.current };
      (Object.keys(nextSerialized) as SyncField[]).forEach((key) => {
        lastSyncedFieldsRef.current[key] = nextSerialized[key];
      });

      setDoc(doc(db, "portfolio", userDocId), patch, { merge: true })
        .catch(err => {
          console.error("Firebase User Auto Save Error:", err);
          // Restore previous synced markers for failed fields so next update retries cleanly
          (Object.keys(nextSerialized) as SyncField[]).forEach((key) => {
            if (lastSyncedFieldsRef.current[key] === nextSerialized[key]) {
              lastSyncedFieldsRef.current[key] = prevSynced[key];
            }
          });
        });
    }
  }, [currentUser, isUserDocLoaded, stocks, indices, alerts, positions, transactions, dividends, cashBalance, baseCurrency, buyThreshold, sellThreshold, deletedStockTickers, isLoaded]);

 // Smooth scroll to AI Analysis container when a stock is selected
 useEffect(() => {
 if (selectedStockForAi) {
 setTimeout(() => {
 const container = document.getElementById('ai-analysis-container');
 if (container) {
 container.scrollIntoView({ behavior: 'smooth', block: 'center' });
 }
 }, 100);
 }
 }, [selectedStockForAi]);

 // Stable stringified representation of stocks list to safely prevent redundant renders and infinite loops
 const tickersString = stocks.map(s => s.ticker).join(',');

  // Smart live update background runner (every 3 min — pauses when tab is hidden or on weekends when markets are closed)
  useEffect(() => {
    if (!isAutoLiveRefresh) return;

    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const utcDay = new Date().getUTCDay();
      if (utcDay === 0 || utcDay === 6) return;
      fetchRealStockPricesDirect();
    }, 180000);

    return () => clearInterval(interval);
  }, [isAutoLiveRefresh, tickersString]);

 // CSV sync data updater callback
 const handleSheetSynced = (csvText: string) => {
 const { stocks: parsedStocks, indices: parsedIndices } = parseCSVData(csvText);
 if (parsedStocks.length > 0) {
   const importedTickers = new Set(parsedStocks.map(s => s.ticker.toUpperCase()));
   const customStocks = stocks.filter(s => !importedTickers.has(s.ticker.toUpperCase()));
   const mergedStocks = [...parsedStocks, ...customStocks];
   setStocks(mergedStocks);
 if (parsedIndices.length > 0) {
 setIndices(parsedIndices);
 }
 
 const newLog: NotificationLog = {
 id: `${Date.now()}-${Math.random()}`,
 timestamp: new Date().toLocaleTimeString(),
 ticker: 'SYNC',
 message: tx('Google Sheet таблицата бе синхронизирана успешно в реално време.', 'Google Sheet synced successfully in real time.'),
 type: 'success'
 };
 setLogs(prev => [newLog, ...prev]);

 // Immediately fetch real pricing of these newly imported items as well
 setTimeout(() => {
 fetchRealStockPricesDirect(parsedStocks);
 }, 200);

 // Simple visual notification
 setActiveAlertToast(tx(`Успешно синхронизирахте ${parsedStocks.length} акции!`, `Successfully synced ${parsedStocks.length} stocks!`));
 setTimeout(() => setActiveAlertToast(null), 4000);
 }
 };

 // Live updater for a single stock from the table or simulation
  const handleUpdateStock = (oldTicker: string, updatedStock: Stock) => {
  setStocks(prev => prev.map(s => s.ticker === oldTicker ? updatedStock : s));
  };

  const handleDeleteStock = (ticker: string) => {
    const confirmDelete = window.confirm(tx(`Сигурни ли сте, че искате да изтриете акцията ${ticker}?`, `Are you sure you want to delete ${ticker}?`));
    if (!confirmDelete) return;

    const upper = ticker.toUpperCase();
    setDeletedStockTickers(prev => {
      const next = Array.from(new Set([...prev, upper]));
      try {
        localStorage.setItem('user_portfolio_deleted_tickers', JSON.stringify(next));
      } catch (e) {}
      return next;
    });

    setStocks(prev => prev.filter(s => s.ticker.toUpperCase() !== upper));

    const newLog = {
      id: `${Date.now()}-${Math.random()}`,
      timestamp: new Date().toLocaleTimeString(),
      ticker,
      message: tx(`Изтрит актив: ${ticker}`, `Deleted asset: ${ticker}`),
      type: 'info' as const
    };
    setLogs(prev => [newLog, ...prev]);
  };

  const handleNewUser = () => {
    const { stocks: defaultStocks, indices: defaultIndices } = parseCSVData(RAW_SPREADSHEET_CSV);
    setStocks(defaultStocks);
    setIndices(defaultIndices);
    setAlerts([]);
    setPositions([]);
    setTransactions([]);
    setDividends([]);
    setCashBalance(0);
    setDeletedStockTickers([]);
    try {
      localStorage.removeItem('user_portfolio_deleted_tickers');
      localStorage.setItem('user_portfolio_stocks', JSON.stringify(defaultStocks));
      localStorage.removeItem('user_portfolio_positions');
      localStorage.removeItem('user_portfolio_transactions');
      localStorage.removeItem('user_portfolio_dividends');
      localStorage.removeItem('user_portfolio_cash');
    } catch (e) {}
    
    const newLog: NotificationLog = {
      id: `${Date.now()}-${Math.random()}`,
      timestamp: new Date().toLocaleTimeString(),
      ticker: 'SYS',
      message: tx('Портфолиото бе нулирано успешно. Базовите пазарни активи са запазени.', 'Portfolio reset successfully. Base market assets were preserved.'),
      type: 'info'
    };
    setLogs(prev => [newLog, ...prev]);
    setActiveAlertToast(tx('Данните бяха нулирани успешно!', 'Data reset successfully!'));
    setTimeout(() => setActiveAlertToast(null), 4000);
    setShowNewUserModal(false);
  };

  const handleRestoreDefaults = () => {
    if (!confirmRestore) {
      setConfirmRestore(true);
      setTimeout(() => setConfirmRestore(false), 3000);
      return;
    }
    
    const { stocks: parsedStocks, indices: parsedIndices } = parseCSVData(RAW_SPREADSHEET_CSV);
    const baseTickers = new Set(parsedStocks.map(s => s.ticker.toUpperCase()));
    const customStocks = stocks.filter(s => !baseTickers.has(s.ticker.toUpperCase()));
    const mergedStocks = [...parsedStocks, ...customStocks];
    setStocks(mergedStocks);
    setIndices(parsedIndices);
    
    const newAlerts: PriceAlert[] = [
      { id: '1', ticker: 'AAPL', criteria: 'ABOVE', targetPrice: 300, isActive: true, createdAt: new Date().toISOString() },
      { id: '2', ticker: 'TSLA', criteria: 'BELOW', targetPrice: 380, isActive: true, createdAt: new Date().toISOString() },
      { id: '3', ticker: 'NVDA', criteria: 'ABOVE', targetPrice: 215, isActive: true, createdAt: new Date().toISOString() },
    ];
    setAlerts(newAlerts);

    const newLog: NotificationLog = {
      id: `${Date.now()}-${Math.random()}`,
      timestamp: new Date().toLocaleTimeString(),
      ticker: 'SYS',
      message: tx('Фабричните данни бяха възстановени успешно.', 'Default data restored successfully.'),
      type: 'success'
    };
    setLogs(prev => [newLog, ...prev]);
    setActiveAlertToast(tx('Фабричните данни бяха възстановени!', 'Default data restored!'));
    setTimeout(() => setActiveAlertToast(null), 4000);
    setConfirmRestore(false);
  };

 // Force trigger live real-time price synchronization
 const triggerManualRefresh = () => {
 fetchRealStockPricesDirect();
 };

 // Live simulation tick engine loop
 useEffect(() => {
 if (!isSimulating) return;

 const interval = setInterval(() => {
 setStocks(currentStocks => {
 return currentStocks.map(stock => {
 // Slow tick: only update 4% of stocks per interval to keep dashboard realistic
 if (Math.random() > 0.94) {
 const pctChange = (Math.random() * 1.6 - 0.8) / 100; // -0.8% to +0.8%
 const originalPrice = stock.currentPrice;
 const nextPrice = parseFloat((originalPrice * (1 + pctChange)).toFixed(2));

 let difference = stock.difference;
 if (stock.fairPrice !== null && nextPrice > 0) {
 difference = parseFloat((((stock.fairPrice - nextPrice) / nextPrice) * 100).toFixed(2));
 }

 let buySell = 'OVERVALUED';
 if (stock.fairPrice !== null && nextPrice > 0) {
 const dev = ((nextPrice - stock.fairPrice) / stock.fairPrice) * 100;
 if (dev < -buyThresholdRef.current) {
 buySell = 'UNDERVALUED';
 } else if (dev > sellThresholdRef.current) {
 buySell = 'OVERVALUED';
 } else {
 buySell = 'ДРУГИ';
 }
 }
 // Replace the hardcoded signal logic
        let signal = stock.signal || 'Hold';
        const l52 = stock.low52;
        const h52 = stock.high52;
        
        if (nextPrice > 0 && typeof l52 === 'number' && typeof h52 === 'number') {
          const buyLimit = l52 * (1 + signalThresholdRef.current / 100);
          const sellLimit = h52 * (1 - signalThresholdRef.current / 100);
          if (nextPrice <= buyLimit) signal = 'Buy';
          else if (nextPrice >= sellLimit) signal = 'Sell';
          else signal = 'Hold';
        } else {
          signal = '-';
        }

 return {
 ...stock,
 currentPrice: nextPrice,
 difference,
 buySell,
 signal,
 dailyChangePct: parseFloat((stock.dailyChangePct + pctChange * 100).toFixed(2))
 };
 }
 return stock;
 });
 });

 // Indices ticks
 setIndices(currentIndexs => {
 return currentIndexs.map(idx => {
 if (Math.random() > 0.5) {
 const change = (Math.random() * 0.1 - 0.05);
 const nextVal = parseFloat((idx.value * (1 + change / 100)).toFixed(2));
 const nextPct = parseFloat((idx.changePct + change).toFixed(2));
 let nextChangeVal = idx.changeVal ?? 0;
 if (nextVal > 0 && nextPct !== 0) {
   const prevPrice = nextVal / (1 + nextPct / 100);
   nextChangeVal = parseFloat((nextVal - prevPrice).toFixed(2));
 }
 if (nextPct > 0 && nextChangeVal < 0) nextChangeVal = Math.abs(nextChangeVal);
 if (nextPct < 0 && nextChangeVal > 0) nextChangeVal = -Math.abs(nextChangeVal);
 return {
 ...idx,
 value: nextVal,
 changePct: nextPct,
 changeVal: nextChangeVal,
 };
 }
 return idx;
 });
 });

 }, 3000);

 return () => clearInterval(interval);
 }, [isSimulating, alerts]);

 // Periodic background auto-refresh of live stock & index quotes (every 60 seconds)
 useEffect(() => {
   const autoRefreshInterval = setInterval(() => {
     fetchRealStockPricesDirect();
   }, 60000);
   return () => clearInterval(autoRefreshInterval);
 }, []);

 // Alert threshold logic evaluator
 const prevPricesRef = useRef<Record<string, number>>({});

 useEffect(() => {
 // Initialize previous prices on first load if empty
 if (Object.keys(prevPricesRef.current).length === 0) {
 stocks.forEach(s => {
 prevPricesRef.current[s.ticker] = s.currentPrice;
 });
 return;
 }

 stocks.forEach(stock => {
 const oldPrice = prevPricesRef.current[stock.ticker];
 const newPrice = stock.currentPrice;

 if (oldPrice !== undefined && oldPrice !== newPrice) {
 const activeAlerts = alerts.filter(a => a.ticker === stock.ticker && a.isActive);
 activeAlerts.forEach(alert => {
 let triggered = false;
 if (alert.criteria === 'ABOVE' && oldPrice < alert.targetPrice && newPrice >= alert.targetPrice) {
 triggered = true;
 } else if (alert.criteria === 'BELOW' && oldPrice > alert.targetPrice && newPrice <= alert.targetPrice) {
 triggered = true;
 }

 if (triggered) {
 const message = tx(
   `Предупреждение за цена! Акцията ${stock.ticker} премина границата от $${alert.targetPrice} (Текуща: $${newPrice})`,
   `Price Alert! ${stock.ticker} crossed $${alert.targetPrice} (Current: $${newPrice})`
 );

 const newLog: NotificationLog = {
 id: `${Date.now()}-${Math.random()}`,
 timestamp: new Date().toLocaleTimeString(),
 ticker: stock.ticker,
 message,
 type: 'alert'
 };

 setLogs(prev => [newLog, ...prev]);
 setActiveAlertToast(message);
 
 // Native browser alert popup that halts browser thread and pops up on the screen
 window.alert(message);

 setTimeout(() => {
 setActiveAlertToast(null);
 }, 5000);

 // Deactivate alert rule to avoid multiple alerts
 setAlerts(prev => prev.map(a => a.id === alert.id ? { ...a, isActive: false } : a));
 }
 });
 }
 prevPricesRef.current[stock.ticker] = newPrice;
 });
 }, [stocks, alerts]);

  // Add, Update, and Delete alert controllers
  const handleAddAlert = (ticker: string, criteria: 'ABOVE' | 'BELOW', targetPrice: number) => {
    const newAlert: PriceAlert = {
      id: `${Date.now()}-${Math.random()}`,
      ticker,
      criteria,
      targetPrice,
      isActive: true,
      createdAt: new Date().toISOString()
    };
    setAlerts(prev => [newAlert, ...prev]);

    const newLog: NotificationLog = {
      id: `${Date.now()}-${Math.random()}`,
      timestamp: new Date().toLocaleTimeString(),
      ticker,
      message: tx(
        `Създаден нов сигнал за задействане при цена ${criteria === 'ABOVE' ? 'над' : 'под'} $${targetPrice}.`,
        `Created price alert for ${criteria === 'ABOVE' ? 'above' : 'below'} $${targetPrice}.`
      ),
      type: 'info'
    };
    setLogs(prev => [newLog, ...prev]);
    setActiveAlertToast(tx(
      `🔔 Сигналът за ${ticker} (${criteria === 'ABOVE' ? 'над' : 'под'} $${targetPrice}) беше добавен успешно!`,
      `🔔 Price alert for ${ticker} (${criteria === 'ABOVE' ? 'above' : 'below'} $${targetPrice}) added!`
    ));
    switchTab('alerts');
  };

  const handleUpdateAlert = (id: string, ticker: string, criteria: 'ABOVE' | 'BELOW', targetPrice: number, isActive?: boolean) => {
    setAlerts(prev => prev.map(a => a.id === id ? { 
      ...a, 
      ticker, 
      criteria, 
      targetPrice,
      isActive: isActive !== undefined ? isActive : true 
    } : a));

    const newLog: NotificationLog = {
      id: `${Date.now()}-${Math.random()}`,
      timestamp: new Date().toLocaleTimeString(),
      ticker,
      message: tx(
        `Редактиран сигнал за задействане при цена ${criteria === 'ABOVE' ? 'над' : 'под'} $${targetPrice}.`,
        `Updated price alert for ${criteria === 'ABOVE' ? 'above' : 'below'} $${targetPrice}.`
      ),
      type: 'info'
    };
    setLogs(prev => [newLog, ...prev]);
    setActiveAlertToast(tx(
      `🔔 Сигналът за ${ticker} беше обновен: ${criteria === 'ABOVE' ? 'над' : 'под'} $${targetPrice}!`,
      `🔔 Alert for ${ticker} updated: ${criteria === 'ABOVE' ? 'above' : 'below'} $${targetPrice}!`
    ));
    setTimeout(() => setActiveAlertToast(null), 4000);
  };

  const handleDeleteAlert = (id: string) => {
    setAlerts(prev => prev.filter(a => a.id !== id));
  };

  // Position management controllers for Portfolio Tracker
  const handleAddPosition = (pos: Omit<PortfolioPosition, 'id'>) => {
    const existing = positionsRef.current.find(p => p.ticker.toUpperCase() === pos.ticker.toUpperCase());
    const isMerge = Boolean(existing);
    let finalShares = pos.shares;
    let finalAvgPrice = pos.buyPrice;

    if (existing) {
      const totalShares = (existing.shares || 0) + pos.shares;
      const totalCost = ((existing.shares || 0) * (existing.buyPrice || 0)) + (pos.shares * pos.buyPrice);
      const weightedAvgPrice = totalShares > 0 ? totalCost / totalShares : pos.buyPrice;
      finalShares = parseFloat(totalShares.toFixed(4));
      finalAvgPrice = parseFloat(weightedAvgPrice.toFixed(4));
    }

    setPositions(prev => {
      const existingIdx = prev.findIndex(p => p.ticker.toUpperCase() === pos.ticker.toUpperCase());
      let next: PortfolioPosition[];

      if (existingIdx >= 0) {
        const cur = prev[existingIdx];
        const totalShares = (cur.shares || 0) + pos.shares;
        const totalCost = ((cur.shares || 0) * (cur.buyPrice || 0)) + (pos.shares * pos.buyPrice);
        const weightedAvgPrice = totalShares > 0 ? totalCost / totalShares : pos.buyPrice;
        const mergedShares = parseFloat(totalShares.toFixed(4));
        const mergedAvgPrice = parseFloat(weightedAvgPrice.toFixed(4));

        const updated: PortfolioPosition = {
          ...cur,
          shares: mergedShares,
          buyPrice: mergedAvgPrice,
          fee: parseFloat(((cur.fee || 0) + (pos.fee || 0)).toFixed(2)),
          companyName: pos.companyName || cur.companyName,
          buyDate: pos.buyDate || cur.buyDate,
          fairPrice: pos.fairPrice !== undefined ? pos.fairPrice : cur.fairPrice,
          annualDivPerShare: pos.annualDivPerShare !== undefined ? pos.annualDivPerShare : cur.annualDivPerShare,
          buyTarget: pos.buyTarget !== undefined ? pos.buyTarget : cur.buyTarget,
          sellTarget: pos.sellTarget !== undefined ? pos.sellTarget : cur.sellTarget,
          currency: pos.currency || cur.currency
        };
        next = [...prev];
        next[existingIdx] = updated;
      } else {
        const newPos: PortfolioPosition = {
          ...pos,
          id: `${Date.now()}-${Math.random()}`
        };
        next = [newPos, ...prev];
      }

      setTimeout(() => {
        fetchRealStockPricesDirect(stocksRef.current, next);
      }, 150);
      return next;
    });

    const newLog: NotificationLog = {
      id: `${Date.now()}-${Math.random()}`,
      timestamp: new Date().toLocaleTimeString(),
      ticker: pos.ticker,
      message: isMerge
        ? tx(
            `Обединена позиция за ${pos.ticker}: общо ${finalShares} бр. със средна цена $${finalAvgPrice}.`,
            `Merged position for ${pos.ticker}: total ${finalShares} shares at avg $${finalAvgPrice}.`
          )
        : tx(
            `Добавена нова позиция в портфолиото: ${pos.shares} бр. @ $${pos.buyPrice}.`,
            `Added new portfolio position: ${pos.shares} shares @ $${pos.buyPrice}.`
          ),
      type: 'success'
    };
    setLogs(prev => [newLog, ...prev]);
    setActiveAlertToast(isMerge
      ? tx(
          `💼 Обединена позиция за ${pos.ticker} (${finalShares} бр. @ $${finalAvgPrice})!`,
          `💼 Merged position for ${pos.ticker} (${finalShares} shares @ $${finalAvgPrice})!`
        )
      : tx(
          `💼 Успешно добавена позиция за ${pos.ticker}!`,
          `💼 Added position for ${pos.ticker}!`
        )
    );
  };

  const handleUpdatePosition = (id: string, updatedPos: Omit<PortfolioPosition, 'id'>) => {
    setPositions(prev => {
      const next = prev.map(p => p.id === id ? { ...updatedPos, id } : p);
      setTimeout(() => {
        fetchRealStockPricesDirect(stocksRef.current, next);
      }, 150);
      return next;
    });
    setActiveAlertToast(tx(`💼 Обновена позиция за ${updatedPos.ticker}!`, `💼 Updated position for ${updatedPos.ticker}!`));
  };

  const handleDeletePosition = (id: string) => {
    setPositions(prev => {
      const next = prev.filter(p => p.id !== id);
      setTimeout(() => {
        fetchRealStockPricesDirect(stocksRef.current, next);
      }, 150);
      return next;
    });
    setActiveAlertToast(tx('💼 Позицията беше изтрита.', '💼 Position deleted.'));
  };

 // Export updated stocks table database back as a clean structured CSV spreadsheet
 const exportCSVFile = () => {
 let csvContent = "Watch,Ticker,Company Name,365 Chart,Date,Price of Calc.,Daily Change %,Current Price,Fair Price,Difference,Over/Under,Market Cap,P/E Ratio,EPS,Sector,Dividend,Signal,52 Low,52 High,AI Analis\n";
 
 stocks.forEach(s => {
 const changeStr = `${s.dailyChangePct >= 0 ? '▲ +' : '▼ '}${Math.abs(s.dailyChangePct).toFixed(2)}%`;
 const differenceStr = s.difference !== null ? `${s.difference.toFixed(2)}%` : '';
 const marketCapStr = s.marketCap || '';
 const peStr = s.peRatio || '';
 const epsStr = s.eps !== null ? `${s.eps.toFixed(2)}$` : '';
 const priceOfCalc = s.priceOfCalc !== null ? `${s.priceOfCalc.toFixed(2)}$` : '';
 const currentPrice = `${s.currentPrice.toFixed(2)}$`;
 const fairPrice = s.fairPrice !== null ? `${s.fairPrice.toFixed(2)}$` : '';
 
 const sector = getSectorForStock(s.ticker, s.profileLink, s.companyName);
 const formattedDiv = formatDividend(s.dividend, s.currentPrice);

 const line = `"${s.watch}","${s.ticker}","${s.companyName}","","${s.date}","${priceOfCalc}","${changeStr}","${currentPrice}","${fairPrice}","${differenceStr}","${s.buySell}","${marketCapStr}","${peStr}","${epsStr}","${sector}","${formattedDiv}","${s.signal}","${s.low52 || ''}$","${s.high52 || ''}$",""\n`;
 csvContent += line;
 });

 const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
 const url = URL.createObjectURL(blob);
 const link = document.createElement("a");
 link.setAttribute("href", url);
 link.setAttribute("download", `Platform_2026_Stocks_Export.csv`);
 document.body.appendChild(link);
 link.click();
 document.body.removeChild(link);
 };

  // Dedicated Separate Window for per-company Calc launched from Interactive Table
  if (stockCalcTicker) {
    return (
      <Suspense fallback={<div className={`min-h-screen bg-bg text-ink flex items-center justify-center text-sm font-bold ${isDark ? 'dark' : ''}`}>{tx('Зареждане на калкулатора...', 'Loading calculator...')}</div>}>
        <StockCalcWindow
          ticker={stockCalcTicker}
          stocks={stocks}
          onUpdateStock={handleUpdateStock}
          currentUser={currentUser}
          isDark={isDark}
          buyThreshold={buyThreshold}
          sellThreshold={sellThreshold}
        />
      </Suspense>
    );
  }

  // Standalone full-page window for Tools calculators opened in a new tab/window
  if (standaloneTool) {
    const toolTabs: Array<{ id: StandaloneToolId; hash: string; label: string }> = [
      { id: 'percent', hash: '#percent-calculator', label: 'Percent' },
      { id: 'profit', hash: '#stock-profit-calculator', label: 'Profit' },
      { id: 'roi', hash: '#cagr-calculator', label: 'CAGR' },
      { id: 'investment', hash: '#investment-calculator', label: tx('Сложна Лихва', 'Compound Interest') },
      { id: 'dividend', hash: '#dividend-calculator', label: 'Dividend' },
      { id: 'inflation', hash: '#inflation-calculator', label: 'Inflation' },
    ];
    const exitStandaloneToPlatform = () => {
      clearHashUrl();
      setStandaloneTool(null);
    };
    const switchStandaloneTool = (id: StandaloneToolId, hash: string) => {
      if (window.history.replaceState) {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${hash}`);
      } else {
        window.location.hash = hash;
      }
      setStandaloneTool(id);
    };

    return (
      <div className={`min-h-screen bg-bg text-ink flex flex-col antialiased ${isDark ? 'dark' : ''}`}>
        <header className="sticky top-0 z-30 border-b border-border bg-card/90 backdrop-blur-md">
          <div className="max-w-[1400px] mx-auto px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <img
                src="/rayves-logo.jpg"
                alt="RayVes Capital"
                className="w-7 h-7 rounded-lg object-cover border border-amber-500/40 shrink-0"
              />
              <div className="flex items-center gap-1.5">
                <span className="text-xs sm:text-sm font-black tracking-tight text-ink">RAYVES CAPITAL</span>
                <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                  Tools
                </span>
              </div>
            </div>

            <nav className="flex items-center gap-1 overflow-x-auto max-w-full">
              {toolTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => switchStandaloneTool(t.id, t.hash)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                    standaloneTool === t.id
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-ink-muted hover:text-ink hover:bg-card-hover'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </nav>

            <div className="flex items-center gap-2 shrink-0">
              <LanguageToggle compact />
              <ThemeToggle />
              <button
                type="button"
                onClick={exitStandaloneToPlatform}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-bg hover:bg-card-hover border border-border text-xs font-bold text-ink transition-colors cursor-pointer"
                title={tx('Отвори основната платформа', 'Back to main platform')}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{tx('Към платформата', 'Back to Platform')}</span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full px-2 sm:px-4 py-3 sm:py-5">
          <Suspense
            fallback={
              <div className="flex items-center justify-center py-24">
                <div className="w-8 h-8 border-4 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin" />
              </div>
            }
          >
            {standaloneTool === 'percent' && (
              <PercentCalculatorModal isOpen={true} standalone={true} onClose={exitStandaloneToPlatform} />
            )}
            {standaloneTool === 'profit' && (
              <ProfitCalculatorModal
                isOpen={true}
                standalone={true}
                onClose={exitStandaloneToPlatform}
                stocks={stocks}
                baseCurrency={baseCurrency}
              />
            )}
            {standaloneTool === 'roi' && (
              <RoiCalculatorModal
                isOpen={true}
                standalone={true}
                onClose={exitStandaloneToPlatform}
                baseCurrency={baseCurrency}
              />
            )}
            {standaloneTool === 'investment' && (
              <InvestmentCalculatorModal
                isOpen={true}
                standalone={true}
                onClose={exitStandaloneToPlatform}
                baseCurrency={baseCurrency}
              />
            )}
            {standaloneTool === 'dividend' && (
              <DividendCalculatorModal
                isOpen={true}
                standalone={true}
                onClose={exitStandaloneToPlatform}
                stocks={stocks}
              />
            )}
            {standaloneTool === 'inflation' && (
              <InflationCalculatorModal
                isOpen={true}
                standalone={true}
                onClose={exitStandaloneToPlatform}
                baseCurrency={baseCurrency}
              />
            )}
          </Suspense>
        </main>
      </div>
    );
  }

  if (isAuthChecking) {
    return (
      <div className={`min-h-screen bg-bg text-ink flex items-center justify-center ${isDark ? 'dark' : ''}`}>
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-4 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin" />
          <span className="text-xs font-bold text-ink-muted uppercase tracking-widest">{tx('Проверка на достъпа...', 'Checking session...')}</span>
        </div>
      </div>
    );
  }

  if (!currentUser && !isGuestMode) {
    return (
      <div className={isDark ? 'dark' : ''}>
        <LandingAuthGate
          onOpenAuth={(mode) => {
            setAuthModalInitialTab(mode === 'signup' ? 'register' : 'login');
            setIsAuthModalOpen(true);
          }}
          onContinueAsGuest={() => {
            setIsGuestMode(true);
            try { localStorage.setItem('app_guest_mode', 'true'); } catch (e) {}
          }}
          isDark={isDark}
          onToggleTheme={toggleTheme}
        />
        <AuthModal
          isOpen={isAuthModalOpen}
          onClose={() => {
            setIsAuthModalOpen(false);
            setAuthFeatureNotice('');
          }}
          currentUser={currentUser}
          initialTab={authModalInitialTab}
          featureNotice={authFeatureNotice}
          onContinueAsGuest={() => {
            setIsGuestMode(true);
            setIsAuthModalOpen(false);
            setAuthFeatureNotice('');
            try { localStorage.setItem('app_guest_mode', 'true'); } catch (e) {}
          }}
        />
      </div>
    );
  }

  return (
  <div className="min-h-screen bg-bg text-ink flex flex-col pb-12 antialiased overflow-x-hidden w-full">

  {/* Main Container */}
  <main className="max-w-[1600px] w-full mx-auto px-3 sm:px-6 pt-5 flex-1 space-y-5">
 
  {/* New User Confirmation Modal */}
  {showNewUserModal && (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-bg border border-red-500/50 rounded-2xl shadow-2xl p-6 max-w-md w-full">
        <h2 className="text-lg font-sans tabular-nums font-extrabold text-red-500 uppercase tracking-tight mb-2">
          {tx('Изчистване на всички данни?', 'Clear all data?')}
        </h2>
        <p className="text-xs font-sans text-ink-muted mb-6">
          {lang === 'en' ? (
            <>Are you sure you want to delete all your stocks, charts, and alerts? This will reset the platform for a <strong>new user</strong>. This action is <strong>irreversible</strong>.</>
          ) : (
            <>Сигурни ли сте, че искате да изтриете всички ваши акции, графики и известия? Това ще нулира платформата за <strong>нов потребител</strong>. Действието е <strong>необратимо</strong>.</>
          )}
        </p>
        <div className="flex justify-end gap-3">
          <button
            onClick={() => setShowNewUserModal(false)}
            className="px-4 py-2 text-xs font-sans tabular-nums font-extrabold text-ink-faint border border-border hover:bg-card-hover transition-colors uppercase"
          >
            {tx('Отказ', 'Cancel')}
          </button>
          <button
            onClick={handleNewUser}
            className="px-4 py-2 text-xs font-sans tabular-nums font-extrabold text-white bg-red-600 hover:bg-red-700 border border-red-700 transition-colors uppercase shadow-lg shadow-red-900/20"
          >
            {tx('Изчисти данните', 'Clear Data')}
          </button>
        </div>
      </div>
    </div>
  )}

  {/* Floating live alerts toast banner */}
  {activeAlertToast && (
    <div className="fixed top-16 right-4 z-[9999] bg-emerald-950/90 border border-emerald-500/60 text-emerald-200 rounded-2xl shadow-2xl p-3.5 max-w-sm flex items-start justify-between gap-3 font-sans tabular-nums text-xs animate-bounce">
      <div className="flex items-start gap-2.5">
        <Bell className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5 animate-pulse" />
        <div>
          <span className="font-extrabold text-emerald-300 block mb-0.5 uppercase tracking-wide">
            🚨 {tx('ИЗВЕСТИЕ ЗА ЦЕНА!', 'PRICE ALERT!')}
          </span>
          <p className="leading-snug">{activeAlertToast}</p>
        </div>
      </div>
      <button
        onClick={() => setActiveAlertToast(null)}
        className="text-emerald-400 hover:text-white transition-colors p-1 cursor-pointer"
        title={tx('Затвори', 'Close')}
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  )}



  {/* Dashboard Header Bar */}
  <div className="flex flex-col items-start gap-4 border-b border-border pb-5 -mx-4 px-4 md:mx-0 md:px-0 relative z-[100] mb-4">
      <div className="flex items-center justify-between w-full flex-wrap sm:flex-nowrap gap-3">
        <a 
          href="/"
          onClick={handleGoHome}
          className="flex items-center gap-3 max-w-full cursor-pointer group select-none no-underline"
          title={tx('Към началната страница на платформата (RAYVES CAPITAL)', 'Go to RAYVES CAPITAL Home')}
        >
          <img 
            src="/rayves-logo.jpg" 
            alt="RayVes Capital" 
            onDoubleClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setShowLogoModal(true);
            }}
            className="h-11 w-auto rounded-xl border border-amber-500/30 object-contain shadow-xs bg-white p-0.5 shrink-0 group-hover:scale-105 transition-transform" 
          />
          <div>
            <h1 className="text-lg sm:text-2xl font-black text-indigo-400 font-sans tracking-tight uppercase leading-none group-hover:text-indigo-300 transition-colors">
              RAYVES CAPITAL
            </h1>
            <span className="text-[11px] font-bold text-ink-muted tracking-wide block">Investing Today. Building Tomorrow. For Our Children. For Their Future.</span>
          </div>
        </a>

        {/* Top-Right Controls: Language Toggle, Theme Toggle & User Account Status Indicator */}
        <div className="flex items-center gap-2 shrink-0">
          <LanguageToggle />
          <ThemeToggle />
          <button
            onClick={() => {
              setAuthModalInitialTab('login');
              setIsAuthModalOpen(true);
            }}
            className={`h-9 px-3.5 rounded-xl border font-sans text-xs font-extrabold transition-all duration-150 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 shadow-xs select-none ${
              currentUser
                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/25'
                : 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30 hover:bg-indigo-500/25 uppercase'
            }`}
            title={currentUser ? tx(`Влезли сте като ${currentUser.email || currentUser.displayName} • Профил / Изход`, `Signed in as ${currentUser.email || currentUser.displayName} • Profile / Sign Out`) : tx('Вход / Синхронизация', 'Sign In / Cloud Sync')}
          >
            <Cloud className={`w-3.5 h-3.5 shrink-0 ${currentUser ? 'text-emerald-400 animate-pulse' : 'text-indigo-400'}`} />
            <span>
              {currentUser 
                ? `👤 ${currentUser.displayName || (currentUser.email ? currentUser.email.split('@')[0] : tx('Профил', 'Profile'))} (🟢 ON)`
                : tx('🔑 Вход / Синхронизация', '🔑 Sign In / Sync')}
            </span>
          </button>
        </div>
      </div>
  </div>

    {/* Main Dashboard Layout: Left Sidebar + Modern Vertical Divider + Right Main Content Area */}
    <div className="flex flex-col lg:flex-row items-stretch w-full gap-0 relative" id="stock-table-section">

      {/* LEFT SIDEBAR NAVIGATION (StockAnalysis.com Style) */}
      <aside className="w-full lg:w-64 xl:w-72 shrink-0 z-40 flex flex-col gap-2.5 lg:gap-3 lg:pr-5 lg:self-start lg:sticky lg:top-4 mb-3 lg:mb-0">
        {/* Global Cmd+K Quick Search Trigger */}
        <button
          type="button"
          onClick={() => setIsCommandPaletteOpen(true)}
          className="hidden lg:flex w-full items-center justify-between gap-2 px-3 py-2 rounded-xl border border-border/80 bg-card/60 hover:bg-card-hover text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer shadow-2xs"
          title={tx('Бързо търсене и навигация (Cmd+K / Ctrl+K)', 'Quick search & navigation (Cmd+K / Ctrl+K)')}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Search className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <span className="truncate font-semibold">{tx('Бързо търсене...', 'Quick search...')}</span>
          </span>
          <kbd className="px-1.5 py-0.5 rounded bg-bg border border-border text-[10px] font-mono font-bold text-ink-faint shrink-0">
            ⌘K
          </kbd>
        </button>

        {/* Navigation Menu Card */}
        <div className="bg-transparent border border-border rounded-2xl p-2 sm:p-3 lg:p-3.5 shadow-xs flex flex-col gap-1.5 lg:gap-2">
          {/* Header Title / Platform Nav label */}
          <div className="px-1.5 lg:px-2 py-1 lg:py-1.5 flex items-center justify-between border-b border-border/50 text-[11px] font-black uppercase tracking-wider text-ink-muted">
            <span className="flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-indigo-400" />
              <span>{tx('Навигация', 'Navigation')}</span>
              <span
                className={`lg:hidden inline-flex h-1.5 w-1.5 rounded-full ${isAutoLiveRefresh ? 'bg-emerald-400' : 'bg-stone-500'}`}
                title={isAutoLiveRefresh ? tx('Живи данни: ВКЛ', 'Live Data: ON') : tx('Живи данни: ИЗКЛ', 'Live Data: OFF')}
              />
            </span>
            <span className="hidden lg:inline-flex text-[10px] px-1.5 py-0.5 rounded-md bg-indigo-500/10 text-indigo-400 font-mono font-bold">
              {tx('Меню', 'Menu')}
            </span>
            <div className="flex lg:hidden items-center gap-1.5">
              <button
                type="button"
                onClick={triggerManualRefresh}
                disabled={isFetchingLivePrices}
                className="p-1 rounded-md border border-border/70 text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer disabled:opacity-50"
                title={tx('Опресни живите котировки', 'Refresh live quotes')}
              >
                <RefreshCw className={`w-3 h-3 ${isFetchingLivePrices ? 'animate-spin text-emerald-400' : 'text-indigo-400'}`} />
              </button>
            </div>
          </div>

          {/* Navigation Items (Stacked vertically on desktop, horizontal bar on mobile with all items) */}
          <nav className="flex lg:flex-col items-center lg:items-stretch gap-1 lg:gap-1.5 overflow-x-auto lg:overflow-x-visible pb-0.5 lg:pb-0 no-scrollbar">
            {/* 1. HOME */}
            <a
              href="#home"
              onClick={(e) => {
                e.preventDefault();
                switchTab('home');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`px-3.5 py-2.5 rounded-xl text-xs font-black uppercase font-sans tabular-nums transition-all cursor-pointer flex items-center justify-between gap-2.5 border shrink-0 lg:w-full group ${
                activeMainTab === 'home'
                  ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/30'
                  : 'bg-transparent hover:bg-card-hover text-ink-muted hover:text-ink border-transparent hover:border-border font-bold'
              }`}
              title={tx('Начало (Home)', 'Home')}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Home className={`w-4 h-4 shrink-0 ${activeMainTab === 'home' ? 'text-white' : 'text-emerald-400 group-hover:scale-110 transition-transform'}`} />
                <span className="truncate">HOME</span>
              </div>
            </a>

            {/* 2. STOCKS (Expandable StockAnalysis-style Dropdown Suite) */}
            <div className="shrink-0 lg:w-full space-y-1">
              <div
                className={`rounded-xl text-xs font-black uppercase font-sans tabular-nums transition-all flex items-center justify-between border shrink-0 lg:w-full group overflow-hidden ${
                  activeMainTab === 'stocks'
                    ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/30'
                    : 'bg-transparent hover:bg-card-hover text-ink-muted hover:text-ink border-transparent hover:border-border font-bold'
                }`}
              >
                <a
                  href="#stocks"
                  onClick={(e) => {
                    e.preventDefault();
                    openStocksSubView('explorer');
                  }}
                  className="flex items-center gap-2.5 min-w-0 flex-1 px-3.5 py-2.5 cursor-pointer"
                >
                  <BarChart2 className={`w-4 h-4 shrink-0 ${activeMainTab === 'stocks' ? 'text-white' : 'text-blue-400 group-hover:scale-110 transition-transform'}`} />
                  <span className="truncate">STOCKS</span>
                </a>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const next = !isStocksMenuOpen;
                    setIsStocksMenuOpen(next);
                    if (next && typeof window !== 'undefined' && window.innerWidth < 1024) {
                      setIsSidebarFairValueOpen(false);
                      setIsSidebarToolsOpen(false);
                      setIsSettingsMenuOpen(false);
                      setIsSidebarOtherOpen(false);
                    }
                  }}
                  className={`px-2.5 py-2.5 border-l cursor-pointer transition-colors ${
                    activeMainTab === 'stocks'
                      ? 'border-indigo-400/40 hover:bg-indigo-500 text-white'
                      : 'border-border/50 hover:bg-card text-ink-faint hover:text-ink'
                  }`}
                  title={isStocksMenuOpen ? tx('Скрий подменю Stocks', 'Collapse Stocks submenu') : tx('Разгъни подменю Stocks', 'Expand Stocks submenu')}
                  aria-label="Toggle Stocks submenu"
                >
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-150 ${isStocksMenuOpen ? 'rotate-180' : ''}`} />
                </button>
              </div>

              {isStocksMenuOpen && (
                <div className="hidden lg:block pl-3 space-y-0.5 border-l border-border/70 ml-3 py-1">
                  {([
                    { id: 'screener', label: 'Stock Screener' },
                    { id: 'exchanges', label: 'Stock Exchanges' },
                    { id: 'countries', label: 'By Country' },
                    { id: 'earnings', label: 'Earnings Calendar' },
                    { id: 'releases', label: 'Earnings Releases', badge: 'SEC' },
                    { id: 'industry', label: 'By Industry' },
                    { id: 'lists', label: 'Stock Lists' },
                    { id: 'top', label: 'Top Stocks' },
                    { id: 'actions', label: 'Corporate Actions' },
                    { id: 'all', label: 'All Stocks' },
                  ] as Array<{ id: StocksHubSubView; label: string; badge?: string }>).map(item => {
                    const isActiveSub = activeMainTab === 'stocks' && stocksSubView === item.id;
                    return (
                      <a
                        key={item.id}
                        href={`#stocks/${item.id}`}
                        onClick={(e) => {
                          e.preventDefault();
                          openStocksSubView(item.id);
                        }}
                        className={`flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-[12px] font-bold transition-colors cursor-pointer ${
                          isActiveSub
                            ? 'bg-indigo-500/15 text-indigo-400'
                            : 'text-ink-muted hover:text-ink hover:bg-card-hover'
                        }`}
                      >
                        <span className="truncate">{item.label}</span>
                        {item.badge && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-600/90 text-white text-[9px] font-black tracking-wide uppercase">
                            {item.badge}
                          </span>
                        )}
                      </a>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 3. ETF */}
            <a
              href="#etf"
              onClick={(e) => {
                e.preventDefault();
                switchTab('etf');
              }}
              className={`px-3.5 py-2.5 rounded-xl text-xs font-black uppercase font-sans tabular-nums transition-all cursor-pointer flex items-center justify-between gap-2.5 border shrink-0 lg:w-full group ${
                activeMainTab === 'etf'
                  ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/30'
                  : 'bg-transparent hover:bg-card-hover text-ink-muted hover:text-ink border-transparent hover:border-border font-bold'
              }`}
              title="ETF Screener & Explorer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <PieChart className={`w-4 h-4 shrink-0 ${activeMainTab === 'etf' ? 'text-white' : 'text-purple-400 group-hover:scale-110 transition-transform'}`} />
                <span className="truncate">ETF</span>
              </div>
            </a>

            {/* 4. COMPARISON TOOL (Multi-Asset: Stocks, ETF, Commodities, Crypto, Bonds) */}
            <a
              href="#compare"
              onClick={(e) => {
                e.preventDefault();
                switchTab('compare');
              }}
              className={`px-3.5 py-2.5 rounded-xl text-xs font-black uppercase font-sans tabular-nums transition-all cursor-pointer flex items-center justify-between gap-2.5 border shrink-0 lg:w-full group ${
                activeMainTab === 'compare'
                  ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/30'
                  : 'bg-transparent hover:bg-card-hover text-ink-muted hover:text-ink border-transparent hover:border-border font-bold'
              }`}
              title={tx('Сравнение на Акции, ETF, Суровини, Крипто и Облигации', 'Compare Stocks, ETFs, Commodities, Crypto & Bonds')}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <ArrowLeftRight className={`w-4 h-4 shrink-0 ${activeMainTab === 'compare' ? 'text-white' : 'text-cyan-400 group-hover:scale-110 transition-transform'}`} />
                <span className="truncate">COMPARISON TOOL</span>
              </div>
            </a>

            {/* 4. INTERACTIVE TABLE */}
            <a
              href="#table"
              onClick={(e) => {
                e.preventDefault();
                switchTab('table');
              }}
              className={`px-3.5 py-2.5 rounded-xl text-xs font-black uppercase font-sans tabular-nums transition-all cursor-pointer flex items-center justify-between gap-2.5 border shrink-0 lg:w-full group ${
                activeMainTab === 'table'
                  ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/30'
                  : 'bg-transparent hover:bg-card-hover text-ink-muted hover:text-ink border-transparent hover:border-border font-bold'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Table className={`w-4 h-4 shrink-0 ${activeMainTab === 'table' ? 'text-white' : 'text-indigo-400 group-hover:scale-110 transition-transform'}`} />
                <span className="truncate">INTERACTIVE TABLE</span>
              </div>
            </a>

            {/* 5. PRICE ALERTS */}
            <a
              href="#alerts"
              onClick={(e) => {
                e.preventDefault();
                if (!currentUser) {
                  handleRequireAuth('PRICE ALERTS SCHEDULE');
                  return;
                }
                switchTab('alerts');
              }}
              className={`px-3.5 py-2.5 rounded-xl text-xs font-black uppercase font-sans tabular-nums transition-all cursor-pointer flex items-center justify-between gap-2.5 border shrink-0 lg:w-full group ${
                activeMainTab === 'alerts'
                  ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/30'
                  : 'bg-transparent hover:bg-card-hover text-ink-muted hover:text-ink border-transparent hover:border-border font-bold'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Bell className={`w-4 h-4 shrink-0 ${activeMainTab === 'alerts' ? 'text-white' : 'text-amber-400 group-hover:scale-110 transition-transform'}`} />
                <span className="truncate">PRICE ALERTS</span>
                {!currentUser && <Lock className="w-3 h-3 text-amber-400 shrink-0" />}
              </div>
            </a>

            {/* 6. PORTFOLIO TRACKER */}
            <a
              href="#portfolio"
              onClick={(e) => {
                e.preventDefault();
                switchTab('portfolio');
              }}
              className={`px-3.5 py-2.5 rounded-xl text-xs font-black uppercase font-sans tabular-nums transition-all cursor-pointer flex items-center justify-between gap-2.5 border shrink-0 lg:w-full group ${
                activeMainTab === 'portfolio'
                  ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/30'
                  : 'bg-transparent hover:bg-card-hover text-ink-muted hover:text-ink border-transparent hover:border-border font-bold'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Briefcase className={`w-4 h-4 shrink-0 ${activeMainTab === 'portfolio' ? 'text-white' : 'text-emerald-400 group-hover:scale-110 transition-transform'}`} />
                <span className="truncate">PORTFOLIO TRACKER</span>
              </div>
            </a>

            {/* 7. ECONOMIC CALENDAR */}
            <button
              type="button"
              onClick={() => setShowEconomicCalendarModal(true)}
              className="px-3.5 py-2.5 rounded-xl text-xs font-bold uppercase font-sans tabular-nums transition-all cursor-pointer flex items-center justify-between gap-2.5 border shrink-0 lg:w-full group bg-transparent hover:bg-card-hover text-ink-muted hover:text-ink border-transparent hover:border-border"
              title={tx('Отвори Economic Calendar (TradingView)', 'Open Economic Calendar (TradingView)')}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Calendar className="w-4 h-4 shrink-0 text-indigo-400 group-hover:scale-110 transition-transform" />
                <span className="truncate">ECONOMIC CALENDAR</span>
              </div>
            </button>

            {/* 8. NEWS */}
            <a
              href="#news"
              onClick={(e) => {
                e.preventDefault();
                switchTab('news');
              }}
              className={`px-3.5 py-2.5 rounded-xl text-xs font-black uppercase font-sans tabular-nums transition-all cursor-pointer flex items-center justify-between gap-2.5 border shrink-0 lg:w-full group ${
                activeMainTab === 'news'
                  ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/30'
                  : 'bg-transparent hover:bg-card-hover text-ink-muted hover:text-ink border-transparent hover:border-border font-bold'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Newspaper className={`w-4 h-4 shrink-0 ${activeMainTab === 'news' ? 'text-white' : 'text-sky-400 group-hover:scale-110 transition-transform'}`} />
                <span className="truncate">NEWS</span>
              </div>
            </a>

            {/* 8. AI Анализ */}
            <a
              href="#ai"
              onClick={(e) => {
                e.preventDefault();
                switchTab('ai');
              }}
              className={`px-3.5 py-2.5 rounded-xl text-xs font-black uppercase font-sans tabular-nums transition-all cursor-pointer flex items-center justify-between gap-2.5 border shrink-0 lg:w-full group ${
                activeMainTab === 'ai'
                  ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/30'
                  : 'bg-transparent hover:bg-card-hover text-ink-muted hover:text-ink border-transparent hover:border-border font-bold'
              }`}
              title={tx('Отвори AI Анализ', 'Open AI Research')}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Sparkles className={`w-4 h-4 shrink-0 ${activeMainTab === 'ai' ? 'text-white' : 'text-amber-400 group-hover:scale-110 transition-transform'}`} />
                <span className="truncate">{tx('AI Анализ', 'AI Analysis')}</span>
              </div>
            </a>

            {/* 9. Fair Value platform (opens in new window/tab) */}
            <a
              href={`${typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/'}#fair-value-suite`}
              target="_blank"
              rel="noopener noreferrer"
              className={`px-3.5 py-2.5 rounded-xl text-xs uppercase font-sans tabular-nums transition-all cursor-pointer flex items-center justify-between gap-2.5 border shrink-0 lg:w-full group select-none ${
                activeMainTab === 'fair-value-suite'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-indigo-500 shadow-md shadow-indigo-600/30 font-black'
                  : 'bg-transparent hover:bg-card-hover text-ink-muted hover:text-ink border-transparent hover:border-border font-bold'
              }`}
              title={tx('Отвори Fair Value platform (10 калкулатора) в нов прозорец', 'Open Fair Value platform (10 calculators) in a new tab')}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Scale className={`w-4 h-4 shrink-0 ${activeMainTab === 'fair-value-suite' ? 'text-white' : 'text-blue-400 group-hover:scale-110 transition-transform'}`} />
                <span className="truncate">Fair Value platform</span>
              </div>
            </a>

            {/* 10. Tools */}
            <div className="shrink-0 lg:w-full space-y-1">
              <button
                type="button"
                onClick={() => {
                  const next = !isSidebarToolsOpen;
                  setIsSidebarToolsOpen(next);
                  if (next && typeof window !== 'undefined' && window.innerWidth < 1024) {
                    setIsStocksMenuOpen(false);
                    setIsSidebarFairValueOpen(false);
                    setIsSettingsMenuOpen(false);
                    setIsSidebarOtherOpen(false);
                  }
                }}
                className={`px-3.5 py-2.5 rounded-xl text-xs uppercase font-sans tabular-nums transition-all cursor-pointer flex items-center justify-between gap-2.5 border shrink-0 lg:w-full group select-none ${
                  isSidebarToolsOpen
                    ? 'bg-card-hover text-ink border-border font-black'
                    : 'bg-transparent hover:bg-card-hover text-ink-muted hover:text-ink border-transparent hover:border-border font-bold'
                }`}
                title={tx('Отвори / затвори падащо меню Tools', 'Toggle Tools dropdown menu')}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Wrench className="w-4 h-4 text-emerald-400 group-hover:rotate-45 transition-transform shrink-0" />
                  <span className="truncate">Tools</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400 font-mono font-bold">
                    8
                  </span>
                  <ChevronDown className={`w-3.5 h-3.5 text-ink-muted group-hover:text-ink transition-transform duration-150 shrink-0 ${isSidebarToolsOpen ? 'rotate-180 text-emerald-400' : ''}`} />
                </div>
              </button>

              {isSidebarToolsOpen && (
                <div className="hidden lg:block pl-3 space-y-0.5 border-l border-border/70 ml-3 py-1">
                  <a
                    href={`${typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/'}#percent-calculator`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full text-left flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-[12px] font-bold text-ink-muted hover:text-ink hover:bg-card-hover transition-colors group cursor-pointer"
                    title={tx('Отвори Percentage Calculator в нов прозорец', 'Open Percentage Calculator in a new tab')}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Percent className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span className="truncate">Percent Calculator</span>
                    </span>
                    <ExternalLink className="w-3 h-3 text-ink-faint group-hover:text-cyan-400 transition-colors shrink-0" />
                  </a>
                  <a
                    href={`${typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/'}#stock-profit-calculator`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full text-left flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-[12px] font-bold text-ink-muted hover:text-ink hover:bg-card-hover transition-colors group cursor-pointer"
                    title={tx('Отвори Stock Profit Calculator в нов прозорец', 'Open Stock Profit Calculator in a new tab')}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <TrendingUp className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="truncate">Profit Calculator</span>
                    </span>
                    <ExternalLink className="w-3 h-3 text-ink-faint group-hover:text-amber-400 transition-colors shrink-0" />
                  </a>
                  <a
                    href={`${typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/'}#cagr-calculator`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full text-left flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-[12px] font-bold text-ink-muted hover:text-ink hover:bg-card-hover transition-colors group cursor-pointer"
                    title={tx('Отвори CAGR Calculator в нов прозорец', 'Open CAGR Calculator in a new tab')}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Calculator className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span className="truncate">CAGR Calculator</span>
                    </span>
                    <ExternalLink className="w-3 h-3 text-ink-faint group-hover:text-emerald-400 transition-colors shrink-0" />
                  </a>
                  <a
                    href={`${typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/'}#investment-calculator`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full text-left flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-[12px] font-bold text-ink-muted hover:text-ink hover:bg-card-hover transition-colors group cursor-pointer"
                    title={tx('Отвори Сложна Лихва & Растеж в нов прозорец', 'Open Compound Interest Calculator in a new tab')}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <TrendingUp className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                      <span className="truncate">{tx('Сложна Лихва', 'Compound Interest')}</span>
                    </span>
                    <ExternalLink className="w-3 h-3 text-ink-faint group-hover:text-purple-400 transition-colors shrink-0" />
                  </a>
                  <a
                    href={`${typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/'}#dividend-calculator`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full text-left flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-[12px] font-bold text-ink-muted hover:text-ink hover:bg-card-hover transition-colors group cursor-pointer"
                    title={tx('Отвори Dividend & DRIP Калкулатор в нов прозорец', 'Open Dividend & DRIP Calculator in a new tab')}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <DollarSign className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span className="truncate">Dividend Calculator</span>
                    </span>
                    <ExternalLink className="w-3 h-3 text-ink-faint group-hover:text-emerald-400 transition-colors shrink-0" />
                  </a>
                  <a
                    href={`${typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/'}#inflation-calculator`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full text-left flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-[12px] font-bold text-ink-muted hover:text-ink hover:bg-card-hover transition-colors group cursor-pointer"
                    title={tx('Отвори Inflation Calculator (Реален CPI) в нов прозорец', 'Open Inflation Calculator (Real CPI) in a new tab')}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Flame className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      <span className="truncate">Inflation Calculator</span>
                    </span>
                    <ExternalLink className="w-3 h-3 text-ink-faint group-hover:text-rose-400 transition-colors shrink-0" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setShowDcfModal(true)}
                    className="w-full text-left flex items-center gap-2 px-3 py-1.5 rounded-lg text-[12px] font-bold text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
                    title={tx('Отвори DCF Calculator', 'Open DCF Calculator')}
                  >
                    <Calculator className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                    <span className="truncate">DCF Calculator</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowFairValueModal(true)}
                    className="w-full text-left flex items-center gap-2 px-3 py-1.5 rounded-lg text-[12px] font-bold text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
                    title={tx('Отвори Fair Value (P/E)', 'Open Fair Value (P/E)')}
                  >
                    <Calculator className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                    <span className="truncate">Fair Value (P/E)</span>
                  </button>
                </div>
              )}
            </div>

            {/* 11. Настройки */}
            <div ref={settingsMenuRef} className="relative shrink-0 lg:w-full space-y-1">
              <button
                type="button"
                onClick={() => {
                  const next = !isSettingsMenuOpen;
                  setIsSettingsMenuOpen(next);
                  if (next && typeof window !== 'undefined' && window.innerWidth < 1024) {
                    setIsStocksMenuOpen(false);
                    setIsSidebarFairValueOpen(false);
                    setIsSidebarToolsOpen(false);
                    setIsSidebarOtherOpen(false);
                  }
                }}
                className={`px-3.5 py-2.5 rounded-xl text-xs uppercase font-sans tabular-nums transition-all cursor-pointer flex items-center justify-between gap-2.5 border shrink-0 lg:w-full group select-none ${
                  isSettingsMenuOpen
                    ? 'bg-card-hover text-ink border-border font-black'
                    : 'bg-transparent hover:bg-card-hover text-ink-muted hover:text-ink border-transparent hover:border-border font-bold'
                }`}
                title={tx('Отвори системни настройки и операции', 'Open system settings & actions')}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Settings2 className="w-4 h-4 text-indigo-400 group-hover:rotate-90 transition-transform duration-300 shrink-0" />
                  <span className="truncate">{tx('Настройки', 'Settings')}</span>
                </div>
                <ChevronDown className={`w-3.5 h-3.5 text-ink-muted group-hover:text-ink transition-transform duration-150 shrink-0 ${isSettingsMenuOpen ? 'rotate-180 text-indigo-400' : ''}`} />
              </button>

              {isSettingsMenuOpen && (
                <div className="hidden lg:block pl-3 space-y-0.5 border-l border-border/70 ml-3 py-1">
                  <button
                    type="button"
                    onClick={() => { exportCSVFile(); setIsSettingsMenuOpen(false); }}
                    className="w-full text-left flex items-center gap-2 px-3 py-1.5 rounded-lg text-[12px] font-bold text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                    <span className="truncate">{tx('Експорт CSV', 'Export CSV')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { handleRestoreDefaults(); setIsSettingsMenuOpen(false); }}
                    className="w-full text-left flex items-center gap-2 px-3 py-1.5 rounded-lg text-[12px] font-bold text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
                    title={tx('Върнете началните фабрични данни', 'Restore default factory data')}
                  >
                    <ArchiveRestore className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="truncate">{tx('Фабрични данни', 'Restore Defaults')}</span>
                  </button>
                  <div className="h-px bg-border/40 my-1 mx-2" />
                  <button
                    type="button"
                    onClick={() => { setShowNewUserModal(true); setIsSettingsMenuOpen(false); }}
                    className="w-full text-left flex items-center gap-2 px-3 py-1.5 rounded-lg text-[12px] font-bold text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                    title={tx('Изтрийте всичко и започнете начисто', 'Clear all data and start fresh')}
                  >
                    <Trash2 className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    <span className="truncate">{tx('Нов потребител (Изчисти)', 'New User (Reset)')}</span>
                  </button>
                </div>
              )}
            </div>

            {/* 12. Other */}
            <div className="shrink-0 lg:w-full space-y-1">
              <button
                type="button"
                onClick={() => {
                  const next = !isSidebarOtherOpen;
                  setIsSidebarOtherOpen(next);
                  switchTab('other');
                  if (next && typeof window !== 'undefined' && window.innerWidth < 1024) {
                    setIsStocksMenuOpen(false);
                    setIsSidebarFairValueOpen(false);
                    setIsSidebarToolsOpen(false);
                    setIsSettingsMenuOpen(false);
                  }
                }}
                className={`px-3.5 py-2.5 rounded-xl text-xs uppercase font-sans tabular-nums transition-all cursor-pointer flex items-center justify-between gap-2.5 border shrink-0 lg:w-full group select-none ${
                  activeMainTab === 'other'
                    ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/30 font-black'
                    : isSidebarOtherOpen
                      ? 'bg-card-hover text-ink border-border font-black'
                      : 'bg-transparent hover:bg-card-hover text-ink-muted hover:text-ink border-transparent hover:border-border font-bold'
                }`}
                title={tx('Отвори категория Other', 'Open Other section')}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Layers className={`w-4 h-4 shrink-0 transition-transform group-hover:scale-110 ${activeMainTab === 'other' ? 'text-white' : 'text-purple-400'}`} />
                  <span className="truncate">Other</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono font-bold ${
                    activeMainTab === 'other' ? 'bg-white/20 text-white' : 'bg-purple-500/10 text-purple-400'
                  }`}>
                    4
                  </span>
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-150 shrink-0 ${
                    activeMainTab === 'other' ? 'text-white' : 'text-ink-muted group-hover:text-ink'
                  } ${isSidebarOtherOpen ? 'rotate-180' : ''}`} />
                </div>
              </button>

              {isSidebarOtherOpen && (
                <div className="hidden lg:block pl-3 space-y-0.5 border-l border-border/70 ml-3 py-1">
                  <button
                    type="button"
                    onClick={() => switchTab('other')}
                    className="w-full text-left flex items-center gap-2 px-3 py-1.5 rounded-lg text-[12px] font-bold text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
                  >
                    <Bell className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="truncate">{tx('Лог на известията', 'Activity & Alert Log')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      switchTab('other');
                      setIsCsvUploaderOpen(true);
                    }}
                    className="w-full text-left flex items-center gap-2 px-3 py-1.5 rounded-lg text-[12px] font-bold text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="truncate">Google Sheets & CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsQuoteModalOpen(true)}
                    className="w-full text-left flex items-center gap-2 px-3 py-1.5 rounded-lg text-[12px] font-bold text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="truncate">{tx('Цитат на Деня', 'Quote of the Day')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowFinancialFlagsModal(true)}
                    className="w-full text-left flex items-center gap-2 px-3 py-1.5 rounded-lg text-[12px] font-bold text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="truncate">Financial Flags 🟢🟡🔴</span>
                  </button>
                </div>
              )}
            </div>
          </nav>

          {/* Mobile Submenus (Rendered cleanly below the horizontal bar so nav buttons never stretch) */}
          {isStocksMenuOpen && (
            <div className="lg:hidden grid grid-cols-2 gap-1.5 pt-2 mt-0.5 border-t border-border/60">
              {([
                { id: 'explorer', label: tx('Анализ на акция', 'Stock Analysis') },
                { id: 'screener', label: 'Stock Screener' },
                { id: 'exchanges', label: 'Stock Exchanges' },
                { id: 'countries', label: 'By Country' },
                { id: 'earnings', label: 'Earnings Calendar' },
                { id: 'releases', label: 'Earnings Releases', badge: 'SEC' },
                { id: 'industry', label: 'By Industry' },
                { id: 'lists', label: 'Stock Lists' },
                { id: 'top', label: 'Top Stocks' },
                { id: 'actions', label: 'Corporate Actions' },
                { id: 'all', label: 'All Stocks' },
              ] as Array<{ id: StocksHubSubView; label: string; badge?: string }>).map(item => {
                const isActiveSub = activeMainTab === 'stocks' && stocksSubView === item.id;
                return (
                  <a
                    key={item.id}
                    href={item.id === 'explorer' ? '#stocks' : `#stocks/${item.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      openStocksSubView(item.id);
                    }}
                    className={`flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                      isActiveSub
                        ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-400'
                        : 'bg-card/60 border-border/60 text-ink-muted hover:text-ink hover:bg-card-hover'
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                    {item.badge && (
                      <span className="px-1 py-0.5 rounded bg-rose-600/90 text-white text-[8px] font-black uppercase shrink-0">
                        {item.badge}
                      </span>
                    )}
                  </a>
                );
              })}
            </div>
          )}

          {/* Mobile Tools Submenu */}
          {isSidebarToolsOpen && (
            <div className="lg:hidden grid grid-cols-2 gap-1.5 pt-2 mt-0.5 border-t border-border/60">
              <a
                href={`${typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/'}#percent-calculator`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setIsSidebarToolsOpen(false)}
                className="flex items-center justify-between gap-1 px-2 py-2 rounded-lg text-[11px] font-bold border bg-card/60 border-border/60 text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <Percent className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span className="truncate">Percent Calculator</span>
                </span>
                <ExternalLink className="w-3 h-3 text-ink-faint shrink-0" />
              </a>
              <a
                href={`${typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/'}#stock-profit-calculator`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setIsSidebarToolsOpen(false)}
                className="flex items-center justify-between gap-1 px-2 py-2 rounded-lg text-[11px] font-bold border bg-card/60 border-border/60 text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <TrendingUp className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate">Profit Calculator</span>
                </span>
                <ExternalLink className="w-3 h-3 text-ink-faint shrink-0" />
              </a>
              <a
                href={`${typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/'}#cagr-calculator`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setIsSidebarToolsOpen(false)}
                className="flex items-center justify-between gap-1 px-2 py-2 rounded-lg text-[11px] font-bold border bg-card/60 border-border/60 text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <Calculator className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">CAGR Calculator</span>
                </span>
                <ExternalLink className="w-3 h-3 text-ink-faint shrink-0" />
              </a>
              <a
                href={`${typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/'}#investment-calculator`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setIsSidebarToolsOpen(false)}
                className="flex items-center justify-between gap-1 px-2 py-2 rounded-lg text-[11px] font-bold border bg-card/60 border-border/60 text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <TrendingUp className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                  <span className="truncate">{tx('Сложна Лихва', 'Compound Interest')}</span>
                </span>
                <ExternalLink className="w-3 h-3 text-ink-faint shrink-0" />
              </a>
              <a
                href={`${typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/'}#dividend-calculator`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setIsSidebarToolsOpen(false)}
                className="flex items-center justify-between gap-1 px-2 py-2 rounded-lg text-[11px] font-bold border bg-card/60 border-border/60 text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <DollarSign className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">Dividend Calculator</span>
                </span>
                <ExternalLink className="w-3 h-3 text-ink-faint shrink-0" />
              </a>
              <a
                href={`${typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/'}#inflation-calculator`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setIsSidebarToolsOpen(false)}
                className="flex items-center justify-between gap-1 px-2 py-2 rounded-lg text-[11px] font-bold border bg-card/60 border-border/60 text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <Flame className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span className="truncate">Inflation Calculator</span>
                </span>
                <ExternalLink className="w-3 h-3 text-ink-faint shrink-0" />
              </a>
              <button
                type="button"
                onClick={() => { setShowDcfModal(true); setIsSidebarToolsOpen(false); }}
                className="flex items-center gap-1.5 px-2 py-2 rounded-lg text-[11px] font-bold border bg-card/60 border-border/60 text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
              >
                <Calculator className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span className="truncate">DCF Calculator</span>
              </button>
              <button
                type="button"
                onClick={() => { setShowFairValueModal(true); setIsSidebarToolsOpen(false); }}
                className="flex items-center gap-1.5 px-2 py-2 rounded-lg text-[11px] font-bold border bg-card/60 border-border/60 text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
              >
                <Calculator className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                <span className="truncate">Fair Value (P/E)</span>
              </button>
            </div>
          )}

          {/* Mobile Settings Submenu */}
          {isSettingsMenuOpen && (
            <div data-settings-menu="true" className="lg:hidden grid grid-cols-1 sm:grid-cols-3 gap-1.5 pt-2 mt-0.5 border-t border-border/60">
              <button
                type="button"
                onClick={() => { exportCSVFile(); setIsSettingsMenuOpen(false); }}
                className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-[11px] font-bold border bg-card/60 border-border/60 text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                <span className="truncate">{tx('Експорт CSV', 'Export CSV')}</span>
              </button>
              <button
                type="button"
                onClick={() => { handleRestoreDefaults(); setIsSettingsMenuOpen(false); }}
                className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-[11px] font-bold border bg-card/60 border-border/60 text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
              >
                <ArchiveRestore className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="truncate">{tx('Фабрични данни', 'Restore Defaults')}</span>
              </button>
              <button
                type="button"
                onClick={() => { setShowNewUserModal(true); setIsSettingsMenuOpen(false); }}
                className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-[11px] font-bold border bg-rose-500/10 border-rose-500/30 text-rose-400 hover:bg-rose-500/20 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span className="truncate">{tx('Нов потребител (Изчисти)', 'New User (Reset)')}</span>
              </button>
            </div>
          )}

          {/* Mobile Other Submenu */}
          {isSidebarOtherOpen && (
            <div className="lg:hidden grid grid-cols-2 gap-1.5 pt-2 mt-0.5 border-t border-border/60">
              <button
                type="button"
                onClick={() => { switchTab('other'); setIsSidebarOtherOpen(false); }}
                className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-[11px] font-bold border bg-card/60 border-border/60 text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="truncate">{tx('Лог на известията', 'Activity & Alert Log')}</span>
              </button>
              <button
                type="button"
                onClick={() => { switchTab('other'); setIsCsvUploaderOpen(true); setIsSidebarOtherOpen(false); }}
                className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-[11px] font-bold border bg-card/60 border-border/60 text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="truncate">Google Sheets & CSV</span>
              </button>
              <button
                type="button"
                onClick={() => { setIsQuoteModalOpen(true); setIsSidebarOtherOpen(false); }}
                className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-[11px] font-bold border bg-card/60 border-border/60 text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="truncate">{tx('Цитат на Деня', 'Quote of the Day')}</span>
              </button>
              <button
                type="button"
                onClick={() => { setShowFinancialFlagsModal(true); setIsSidebarOtherOpen(false); }}
                className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-[11px] font-bold border bg-card/60 border-border/60 text-ink-muted hover:text-ink hover:bg-card-hover transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="truncate">Financial Flags 🟢🟡🔴</span>
              </button>
            </div>
          )}
        </div>

        {/* Market Status Quick Glance Card (StockAnalysis Style - desktop only) */}
        <div className="hidden lg:flex flex-col bg-transparent border border-border/70 rounded-2xl p-3 shadow-xs space-y-2 text-xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-ink-muted">
            <span className="flex items-center gap-1.5">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400"></span>
              </span>
              <span>{tx('Статус Пазар', 'Market Status')}</span>
            </span>
            <span className="text-emerald-400 font-mono font-bold">LIVE 24/7</span>
          </div>
          <div className="space-y-1 pt-1.5 border-t border-border/40 text-[11px]">
            <div className="text-ink-faint flex justify-between">
              <span>{tx('Активи в таблицата:', 'Table Assets:')}</span>
              <span className="font-bold text-ink">{stocks.length}</span>
            </div>
            <div className="text-ink-faint flex justify-between">
              <span>{tx('Ценови известия:', 'Price Alerts:')}</span>
              <span className="font-bold text-amber-400">{alerts.length}</span>
            </div>
            <div className="text-ink-faint flex justify-between">
              <span>{tx('Портфолио активи:', 'Portfolio Holdings:')}</span>
              <span className="font-bold text-indigo-400">{positions.length}</span>
            </div>
          </div>
        </div>

        {/* Unified Live Data, Refresh & Sources Status Dropdown (below Статус Пазар, desktop sidebar) */}
        <div className="hidden lg:flex items-center">
          <DataSourcesStatusPill
            isAutoLiveRefresh={isAutoLiveRefresh}
            onToggleAutoLiveRefresh={() => setIsAutoLiveRefresh(!isAutoLiveRefresh)}
            isFetchingLivePrices={isFetchingLivePrices}
            onManualRefresh={triggerManualRefresh}
          />
        </div>
      </aside>

      {/* MODERN VERTICAL DIVIDER (StockAnalysis & Bloomberg Style) */}
      <div className="hidden lg:flex flex-col items-center shrink-0 self-stretch px-1 select-none pointer-events-none" aria-hidden="true">
        <div className="w-px h-full bg-gradient-to-b from-indigo-500/50 via-border/80 to-border/20 relative">
          <div className="sticky top-20 w-1 h-36 -left-[2px] bg-indigo-500/20 blur-xs rounded-full pointer-events-none" />
        </div>
      </div>

      {/* RIGHT MAIN CONTENT AREA */}
      <div className="flex-1 min-w-0 w-full space-y-4 lg:pl-5">
        <Suspense
          fallback={
            <div className="space-y-4 animate-pulse">
              <div className="h-28 rounded-2xl border border-border bg-card/60" />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="h-24 rounded-2xl border border-border bg-card/50" />
                <div className="h-24 rounded-2xl border border-border bg-card/50" />
                <div className="h-24 rounded-2xl border border-border bg-card/50" />
                <div className="h-24 rounded-2xl border border-border bg-card/50" />
              </div>
              <div className="h-64 rounded-2xl border border-border bg-card/40" />
            </div>
          }
        >

        {/* Dynamic indices banner strip (Index Markets / US Markets) — hidden in Fair Value platform */}
        {activeMainTab !== 'fair-value-suite' && (
          <IndicesStrip 
            indices={indices} 
            isSimulating={isSimulating}
            className="mt-0 mb-2"
          />
        )}

        {/* Home Tab (StockAnalysis.com Style Landing Page) */}
        {activeMainTab === 'home' && (
          <HomeLandingView
            stocks={stocks}
            indices={indices}
            onSelectStock={(st) => {
              setSelectedStockForStocksTab(st);
              switchTab('stocks');
            }}
            onAddStockToTable={(newStock) => {
              setStocks(prev => (prev.some(s => s.ticker === newStock.ticker) ? prev : [newStock, ...prev]));
            }}
            onSwitchTab={switchTab}
            onOpenDcfModal={() => setShowDcfModal(true)}
          />
        )}

        {/* ETF Tab */}
        {activeMainTab === 'etf' && (
          <EtfExplorerView
            onSelectEtf={(etfStock) => {
              setSelectedStockForStocksTab(etfStock);
              switchTab('stocks');
            }}
          />
        )}

        {/* Comparison Tool Tab (Top-Level Multi-Asset Comparison) */}
        {activeMainTab === 'compare' && (
          <StockComparisonView onSelectSymbol={openSymbolInExplorer} />
        )}

        {/* Top Market Widgets: Top Gainer, Top Loser, Fear & Greed Index */}
      {activeMainTab === 'table' && (
        <>
          <MarketSummaryWidgets 
            stocks={stocks}
            activeFilter={activeFilter}
            onSetActiveFilter={setActiveFilter}
            displayCurrency={stockDisplayCurrency}
            fxRates={fxRates}
          />

          {/* Bento Board Toggle & Collapsible Analytics */}
          <div className="mb-3 flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                setShowBentoAnalytics(prev => {
                  const next = !prev;
                  try {
                    localStorage.setItem('show_bento_analytics', String(next));
                  } catch {}
                  return next;
                });
              }}
              className="px-3.5 py-2 rounded-xl border border-border bg-card/70 hover:bg-card-hover text-xs font-bold text-ink inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <PieChart className="w-4 h-4 text-indigo-400" />
              <span>{tx('Аналитични графики (Over/Under · Deal Finder · Сигнали)', 'Analytics Charts (Over/Under · Deal Finder · Signals)')}</span>
              <ChevronDown className={`w-3.5 h-3.5 text-ink-muted transition-transform ${showBentoAnalytics ? 'rotate-180' : ''}`} />
            </button>
          </div>

          {showBentoAnalytics && (
            <BentoCharts 
              stocks={stocks} 
              activeFilter={activeFilter}
              onSetActiveFilter={setActiveFilter}
              buyThreshold={buyThreshold}
              sellThreshold={sellThreshold}
              onUpdateThresholds={handleUpdateThresholds}
              signalThreshold={signalThreshold}
              onUpdateSignalThreshold={handleUpdateSignalThreshold}
            />
          )}
        </>
      )}

    {activeMainTab === 'table' ? (
      <>
        <StockTable 
          stocks={stocks} 
          alerts={alerts}
          currentUser={currentUser}
          onRequireAuth={handleRequireAuth}
          onAddAlert={handleAddAlert}
          onUpdateAlert={handleUpdateAlert}
          onDeleteAlert={handleDeleteAlert}
          onUpdateStock={handleUpdateStock} 
          onDeleteStock={handleDeleteStock}
          onSelectStockForAi={setSelectedStockForAi} 
          onNavigateToStocksTab={(stk) => {
            setSelectedStockForStocksTab(stk);
            switchTab('stocks');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          activeFilter={activeFilter}
          onSetActiveFilter={setActiveFilter}
          buyThreshold={buyThreshold}
          sellThreshold={sellThreshold}
          signalThreshold={signalThreshold}
          displayCurrency={stockDisplayCurrency}
          fxRates={fxRates}
          onAddStock={(newStock) => {
            // Smart extraction in case someone passed "Samsung Electronics Co., Ltd. (KRX:005930)"
            let sym = newStock.ticker.trim();
            let parsedName = newStock.companyName;
            const parenMatch = sym.match(/^(.*?)\(\s*([A-Za-z0-9_.:\-\s]+)\s*\)\s*$/);
            if (parenMatch) {
              const namePart = parenMatch[1].trim().replace(/[-–—]+$/, '').trim();
              if (namePart && (!parsedName || parsedName === sym)) parsedName = namePart;
              sym = parenMatch[2].trim().toUpperCase().replace(/\s+/g, '');
            }
            if (/^\d{6}$/.test(sym)) sym = `KRX:${sym}`;
            const upper = sym.toUpperCase();

            setDeletedStockTickers(prev => {
              const next = prev.filter(t => t !== upper);
              try {
                localStorage.setItem('user_portfolio_deleted_tickers', JSON.stringify(next));
              } catch (e) {}
              return next;
            });
            setStocks(prev => {
              const existingIdx = prev.findIndex(s => s.ticker.toUpperCase() === upper);
              let nextList: Stock[];
              const resolvedPrice = (typeof newStock.currentPrice === 'number' && newStock.currentPrice > 0)
                ? newStock.currentPrice
                : (typeof newStock.priceOfCalc === 'number' && newStock.priceOfCalc > 0 ? newStock.priceOfCalc : 100);

              const completeStock: Stock = {
                watch: newStock.watch || '',
                ticker: upper,
                companyName: parsedName || upper,
                date: newStock.date || new Date().toLocaleDateString(locale),
                priceOfCalc: newStock.priceOfCalc ?? resolvedPrice,
                dailyChangePct: newStock.dailyChangePct ?? 0,
                currentPrice: resolvedPrice,
                fairPrice: newStock.fairPrice ?? null,
                difference: newStock.difference ?? null,
                buySell: newStock.buySell || 'ДРУГИ',
                sector: newStock.sector || 'Technology',
                peRatio: newStock.peRatio ?? null,
                eps: newStock.eps ?? null,
                profileLink: newStock.profileLink || `https://finance.yahoo.com/quote/${upper}`,
                dividend: newStock.dividend || '-',
                signal: newStock.signal || 'Hold',
                low52: newStock.low52 ?? null,
                high52: newStock.high52 ?? null,
                dividendYield: newStock.dividendYield ?? 0,
                marketCap: newStock.marketCap || 0,
                currency: newStock.currency || (upper.startsWith('KRX:') ? 'KRW' : 'USD'),
                ...newStock
              };

              if (existingIdx >= 0) {
                nextList = [...prev];
                nextList[existingIdx] = { ...nextList[existingIdx], ...completeStock };
              } else {
                nextList = [...prev, completeStock];
              }

              // Reset filter so the newly added stock is never hidden
              setActiveFilter({ type: 'all', value: 'all' });

              setTimeout(() => {
                fetchRealStockPricesDirect(nextList);
              }, 100);
              return nextList;
            });
            const newLog = {
              id: `${Date.now()}-${Math.random()}`,
              timestamp: new Date().toLocaleTimeString(),
              ticker: upper,
              message: tx(`Добавен актив: ${parsedName || upper} (${upper})`, `Added asset: ${parsedName || upper} (${upper})`),
              type: 'success' as const
            };
            setLogs(prev => [newLog, ...prev]);
            setActiveAlertToast(tx(`Акцията ${parsedName || upper} (${upper}) беше добавена в таблицата!`, `Added ${parsedName || upper} (${upper}) to the table!`));
            setTimeout(() => setActiveAlertToast(null), 4000);
          }}
        />
        
      </>
    ) : activeMainTab === 'stocks' && stocksSubView !== 'explorer' ? (
      <StocksHubContainer
        subView={stocksSubView}
        onChangeSubView={openStocksSubView}
        onSelectSymbol={openSymbolInExplorer}
      />
    ) : activeMainTab === 'stocks' ? (
      <div className="space-y-4 font-sans">
        {/* Quick stock selector & search header (Centered Hero Style matching HOME & ETF) */}
        <div className="rounded-2xl border border-border bg-gradient-to-br from-card via-card to-indigo-950/15 px-4 py-2.5 sm:px-5 sm:py-3 min-h-[112px] flex flex-col justify-center shadow-xs">
          <div className="max-w-5xl mx-auto w-full text-center space-y-2">
            <h2 className="text-base sm:text-lg font-black tracking-tight text-ink leading-tight">
              Stocks Deep Analysis
            </h2>

            <div className="w-full max-w-2xl mx-auto text-left">
              <StockAnalysisSearchCombobox
                stocks={stocks}
                selectedStock={selectedStockForStocksTab || stocks[0] || null}
                onSelectStock={(stk) => setSelectedStockForStocksTab(stk)}
                size="hero"
                onAddStockToTable={(stk) => {
                  const sym = stk.ticker.toUpperCase().trim();
                  if (!stocks.some(s => s.ticker.toUpperCase().trim() === sym)) {
                    setStocks(prev => [stk, ...prev]);
                    setActiveAlertToast(tx(
                      `Активът ${stk.ticker} (${stk.companyName}) беше успешно добавен към Интерактивната таблица!`,
                      `Added ${stk.ticker} (${stk.companyName}) to the Interactive Table!`
                    ));
                    setTimeout(() => setActiveAlertToast(null), 4000);
                  }
                }}
              />
            </div>

            {/* Trending Tickers Strip (Single Row) */}
            <div className="w-full flex items-center justify-start lg:justify-center flex-nowrap overflow-x-auto no-scrollbar gap-1 pt-0.5 pb-0.5">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-ink-faint mr-1 shrink-0 whitespace-nowrap">
                <Flame className="w-3 h-3 text-amber-400" />
                Trending:
              </span>
              {(['NVDA', 'AAPL', 'MSFT', 'GOOG', 'AMZN', 'META', 'TSLA', 'AMAT', 'ASML', 'AVGO'] as const).map(sym => {
                const match = stocks.find(s => s.ticker.toUpperCase() === sym);
                const pct = match?.dailyChangePct;
                return (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => {
                      if (match) {
                        setSelectedStockForStocksTab(match);
                      } else {
                        setSelectedStockForStocksTab({
                          watch: '',
                          ticker: sym,
                          companyName: sym,
                          date: '',
                          priceOfCalc: null,
                          dailyChangePct: 0,
                          currentPrice: 0,
                          fairPrice: null,
                          difference: null,
                          buySell: 'ДРУГИ',
                          marketCap: 0,
                          peRatio: null,
                          eps: null,
                          profileLink: '',
                          dividend: '-',
                          signal: 'Hold',
                          low52: null,
                          high52: null,
                        });
                      }
                    }}
                    className="px-2 py-0.5 rounded-md bg-card/80 hover:bg-card-hover border border-border/80 hover:border-indigo-500/40 text-[11px] font-bold text-ink transition-all cursor-pointer inline-flex items-center gap-1 shadow-2xs shrink-0 whitespace-nowrap"
                  >
                    <span>{sym}</span>
                    {typeof pct === 'number' && Number.isFinite(pct) && pct !== 0 && (
                      <span className={`text-[10px] font-mono ${pct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {pct >= 0 ? '+' : ''}{pct.toFixed(1)}%
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* The 9-Tab Stock Analysis Explorer Component */}
        {(() => {
          const currentTargetStock = selectedStockForStocksTab || stocks[0];
          if (!currentTargetStock) {
            return (
              <div className="p-8 text-center text-xs text-ink-faint rounded-2xl border border-border bg-card">
                {tx('Няма налични акции за анализ.', 'No stocks available for analysis.')}
              </div>
            );
          }
          return (
            <StockAnalysisExplorer
              key={currentTargetStock.ticker}
              stock={currentTargetStock}
              currentUser={currentUser}
              className=""
              displayCurrency={stockDisplayCurrency}
              onChangeDisplayCurrency={setStockDisplayCurrency}
              eurUsdRate={eurUsdRate}
              fxRates={fxRates}
              onLiveQuoteSynced={(synced) => {
                const symUp = synced.ticker.trim().toUpperCase();
                if (!symUp || !(synced.currentPrice > 0)) return;
                setPortfolioPrices(prev => ({
                  ...prev,
                  [symUp]: {
                    currentPrice: synced.currentPrice,
                    dailyChangePct: synced.dailyChangePct,
                    companyName: synced.companyName || prev[symUp]?.companyName,
                    currency: synced.currency || prev[symUp]?.currency
                  }
                }));
                setStocks(prev => prev.map(st => {
                  if (st.ticker.trim().toUpperCase() !== symUp) return st;
                  const nextPrice = synced.currentPrice;
                  const nextDiff = st.fairPrice !== null ? calculateDifference(nextPrice, st.fairPrice) : st.difference;
                  const nextL52 = (typeof synced.low52 === 'number' && synced.low52 > 0) ? synced.low52 : st.low52;
                  const nextH52 = (typeof synced.high52 === 'number' && synced.high52 > 0) ? synced.high52 : st.high52;
                  return {
                    ...st,
                    currentPrice: nextPrice,
                    dailyChangePct: synced.dailyChangePct,
                    currency: synced.currency || st.currency,
                    marketCap: (typeof synced.marketCap === 'number' && synced.marketCap > 0) ? synced.marketCap : st.marketCap,
                    peRatio: (typeof synced.peRatio === 'number' && synced.peRatio > 0) ? synced.peRatio : st.peRatio,
                    eps: typeof synced.eps === 'number' ? synced.eps : st.eps,
                    low52: nextL52,
                    high52: nextH52,
                    difference: nextDiff,
                    buySell: calculateBuySellStatus(nextPrice, st.fairPrice, buyThresholdRef.current, sellThresholdRef.current),
                    signal: calculateSignalStatus(nextPrice, nextL52, nextH52, signalThresholdRef.current)
                  };
                }));
                setSelectedStockForStocksTab(prev => {
                  if (!prev || prev.ticker.trim().toUpperCase() !== symUp) return prev;
                  const nextL52 = (typeof synced.low52 === 'number' && synced.low52 > 0) ? synced.low52 : prev.low52;
                  const nextH52 = (typeof synced.high52 === 'number' && synced.high52 > 0) ? synced.high52 : prev.high52;
                  return {
                    ...prev,
                    companyName: synced.companyName || prev.companyName,
                    currentPrice: synced.currentPrice,
                    dailyChangePct: synced.dailyChangePct,
                    currency: synced.currency || prev.currency,
                    marketCap: (typeof synced.marketCap === 'number' && synced.marketCap > 0) ? synced.marketCap : prev.marketCap,
                    peRatio: (typeof synced.peRatio === 'number' && synced.peRatio > 0) ? synced.peRatio : prev.peRatio,
                    eps: typeof synced.eps === 'number' ? synced.eps : prev.eps,
                    low52: nextL52,
                    high52: nextH52,
                    signal: calculateSignalStatus(synced.currentPrice, nextL52, nextH52, signalThresholdRef.current),
                  };
                });
                setLastQuotesUpdatedAt(new Date());
              }}
            />
          );
        })()}
      </div>
    ) : activeMainTab === 'alerts' ? (
      currentUser ? (
        <PriceAlertPlanner
          stocks={stocks}
          alerts={alerts}
          onAddAlert={handleAddAlert}
          onUpdateAlert={handleUpdateAlert}
          onDeleteAlert={handleDeleteAlert}
        />
      ) : (
        <div className="bg-card border border-border rounded-3xl p-8 text-center max-w-lg mx-auto my-12 space-y-4 shadow-xl animate-in fade-in zoom-in-95 duration-150">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h3 className="text-base font-black uppercase text-ink tracking-wide">
            PRICE ALERTS SCHEDULE
          </h3>
          <p className="text-xs text-ink-muted leading-relaxed">
            {tx(
              'Планирането и управлението на персонализирани ценови известия е достъпно само за регистрирани потребители. Моля, влезте в профила си или се регистрирайте.',
              'Custom price alert planning is available for registered users only. Please sign in or create an account.'
            )}
          </p>
          <button
            onClick={() => handleRequireAuth('PRICE ALERTS SCHEDULE')}
            className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold text-xs uppercase shadow-md shadow-indigo-600/20 transition-all cursor-pointer inline-flex items-center gap-2"
          >
            <Lock className="w-3.5 h-3.5" />
            {tx('Вход / Регистрация', 'Sign In / Sign Up')}
          </button>
        </div>
      )
    ) : null}

    {/* PortfolioTracker is ALWAYS mounted so its real-time Firestore sync stays alive 24/7 */}
    <div className={activeMainTab === 'portfolio' ? 'block' : 'hidden'}>
      <PortfolioTracker
        stocks={stocks}
        positions={positions}
        transactions={transactions}
        dividends={dividends}
        cashBalance={cashBalance}
        baseCurrency={baseCurrency}
        currentUser={currentUser}
        onAddPosition={handleAddPosition}
        onUpdatePosition={handleUpdatePosition}
        onDeletePosition={handleDeletePosition}
        onSetAllPositions={(newPositions) => {
          setPositions(newPositions);
          setTimeout(() => {
            fetchRealStockPricesDirect(stocksRef.current, newPositions);
          }, 50);
        }}
        onSetTransactions={(newTxList) => setTransactions(newTxList)}
        onSetDividends={(newDivList) => setDividends(newDivList)}
        onUpdateCash={(newCash) => setCashBalance(newCash)}
        onSetBaseCurrency={(newCurr) => setBaseCurrency(newCurr)}
        portfolioPrices={portfolioPrices}
        fxRates={fxRates}
      />
    </div>

    {/* Dedicated Business & Stock News Tab (StockAnalysis Style) */}
    {activeMainTab === 'news' && (
      <div className="space-y-6 animate-in fade-in zoom-in-95 duration-150">
        <MorningBriefingCard
          userName={currentUser?.displayName || (currentUser?.email ? currentUser.email.split('@')[0] : undefined)}
          onSelectTicker={(sym) => {
            const found = stocks.find(s => s.ticker.toUpperCase() === sym.toUpperCase());
            setSelectedStockForStocksTab(found || {
              watch: '', ticker: sym.toUpperCase(), companyName: sym.toUpperCase(),
              date: '', priceOfCalc: null, dailyChangePct: 0, currentPrice: 0,
              fairPrice: null, difference: null, buySell: 'ДРУГИ', marketCap: 0,
              peRatio: null, eps: null, profileLink: '', dividend: '-',
              signal: 'Hold', low52: null, high52: null
            });
            switchTab('stocks');
          }}
        />
        <CompanyNewsContainer
          stocks={stocks}
          selectedStock={selectedStockForAi}
          onSelectStock={setSelectedStockForAi}
        />
      </div>
    )}

        {/* Dedicated AI Analysis Tab (MASTER PROMPT 4.0) */}
    {activeMainTab === 'ai' && (
      <AiEquityResearchView stocks={stocks} />
    )}

    {/* Dedicated Fair Value platform (10-Calculator Suite) Tab */}
    {activeMainTab === 'fair-value-suite' && (
      <div className="animate-in fade-in zoom-in-95 duration-150">
        <Suspense
          fallback={
            <div className="flex items-center justify-center py-24">
              <div className="w-8 h-8 border-4 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin" />
            </div>
          }
        >
          <FairValueSuiteApp
            embedded={true}
            startEmpty={!fairValueSuiteTicker}
            initialTab="overview"
            selectedTicker={fairValueSuiteTicker || undefined}
            currentUser={currentUser}
            platformStocks={stocks}
            baseCurrency={baseCurrency}
            onSaveChecklistToTable={(stockData) => {
              if (!stockData.ticker) return;
              const cleanSym = stockData.ticker.toUpperCase().trim();
              setDeletedStockTickers(prev => prev.filter(t => t !== cleanSym && t !== '005930' && t !== 'KRX:005930' && t !== '005930.KS'));
              setActiveFilter({ type: 'all', value: 'all' });
              setStocks(prev => {
                const existingIndex = prev.findIndex(s => s.ticker.toUpperCase() === cleanSym);
                const resolvedPrice = (typeof stockData.currentPrice === 'number' && stockData.currentPrice > 0)
                  ? stockData.currentPrice
                  : (typeof stockData.priceOfCalc === 'number' && stockData.priceOfCalc > 0 ? stockData.priceOfCalc : 100);
                const newStockObj: Stock = {
                  watch: stockData.watch || '',
                  ticker: cleanSym,
                  companyName: stockData.companyName || cleanSym,
                  date: stockData.date || new Date().toISOString().split('T')[0],
                  priceOfCalc: stockData.priceOfCalc ?? resolvedPrice,
                  dailyChangePct: stockData.dailyChangePct ?? 0,
                  currentPrice: resolvedPrice,
                  fairPrice: stockData.fairPrice ?? null,
                  difference: stockData.difference ?? null,
                  buySell: stockData.buySell || 'ДРУГИ',
                  sector: stockData.sector || 'Technology',
                  peRatio: stockData.peRatio ?? null,
                  eps: stockData.eps ?? null,
                  profileLink: stockData.profileLink || `https://finance.yahoo.com/quote/${cleanSym}`,
                  dividend: stockData.dividend || '-',
                  signal: stockData.signal || 'Hold',
                  low52: stockData.low52 ?? null,
                  high52: stockData.high52 ?? null,
                  dividendYield: stockData.dividendYield || 0,
                  marketCap: stockData.marketCap ?? null,
                  currency: cleanSym.startsWith('KRX:') ? 'KRW' : 'USD',
                  ...stockData
                };
                let nextList: Stock[];
                if (existingIndex >= 0) {
                  nextList = [...prev];
                  nextList[existingIndex] = { ...nextList[existingIndex], ...newStockObj };
                } else {
                  nextList = [...prev, newStockObj];
                }
                setTimeout(() => {
                  fetchRealStockPricesDirect(nextList);
                }, 100);
                return nextList;
              });
              setActiveAlertToast(tx(`Акцията ${cleanSym} беше запазена в Интерактивната Таблица!`, `Saved ${cleanSym} to the Interactive Table!`));
              setTimeout(() => setActiveAlertToast(null), 4000);
            }}
          />
        </Suspense>
      </div>
    )}

    {/* Dedicated Other Category Tab */}
    {activeMainTab === 'other' && (
      <div className="space-y-6 animate-in fade-in zoom-in-95 duration-150">
        <div className="bg-card border border-border rounded-2xl p-5 shadow-xs flex items-center justify-between">
          <div>
            <h2 className="text-base font-black uppercase text-ink flex items-center gap-2">
              <Layers className="w-5 h-5 text-purple-400" />
              <span>{tx('Категория Other', 'Other Tools & Logs')}</span>
            </h2>
            <p className="text-xs text-ink-muted mt-1">
              {tx('Допълнителни модули, синхронизация на данни, хроника на известията и финансови матрици.', 'Additional modules, data sync, alert history, and financial flag matrices.')}
            </p>
          </div>
          <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-purple-500/10 text-purple-400 border border-purple-500/20">
            {tx('4 модула', '4 modules')}
          </span>
        </div>

        {/* 1. Real-time Notification Logs monitor */}
        <div className="bg-card rounded-2xl border border-border p-4 flex flex-col justify-between shadow-xs">
          <div>
            <h3 className="text-xs uppercase font-extrabold text-ink font-sans tabular-nums flex items-center gap-1.5">
              <Bell className="w-3.5 h-3.5 text-amber-500" />
              {tx('Лог на известията & задействания', 'Notification & Trigger Log')}
            </h3>
            <p className="text-xs text-ink-faint font-sans tabular-nums mt-0.5">
              {tx('Хроника на пазарните промени и филтри на заложени аларми.', 'History of market updates and triggered price alerts.')}
            </p>
          </div>

          <div className="h-40 overflow-y-auto mt-3.5 space-y-1.5 pr-1 text-xs font-sans tabular-nums">
            {logs.map(log => (
              <div 
                key={log.id} 
                className={`p-2 rounded-xl border text-xs leading-relaxed flex items-start gap-1.5 ${
                  log.type === 'alert' 
                    ? 'bg-amber-500/10 border-amber-500/40 text-amber-700 dark:text-amber-200 font-bold' 
                    : log.type === 'success'
                    ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-700 dark:text-emerald-200 font-bold'
                    : 'bg-bg/30 border-border/20 text-ink-muted'
                }`}
              >
                <span className="opacity-70 block shrink-0">[{log.timestamp}]</span>
                <p>
                  <span className="font-black mr-1 uppercase">[{log.ticker}]</span>
                  {log.message}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* 2. Collapsible CSV & Google Sheets Uploader */}
        <div className="bg-card rounded-2xl border border-border p-5 flex flex-col items-center gap-4 shadow-xs">
          <button
            type="button"
            onClick={() => setIsCsvUploaderOpen(!isCsvUploaderOpen)}
            className="px-5 py-2.5 rounded-2xl bg-bg hover:bg-card-hover border border-border/80 text-ink-muted hover:text-ink text-xs font-extrabold transition-all flex items-center gap-2.5 cursor-pointer shadow-xs"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
            <span>📊 {tx('Синхронизиране с Google Sheets & CSV данни', 'Sync Google Sheets & CSV Data')}</span>
            <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isCsvUploaderOpen ? 'rotate-180 text-emerald-400' : ''}`} />
          </button>

          {isCsvUploaderOpen && (
            <div className="w-full max-w-4xl animate-in fade-in zoom-in-95 duration-200">
              <CsvUploader onDataLoaded={handleSheetSynced} />
            </div>
          )}
        </div>

        {/* 3 & 4. Quote of the Day & Financial Statements Flags */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Quote of the Day Card */}
          <button
            type="button"
            onClick={() => setIsQuoteModalOpen(true)}
            className="group flex flex-col items-center justify-between text-center p-5 rounded-2xl bg-card hover:bg-card-hover border border-border hover:border-amber-500/40 transition-all cursor-pointer shadow-xs"
            title={tx('Отвори пълния цитат и инвестиционна мъдрост', 'Open full quote and investing wisdom')}
          >
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/25 text-amber-400 text-[11px] font-black uppercase tracking-wider mb-2">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{tx('Цитат на Деня • Уорън Бъфет', 'Quote of the Day • Warren Buffett')}</span>
            </div>
            <p className="text-xs sm:text-sm text-ink-muted font-serif italic leading-relaxed group-hover:text-ink transition-colors px-2 mb-3">
              {tx('„Цената е това, което плащаш; стойността е това, което получаваш.“', '“Price is what you pay; value is what you get.”')}
            </p>
            <span className="text-[10px] text-ink-faint font-sans font-extrabold uppercase tracking-wide flex items-center gap-1 group-hover:text-amber-400 transition-colors mt-auto">
              {tx('Виж пълен цитат (BG / EN) →', 'View full quote (EN / BG) →')}
            </span>
          </button>

          {/* Financial Flags Matrix Card */}
          <button
            type="button"
            onClick={() => setShowFinancialFlagsModal(true)}
            className="group flex flex-col items-center justify-between text-center p-5 rounded-2xl bg-card hover:bg-card-hover border border-border hover:border-emerald-500/40 transition-all cursor-pointer shadow-xs"
            title={tx('Отвори пълен одит и критерии за финансови флагове (Green, Yellow, Red Flags)', 'Open full financial flags audit criteria (Green, Yellow, Red Flags)')}
          >
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 text-[11px] font-black uppercase tracking-wider mb-2">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Financial Statements Flags • 🟢🟡🔴</span>
            </div>
            <p className="text-xs sm:text-sm text-ink-muted font-sans leading-relaxed group-hover:text-ink transition-colors px-2 mb-3">
              {tx('Пълен одит на Income Statement, Balance Sheet и Cash Flow.', 'Full audit across Income Statement, Balance Sheet, and Cash Flow.')}
            </p>
            <span className="text-[10px] text-ink-faint font-sans font-extrabold uppercase tracking-wide flex items-center gap-1 group-hover:text-emerald-400 transition-colors mt-auto">
              {tx('Отвори Financial Flags матрица →', 'Open Financial Flags Matrix →')}
            </span>
          </button>
        </div>
      </div>
    )}

        </Suspense>
      </div>
    </div>


  {/* Global Economic Calendar Modal & Lazy Modals */}
  <Suspense fallback={null}>
  <EconomicCalendarModal
    isOpen={showEconomicCalendarModal}
    onClose={() => setShowEconomicCalendarModal(false)}
  />

  {/* Global Auth / Cloud Sync Modal */}
  <AuthModal
    isOpen={isAuthModalOpen}
    onClose={() => {
      setIsAuthModalOpen(false);
      setAuthFeatureNotice('');
    }}
    currentUser={currentUser}
    initialTab={authModalInitialTab}
    featureNotice={authFeatureNotice}
    onContinueAsGuest={() => {
      setIsGuestMode(true);
      setIsAuthModalOpen(false);
      setAuthFeatureNotice('');
      try { localStorage.setItem('app_guest_mode', 'true'); } catch (e) {}
    }}
  />

  {/* Percentage Calculator Modal (Difference & Change - Calculator.net algorithm) */}
  <PercentCalculatorModal
    isOpen={showPercentCalculatorModal}
    onClose={() => { setShowPercentCalculatorModal(false); clearHashUrl(); }}
  />

  {/* ROI Calculator Modal */}
  <RoiCalculatorModal
    isOpen={showRoiCalculatorModal}
    onClose={() => { setShowRoiCalculatorModal(false); clearHashUrl(); }}
    baseCurrency={baseCurrency}
  />

  {/* Investment Compound Growth Calculator Modal */}
  <InvestmentCalculatorModal
    isOpen={showInvestmentCalculatorModal}
    onClose={() => { setShowInvestmentCalculatorModal(false); clearHashUrl(); }}
    baseCurrency={baseCurrency}
  />

  {/* Profit Calculator Modal (Spreadsheet Style) */}
  <ProfitCalculatorModal
    isOpen={showProfitCalculatorModal}
    onClose={() => { setShowProfitCalculatorModal(false); clearHashUrl(); }}
    stocks={stocks}
    baseCurrency={baseCurrency}
  />

  {/* Stock Valuation Checklist Modal */}
  <StockChecklistModal
    isOpen={showChecklistModal}
    onClose={() => {
      setShowChecklistModal(false);
      setChecklistSelectedStock(null);
      clearHashUrl();
    }}
    stock={checklistSelectedStock}
    stocks={stocks}
    baseCurrency={baseCurrency}
    onSaveToTable={(stockData) => {
      if (!stockData.ticker) return;
      const cleanSym = stockData.ticker.toUpperCase().trim();
      setDeletedStockTickers(prev => prev.filter(t => t !== cleanSym && t !== '005930' && t !== 'KRX:005930' && t !== '005930.KS'));
      setActiveFilter({ type: 'all', value: 'all' });
      setStocks(prev => {
        const existingIndex = prev.findIndex(s => s.ticker.toUpperCase() === cleanSym);
        const resolvedPrice = (typeof stockData.currentPrice === 'number' && stockData.currentPrice > 0)
          ? stockData.currentPrice
          : (typeof stockData.priceOfCalc === 'number' && stockData.priceOfCalc > 0 ? stockData.priceOfCalc : 100);

        const newStockObj: Stock = {
          watch: stockData.watch || '',
          ticker: cleanSym,
          companyName: stockData.companyName || cleanSym,
          date: stockData.date || new Date().toISOString().split('T')[0],
          priceOfCalc: stockData.priceOfCalc ?? resolvedPrice,
          dailyChangePct: stockData.dailyChangePct ?? 0,
          currentPrice: resolvedPrice,
          fairPrice: stockData.fairPrice ?? null,
          difference: stockData.difference ?? null,
          buySell: stockData.buySell || 'ДРУГИ',
          sector: stockData.sector || 'Technology',
          peRatio: stockData.peRatio ?? null,
          eps: stockData.eps ?? null,
          profileLink: stockData.profileLink || `https://finance.yahoo.com/quote/${cleanSym}`,
          dividend: stockData.dividend || '-',
          signal: stockData.signal || 'Hold',
          low52: stockData.low52 ?? null,
          high52: stockData.high52 ?? null,
          dividendYield: stockData.dividendYield || 0,
          marketCap: stockData.marketCap ?? null,
          currency: cleanSym.startsWith('KRX:') ? 'KRW' : 'USD',
          ...stockData
        };

        let nextList: Stock[];
        if (existingIndex >= 0) {
          nextList = [...prev];
          nextList[existingIndex] = { ...nextList[existingIndex], ...newStockObj };
        } else {
          nextList = [...prev, newStockObj];
        }
        setTimeout(() => {
          fetchRealStockPricesDirect(nextList);
        }, 100);
        return nextList;
      });
      setActiveAlertToast(tx(`Акцията ${cleanSym} беше запазена в Интерактивната Таблица!`, `Stock ${cleanSym} was saved to the Interactive Table!`));
      setTimeout(() => setActiveAlertToast(null), 4000);
    }}
  />

  {/* DCF Calculator Modal */}
  <DcfCalculatorModal
    isOpen={showDcfModal}
    onClose={() => { setShowDcfModal(false); clearHashUrl(); }}
    stocks={stocks}
    currentUser={currentUser}
    onSwitchToPeModel={() => {
      setShowDcfModal(false);
      setShowFairValueModal(true);
    }}
    onUpdateFairPrice={(ticker, fairPrice) => {
      const cleanSym = ticker.toUpperCase().trim();
      setStocks(prev => {
        const existingIndex = prev.findIndex(s => s.ticker.toUpperCase() === cleanSym);
        if (existingIndex < 0) return prev;
        const original = prev[existingIndex];
        const cp = original.currentPrice;
        const difference = calculateDifference(cp, fairPrice);
        const buySell = calculateBuySellStatus(cp, fairPrice, buyThresholdRef.current, sellThresholdRef.current);
        const updated = [...prev];
        updated[existingIndex] = {
          ...original,
          fairPrice,
          difference,
          buySell
        };
        return updated;
      });
      setActiveAlertToast(tx(`Справедливата цена на ${cleanSym} ($${fairPrice.toFixed(2)}) беше запазена в таблицата!`, `Saved Fair Value for ${cleanSym} ($${fairPrice.toFixed(2)}) to the table!`));
      setTimeout(() => setActiveAlertToast(null), 4000);
    }}
  />

  {/* Fair Value Calculator Modal */}
  <FairValueCalculatorModal
    isOpen={showFairValueModal}
    onClose={() => { setShowFairValueModal(false); clearHashUrl(); }}
    stocks={stocks}
    currentUser={currentUser}
    onSwitchToDcfModel={() => {
      setShowFairValueModal(false);
      setShowDcfModal(true);
    }}
    onUpdateFairPrice={(ticker, fairPrice) => {
      const cleanSym = ticker.toUpperCase().trim();
      setStocks(prev => {
        const existingIndex = prev.findIndex(s => s.ticker.toUpperCase() === cleanSym);
        if (existingIndex < 0) return prev;
        const original = prev[existingIndex];
        const cp = original.currentPrice;
        const difference = calculateDifference(cp, fairPrice);
        const buySell = calculateBuySellStatus(cp, fairPrice, buyThresholdRef.current, sellThresholdRef.current);
        const updated = [...prev];
        updated[existingIndex] = {
          ...original,
          fairPrice,
          difference,
          buySell
        };
        return updated;
      });
      setActiveAlertToast(tx(`Справедливата цена на ${cleanSym} ($${fairPrice.toFixed(2)}) беше запазена в таблицата!`, `Saved Fair Value for ${cleanSym} ($${fairPrice.toFixed(2)}) to the table!`));
      setTimeout(() => setActiveAlertToast(null), 4000);
    }}
  />

  {/* Financial Statements Flags Modal */}
  <FinancialFlagsModal
    isOpen={showFinancialFlagsModal}
    onClose={() => { setShowFinancialFlagsModal(false); clearHashUrl(); }}
    stocks={stocks}
    stock={selectedStockForAi}
  />

  {/* Welcome Investor Wisdom Quote Modal */}
  <WelcomeQuoteModal
    isOpen={isQuoteModalOpen}
    onClose={() => setIsQuoteModalOpen(false)}
  />

  {/* Global Cmd+K Command Palette */}
  <CommandPaletteModal
    isOpen={isCommandPaletteOpen}
    onClose={() => setIsCommandPaletteOpen(false)}
    stocks={stocks}
    onSelectStock={(st) => {
      setSelectedStockForStocksTab(st);
      switchTab('stocks');
    }}
    onSwitchTab={switchTab}
    onOpenCalendar={() => setShowEconomicCalendarModal(true)}
    onOpenDcf={() => setShowDcfModal(true)}
  />

  {/* MarketBeat-style Dividend & DRIP Calculator Modal */}
  <DividendCalculatorModal
    isOpen={showDividendCalculatorModal}
    onClose={() => setShowDividendCalculatorModal(false)}
    stocks={stocks}
  />
  </Suspense>

  {/* Logo Preview Lightbox Modal */}
  {showLogoModal && (
    <div 
      className="fixed inset-0 z-[999999] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-in fade-in duration-150 cursor-pointer"
      onClick={() => setShowLogoModal(false)}
    >
      <div 
        className="relative max-w-lg w-full bg-white rounded-3xl p-5 shadow-2xl border border-amber-500/50 flex flex-col items-center gap-4 animate-in zoom-in-95 duration-150 cursor-default text-stone-900"
        onClick={e => e.stopPropagation()}
      >
        <button
          onClick={() => setShowLogoModal(false)}
          className="absolute top-4 right-4 p-2 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-700 transition-colors cursor-pointer"
          title={tx('Затвори', 'Close')}
        >
          <X className="w-5 h-5" />
        </button>

        <img 
          src="/rayves-logo.jpg" 
          alt="RayVes Capital - Official Emblem" 
          className="w-full h-auto rounded-2xl object-contain shadow-md"
        />

        <div className="text-center space-y-1 py-1">
          <h3 className="text-xl font-black text-stone-900 tracking-tight">RAYVES CAPITAL</h3>
          <p className="text-xs font-bold text-amber-600 uppercase tracking-wider">Investing Today. Building Tomorrow.</p>
          <p className="text-[11px] font-semibold text-stone-500">For Our Children. For Their Future.</p>
        </div>
      </div>
    </div>
  )}
  {/* Global Data Freshness, Verification & Transparency Footer */}
  <footer className="mt-8 pt-4 pb-6 border-t border-border/50 text-[11px] text-ink-faint flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
    <div className="flex flex-wrap items-center gap-2.5">
      {quotesSyncError ? (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-400 font-semibold">
          <span>⚠ {quotesSyncError}</span>
          <button
            type="button"
            onClick={() => fetchRealStockPricesDirect()}
            className="underline hover:text-amber-300 cursor-pointer ml-1"
          >
            {tx('Опресни', 'Refresh')}
          </button>
        </span>
      ) : (
        <span className="inline-flex items-center gap-1.5 font-mono">
          <span className={`w-2 h-2 rounded-full ${isFetchingLivePrices ? 'bg-amber-400 animate-pulse' : 'bg-emerald-500'}`} />
          <span>
            {isFetchingLivePrices
              ? tx('Обновяване на котировките...', 'Updating live quotes...')
              : lastQuotesUpdatedAt
                ? `${tx('Последно обновяване:', 'Last updated:')} ${lastQuotesUpdatedAt.toLocaleTimeString(locale)}`
                : tx('Свързване с борсови данни...', 'Connecting to market feeds...')}
          </span>
        </span>
      )}
    </div>
    <div className="text-[11px] text-ink-faint/80">
      {tx('Само с информативна цел, не е инвестиционен съвет.', 'For informational purposes only, not financial advice.')}
    </div>
  </footer>
 </main>


 </div>
 );
}
