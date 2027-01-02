import React, { useState, useEffect } from 'react';
import { Stock, PortfolioPosition, PortfolioTransaction, PortfolioDividendRecord } from '../types';
import { consolidatePositions } from '../utils/portfolioCalculations';
import { auth } from '../lib/firebase';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { AuthModal } from './AuthModal';
import BrokerImportModal from './BrokerImportModal';
import GoogleFinanceChart from './GoogleFinanceChart';
import { getSectorForStock } from '../utils/sectorHelper';
import { convertCurrency, FxRates } from '../utils/currencyConverter';
import { useLanguage } from '../contexts/LanguageContext';
import { 
  Briefcase, 
  PlusCircle, 
  Plus,
  Trash2, 
  Edit3, 
  TrendingUp, 
  TrendingDown, 
  DollarSign, 
  Sparkles, 
  Calendar,
  Check,
  X,
  XCircle,
  Coins,
  History,
  ShieldCheck,
  RefreshCw,
  Newspaper,
  ChevronRight,
  Flame,
  ArrowDownRight,
  Layers,
  Lock,
  ArrowUpRight,
  ExternalLink,
  PieChart,
  Eye,
  EyeOff,
  Download,
  Upload,
  Cloud,
  CloudOff,
  Key,
  CheckCircle2,
  Info
} from 'lucide-react';

export const formatDateDDMMYYYY = (dateStr?: string | number | null): string => {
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
  return str;
};

// Helper to render miniature sparkline chart for '365 CHART' column
function StockSparkline({ changePct, ticker }: { changePct: number; ticker: string }) {
  const isUp = changePct >= 0;
  let seed = ticker.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
  const steps = 12;
  const prices: number[] = new Array(steps + 1);
  let currentVal = 100;
  prices[0] = currentVal;
  for (let i = 1; i <= steps; i++) {
    seed = (seed * 9301 + 49297) % 233280;
    const rnd = (seed / 233280) - 0.5;
    const trend = (changePct / 100) / steps;
    currentVal = currentVal * (1 + rnd * 0.04 + trend);
    prices[i] = currentVal;
  }
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const range = maxPrice - minPrice || 1;
  const height = 16;
  const padding = 1.5;
  const scaleHeight = height - padding * 2;
  const points = prices.map((price, i) => {
    const x = (i / steps) * 46 + 2;
    const y = height - padding - ((price - minPrice) / range) * scaleHeight;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  return (
    <svg className="w-14 h-4 min-w-[56px] shrink-0 overflow-visible inline-block opacity-85 hover:opacity-100 transition-opacity" viewBox="0 0 50 16">
      <polyline
        fill="none"
        stroke={isUp ? '#10B981' : '#F43F5E'}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points.join(' ')}
      />
    </svg>
  );
}

interface Props {
  stocks: Stock[];
  positions: PortfolioPosition[];
  transactions?: PortfolioTransaction[];
  dividends?: PortfolioDividendRecord[];
  cashBalance?: number;
  baseCurrency?: 'USD' | 'EUR';
  currentUser?: FirebaseUser | null;
  onAddPosition: (pos: Omit<PortfolioPosition, 'id'>) => void;
  onUpdatePosition: (id: string, pos: Omit<PortfolioPosition, 'id'>) => void;
  onDeletePosition: (id: string) => void;
  onAddTransaction?: (tx: Omit<PortfolioTransaction, 'id'>) => void;
  onAddDividend?: (div: Omit<PortfolioDividendRecord, 'id'>) => void;
  onUpdateCash?: (cash: number) => void;
  onSetAllPositions?: (positions: PortfolioPosition[]) => void;
  onSetTransactions?: (transactions: PortfolioTransaction[]) => void;
  onSetDividends?: (dividends: PortfolioDividendRecord[]) => void;
  onSetBaseCurrency?: (baseCurrency: 'USD' | 'EUR') => void;
  portfolioPrices?: Record<string, { currentPrice: number; dailyChangePct: number; companyName?: string; currency?: string }>;
  fxRates?: FxRates;
}

const StockLogo = ({ ticker }: { ticker: string }) => {
  const [error, setError] = useState(false);
  if (error || !ticker) {
    return (
      <div className="w-5 h-5 rounded-full bg-white/10 flex items-center justify-center text-[10px] font-bold text-ink-muted border border-white/20 shrink-0">
        {ticker ? ticker.charAt(0) : '?'}
      </div>
    );
  }
  return (
    <img 
      src={`https://financialmodelingprep.com/image-stock/${ticker.toUpperCase()}.png`} 
      alt={ticker}
      onError={() => setError(true)}
      className="w-5 h-5 rounded-full bg-white/10 shrink-0 object-contain"
    />
  );
};

export default function PortfolioTracker({ 
  stocks, 
  positions, 
  transactions = [], 
  dividends = [], 
  cashBalance = 0,
  baseCurrency: propBaseCurrency = 'USD',
  currentUser: propCurrentUser,
  onAddPosition, 
  onUpdatePosition, 
  onDeletePosition,
  onAddTransaction,
  onAddDividend,
  onUpdateCash,
  onSetAllPositions,
  onSetTransactions,
  onSetDividends,
  onSetBaseCurrency,
  portfolioPrices = {},
  fxRates
}: Props) {
  const { tx, tx: tr, isEn } = useLanguage();
  // Firebase Auth User & Account Sync
  const [currentUser, setCurrentUser] = useState<FirebaseUser | null>(propCurrentUser ?? null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  useEffect(() => {
    if (propCurrentUser !== undefined) {
      setCurrentUser(propCurrentUser);
    } else {
      const unsub = onAuthStateChanged(auth, (user) => {
        setCurrentUser(user);
      });
      return () => unsub();
    }
  }, [propCurrentUser]);

  // Automatic consolidation: merges duplicate rows of the same ticker into a single position
  useEffect(() => {
    if (Array.isArray(positions) && positions.length > 1) {
      const counts = new Map<string, number>();
      for (const p of positions) {
        if (!p?.ticker) continue;
        const sym = p.ticker.trim().toUpperCase();
        counts.set(sym, (counts.get(sym) || 0) + 1);
      }
      const hasDups = Array.from(counts.values()).some(c => c > 1);
      if (hasDups && onSetAllPositions) {
        const consolidated = consolidatePositions(positions);
        onSetAllPositions(consolidated);
      }
    }
  }, [positions, onSetAllPositions]);

  // Main form state & currency
  const [positionCurrency, setPositionCurrency] = useState<'USD' | 'EUR'>('USD');
  const [txType, setTxType] = useState<'Покупка' | 'Продажба'>('Покупка');
  const [ticker, setTicker] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [shares, setShares] = useState('');
  const [buyPrice, setBuyPrice] = useState('');
  const [sellPrice, setSellPrice] = useState('');
  const [fee, setFee] = useState('0.00');
  const [buyDate, setBuyDate] = useState(new Date().toISOString().split('T')[0]);
  const [fairPrice, setFairPrice] = useState('');
  const [annualDiv, setAnnualDiv] = useState('');
  const [buyTarget, setBuyTarget] = useState('');
  const [sellTarget, setSellTarget] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');

  // Base Currency state for portfolio totals & charts (USD or EUR)
  const [baseCurrency, setBaseCurrency] = useState<'USD' | 'EUR'>(() => {
    if (propBaseCurrency === 'EUR' || propBaseCurrency === 'USD') return propBaseCurrency;
    try {
      const saved = localStorage.getItem('user_portfolio_base_currency');
      if (saved === 'EUR' || saved === 'USD') return saved;
    } catch (e) {}
    return 'EUR';
  });

  useEffect(() => {
    if (propBaseCurrency === 'EUR' || propBaseCurrency === 'USD') {
      setBaseCurrency(propBaseCurrency);
    }
  }, [propBaseCurrency]);

  const handleSetBaseCurrency = (curr: 'USD' | 'EUR') => {
    setBaseCurrency(curr);
    try {
      localStorage.setItem('user_portfolio_base_currency', curr);
    } catch (e) {}
    if (onSetBaseCurrency) onSetBaseCurrency(curr);
  };

  const baseSymbol = baseCurrency === 'EUR' ? '€' : '$';

  // Universal Broker Import state & handler
  const [isBrokerImportOpen, setIsBrokerImportOpen] = useState(false);

  const handleBrokerImport = (data: {
    positions: PortfolioPosition[];
    transactions: PortfolioTransaction[];
    dividends: PortfolioDividendRecord[];
    cashBalance?: number;
    baseCurrency?: 'EUR' | 'USD';
    mode: 'replace' | 'merge';
  }) => {
    let newPos = data.positions;
    let newTx = data.transactions;
    let newDivs = data.dividends;

    if (data.mode === 'merge') {
      const existingMap = new Map(positions.map(p => [p.ticker.toUpperCase(), p]));
      data.positions.forEach(p => {
        const sym = p.ticker.toUpperCase();
        if (existingMap.has(sym)) {
          const cur = existingMap.get(sym)!;
          const totalShares = cur.shares + p.shares;
          const avgBuyPrice = totalShares > 0 ? ((cur.shares * cur.buyPrice) + (p.shares * p.buyPrice)) / totalShares : p.buyPrice;
          existingMap.set(sym, {
            ...cur,
            shares: parseFloat(totalShares.toFixed(4)),
            buyPrice: parseFloat(avgBuyPrice.toFixed(4))
          });
        } else {
          existingMap.set(sym, p);
        }
      });
      newPos = Array.from(existingMap.values());
      const existingTxKeys = new Set(
        history.map(t => `${t.date}|${t.ticker.toUpperCase()}|${t.type}|${t.shares}|${t.buyPrice}|${t.sellPrice ?? ''}`)
      );
      const uniqueNewTx = data.transactions.filter(t => {
        const key = `${t.date}|${t.ticker.toUpperCase()}|${t.type}|${t.shares}|${t.buyPrice}|${t.sellPrice ?? ''}`;
        if (existingTxKeys.has(key)) return false;
        existingTxKeys.add(key);
        return true;
      });
      newTx = [...uniqueNewTx, ...history];

      const existingDivKeys = new Set(
        divRecords.map(d => `${d.date}|${d.ticker.toUpperCase()}|${d.amount}`)
      );
      const uniqueNewDivs = data.dividends.filter(d => {
        const key = `${d.date}|${d.ticker.toUpperCase()}|${d.amount}`;
        if (existingDivKeys.has(key)) return false;
        existingDivKeys.add(key);
        return true;
      });
      newDivs = [...uniqueNewDivs, ...divRecords];
    }

    if (onSetAllPositions) onSetAllPositions(newPos);
    if (onSetTransactions) onSetTransactions(newTx);
    if (onSetDividends) onSetDividends(newDivs);
    if (data.cashBalance !== undefined && onUpdateCash) {
      onUpdateCash(data.cashBalance);
      setCashInput(data.cashBalance.toString());
    }
    if (data.baseCurrency) {
      handleSetBaseCurrency(data.baseCurrency);
    }

    try {
      localStorage.setItem('user_portfolio_positions', JSON.stringify(newPos));
      localStorage.setItem('user_portfolio_transactions', JSON.stringify(newTx));
      localStorage.setItem('user_portfolio_dividends', JSON.stringify(newDivs));
      if (data.cashBalance !== undefined) localStorage.setItem('user_portfolio_cash', data.cashBalance.toString());
      if (data.baseCurrency) localStorage.setItem('user_portfolio_base_currency', data.baseCurrency);
    } catch (e) {}

    setHistory(newTx);
    updateDivRecords(newDivs);
  };

  // Cash management state with multi-device real-time Firebase sync
  const [cashInput, setCashInput] = useState(() => {
    if (cashBalance !== undefined && cashBalance > 0) return cashBalance.toString();
    try {
      const saved = localStorage.getItem('user_portfolio_cash');
      if (saved !== null) return saved;
    } catch (e) {}
    return (cashBalance || 0).toString();
  });

  useEffect(() => {
    if (cashBalance !== undefined) {
      setCashInput(cashBalance.toString());
    }
  }, [cashBalance]);

  const handleSaveCash = () => {
    const parsed = parseFloat(cashInput) || 0;
    try {
      localStorage.setItem('user_portfolio_cash', parsed.toString());
    } catch (e) {}
    if (onUpdateCash) onUpdateCash(parsed);
    alert(tr(`Кеш наличността (${baseSymbol}${parsed.toFixed(2)}) беше запазена и синхронизирана между всички ваши устройства!`, `Cash balance (${baseSymbol}${parsed.toFixed(2)}) was saved and synced across all your devices!`));
    setIsCashModalOpen(false);
  };

  // Dividend ledger form state with multi-device real-time Firebase sync
  const [divMode, setDivMode] = useState<'single' | 'bulk'>('single');
  const [divTicker, setDivTicker] = useState('AAPL');
  const [divAmount, setDivAmount] = useState('24.58');
  const [divDate, setDivDate] = useState(new Date().toISOString().split('T')[0]);
  const [divBulkNote, setDivBulkNote] = useState('Дивиденти Август 2026');
  const [divAutoCash, setDivAutoCash] = useState(true);
  const [divRecords, setDivRecords] = useState<PortfolioDividendRecord[]>(() => {
    if (dividends && dividends.length > 0) return dividends;
    try {
      const saved = localStorage.getItem('user_portfolio_dividends');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return [];
  });

  useEffect(() => {
    if (dividends !== undefined) {
      setDivRecords(dividends);
    }
  }, [dividends]);

  const updateDivRecords = (newDivs: PortfolioDividendRecord[]) => {
    setDivRecords(newDivs);
    try {
      localStorage.setItem('user_portfolio_dividends', JSON.stringify(newDivs));
    } catch (e) {}
    if (onSetDividends) {
      onSetDividends(newDivs);
    }
  };

  const handleDeleteDividendRecord = (id: string) => {
    const next = divRecords.filter(d => d.id !== id);
    updateDivRecords(next);
  };

  // Transactions History with multi-device real-time Firebase sync
  const [history, setHistory] = useState<PortfolioTransaction[]>(() => {
    if (transactions && transactions.length > 0) return transactions;
    try {
      const saved = localStorage.getItem('user_portfolio_transactions');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return [];
  });

  useEffect(() => {
    if (transactions !== undefined) {
      setHistory(transactions);
    }
  }, [transactions]);

  const updateHistory = (newHistory: PortfolioTransaction[]) => {
    setHistory(newHistory);
    try {
      localStorage.setItem('user_portfolio_transactions', JSON.stringify(newHistory));
    } catch (e) {}
    if (onSetTransactions) {
      onSetTransactions(newHistory);
    }
  };

  const handleDeleteTransaction = (id: string) => {
    if (window.confirm(tr('Сигурни ли сте, че искате да изтриете тази транзакция от историята?', 'Are you sure you want to delete this transaction from history?'))) {
      const next = history.filter(t => t.id !== id);
      updateHistory(next);
    }
  };

  const handleClearAllHistory = () => {
    if (window.confirm(tr('Сигурни ли сте, че искате да изчистите ЦЯЛАТА история на транзакциите? Това ще нулира Realized P/L на $0.00 на всички ваши устройства.', 'Are you sure you want to clear the ENTIRE transaction history? This will reset Realized P/L to $0.00 across all your devices.'))) {
      updateHistory([]);
    }
  };

  // Privacy mode & Backup Export/Import logic
  const [activeSubTab, setActiveSubTab] = useState<'overview' | 'diversification' | 'dividends' | 'holdings' | 'transactions'>('overview');
  const [isAiAuditOpen, setIsAiAuditOpen] = useState(false);
  const [tvModalTicker, setTvModalTicker] = useState<string | null>(null);
  const [tvChartMode, setTvChartMode] = useState<'interactive' | 'tradingview'>('interactive');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isCashModalOpen, setIsCashModalOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [isDividendsModalOpen, setIsDividendsModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<PortfolioTransaction | null>(null);
  const [isEditTxModalOpen, setIsEditTxModalOpen] = useState(false);

  const handleOpenEditTxModal = (tx: PortfolioTransaction) => {
    setEditingTx({ ...tx });
    setIsEditTxModalOpen(true);
  };

  const handleSaveEditTx = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTx) return;

    const sharesNum = parseFloat(String(editingTx.shares)) || 0;
    const priceNum = parseFloat(String(editingTx.buyPrice)) || 0;
    const isSell = editingTx.type === 'Продажба';
    const sellPriceNum = isSell && editingTx.sellPrice !== undefined && String(editingTx.sellPrice).trim() !== '' 
      ? parseFloat(String(editingTx.sellPrice)) 
      : undefined;

    let pnlNum = editingTx.pnlVal !== undefined && String(editingTx.pnlVal).trim() !== '' 
      ? parseFloat(String(editingTx.pnlVal)) 
      : undefined;

    let pnlPct = editingTx.pnlPct;

    if (isSell) {
      if (sellPriceNum !== undefined && priceNum > 0) {
        pnlPct = ((sellPriceNum - priceNum) / priceNum) * 100;
        if (pnlNum === undefined) {
          pnlNum = (sellPriceNum - priceNum) * sharesNum;
        }
      }
    } else {
      pnlNum = 0;
      pnlPct = 0;
    }

    const updatedTx: PortfolioTransaction = {
      ...editingTx,
      ticker: editingTx.ticker.toUpperCase().trim(),
      shares: sharesNum,
      buyPrice: priceNum,
      sellPrice: isSell ? sellPriceNum : undefined,
      pnlVal: pnlNum,
      pnlPct: pnlPct
    };

    const nextHistory = history.map(t => t.id === editingTx.id ? updatedTx : t);
    updateHistory(nextHistory);
    setIsEditTxModalOpen(false);
    setEditingTx(null);
  };
  const [cagrHorizon, setCagrHorizon] = useState<'1г.' | '2г.' | '3г.' | '5г.'>('2г.');
  const [showAssetAllocationInfo, setShowAssetAllocationInfo] = useState(false);

  // Selected clicked row marker
  const [selectedPosId, setSelectedPosId] = useState<string | null>(null);

  // Sorting state for the table (Alphabetical by Ticker A-Z by default)
  const [sortField, setSortField] = useState<string | null>('ticker');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const handleSort = (field: string) => {
    if (sortField === field) {
      if (sortOrder === 'asc') {
        setSortOrder('desc');
      } else {
        // Reset back to default alphabetical A-Z
        setSortField('ticker');
        setSortOrder('asc');
      }
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  // Privacy mode & Backup Export/Import logic
  const [isPrivacyMode, setIsPrivacyMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('user_portfolio_privacy') === 'true';
    } catch (e) {
      return false;
    }
  });

  const togglePrivacyMode = () => {
    setIsPrivacyMode(prev => {
      const next = !prev;
      try {
        localStorage.setItem('user_portfolio_privacy', next.toString());
      } catch (e) {}
      return next;
    });
  };

  const handleExportBackup = () => {
    const backupData = {
      positions,
      history,
      divRecords,
      cashInput,
      baseCurrency,
      exportDate: new Date().toISOString()
    };
    const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `portfolio-backup-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        if (parsed.positions && Array.isArray(parsed.positions)) {
          if (window.confirm(tr(`Искате ли да импортирате ${parsed.positions.length} актива от резервния файл?`, `Do you want to import ${parsed.positions.length} holdings from the backup file?`))) {
            const restoredPositions = consolidatePositions(parsed.positions);
            const restoredHistory = Array.isArray(parsed.history) ? parsed.history : history;
            const restoredDivs = Array.isArray(parsed.divRecords) ? parsed.divRecords : divRecords;
            const restoredCash = parsed.cashInput !== undefined ? (parseFloat(String(parsed.cashInput)) || 0) : (parseFloat(cashInput) || 0);
            const restoredCurr: 'EUR' | 'USD' = (parsed.baseCurrency === 'EUR' || parsed.baseCurrency === 'USD') ? parsed.baseCurrency : baseCurrency;

            if (onSetAllPositions) onSetAllPositions(restoredPositions);
            updateHistory(restoredHistory);
            updateDivRecords(restoredDivs);
            setCashInput(restoredCash.toString());
            if (onUpdateCash) onUpdateCash(restoredCash);
            handleSetBaseCurrency(restoredCurr);

            try {
              localStorage.setItem('user_portfolio_positions', JSON.stringify(restoredPositions));
              localStorage.setItem('user_portfolio_transactions', JSON.stringify(restoredHistory));
              localStorage.setItem('user_portfolio_dividends', JSON.stringify(restoredDivs));
              localStorage.setItem('user_portfolio_cash', restoredCash.toString());
              localStorage.setItem('user_portfolio_base_currency', restoredCurr);
            } catch {}

            alert(tr(`Успешно възстановени ${restoredPositions.length} актива и синхронизирани с облака!`, `Successfully restored ${restoredPositions.length} holdings and synced to cloud!`));
          }
        } else {
          alert(tr('Невалиден резервен файл на портфолиото.', 'Invalid portfolio backup file.'));
        }
      } catch (err) {
        alert(tr('Грешка при четене на файла.', 'Error reading the file.'));
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsText(file);
  };

  // Date filters for transaction history
  const [historyFromDate, setHistoryFromDate] = useState('');
  const [historyToDate, setHistoryToDate] = useState('');

  // Handle ticker typing & auto-filling data from stocks database
  const handleTickerChange = (val: string) => {
    setTicker(val);
    const upper = val.trim().toUpperCase();

    // Auto-detect European vs US ticker currency
    const isEur = upper.endsWith('.DE') || upper.endsWith('.PA') || upper.endsWith('.AS') || ['SXR8', 'VWCE', 'QDVE', 'IS3N', 'EUNL', '4GLD', 'MEUD', 'JGPI'].includes(upper);
    if (isEur) {
      setPositionCurrency('EUR');
    } else if (upper.endsWith('.L')) {
      setPositionCurrency('GBP');
    }

    const existing = positions.find(p => p.ticker.toUpperCase() === upper);
    if (existing) {
      setBuyPrice(existing.buyPrice.toFixed(2));
      if (existing.companyName && !companyName) setCompanyName(existing.companyName);
      if (existing.currency) setPositionCurrency(existing.currency as any);
      if (txType === 'Продажба' && !shares) setShares(existing.shares.toString());
    }

    const found = stocks.find(s => s.ticker === upper);
    if (found) {
      if (!companyName) setCompanyName(found.companyName);
      const mPrice = found.currentPrice || found.priceOfCalc || 0;
      if (mPrice > 0) {
        if (txType === 'Продажба') {
          setSellPrice(mPrice.toFixed(2));
        } else {
          setBuyPrice(mPrice.toFixed(2));
        }
      }
      if (found.fairPrice) {
        setFairPrice(found.fairPrice.toFixed(2));
      }
      if (found.dividend) {
        const match = found.dividend.match(/([\d.]+)/);
        if (match) setAnnualDiv(match[1]);
      }
    }
  };

  // Switch transaction type between Buy and Sell with auto-population of prices
  const handleSwitchTxType = (type: 'Покупка' | 'Продажба') => {
    setTxType(type);
    setFormError('');
    if (ticker.trim()) {
      const upper = ticker.trim().toUpperCase();
      const existing = positions.find(p => p.ticker.toUpperCase() === upper);
      const found = stocks.find(s => s.ticker === upper);
      const mPrice = found?.currentPrice || found?.priceOfCalc || 0;

      if (type === 'Продажба') {
        if (existing) {
          setBuyPrice(existing.buyPrice.toFixed(2));
          if (!shares) setShares(existing.shares.toString());
        }
        if (mPrice > 0) {
          setSellPrice(mPrice.toFixed(2));
        } else if (existing) {
          setSellPrice(existing.buyPrice.toFixed(2));
        }
      } else {
        if (mPrice > 0) {
          setBuyPrice(mPrice.toFixed(2));
        }
        setSellPrice('');
      }
    }
  };

  // Quick Test Assets buttons
  const handleQuickAsset = (tick: string, name: string, price: number, fair: number) => {
    setTicker(tick);
    setCompanyName(name);
    setBuyPrice(price.toFixed(2));
    setFairPrice(fair.toFixed(2));
    if (!shares) setShares('10');
  };

  // Form submit handler
  const handleSubmitPosition = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!ticker.trim()) {
      setFormError(tr('Въведете тикер (напр. AAPL или VWCE)', 'Enter a ticker (e.g. AAPL or VWCE)'));
      return;
    }

    const sharesNum = parseFloat(shares);
    if (isNaN(sharesNum) || sharesNum <= 0) {
      setFormError(tr('Въведете валиден брой акции', 'Enter a valid share count'));
      return;
    }

    const parseOptionalFloat = (val: string) => {
      const parsed = parseFloat(val);
      return isNaN(parsed) ? undefined : parsed;
    };

    const payload: Omit<PortfolioPosition, 'id'> = {
      ticker: ticker.trim().toUpperCase(),
      companyName: companyName.trim(),
      shares: sharesNum,
      buyPrice: parseFloat(buyPrice) || 0,
      currency: positionCurrency,
      fee: parseFloat(fee) || 0,
      buyDate: buyDate || new Date().toISOString().split('T')[0],
      fairPrice: parseOptionalFloat(fairPrice),
      annualDivPerShare: parseOptionalFloat(annualDiv),
      buyTarget: parseOptionalFloat(buyTarget),
      sellTarget: parseOptionalFloat(sellTarget)
    };

    if (editingId) {
      const priceNum = parseFloat(buyPrice);
      if (isNaN(priceNum) || priceNum <= 0) {
        setFormError(tr('Въведете валидна цена', 'Enter a valid price'));
        return;
      }
      onUpdatePosition(editingId, { ...payload, buyPrice: priceNum });
      setEditingId(null);
    } else if (txType === 'Продажба') {
      const sellPriceNum = parseFloat(sellPrice);
      if (isNaN(sellPriceNum) || sellPriceNum <= 0) {
        setFormError(tr('Въведете валидна цена на продажба', 'Enter a valid sell price'));
        return;
      }

      const existingPos = positions.find(p => p.ticker.toUpperCase() === payload.ticker);
      if (existingPos && sharesNum > existingPos.shares + 0.00001) {
        setFormError(tr(`Не можете да продадете ${sharesNum} акции. Притежавате само ${existingPos.shares} бр.`, `Cannot sell ${sharesNum} shares. You only hold ${existingPos.shares} shares.`));
        return;
      }

      const buyPriceNum = parseFloat(buyPrice);
      const actualBuyPrice = (!isNaN(buyPriceNum) && buyPriceNum > 0)
        ? buyPriceNum
        : (existingPos ? existingPos.buyPrice : sellPriceNum);

      const feeNum = parseFloat(fee) || 0;
      const cost = sharesNum * actualBuyPrice;
      const grossRevenue = sharesNum * sellPriceNum;
      const netRevenue = grossRevenue - feeNum;
      const pnlVal = netRevenue - cost;
      const pnlPct = cost > 0 ? (pnlVal / cost) * 100 : 0;

      // Automatically credit the net sale proceeds to Cash Balance
      const netRevenueInBase = convertToBase(netRevenue, positionCurrency);
      const currentCash = parseFloat(cashInput) || 0;
      const nextCash = parseFloat((currentCash + netRevenueInBase).toFixed(2));
      setCashInput(nextCash.toString());
      try {
        localStorage.setItem('user_portfolio_cash', nextCash.toString());
      } catch (e) {}
      if (onUpdateCash) onUpdateCash(nextCash);

      if (existingPos) {
        const remainingShares = existingPos.shares - sharesNum;
        if (remainingShares <= 0.00001) {
          onDeletePosition(existingPos.id);
        } else {
          onUpdatePosition(existingPos.id, {
            ...existingPos,
            shares: remainingShares
          });
        }
      }

      const newTx: PortfolioTransaction = {
        id: `${Date.now()}-${Math.random()}`,
        date: buyDate || new Date().toISOString().split('T')[0],
        ticker: payload.ticker,
        type: 'Продажба',
        shares: sharesNum,
        buyPrice: actualBuyPrice,
        sellPrice: sellPriceNum,
        currency: positionCurrency,
        pnlVal: pnlVal,
        pnlPct: pnlPct
      };
      updateHistory([newTx, ...history]);
    } else {
      const priceNum = parseFloat(buyPrice);
      if (isNaN(priceNum) || priceNum <= 0) {
        setFormError(tr('Въведете валидна цена на покупка', 'Enter a valid buy price'));
        return;
      }

      const existingPos = positions.find(p => p.ticker.toUpperCase() === payload.ticker);
      if (existingPos) {
        // Automatically merge additional shares into existing position
        const totalShares = (existingPos.shares || 0) + sharesNum;
        const totalCost = ((existingPos.shares || 0) * (existingPos.buyPrice || 0)) + (sharesNum * priceNum);
        const weightedAvgBuyPrice = totalShares > 0 ? totalCost / totalShares : priceNum;
        const totalFee = (existingPos.fee || 0) + (parseFloat(fee) || 0);

        onUpdatePosition(existingPos.id, {
          ...existingPos,
          shares: parseFloat(totalShares.toFixed(4)),
          buyPrice: parseFloat(weightedAvgBuyPrice.toFixed(4)),
          fee: parseFloat(totalFee.toFixed(2)),
          companyName: payload.companyName || existingPos.companyName,
          buyDate: buyDate || existingPos.buyDate,
          fairPrice: payload.fairPrice !== undefined ? payload.fairPrice : existingPos.fairPrice,
          annualDivPerShare: payload.annualDivPerShare !== undefined ? payload.annualDivPerShare : existingPos.annualDivPerShare,
          buyTarget: payload.buyTarget !== undefined ? payload.buyTarget : existingPos.buyTarget,
          sellTarget: payload.sellTarget !== undefined ? payload.sellTarget : existingPos.sellTarget,
        });
      } else {
        onAddPosition({ ...payload, buyPrice: priceNum });
      }

      // Add to transaction history
      const newTx: PortfolioTransaction = {
        id: `${Date.now()}-${Math.random()}`,
        date: buyDate || new Date().toISOString().split('T')[0],
        ticker: payload.ticker,
        type: 'Покупка',
        shares: sharesNum,
        buyPrice: priceNum,
        currency: positionCurrency,
        pnlVal: 0,
        pnlPct: 0
      };
      updateHistory([newTx, ...history]);
    }

    // Reset form and close modal
    setTicker('');
    setCompanyName('');
    setShares('');
    setBuyPrice('');
    setSellPrice('');
    setFee('0.00');
    setBuyDate(new Date().toISOString().split('T')[0]);
    setFairPrice('');
    setAnnualDiv('');
    setBuyTarget('');
    setSellTarget('');
    setFormError('');
    setIsAddModalOpen(false);
  };

  const handleCloseAddModal = () => {
    setEditingId(null);
    setTicker('');
    setCompanyName('');
    setShares('');
    setBuyPrice('');
    setSellPrice('');
    setFee('0.00');
    setBuyDate(new Date().toISOString().split('T')[0]);
    setFairPrice('');
    setAnnualDiv('');
    setBuyTarget('');
    setSellTarget('');
    setFormError('');
    setIsAddModalOpen(false);
  };

  const handleStartEdit = (pos: PortfolioPosition) => {
    const isEur = pos.currency === 'EUR' || pos.ticker.endsWith('.DE') || pos.ticker.endsWith('.PA') || pos.ticker.endsWith('.AS') || ['SXR8', 'VWCE', 'QDVE', 'IS3N', 'EUNL', '4GLD', 'MEUD', 'JGPI'].includes(pos.ticker.toUpperCase());
    setEditingId(pos.id);
    setTxType('Покупка');
    setTicker(pos.ticker);
    setCompanyName(pos.companyName || '');
    setShares(pos.shares.toString());
    setBuyPrice(pos.buyPrice.toString());
    setSellPrice('');
    setPositionCurrency(pos.currency || (isEur ? 'EUR' : (pos.ticker.endsWith('.L') ? 'GBP' : 'USD')));
    setFee((pos.fee || 0).toString());
    setBuyDate(pos.buyDate || new Date().toISOString().split('T')[0]);
    setFairPrice(pos.fairPrice ? pos.fairPrice.toString() : '');
    setAnnualDiv(pos.annualDivPerShare ? pos.annualDivPerShare.toString() : '');
    setBuyTarget(pos.buyTarget ? pos.buyTarget.toString() : '');
    setSellTarget(pos.sellTarget ? pos.sellTarget.toString() : '');
    setFormError('');
    setIsAddModalOpen(true);
  };

  const handleStartTransaction = (pos: any, type: 'Покупка' | 'Продажба') => {
    setEditingId(null);
    setTxType(type);
    setTicker(pos.ticker);
    setCompanyName(pos.companyName || '');
    const origCurrency = pos.quoteCurrency === 'EUR' ? 'EUR' : (pos.currency === 'EUR' ? 'EUR' : (pos.currency === 'GBP' ? 'GBP' : 'USD'));
    setPositionCurrency(origCurrency);

    // Current market price from pos
    const mPrice = (pos.curPrice || pos.originalPrice || pos.buyPrice || 0).toFixed(2);

    if (type === 'Продажба') {
      // For sale: default shares to owned shares, buyPrice to purchase price / cost basis, sellPrice to current market price
      setShares(pos.shares ? pos.shares.toString() : '');
      setBuyPrice(pos.buyPrice ? pos.buyPrice.toFixed(2) : (pos.originalPrice ? pos.originalPrice.toFixed(2) : mPrice));
      setSellPrice(mPrice);
    } else {
      // For buy: user enters shares, buyPrice defaults to market price
      setShares('');
      setBuyPrice(mPrice);
      setSellPrice('');
    }

    setFee('0.00');
    setBuyDate(new Date().toISOString().split('T')[0]);
    setFairPrice('');
    setAnnualDiv(pos.annualDivPerShare ? pos.annualDivPerShare.toString() : '');
    setBuyTarget('');
    setSellTarget('');
    setFormError('');
    setIsAddModalOpen(true);
  };

  const handleAddDividendRecord = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(divAmount);
    if (isNaN(amt) || amt <= 0) return;

    const label = divMode === 'bulk' 
      ? `📦 ${divBulkNote.trim() || tr('Обобщен дивидент', 'Bulk Dividend')}`
      : divTicker.trim().toUpperCase();

    if (!label) return;

    const newDiv: PortfolioDividendRecord = {
      id: `${Date.now()}-${Math.random()}`,
      ticker: label,
      amount: amt,
      date: divDate
    };
    updateDivRecords([newDiv, ...divRecords]);
    if (onAddDividend) onAddDividend(newDiv);

    // Auto-update portfolio cash balance if enabled
    if (divAutoCash) {
      const currentCash = parseFloat(cashInput) || 0;
      const nextCash = currentCash + amt;
      setCashInput(nextCash.toString());
      try {
        localStorage.setItem('user_portfolio_cash', nextCash.toString());
      } catch (e) {}
      if (onUpdateCash) onUpdateCash(nextCash);
    }

    setDivAmount('');
  };

  // Active holdings (ensure shares > 0)
  const activeHoldings = positions.filter(pos => pos.shares > 0);

  // Live EUR/USD & multi-currency exchange rates (from App live FX feed or EURUSD=X quote)
  const eurUsdStock = stocks.find(s => s.ticker === 'EURUSD=X' || s.ticker === 'EURUSD');
  const liveEurUsdQuote = portfolioPrices['EURUSD=X']?.currentPrice || eurUsdStock?.currentPrice || eurUsdStock?.priceOfCalc;
  const eurUsdRate = fxRates?.EUR_USD || liveEurUsdQuote || 1.08;

  // Currency Converter helper to Portfolio Base Currency
  const convertToBase = (val: number, fromCurr: string = 'USD') => {
    return convertCurrency(val, fromCurr, baseCurrency, fxRates || eurUsdRate);
  };

  // Portfolio Dashboard Calculations in Base Currency
  let totalCostBasis = 0;
  let totalCurrentValue = 0;
  const getDivValueInBase = (r: PortfolioDividendRecord) =>
    r.amountInBase !== undefined && r.baseCurrency === baseCurrency
      ? r.amountInBase
      : convertToBase(r.amount || 0, r.currency || 'USD');
  const getTxPnlInBase = (h: PortfolioTransaction) =>
    h.pnlInBase !== undefined && h.baseCurrency === baseCurrency
      ? h.pnlInBase
      : convertToBase(h.pnlVal || 0, h.currency || 'USD');

  let totalDivEarned = divRecords.reduce((acc, r) => acc + getDivValueInBase(r), 0);

  const enrichedHoldings = activeHoldings.map(pos => {
    const cleanTicker = pos.ticker.trim().toUpperCase();
    const baseTicker = cleanTicker.split('.')[0].split(':')[1] || cleanTicker.split('.')[0];
    const hasExchangeSuffix = cleanTicker.includes('.') && !['BRK.B', 'BRK.A', 'BF.B', 'BF.A', 'HEI.A'].includes(cleanTicker);
    const isEurTicker = cleanTicker.endsWith('.DE') || cleanTicker.endsWith('.PA') || cleanTicker.endsWith('.AS') || cleanTicker.includes('ETR:') || cleanTicker.includes('EPA:') || cleanTicker.includes('AMS:') || ['SXR8', 'VWCE', 'QDVE', 'IS3N', 'EUNL', '4GLD', 'MEUD', 'JGPI', 'VHYL', 'XNAS', 'STMPA', 'VU'].includes(cleanTicker);

    const altDotTicker = cleanTicker.includes('-') ? cleanTicker.replace('-', '.') : cleanTicker.replace('.', '-');
    const exactQuote = portfolioPrices[cleanTicker] || portfolioPrices[altDotTicker];
    const fallbackQuote = !hasExchangeSuffix ? portfolioPrices[baseTicker] : undefined;
    const rawQuote = exactQuote || fallbackQuote;

    const inferredPosCurr: 'USD' | 'EUR' | 'GBP' =
      pos.currency ||
      (rawQuote?.currency === 'EUR' || rawQuote?.currency === 'USD' || rawQuote?.currency === 'GBP' ? rawQuote.currency : undefined) ||
      (isEurTicker ? 'EUR' : (cleanTicker.endsWith('.L') ? 'GBP' : 'USD'));

    // Reject quote if its currency conflicts with the position's known currency
    const quote = rawQuote && (!rawQuote.currency || rawQuote.currency === inferredPosCurr) ? rawQuote : undefined;

    const matching = stocks.find(s => {
      const sClean = s.ticker.trim().toUpperCase();
      if (sClean === cleanTicker || sClean === altDotTicker) return true;
      const sBase = sClean.split('.')[0].split(':')[1] || sClean.split('.')[0];
      if (sBase !== baseTicker) return false;
      // Only allow base-ticker match when currencies don't conflict
      const sCurr = (s.currency || '').trim().toUpperCase();
      if (sCurr && sCurr !== inferredPosCurr) return false;
      return true;
    });

    // Prefer fresh live exchange quote from portfolioPrices, then matching stock table quote, then broker closePrice, then buyPrice
    const curPrice =
      (quote?.currentPrice && quote.currentPrice > 0)
        ? quote.currentPrice
        : (matching?.currentPrice && matching.currentPrice > 0)
          ? matching.currentPrice
          : (pos.closePrice && pos.closePrice > 0)
            ? pos.closePrice
            : ((matching?.priceOfCalc && matching.priceOfCalc > 0) ? matching.priceOfCalc : pos.buyPrice);

    const posCurrency: 'USD' | 'EUR' | 'GBP' = inferredPosCurr;
    const posSymbol = posCurrency === 'EUR' ? '€' : (posCurrency === 'GBP' ? '£' : '$');

    // Native position accounting (matches broker statements)
    const costBasis = (pos.shares * pos.buyPrice) + (pos.fee || 0);
    const currentVal = pos.shares * curPrice;
    const pnlVal = currentVal - costBasis;
    const pnlPct = costBasis > 0 ? (pnlVal / costBasis) * 100 : 0;
    const fPrice = pos.fairPrice || matching?.fairPrice || 0;
    const diffVsFair = fPrice > 0 ? ((curPrice - fPrice) / fPrice) * 100 : 0;

    // Converted to Portfolio Base Currency for top-level aggregates
    const costBasisInBase = convertToBase(costBasis, posCurrency);
    const currentValInBase = convertToBase(currentVal, posCurrency);

    totalCostBasis += costBasisInBase;
    totalCurrentValue += currentValInBase;

    // Synthesize a matching object if we have a live quote but no stock in the main interactive table
    const synthMatching: Stock | undefined = matching || (quote ? {
      watch: '',
      ticker: pos.ticker,
      companyName: quote.companyName || pos.companyName || pos.ticker,
      date: '',
      priceOfCalc: null,
      dailyChangePct: quote.dailyChangePct || 0,
      currentPrice: quote.currentPrice,
      fairPrice: pos.fairPrice || null,
      difference: null,
      buySell: 'ДРУГИ',
      marketCap: null,
      peRatio: null,
      eps: null,
      profileLink: '',
      dividend: '',
      signal: 'Hold',
      low52: null,
      high52: null
    } : undefined);

    return {
      ...pos,
      currency: posCurrency,
      posCurrency,
      posSymbol,
      companyName: matching?.companyName || quote?.companyName || pos.companyName || pos.ticker,
      matching: synthMatching,
      curPrice,
      originalPrice: curPrice,
      quoteCurrency: posCurrency,
      costBasis,
      currentVal,
      pnlVal,
      pnlPct,
      fPrice,
      diffVsFair,
      costBasisInBase,
      currentValInBase
    };
  });

  const parsedCash = parseFloat(cashInput) || 0;
  const totalPortfolioValue = totalCurrentValue + parsedCash;
  const totalReturnVal = totalCurrentValue - totalCostBasis;
  const totalReturnPct = totalCostBasis > 0 ? (totalReturnVal / totalCostBasis) * 100 : 0;

  // Filtered History (supports date range filters)
  const filteredHistory = history.filter(h => {
    if (historyFromDate && h.date < historyFromDate) return false;
    if (historyToDate && h.date > historyToDate) return false;
    return true;
  });

  // Additional metric calculations in Portfolio Base Currency
  const realizedPnLSum = filteredHistory.reduce((acc, h) => acc + getTxPnlInBase(h), 0);
  const totalDividendsSum = divRecords.reduce((acc, r) => acc + getDivValueInBase(r), 0);
  const unrealizedProfitCount = enrichedHoldings.filter(h => h.pnlVal >= 0).length;
  const unrealizedLossCount = enrichedHoldings.filter(h => h.pnlVal < 0).length;
  const realizedProfitCount = filteredHistory.filter(h => (h.pnlVal || 0) > 0).length;
  const realizedLossCount = filteredHistory.filter(h => (h.pnlVal || 0) < 0).length;
  const avgCostBasis = enrichedHoldings.length > 0 ? totalCostBasis / enrichedHoldings.length : 0;

  // Grand Total Gain (Unrealized P/L + Realized P/L + Dividends in Base Currency)
  const grandTotalReturnVal = totalReturnVal + realizedPnLSum + totalDividendsSum;
  const grandTotalReturnPct = totalCostBasis > 0 ? (grandTotalReturnVal / totalCostBasis) * 100 : 0;

  // Sector Diversification breakdown (in Base Currency)
  const sectorMap: { [sector: string]: number } = {};
  enrichedHoldings.forEach(h => {
    const sec = getSectorForStock(h.ticker) || 'Other';
    sectorMap[sec] = (sectorMap[sec] || 0) + h.currentValInBase;
  });
  const sectorList = Object.entries(sectorMap)
    .map(([sector, val]) => ({
      sector,
      val,
      pct: totalCurrentValue > 0 ? (val / totalCurrentValue) * 100 : 0
    }))
    .sort((a, b) => b.val - a.val);

  // Position Weight Concentration breakdown
  const holdingsByWeight = [...enrichedHoldings]
    .map(h => ({
      ...h,
      weightPct: totalCurrentValue > 0 ? (h.currentValInBase / totalCurrentValue) * 100 : 0
    }))
    .sort((a, b) => b.currentValInBase - a.currentValInBase);

  // Sorted Holdings for the table rendering (Alphabetical A-Z by default)
  const sortedHoldings = [...enrichedHoldings].sort((a, b) => {
    const field = sortField || 'ticker';
    const order = sortOrder || 'asc';

    let valA: any = a[field as keyof typeof a];
    let valB: any = b[field as keyof typeof b];

    // Handle special columns
    if (field === 'ticker') {
      valA = a.ticker;
      valB = b.ticker;
    } else if (field === 'dailyChangePct') {
      valA = a.matching?.dailyChangePct ?? 0;
      valB = b.matching?.dailyChangePct ?? 0;
    } else if (field === 'weightPct') {
      valA = a.currentVal;
      valB = b.currentVal;
    } else if (field === 'currency') {
      valA = a.posCurrency;
      valB = b.posCurrency;
    }

    if (valA === undefined || valA === null) return order === 'asc' ? 1 : -1;
    if (valB === undefined || valB === null) return order === 'asc' ? -1 : 1;

    if (typeof valA === 'string' && typeof valB === 'string') {
      return order === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
    }

    return order === 'asc' ? valA - valB : valB - valA;
  });

  // Annual projected dividends sum & Yield on Cost %
  const totalAnnualDivIncome = enrichedHoldings.reduce((acc, h) => {
    const divPerShare = h.annualDivPerShare || 0;
    return acc + (divPerShare * h.shares);
  }, 0);
  const divYieldOnCost = totalCostBasis > 0 ? (totalAnnualDivIncome / totalCostBasis) * 100 : 0;

  // Monthly 12-month forward dividend projection (Jan - Dec)
  const monthlyProjection = [
    { month: 'Jan', val: totalAnnualDivIncome * 0.07 },
    { month: 'Feb', val: totalAnnualDivIncome * 0.08 },
    { month: 'Mar', val: totalAnnualDivIncome * 0.10 },
    { month: 'Apr', val: totalAnnualDivIncome * 0.07 },
    { month: 'May', val: totalAnnualDivIncome * 0.08 },
    { month: 'Jun', val: totalAnnualDivIncome * 0.11 },
    { month: 'Jul', val: totalAnnualDivIncome * 0.07 },
    { month: 'Aug', val: totalAnnualDivIncome * 0.08 },
    { month: 'Sep', val: totalAnnualDivIncome * 0.10 },
    { month: 'Oct', val: totalAnnualDivIncome * 0.07 },
    { month: 'Nov', val: totalAnnualDivIncome * 0.08 },
    { month: 'Dec', val: totalAnnualDivIncome * 0.09 },
  ];

  return (
    <div className="space-y-4 font-sans text-ink">
      
      {/* ======================================================================== */}
      {/* SNOWBALL ANALYTICS SUB-TAB NAVIGATION BAR                                */}
      {/* ======================================================================== */}
      <div className="bg-transparent border border-border rounded-2xl p-2 shadow-xs flex items-center justify-between gap-2 overflow-x-auto max-w-full touch-pan-x scroll-smooth no-scrollbar">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0 text-xs font-black shrink-0">
          <button
            onClick={() => setActiveSubTab('overview')}
            className={`px-3.5 py-2 rounded-xl border transition-all flex items-center gap-1.5 cursor-pointer shrink-0 ${
              activeSubTab === 'overview'
                ? 'bg-indigo-600 text-white border-indigo-500 shadow-md font-black'
                : 'bg-transparent text-ink-muted border-transparent hover:border-border hover:bg-card-hover hover:text-ink font-bold'
            }`}
          >
            <PieChart className="w-4 h-4 text-indigo-300" />
            Overview
          </button>

          <button
            onClick={() => setActiveSubTab('holdings')}
            className={`px-3.5 py-2 rounded-xl border transition-all flex items-center gap-1.5 cursor-pointer shrink-0 ${
              activeSubTab === 'holdings'
                ? 'bg-indigo-600 text-white border-indigo-500 shadow-md font-black'
                : 'bg-transparent text-ink-muted border-transparent hover:border-border hover:bg-card-hover hover:text-ink font-bold'
            }`}
          >
            <Briefcase className="w-4 h-4 text-amber-300" />
            Holdings
          </button>

          <button
            onClick={() => setActiveSubTab('diversification')}
            className={`px-3.5 py-2 rounded-xl border transition-all flex items-center gap-1.5 cursor-pointer shrink-0 ${
              activeSubTab === 'diversification'
                ? 'bg-indigo-600 text-white border-indigo-500 shadow-md font-black'
                : 'bg-transparent text-ink-muted border-transparent hover:border-border hover:bg-card-hover hover:text-ink font-bold'
            }`}
          >
            <Layers className="w-4 h-4 text-cyan-300" />
            Diversification
          </button>

          <button
            onClick={() => setActiveSubTab('dividends')}
            className={`px-3.5 py-2 rounded-xl border transition-all flex items-center gap-1.5 cursor-pointer shrink-0 ${
              activeSubTab === 'dividends'
                ? 'bg-indigo-600 text-white border-indigo-500 shadow-md font-black'
                : 'bg-transparent text-ink-muted border-transparent hover:border-border hover:bg-card-hover hover:text-ink font-bold'
            }`}
          >
            <Flame className="w-4 h-4 text-emerald-400" />
            Dividend Calendar
          </button>

          <button
            onClick={() => setActiveSubTab('transactions')}
            className={`px-3.5 py-2 rounded-xl border transition-all flex items-center gap-1.5 cursor-pointer shrink-0 ${
              activeSubTab === 'transactions'
                ? 'bg-indigo-600 text-white border-indigo-500 shadow-md font-black'
                : 'bg-transparent text-ink-muted border-transparent hover:border-border hover:bg-card-hover hover:text-ink font-bold'
            }`}
          >
            <History className="w-4 h-4 text-purple-300" />
            {tx('История', 'History')}
          </button>
        </div>

        {/* Quick Action Buttons: Universal Broker Importer, Base Currency Switcher & Privacy Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setIsBrokerImportOpen(true)}
            className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 text-white text-xs font-black shadow-sm flex items-center gap-1.5 transition-all cursor-pointer border border-white/20 active:scale-95"
            title={tx('Импортирай отчет от Interactive Brokers, Trading 212, Revolut или универсален CSV файл', 'Import statement from Interactive Brokers, Trading 212, Revolut, or CSV')}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{tx('Импорт на портфолио', 'Import Portfolio')}</span>
          </button>

          {/* Base Currency Switcher (USD / EUR) */}
          <div className="flex items-center bg-bg/80 border border-border/80 rounded-xl p-0.5 text-xs font-black shadow-2xs">
            <button
              onClick={() => handleSetBaseCurrency('USD')}
              className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1 ${
                baseCurrency === 'USD'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
              title={tx('Показвай тоталите и графиките в щатски долари (USD)', 'Display totals and charts in US Dollars (USD)')}
            >
              🇺🇸 USD ($)
            </button>
            <button
              onClick={() => handleSetBaseCurrency('EUR')}
              className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1 ${
                baseCurrency === 'EUR'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
              title={tx('Показвай тоталите и графиките в евро (EUR)', 'Display totals and charts in Euros (EUR)')}
            >
              🇪🇺 EUR (€)
            </button>
          </div>

          <button
            onClick={togglePrivacyMode}
            className="p-2 bg-transparent hover:bg-card-hover border border-border/80 text-ink-muted hover:text-ink rounded-xl text-xs font-bold transition-all"
            title={isPrivacyMode ? tx('Покажи сумите', 'Show amounts') : tx('Скрий сумите', 'Hide amounts')}
          >
            {isPrivacyMode ? <EyeOff className="w-4 h-4 text-amber-400" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* SUB-TAB 1: OVERVIEW */}
      {activeSubTab === 'overview' && (
        <>
          {/* Top 8 Dashboard Metrics (Same proportions as INTERACTIVE TABLE widgets) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-stretch my-3">
        
        {/* Card 1: TOTAL INVESTED */}
        <div className="bg-bg rounded-2xl border border-border p-3.5 flex flex-col justify-between transition-all duration-200 hover:shadow-md relative group min-h-[92px]">
          <div className="flex items-center justify-between border-b border-border/40 pb-2">
            <span className="text-xs uppercase font-extrabold text-ink font-sans tabular-nums tracking-tight flex items-center gap-1.5">
              <DollarSign className="w-3.5 h-3.5 text-indigo-400" />
              TOTAL INVESTED
            </span>
            <span className="text-[10px] font-bold text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded-full border border-indigo-500/20">
              {tx('Вложени', 'Invested')} ({baseCurrency})
            </span>
          </div>
          <div className="mt-2 flex items-baseline">
            <span className="text-lg sm:text-xl font-extrabold text-ink font-sans tabular-nums tracking-tight">
              {isPrivacyMode ? '••••••••' : `${baseSymbol}${totalCostBasis.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            </span>
          </div>
        </div>

        {/* Card 2: UNREALIZED RETURNS */}
        <div className="bg-bg rounded-2xl border border-border p-3.5 flex flex-col justify-between transition-all duration-200 hover:shadow-md relative group min-h-[92px]">
          <div className="flex items-center justify-between border-b border-border/40 pb-2">
            <span className="text-xs uppercase font-extrabold text-ink font-sans tabular-nums tracking-tight flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
              UNREALIZED P/L
            </span>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${totalReturnVal >= 0 ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' : 'bg-red-500/10 text-red-400 border-red-500/30'}`}>
              {isPrivacyMode ? '••••' : `${totalReturnPct >= 0 ? '▲' : '▼'} ${totalReturnPct.toFixed(2)}%`}
            </span>
          </div>
          <div className="mt-2 flex items-baseline">
            <span className={`text-lg sm:text-xl font-extrabold font-sans tabular-nums tracking-tight ${totalReturnVal >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
              {isPrivacyMode ? '••••••••' : `${totalReturnVal >= 0 ? '+' : '-'}${baseSymbol}${Math.abs(totalReturnVal).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            </span>
          </div>
        </div>

        {/* Card 3: REALIZED P/L */}
        <div className="bg-bg rounded-2xl border border-border p-3.5 flex flex-col justify-between transition-all duration-200 hover:shadow-md relative group min-h-[92px]">
          <div className="flex items-center justify-between border-b border-border/40 pb-2">
            <span className="text-xs uppercase font-extrabold text-ink font-sans tabular-nums tracking-tight flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5 text-purple-400" />
              REALIZED P/L
            </span>
            <span className="text-[10px] font-bold text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded-full border border-purple-500/20">
              {tx('Затворени', 'Closed')} ({baseCurrency})
            </span>
          </div>
          <div className="mt-2 flex items-baseline">
            <span className={`text-lg sm:text-xl font-extrabold font-sans tabular-nums tracking-tight ${realizedPnLSum >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
              {isPrivacyMode ? '••••••••' : `${realizedPnLSum >= 0 ? '+' : '-'}${baseSymbol}${Math.abs(realizedPnLSum).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            </span>
          </div>
        </div>

        {/* Card 4: TOTAL DIVIDENDS EARNED */}
        <div className="bg-bg rounded-2xl border border-border p-3.5 flex flex-col justify-between transition-all duration-200 hover:shadow-md relative group min-h-[92px]">
          <div className="flex items-center justify-between border-b border-border/40 pb-2">
            <span className="text-xs uppercase font-extrabold text-ink font-sans tabular-nums tracking-tight flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5 text-amber-400" />
              DIVIDENDS EARNED
            </span>
            <span className="text-[10px] font-bold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/20">
              {tx('Дивиденти', 'Dividends')} ({baseCurrency})
            </span>
          </div>
          <div className="mt-2 flex items-baseline">
            <span className="text-lg sm:text-xl font-extrabold text-amber-400 font-sans tabular-nums tracking-tight">
              {isPrivacyMode ? '••••••••' : `+${baseSymbol}${totalDividendsSum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            </span>
          </div>
        </div>

        {/* Card 5: GRAND TOTAL RETURN (WITH DIVIDENDS) */}
        <div className="bg-bg rounded-2xl border border-border p-3.5 flex flex-col justify-between transition-all duration-200 hover:shadow-md relative group min-h-[92px]">
          <div className="flex items-center justify-between border-b border-border/40 pb-2">
            <span className="text-xs uppercase font-extrabold text-ink font-sans tabular-nums tracking-tight flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
              TOTAL GAIN (W/ DIVIDENDS)
            </span>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${grandTotalReturnVal >= 0 ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' : 'bg-red-500/10 text-red-400 border-red-500/30'}`}>
              {isPrivacyMode ? '••••' : `${grandTotalReturnPct >= 0 ? '▲' : '▼'} ${grandTotalReturnPct.toFixed(2)}%`}
            </span>
          </div>
          <div className="mt-2 flex items-baseline">
            <span className={`text-lg sm:text-xl font-extrabold font-sans tabular-nums tracking-tight ${grandTotalReturnVal >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
              {isPrivacyMode ? '••••••••' : `${grandTotalReturnVal >= 0 ? '+' : '-'}${baseSymbol}${Math.abs(grandTotalReturnVal).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            </span>
          </div>
        </div>

        {/* Card 6: CURRENT MARKET VALUE */}
        <div className="bg-bg rounded-2xl border border-border p-3.5 flex flex-col justify-between transition-all duration-200 hover:shadow-md relative group min-h-[92px]">
          <div className="flex items-center justify-between border-b border-border/40 pb-2">
            <span className="text-xs uppercase font-extrabold text-ink font-sans tabular-nums tracking-tight flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
              CURRENT MARKET VALUE
            </span>
            <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
              {tx('Пазарна', 'Market')} ({baseCurrency})
            </span>
          </div>
          <div className="mt-2 flex items-baseline">
            <span className="text-lg sm:text-xl font-extrabold text-emerald-400 font-sans tabular-nums tracking-tight">
              {isPrivacyMode ? '••••••••' : `${baseSymbol}${totalCurrentValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            </span>
          </div>
        </div>

        {/* Card 7: AVERAGE COST BASIS */}
        <div className="bg-bg rounded-2xl border border-border p-3.5 flex flex-col justify-between transition-all duration-200 hover:shadow-md relative group min-h-[92px]">
          <div className="flex items-center justify-between border-b border-border/40 pb-2">
            <span className="text-xs uppercase font-extrabold text-ink font-sans tabular-nums tracking-tight flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-cyan-400" />
              AVERAGE COST BASIS
            </span>
            <span className="text-[10px] font-bold text-cyan-400 bg-cyan-500/10 px-2 py-0.5 rounded-full border border-cyan-500/20">
              {tx('Средна', 'Average')} ({baseCurrency})
            </span>
          </div>
          <div className="mt-2 flex items-baseline">
            <span className="text-lg sm:text-xl font-extrabold text-ink font-sans tabular-nums tracking-tight">
              {isPrivacyMode ? '••••••••' : `${baseSymbol}${avgCostBasis.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            </span>
          </div>
        </div>

        {/* Card 8: STOCK HOLDINGS */}
        <div className="bg-bg rounded-2xl border border-border p-3.5 flex flex-col justify-between transition-all duration-200 hover:shadow-md relative group min-h-[92px]">
          <div className="flex items-center justify-between border-b border-border/40 pb-2">
            <span className="text-xs uppercase font-extrabold text-ink font-sans tabular-nums tracking-tight flex items-center gap-1.5">
              <Briefcase className="w-3.5 h-3.5 text-blue-400" />
              STOCK HOLDINGS
            </span>
            <span className="text-[10px] font-bold text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded-full border border-blue-500/20">
              {tx('Позиции', 'Holdings')}
            </span>
          </div>
          <div className="mt-2 flex items-baseline">
            <span className="text-lg sm:text-xl font-extrabold text-blue-400 font-sans tabular-nums tracking-tight">
              {enrichedHoldings.length}
            </span>
          </div>
        </div>

      </div>

      {/* ======================================================================== */}
      {/* ROW 2: BENTO CARDS (3 COLUMNS) - IDENTICAL PROPORTIONS TO INTERACTIVE TABLE */}
      {/* ======================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8 relative z-40">
        
        {/* Bento 1: STOCK INVESTED VS RETURNS */}
        <div className="bg-bg rounded-2xl border border-border p-4 flex flex-col justify-between transition-all duration-200 h-[410px] hover:shadow-md relative group lg:col-span-1">
          <div className="flex items-center justify-between border-b border-border/50 pb-2.5 shrink-0">
            <div>
              <span className="text-xs text-ink/60 font-serif italic uppercase tracking-wider block">
                Invested vs Returns ({baseCurrency})
              </span>
              <h3 className="text-xs uppercase font-extrabold text-ink font-sans tabular-nums tracking-tight flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                STOCK INVESTED VS RETURNS
              </h3>
            </div>
            <button
              onClick={() => setShowAssetAllocationInfo(!showAssetAllocationInfo)}
              title={tr("Натиснете за информация относно следенето на резултатите и алокацията на активи", "Click for info on performance tracking and asset allocation")}
              className={`w-6 h-6 rounded-full flex items-center justify-center font-serif font-black text-xs transition-all cursor-pointer border ${
                showAssetAllocationInfo 
                  ? 'bg-indigo-600 text-white border-indigo-400 shadow-md' 
                  : 'bg-card hover:bg-card/90 text-indigo-400 border-indigo-500/30'
              }`}
            >
              ⓘ
            </button>
          </div>

          <div className="flex-1 overflow-y-auto my-2 pr-1 space-y-1.5 font-sans tabular-nums text-xs custom-mini-scroll">
            {/* Вложени пари */}
            <div className="flex items-center justify-between p-1.5 rounded-xl border border-border/30 bg-card/40">
              <span className="text-xs text-ink-muted font-bold">{tx('Вложени пари (Cost Basis):', 'Invested (Cost Basis):')}</span>
              <span className="text-xs font-black text-ink">
                {isPrivacyMode ? '••••' : `${baseSymbol}${totalCostBasis.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              </span>
            </div>

            {/* Пазарна оценка */}
            <div className="flex items-center justify-between p-1.5 rounded-xl border border-border/30 bg-card/40">
              <span className="text-xs text-ink-muted font-bold">{tx('Пазарна оценка:', 'Market Value:')}</span>
              <span className="text-xs font-black text-emerald-400">
                {isPrivacyMode ? '••••' : `${baseSymbol}${totalCurrentValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              </span>
            </div>

            {/* Нереализирана P/L */}
            <div className="flex items-center justify-between p-1.5 rounded-xl border border-border/30 bg-card/40">
              <span className="text-xs text-ink-muted font-bold">{tx('Нереализирана P/L:', 'Unrealized P/L:')}</span>
              <span className={`text-xs font-black flex items-center gap-1 ${totalReturnVal >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {totalReturnVal >= 0 ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                {isPrivacyMode ? '••••' : `${totalReturnVal >= 0 ? '+' : '-'}${baseSymbol}${Math.abs(totalReturnVal).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (${totalReturnVal >= 0 ? '+' : ''}${totalReturnPct.toFixed(2)}%)`}
              </span>
            </div>

            {/* Реализирана P/L */}
            <div className="flex items-center justify-between p-1.5 rounded-xl border border-border/30 bg-card/40">
              <span className="text-xs text-ink-muted font-bold">{tx('Реализирана P/L (Затворени):', 'Realized P/L (Closed):')}</span>
              <span className={`text-xs font-black ${realizedPnLSum >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {isPrivacyMode ? '••••' : `${realizedPnLSum >= 0 ? '+' : '-'}${baseSymbol}${Math.abs(realizedPnLSum).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              </span>
            </div>

            {/* Получени дивиденти */}
            <div className="flex items-center justify-between p-1.5 rounded-xl border border-border/30 bg-card/40">
              <span className="text-xs text-ink-muted font-bold">{tx('Получени дивиденти:', 'Dividends Received:')}</span>
              <span className="text-xs font-black text-amber-400">
                {isPrivacyMode ? '••••' : `+${baseSymbol}${totalDividendsSum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              </span>
            </div>

            {/* Общо с дивиденти */}
            <div className="flex items-center justify-between p-2 rounded-xl bg-indigo-500/10 border border-indigo-500/30">
              <span className="text-xs text-ink font-black uppercase tracking-tight">{tx('Общо с дивиденти:', 'Total w/ Dividends:')}</span>
              <span className={`text-xs sm:text-sm font-black ${grandTotalReturnVal >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {isPrivacyMode ? '••••' : `${grandTotalReturnVal >= 0 ? '+' : '-'}${baseSymbol}${Math.abs(grandTotalReturnVal).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (${grandTotalReturnVal >= 0 ? '+' : ''}${grandTotalReturnPct.toFixed(2)}%)`}
              </span>
            </div>
          </div>

          <div className="border-t border-border/10 pt-2 text-xs font-sans tabular-nums text-ink/60 uppercase tracking-tight flex items-center justify-between shrink-0">
            <span>{tx('Обобщение на инвестициите', 'Investment Summary')}</span>
            <span className="font-bold underline text-indigo-400">{tx('P/L & Дивиденти', 'P/L & Dividends')}</span>
          </div>
        </div>

        {/* Bento 2: STOCK DIVERSIFICATION */}
        <div className="bg-bg rounded-2xl border border-border p-4 flex flex-col justify-between transition-all duration-200 h-[410px] hover:shadow-md relative group lg:col-span-1">
          <div className="flex items-center justify-between border-b border-border/50 pb-2.5 shrink-0">
            <div>
              <span className="text-xs text-ink/60 font-serif italic uppercase tracking-wider block">
                Sector Allocation
              </span>
              <h3 className="text-xs uppercase font-extrabold text-ink font-sans tabular-nums tracking-tight flex items-center gap-1.5">
                <PieChart className="w-4 h-4 text-indigo-400" />
                STOCK DIVERSIFICATION
              </h3>
            </div>
            <span className="text-[10px] font-bold text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded-full border border-indigo-500/20">
              {sectorList.length} {tr("Сектора", "Sectors")}
            </span>
          </div>

          {sectorList.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-ink-faint text-xs font-semibold">
              {tr("Няма данни за сектори.", "No sector data.")}
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-between overflow-hidden my-2">
              {/* Top: SVG Donut Chart */}
              <div className="relative w-28 h-28 mx-auto shrink-0 flex items-center justify-center my-1">
                <svg viewBox="0 0 100 100" className="w-full h-full transform -rotate-90">
                  {(() => {
                    let accumulatedPct = 0;
                    const radius = 38;
                    const circumference = 2 * Math.PI * radius; // ~238.76

                    const colors = [
                      '#10b981', '#3b82f6', '#8b5cf6', '#d946ef', '#f59e0b',
                      '#06b6d4', '#ef4444', '#ec4899', '#6366f1', '#14b8a6'
                    ];

                    return sectorList.map((sec, idx) => {
                      const pct = sec.pct;
                      const strokeDasharray = `${(pct / 100) * circumference} ${circumference}`;
                      const strokeDashoffset = -((accumulatedPct / 100) * circumference);
                      accumulatedPct += pct;
                      const color = colors[idx % colors.length];

                      return (
                        <circle
                          key={sec.sector}
                          cx="50"
                          cy="50"
                          r={radius}
                          fill="transparent"
                          stroke={color}
                          strokeWidth="15"
                          strokeDasharray={strokeDasharray}
                          strokeDashoffset={strokeDashoffset}
                          className="transition-all duration-500 hover:opacity-85"
                        >
                          <title>{`${sec.sector}: ${pct.toFixed(2)}%`}</title>
                        </circle>
                      );
                    });
                  })()}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none font-sans">
                  <span className="text-[8px] font-black uppercase text-ink-faint tracking-wider">{tr("СЕКТОРИ", "SECTORS")}</span>
                  <span className="text-xs font-black text-indigo-400">
                    {sectorList.length}
                  </span>
                </div>
              </div>

              {/* Bottom: Scrollable Legend */}
              <div className="space-y-1 max-h-[140px] overflow-y-auto pr-1 custom-mini-scroll">
                {sectorList.map((sec, idx) => {
                  const colors = [
                    '#10b981', '#3b82f6', '#8b5cf6', '#d946ef', '#f59e0b',
                    '#06b6d4', '#ef4444', '#ec4899', '#6366f1', '#14b8a6'
                  ];
                  const color = colors[idx % colors.length];
                  return (
                    <div key={sec.sector} className="flex items-center justify-between p-1.5 rounded-xl border border-border/30 bg-card/40 text-xs">
                      <div className="flex items-center gap-1.5 truncate">
                        <span className="w-2 h-2 rounded-full shrink-0 shadow-xs" style={{ backgroundColor: color }} />
                        <span className="text-ink font-bold truncate text-xs">{sec.sector}</span>
                      </div>
                      <span className="font-extrabold text-indigo-400 shrink-0 ml-1 text-xs">
                        {sec.pct.toFixed(1)}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="border-t border-border/10 pt-2 text-xs font-sans tabular-nums text-ink/60 uppercase tracking-tight flex items-center justify-between shrink-0">
            <span>{tr("Разпределение по индустрии", "Industry breakdown")}</span>
            <span className="font-bold underline text-indigo-400">{tr("Сектори", "Sectors")} ({sectorList.length})</span>
          </div>
        </div>

        {/* Bento 3: HOLDINGS BREAKDOWN */}
        <div className="bg-bg rounded-2xl border border-border p-4 flex flex-col justify-between transition-all duration-200 h-[410px] hover:shadow-md relative group lg:col-span-1">
          <div className="flex items-center justify-between border-b border-border/50 pb-2.5 shrink-0">
            <div>
              <span className="text-xs text-ink/60 font-serif italic uppercase tracking-wider block">
                Holdings Weights
              </span>
              <h3 className="text-xs uppercase font-extrabold text-ink font-sans tabular-nums tracking-tight flex items-center gap-1.5">
                <PieChart className="w-4 h-4 text-cyan-400" />
                HOLDINGS BREAKDOWN
              </h3>
            </div>
            <span className="text-[10px] font-bold text-cyan-400 bg-cyan-500/10 px-2 py-0.5 rounded-full border border-cyan-500/20">
              {enrichedHoldings.length} {tr("Актива", "Assets")}
            </span>
          </div>

          {holdingsByWeight.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-ink-faint text-xs font-semibold">
              {tr("Няма въведени акции.", "No positions added yet.")}
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-between overflow-hidden my-2">
              {/* Top: SVG Donut Chart */}
              <div className="relative w-28 h-28 mx-auto shrink-0 flex items-center justify-center my-1">
                <svg viewBox="0 0 100 100" className="w-full h-full transform -rotate-90">
                  {(() => {
                    let accumulatedPct = 0;
                    const radius = 38;
                    const circumference = 2 * Math.PI * radius; // ~238.76

                    const colors = [
                      '#8b5cf6', '#06b6d4', '#3b82f6', '#d946ef', '#10b981',
                      '#f59e0b', '#ef4444', '#ec4899', '#6366f1', '#14b8a6'
                    ];

                    return holdingsByWeight.map((pos, idx) => {
                      const pct = pos.weightPct;
                      const strokeDasharray = `${(pct / 100) * circumference} ${circumference}`;
                      const strokeDashoffset = -((accumulatedPct / 100) * circumference);
                      accumulatedPct += pct;
                      const color = colors[idx % colors.length];

                      return (
                        <circle
                          key={pos.id}
                          cx="50"
                          cy="50"
                          r={radius}
                          fill="transparent"
                          stroke={color}
                          strokeWidth="15"
                          strokeDasharray={strokeDasharray}
                          strokeDashoffset={strokeDashoffset}
                          className="transition-all duration-500 hover:opacity-85"
                        >
                          <title>{`${pos.ticker}: ${pct.toFixed(2)}%`}</title>
                        </circle>
                      );
                    });
                  })()}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none font-sans">
                  <span className="text-[8px] font-black uppercase text-ink-faint tracking-wider">{tr("ОБЩО", "TOTAL")}</span>
                  <span className="text-[11px] font-black text-cyan-400">
                    {isPrivacyMode ? '••••' : `${baseSymbol}${totalCurrentValue.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`}
                  </span>
                </div>
              </div>

              {/* Bottom: Scrollable Legend */}
              <div className="space-y-1 max-h-[140px] overflow-y-auto pr-1 custom-mini-scroll">
                {holdingsByWeight.map((pos, idx) => {
                  const colors = [
                    '#8b5cf6', '#06b6d4', '#3b82f6', '#d946ef', '#10b981',
                    '#f59e0b', '#ef4444', '#ec4899', '#6366f1', '#14b8a6'
                  ];
                  const color = colors[idx % colors.length];
                  return (
                    <div key={pos.id} className="flex items-center justify-between p-1.5 rounded-xl border border-border/30 bg-card/40 text-xs">
                      <div className="flex items-center gap-1.5 truncate">
                        <span className="w-2 h-2 rounded-full shrink-0 shadow-xs" style={{ backgroundColor: color }} />
                        <span className="text-ink font-bold text-xs uppercase">{pos.ticker}</span>
                        <span className="text-xs font-sans text-ink-faint truncate max-w-[120px]" title={pos.companyName || pos.ticker}>
                          ({pos.companyName || pos.ticker})
                        </span>
                      </div>
                      <span className="font-extrabold text-cyan-400 shrink-0 ml-1 text-xs">
                        {pos.weightPct.toFixed(1)}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="border-t border-border/10 pt-2 text-xs font-sans tabular-nums text-ink/60 uppercase tracking-tight flex items-center justify-between shrink-0">
            <span>{tr("Тегло на индивидуалните позиции", "Individual position weights")}</span>
            <span className="font-bold underline text-cyan-400">{tr("Активи", "Assets")} ({enrichedHoldings.length})</span>
          </div>
        </div>

      </div>

      {/* Bulgarian Explanation Banner (Toggled by 'i' icon inside Bento 1) */}
      {showAssetAllocationInfo && (
        <div className="bg-indigo-950/50 border border-indigo-500/40 rounded-xl p-4 text-xs space-y-3 text-indigo-100/90 backdrop-blur-md animate-in fade-in duration-200 mt-2">
          <div className="flex items-center gap-2 font-black text-indigo-300 text-sm border-b border-indigo-500/30 pb-2">
            <Info className="w-4 h-4 text-indigo-400" />
            <span>{tr("Следене на резултатите и управление на алокацията на активите", "Performance Tracking & Asset Allocation Management")}</span>
          </div>
          
          <p className="leading-relaxed">
            {tr("Следенето на представянето на портфейла от акции изисква своевременна информация за цените на акциите, сделките и друга съществена информация. Получаването на актуализации в реално време може да бъде предизвикателство, особено когато се разчита на остарели методи като ръчно въвеждане на данни или периодични извлечения. Без ясна представа за портфейла, инвеститорите могат да пропуснат критични пазарни движения или да не реагират своевременно на променящите се пазарни условия.", "Tracking stock portfolio performance requires timely data on stock prices, trades, and dividends. Getting real-time updates can be challenging when relying on manual spreadsheets or periodic statements. Without a clear real-time overview, investors risk missing key market moves or failing to respond promptly to changing conditions.")}
          </p>
          
          <p className="leading-relaxed border-t border-indigo-500/20 pt-2">
            {tr("Също така, правилното разпределение на активите е от решаващо значение за диверсификацията на портфейла и управлението на риска. Управлението на алокацията става все по-сложно с нарастването на портфейла и включването на различни класове активи, сектори или географски региони. Ръчното проследяване и ребалансиране отнема време, а без цялостен преглед инвеститорите могат да пренебрегнат дисбаланси или разминавания в своята инвестиционна стратегия.", "Proper asset allocation is equally crucial for portfolio diversification and risk management. As a portfolio grows across asset classes, sectors, and geographies, manual tracking and rebalancing become time-consuming, making a unified dashboard essential to spot imbalances and stay aligned with your investment strategy.")}
          </p>
        </div>
      )}
        </>
      )}

      {/* SUB-TAB 2: DIVERSIFICATION */}
      {activeSubTab === 'diversification' && (
        <div className="space-y-4 animate-in fade-in duration-150">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            
            {/* Sector Diversification */}
            <div className="bg-card/70 border border-border/80 rounded-2xl p-5 shadow-md backdrop-blur-sm space-y-4">
              <div className="flex items-center justify-between border-b border-border/40 pb-3">
                <div className="flex items-center gap-2">
                  <PieChart className="w-5 h-5 text-indigo-400" />
                  <h3 className="text-sm font-black uppercase tracking-wide text-ink">
                    {tx('Секторна Диверсификация (Sector Breakdown)', 'Sector Diversification (Breakdown)')}
                  </h3>
                </div>
                <span className="text-xs font-extrabold text-indigo-400 bg-indigo-500/10 px-2.5 py-1 rounded-full border border-indigo-500/20">
                  {sectorList.length} {tx('Сектора', 'Sectors')}
                </span>
              </div>

              {sectorList.length === 0 ? (
                <div className="py-8 text-center text-ink-faint text-xs font-semibold">
                  {tx('Няма въведени акции в портфейла', 'No holdings in portfolio yet')}
                </div>
              ) : (
                <div className="space-y-3">
                  {sectorList.map((item, idx) => {
                    const colors = ['bg-indigo-500', 'bg-emerald-400', 'bg-cyan-400', 'bg-purple-500', 'bg-amber-400', 'bg-rose-400', 'bg-blue-400'];
                    const color = colors[idx % colors.length];
                    return (
                      <div key={item.sector} className="space-y-1">
                        <div className="flex justify-between text-xs font-extrabold">
                          <span className="text-ink">{item.sector}</span>
                          <span className="text-ink-muted">
                            {isPrivacyMode ? '••••' : `${baseSymbol}${item.val.toLocaleString('en-US', { minimumFractionDigits: 2 })}`} ({item.pct.toFixed(1)}%)
                          </span>
                        </div>
                        <div className="w-full bg-card h-2 rounded-full overflow-hidden border border-border/40">
                          <div className={`h-full ${color} transition-all duration-500`} style={{ width: `${Math.max(2, item.pct)}%` }}></div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Position Weight Concentration Risk */}
            <div className="bg-card/70 border border-border/80 rounded-2xl p-5 shadow-md backdrop-blur-sm space-y-4">
              <div className="flex items-center justify-between border-b border-border/40 pb-3">
                <div className="flex items-center gap-2">
                  <Layers className="w-5 h-5 text-cyan-400" />
                  <h3 className="text-sm font-black uppercase tracking-wide text-ink">
                    {tx('Концентрация на Активите (Holding Weights)', 'Asset Concentration (Holding Weights)')}
                  </h3>
                </div>
                <span className="text-xs font-extrabold text-cyan-400 bg-cyan-500/10 px-2.5 py-1 rounded-full border border-cyan-500/20">
                  {holdingsByWeight.length} {tx('Позиции', 'Holdings')}
                </span>
              </div>

              {holdingsByWeight.length === 0 ? (
                <div className="py-8 text-center text-ink-faint text-xs font-semibold">
                  {tx('Няма въведени акции в портфейла', 'No holdings in portfolio yet')}
                </div>
              ) : (
                <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
                  {holdingsByWeight.map((pos) => {
                    const isOverConcentrated = pos.weightPct > 15;
                    return (
                      <div key={pos.id} className="space-y-1 p-2 bg-card/40 border border-border/40 rounded-xl">
                        <div className="flex items-center justify-between text-xs font-extrabold">
                          <div className="flex items-center gap-2">
                            <StockLogo ticker={pos.ticker} />
                            <span className="text-ink">{pos.ticker} ({pos.companyName || pos.ticker})</span>
                            {isOverConcentrated && (
                              <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                ⚠️ {tr("Висока концентрация", "High concentration")} ({pos.weightPct.toFixed(1)}%)
                              </span>
                            )}
                          </div>
                          <span className="text-indigo-400">
                            {pos.weightPct.toFixed(1)}%
                          </span>
                        </div>
                        <div className="w-full bg-card h-1.5 rounded-full overflow-hidden border border-border/40">
                          <div className={`h-full ${isOverConcentrated ? 'bg-amber-400' : 'bg-indigo-500'} transition-all duration-500`} style={{ width: `${Math.max(2, pos.weightPct)}%` }}></div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

          </div>
        </div>
      )}

      {/* SUB-TAB 3: DIVIDENDS */}
      {activeSubTab === 'dividends' && (
        <div className="space-y-4 animate-in fade-in duration-150">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-card/70 border border-border/80 border-l-4 border-l-emerald-500 rounded-2xl p-4 shadow-md backdrop-blur-sm">
              <span className="text-[10px] font-black uppercase text-ink-muted tracking-wider flex items-center gap-1">
                <Flame className="w-3.5 h-3.5 text-emerald-400" />
                {tx(`ПРОГНОЗЕН ГОДИШЕН ПАСИВЕН ДОХОД (${baseCurrency})`, `ESTIMATED ANNUAL DIVIDEND INCOME (${baseCurrency})`)}
              </span>
              <div className="text-xl sm:text-2xl font-black text-emerald-400 mt-1">
                {isPrivacyMode ? '••••••••' : `${baseSymbol}${totalAnnualDivIncome.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              </div>
            </div>

            <div className="bg-card/70 border border-border/80 border-l-4 border-l-amber-500 rounded-2xl p-4 shadow-md backdrop-blur-sm">
              <span className="text-[10px] font-black uppercase text-ink-muted tracking-wider flex items-center gap-1">
                <Coins className="w-3.5 h-3.5 text-amber-400" />
                {tx('YIELD ON COST (ДОХОДНОСТ)', 'YIELD ON COST')}
              </span>
              <div className="text-xl sm:text-2xl font-black text-amber-400 mt-1">
                {divYieldOnCost.toFixed(2)}%
              </div>
            </div>

            <div className="bg-card/70 border border-border/80 border-l-4 border-l-indigo-500 rounded-2xl p-4 shadow-md backdrop-blur-sm">
              <span className="text-[10px] font-black uppercase text-ink-muted tracking-wider flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-indigo-400" />
                {tx(`СРЕДНО НА МЕСЕЦ (${baseCurrency})`, `MONTHLY AVERAGE (${baseCurrency})`)}
              </span>
              <div className="text-xl sm:text-2xl font-black text-indigo-400 mt-1">
                {isPrivacyMode ? '••••••••' : `${baseSymbol}${(totalAnnualDivIncome / 12).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              </div>
            </div>
          </div>

          <div className="bg-card/70 border border-border/80 rounded-2xl p-5 shadow-md backdrop-blur-sm space-y-4">
            <div className="flex items-center justify-between border-b border-border/40 pb-3">
              <div className="flex items-center gap-2">
                <Flame className="w-5 h-5 text-emerald-400" />
                <h3 className="text-sm font-black uppercase tracking-wide text-ink">
                  {tx('12-Месечен Дивидентен Календар & Прогноза (Jan - Dec)', '12-Month Dividend Calendar & Forecast (Jan - Dec)')}
                </h3>
              </div>
              <span className="text-xs font-extrabold text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/20">
                {tx('12 Месеца', '12 Months')}
              </span>
            </div>

            <div className="grid grid-cols-6 sm:grid-cols-12 gap-2 pt-2 items-end min-h-[160px]">
              {monthlyProjection.map((m) => {
                const maxVal = Math.max(1, totalAnnualDivIncome * 0.15);
                const heightPct = Math.min(100, Math.max(12, (m.val / maxVal) * 100));
                return (
                  <div key={m.month} className="flex flex-col items-center gap-1.5 h-full justify-end group">
                    <span className="text-[9px] font-extrabold text-emerald-400 opacity-0 group-hover:opacity-100 transition-opacity">
                      {isPrivacyMode ? '••' : `${baseSymbol}${m.val.toFixed(0)}`}
                    </span>
                    <div className="w-full bg-card/60 rounded-t-lg overflow-hidden border border-emerald-500/20 flex items-end h-28">
                      <div 
                        className="w-full bg-gradient-to-t from-emerald-600 to-emerald-400 rounded-t-lg transition-all duration-500 group-hover:brightness-125"
                        style={{ height: `${heightPct}%` }}
                      ></div>
                    </div>
                    <span className="text-[10px] font-extrabold text-ink-muted uppercase">{m.month}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 4: HOLDINGS */}
      {(activeSubTab === 'overview' || activeSubTab === 'holdings') && (
        <div className="bg-bg border border-border rounded-2xl overflow-hidden shadow-xs">
        {/* Table Header Controls */}
        <div className="p-2.5 border-b border-border/40 flex items-center justify-between gap-2 bg-transparent overflow-x-auto max-w-full touch-pan-x scroll-smooth no-scrollbar">
          <div className="flex items-center gap-2 shrink-0">
            
            {/* 1. Header Badge: АКТИВИ */}
            <div className="px-3.5 py-2 rounded-xl text-xs font-black uppercase text-indigo-400 bg-indigo-500/10 border border-indigo-500/30 flex items-center gap-1.5 h-9 shrink-0">
              <Briefcase className="w-4 h-4 text-indigo-400" />
              <span>{tx('АКТИВИ', 'HOLDINGS')}</span>
            </div>

            {/* 2. Добавяне на Нов Актив */}
            <button 
              onClick={() => {
                setEditingId(null);
                setTxType('Покупка');
                setTicker('');
                setCompanyName('');
                setShares('');
                setBuyPrice('');
                setSellPrice('');
                setFee('0.00');
                setFormError('');
                setBuyDate(new Date().toISOString().split('T')[0]);
                setIsAddModalOpen(true);
              }}
              className="px-3.5 py-2 rounded-xl text-xs font-black bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500 flex items-center gap-1.5 shadow-md shadow-emerald-600/20 transition-all cursor-pointer h-9 shrink-0"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{tx('Добавяне на Нов Актив', 'Add Position')}</span>
            </button>

            {/* 3. {tr("История на транзакциите", "Transaction History")} */}
            <button 
              onClick={() => setIsHistoryModalOpen(true)}
              className="px-3.5 py-2 rounded-xl text-xs font-black bg-transparent hover:bg-card-hover border border-border text-indigo-400 flex items-center gap-1.5 transition-all cursor-pointer shadow-xs h-9 shrink-0"
            >
              <History className="w-4 h-4 text-indigo-400" />
              <span>{tx('История на транзакциите', 'Transactions')} ({filteredHistory.length})</span>
            </button>

            {/* 4. Получени дивиденти */}
            <button 
              onClick={() => setIsDividendsModalOpen(true)}
              className="px-3.5 py-2 rounded-xl text-xs font-black bg-transparent hover:bg-card-hover border border-border text-emerald-400 flex items-center gap-1.5 transition-all cursor-pointer shadow-xs h-9 shrink-0"
            >
              <Coins className="w-4 h-4 text-emerald-400" />
              <span>{tx('Получени дивиденти', 'Dividends Received')} ({baseSymbol}{totalDivEarned.toFixed(2)})</span>
            </button>

            {/* 5. Кеш */}
            <button 
              onClick={() => setIsCashModalOpen(true)}
              className="px-3.5 py-2 rounded-xl text-xs font-black bg-transparent hover:bg-card-hover border border-border text-amber-400 flex items-center gap-1.5 transition-all cursor-pointer shadow-xs h-9 shrink-0"
            >
              <Coins className="w-4 h-4 text-amber-400" />
              <span>{tx('Кеш:', 'Cash:')} {baseSymbol}{(parseFloat(cashInput) || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
            </button>
          </div>

          {/* 6. ОБЩО ПОЗИЦИИ */}
          <div className="px-3.5 py-2 rounded-xl text-xs font-black uppercase text-indigo-300 bg-indigo-500/10 border border-indigo-500/30 flex items-center gap-1.5 h-9 shrink-0">
            <span>{tx('ОБЩО ПОЗИЦИИ:', 'TOTAL POSITIONS:')} {enrichedHoldings.length}</span>
          </div>
        </div>

        {/* Main Table Container with Sticky Header & Smooth Scroll */}
        <div 
          className="w-full max-h-[65vh] md:max-h-[520px] overflow-auto border-b border-border/15 touch-pan-x touch-pan-y scroll-smooth"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <table className="w-full text-left border-collapse font-sans tabular-nums text-xs min-w-[1600px] table-auto">
            <thead className="sticky top-0 z-20 bg-bg rounded-2xl">
              <tr className="bg-bg text-ink/90 border-b-2 border-border text-xs uppercase font-extrabold tracking-wider">
                <th onClick={() => handleSort('ticker')} className="py-3 px-4 whitespace-nowrap select-none cursor-pointer hover:text-indigo-400 transition-colors">
                  TICKER{sortField === 'ticker' ? (sortOrder === 'asc' ? ' ▲' : ' ▼') : ''}
                </th>
                <th onClick={() => handleSort('companyName')} className="py-3 px-4 whitespace-nowrap select-none cursor-pointer hover:text-indigo-400 transition-colors">
                  COMPANY NAME{sortField === 'companyName' ? (sortOrder === 'asc' ? ' ▲' : ' ▼') : ''}
                </th>
                <th className="py-3 px-4 text-center whitespace-nowrap">365 CHART</th>
                <th onClick={() => handleSort('weightPct')} className="py-3 px-4 text-right whitespace-nowrap select-none cursor-pointer hover:text-indigo-400 transition-colors">
                  % OF PORTFOLIO{sortField === 'weightPct' ? (sortOrder === 'asc' ? ' ▲' : ' ▼') : ''}
                </th>
                <th onClick={() => handleSort('shares')} className="py-3 px-4 text-right whitespace-nowrap select-none cursor-pointer hover:text-indigo-400 transition-colors">
                  SHARES{sortField === 'shares' ? (sortOrder === 'asc' ? ' ▲' : ' ▼') : ''}
                </th>
                <th onClick={() => handleSort('currency')} className="py-3 px-4 text-center whitespace-nowrap select-none cursor-pointer hover:text-indigo-400 transition-colors">
                  CURRENCY{sortField === 'currency' ? (sortOrder === 'asc' ? ' ▲' : ' ▼') : ''}
                </th>
                <th onClick={() => handleSort('buyPrice')} className="py-3 px-4 text-right whitespace-nowrap select-none cursor-pointer hover:text-indigo-400 transition-colors">
                  AVG. PRICE{sortField === 'buyPrice' ? (sortOrder === 'asc' ? ' ▲' : ' ▼') : ''}
                </th>
                <th onClick={() => handleSort('fee')} className="py-3 px-4 text-right whitespace-nowrap select-none cursor-pointer hover:text-indigo-400 transition-colors">
                  FEE{sortField === 'fee' ? (sortOrder === 'asc' ? ' ▲' : ' ▼') : ''}
                </th>
                <th onClick={() => handleSort('costBasis')} className="py-3 px-4 text-right whitespace-nowrap select-none cursor-pointer hover:text-indigo-400 transition-colors">
                  COST BASIS{sortField === 'costBasis' ? (sortOrder === 'asc' ? ' ▲' : ' ▼') : ''}
                </th>
                <th onClick={() => handleSort('buyDate')} className="py-3 px-4 text-center whitespace-nowrap select-none cursor-pointer hover:text-indigo-400 transition-colors">
                  DATE OF PURCHASE{sortField === 'buyDate' ? (sortOrder === 'asc' ? ' ▲' : ' ▼') : ''}
                </th>
                <th onClick={() => handleSort('dailyChangePct')} className="py-3 px-4 text-center whitespace-nowrap select-none cursor-pointer hover:text-indigo-400 transition-colors">
                  DAILY CHANGE %{sortField === 'dailyChangePct' ? (sortOrder === 'asc' ? ' ▲' : ' ▼') : ''}
                </th>
                <th onClick={() => handleSort('curPrice')} className="py-3 px-4 text-right whitespace-nowrap select-none cursor-pointer hover:text-indigo-400 transition-colors">
                  CURRENT PRICE{sortField === 'curPrice' ? (sortOrder === 'asc' ? ' ▲' : ' ▼') : ''}
                </th>
                <th className="py-3 px-4 text-center whitespace-nowrap">BUY / SELL</th>
                <th onClick={() => handleSort('pnlPct')} className="py-3 px-4 text-right whitespace-nowrap select-none cursor-pointer hover:text-indigo-400 transition-colors">
                  PROFIT / LOSS %{sortField === 'pnlPct' ? (sortOrder === 'asc' ? ' ▲' : ' ▼') : ''}
                </th>
                <th onClick={() => handleSort('pnlVal')} className="py-3 px-4 text-right whitespace-nowrap select-none cursor-pointer hover:text-indigo-400 transition-colors">
                  UNREALIZED P&L{sortField === 'pnlVal' ? (sortOrder === 'asc' ? ' ▲' : ' ▼') : ''}
                </th>
                <th onClick={() => handleSort('weightPct')} className="py-3 px-4 text-right whitespace-nowrap select-none cursor-pointer hover:text-indigo-400 transition-colors">
                  VALUE{sortField === 'weightPct' ? (sortOrder === 'asc' ? ' ▲' : ' ▼') : ''}
                </th>
                <th className="py-3 px-4 text-right whitespace-nowrap">DIVIDEND</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40 text-ink text-xs">
              {enrichedHoldings.length === 0 ? (
                <tr>
                  <td colSpan={17} className="py-10 text-center text-ink-faint font-bold text-xs">
                    <div className="flex flex-col items-center justify-center gap-3 max-w-md mx-auto">
                      <p className="text-ink-muted text-xs">
                        {tx('Акаунтът е нов и няма въведени лични активи в портфейла.', 'Your portfolio has no holdings yet.')}
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            setEditingId(null);
                            setTxType('Покупка');
                            setTicker('');
                            setCompanyName('');
                            setShares('');
                            setBuyPrice('');
                            setSellPrice('');
                            setFee('0.00');
                            setFormError('');
                            setBuyDate(new Date().toISOString().split('T')[0]);
                            setIsAddModalOpen(true);
                          }}
                          className="bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 shadow-md transition-all cursor-pointer"
                        >
                          <PlusCircle className="w-4 h-4" />
                          {tx('＋ Добавяне на Нов Актив', '+ Add Position')}
                        </button>
                        <button
                          onClick={() => {
                            const demoPos: PortfolioPosition[] = [
                              { id: '1', ticker: 'AAPL', companyName: 'Apple Inc.', shares: 10, buyPrice: 150.00, fee: 0, buyDate: '2026-01-10', fairPrice: 180, annualDivPerShare: 1.00 },
                              { id: '2', ticker: 'NVDA', companyName: 'NVIDIA Corp', shares: 15, buyPrice: 90.00, fee: 0, buyDate: '2026-02-15', fairPrice: 140, annualDivPerShare: 0.16 },
                              { id: '3', ticker: 'QCOM', companyName: 'QUALCOMM Inc.', shares: 10, buyPrice: 150.00, fee: 0, buyDate: '2026-05-29', fairPrice: 180, annualDivPerShare: 3.40 }
                            ];
                            if (onSetAllPositions) onSetAllPositions(demoPos);
                          }}
                          className="bg-card hover:bg-card-hover border border-border text-ink-muted hover:text-ink font-extrabold px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                        >
                          {tx('✨ Зареди Примерни Активи', '✨ Load Sample Holdings')}
                        </button>
                      </div>
                    </div>
                  </td>
                </tr>
              ) : (
                sortedHoldings.map(pos => {
                  const isPosProfit = pos.pnlVal >= 0;
                  const isDailyUp = (pos.matching?.dailyChangePct || 0) >= 0;
                  const shareOfPortfolioPct = totalCurrentValue > 0 ? (pos.currentValInBase / totalCurrentValue) * 100 : 0;
                  const isSelected = selectedPosId === pos.id;

                  return (
                    <tr 
                      key={pos.id}
                      className={`transition-all duration-150 group cursor-pointer text-xs ${
                        isSelected 
                          ? 'bg-indigo-500/20 text-ink ring-2 ring-indigo-500/50 shadow-md font-bold' 
                          : 'hover:bg-indigo-500/10'
                      }`}
                      onClick={() => {
                        setSelectedPosId(pos.id);
                      }}
                    >
                      {/* 1. Ticker */}
                      <td className="py-3 px-4 first:rounded-l-xl">
                        <div className="flex items-center gap-1.5">
                          <span className="font-extrabold text-ink text-xs">{pos.ticker}</span>
                        </div>
                      </td>

                      {/* 2. Company Name */}
                      <td className="py-3 px-4 min-w-[240px]">
                        <div className="flex items-center justify-between gap-2 w-full">
                          <div className="flex items-center gap-2 min-w-0">
                            <StockLogo ticker={pos.ticker} />
                            <span className="text-ink font-bold text-xs whitespace-nowrap truncate">
                              {pos.companyName || pos.matching?.companyName || pos.ticker}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedPosId(pos.id);
                              handleStartEdit(pos);
                            }}
                            className="p-1 rounded-md text-indigo-400 opacity-70 group-hover:opacity-100 hover:text-indigo-300 hover:bg-indigo-500/20 transition-all cursor-pointer shrink-0"
                            title={tr("Редактирай позицията", "Edit position")}
                          >
                            <Edit3 className="w-3.5 h-3.5 text-indigo-400" />
                          </button>
                        </div>
                      </td>

                      {/* 2b. 365 CHART Column */}
                      <td className="py-3 px-3 text-center">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setTvModalTicker(pos.ticker);
                          }}
                          className="inline-flex items-center justify-center p-1 rounded-md hover:bg-stone-100 dark:hover:bg-stone-800 border border-transparent hover:border-border transition-all cursor-pointer shrink-0 min-w-[64px]"
                          title={tr(`Кликнете за детайлна TradingView графика за ${pos.ticker}`, `Click for detailed TradingView chart for ${pos.ticker}`)}
                        >
                          <StockSparkline changePct={pos.matching?.dailyChangePct || 0} ticker={pos.ticker} />
                        </button>
                      </td>

                      {/* 3. % of Portfolio */}
                      <td className="py-3 px-3 text-right font-mono font-bold text-indigo-400 text-xs">
                        {shareOfPortfolioPct.toFixed(1)}%
                      </td>

                      {/* 4. Shares */}
                      <td className="py-3 px-3 text-right font-extrabold text-ink text-xs">
                        {isPrivacyMode ? '••••' : pos.shares}
                      </td>

                      {/* 4b. Currency Column */}
                      {(() => {
                        const currText = pos.posCurrency || pos.currency || pos.quoteCurrency || 'USD';
                        return (
                          <td className="py-3 px-3 text-center font-bold text-xs">
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-mono uppercase font-black border ${
                              currText === 'EUR'
                                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                : currText === 'GBP'
                                  ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                                  : 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30'
                            }`}>
                              {currText}
                            </span>
                          </td>
                        );
                      })()}

                      {/* 5. Avg. Price */}
                      <td className="py-3 px-3 text-right font-mono text-ink-faint text-xs">
                        {isPrivacyMode ? '••••' : `${pos.posSymbol}${pos.buyPrice.toFixed(2)}`}
                      </td>

                      {/* 6. Fee */}
                      <td className="py-3 px-3 text-right font-mono text-ink-faint text-xs">
                        {isPrivacyMode ? '••••' : `${pos.posSymbol}${(pos.fee || 0).toFixed(2)}`}
                      </td>

                      {/* 7. Cost Basis */}
                      <td className="py-3 px-3 text-right font-mono font-bold text-ink text-xs">
                        {isPrivacyMode ? '••••••••' : `${pos.posSymbol}${pos.costBasis.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                      </td>

                      {/* 8. Date of Purchase */}
                      <td className="py-3 px-3 text-center text-ink-faint font-mono text-xs">
                        {pos.buyDate ? formatDateDDMMYYYY(pos.buyDate) : '-'}
                      </td>

                      {/* 9. Daily Change % */}
                      <td className="py-3 px-3 text-center">
                        <span className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded text-xs font-extrabold ${
                          isDailyUp ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-400'
                        }`}>
                          {isDailyUp ? '▲' : '▼'} {Math.abs(pos.matching?.dailyChangePct || 0).toFixed(2)}%
                        </span>
                      </td>

                      {/* 10. Current Price */}
                      <td className="py-3 px-3 text-right font-mono font-black text-ink text-xs whitespace-nowrap">
                        {isPrivacyMode ? '•••••' : `${pos.posSymbol}${pos.curPrice.toFixed(2)}`}
                      </td>

                      {/* 11. BUY/SELL Buttons & Trash2 Delete */}
                      <td className="py-3 px-3 text-center" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleStartTransaction(pos, 'Покупка');
                            }}
                            className="w-14 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs rounded-xl uppercase transition-all cursor-pointer shadow-xs flex items-center justify-center shrink-0"
                          >
                            BUY
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleStartTransaction(pos, 'Продажба');
                            }}
                            className="w-14 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs rounded-xl uppercase transition-all cursor-pointer shadow-xs flex items-center justify-center shrink-0"
                          >
                            SELL
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if (window.confirm(tr(`Сигурни ли сте, че искате да изтриете позицията за ${pos.ticker}?`, `Are you sure you want to delete the position for ${pos.ticker}?`))) {
                                onDeletePosition(pos.id);
                              }
                            }}
                            className="p-1 rounded-lg text-ink-faint hover:text-rose-400 hover:bg-rose-500/10 transition-all cursor-pointer"
                            title={tr("Изтрий позиция", "Delete position")}
                          >
                            <Trash2 className="w-3.5 h-3.5 text-rose-400/80 hover:text-rose-400" />
                          </button>
                        </div>
                      </td>

                      {/* 12. Profit / Loss % */}
                      <td className="py-3 px-3 text-right">
                        <span className={`font-mono font-black text-xs ${
                          isPosProfit ? 'text-emerald-400' : 'text-rose-400'
                        }`}>
                          {isPrivacyMode ? '••••' : `${isPosProfit ? '▲' : '▼'} ${pos.pnlPct.toFixed(2)}%`}
                        </span>
                      </td>

                      {/* 13. Unrealized P/L */}
                      <td className="py-3 px-3 text-right font-mono font-extrabold text-xs">
                        <span className={isPosProfit ? 'text-emerald-400' : 'text-rose-400'}>
                          {isPrivacyMode ? '••••••••' : `${isPosProfit ? '+' : '-'}${pos.posSymbol}${Math.abs(pos.pnlVal).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                        </span>
                      </td>

                      {/* 14. Value */}
                      <td className="py-3 px-3 text-right font-mono font-black text-ink text-xs">
                        {isPrivacyMode ? '••••••••' : `${pos.posSymbol}${pos.currentVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                      </td>

                      {/* 15. Dividend */}
                      <td className="py-3 px-3 text-right last:rounded-r-xl">
                        <span className="font-mono text-emerald-400 font-extrabold block text-xs">
                          {isPrivacyMode ? '••••' : `${pos.posSymbol}${((pos.annualDivPerShare || 0) * pos.shares).toFixed(2)}`}
                        </span>
                        <span className="text-xs text-ink-faint block">
                          FY: {pos.matching?.dividend || '0.00%'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Table Status Footer with Export & Import Controls */}
        <div className="p-3 bg-transparent border-t border-border flex flex-col sm:flex-row sm:items-center justify-between font-sans tabular-nums text-xs text-ink/90 gap-3">
          <div className="flex items-center gap-2">
            <span>
              {isEn ? (<>Showing all <span className="font-extrabold text-indigo-400">{enrichedHoldings.length}</span> positions in portfolio</>) : (<>Показване на всички <span className="font-extrabold text-indigo-400">{enrichedHoldings.length}</span> позиции в портфейла</>)}
            </span>
            <span className="text-xs text-ink-faint italic hidden md:inline">
              {tr("(Използвайте скрола за нагоре и надолу за преглед на целия списък)", "(Scroll up and down to view the full list)")}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Експорт */}
            <button 
              onClick={handleExportBackup}
              title={tr("Свали резервно копие на вашето портфолио", "Download a backup of your portfolio")}
              className="px-3 py-1.5 rounded-xl text-xs font-black bg-transparent hover:bg-card-hover border border-border text-ink-muted hover:text-ink flex items-center gap-1.5 transition-all cursor-pointer shadow-xs shrink-0"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              <span>{tr("Експорт", "Export")}</span>
            </button>

            {/* Импорт */}
            <label title={tr("Възстанови резервно копие на портфолиото", "Restore a portfolio backup")} className="px-3 py-1.5 rounded-xl text-xs font-black bg-transparent hover:bg-card-hover border border-border text-ink-muted hover:text-ink flex items-center gap-1.5 transition-all cursor-pointer shadow-xs shrink-0">
              <Upload className="w-4 h-4 text-indigo-400" />
              <span>{tr("Импорт", "Import")}</span>
              <input type="file" accept=".json" onChange={handleImportBackup} className="hidden" />
            </label>
          </div>
        </div>
      </div>
    )}

      {/* SUB-TAB 5: TRANSACTIONS */}
      {activeSubTab === 'transactions' && (
        <div className="bg-card/70 border border-border/80 rounded-2xl p-5 shadow-md backdrop-blur-sm space-y-4 animate-in fade-in duration-150">
          <div className="flex items-center justify-between border-b border-border/40 pb-3">
            <div className="flex items-center gap-2">
              <Newspaper className="w-5 h-5 text-purple-400" />
              <h3 className="text-sm font-black uppercase tracking-wide text-ink">
                {tr("История на Транзакциите (Trade History Log)", "Trade History Log")}
              </h3>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs font-extrabold text-purple-400 bg-purple-500/10 px-2.5 py-1 rounded-full border border-purple-500/20">
                {filteredHistory.length} {tr("Записа", "Records")}
              </span>
              <button 
                onClick={() => setActiveSubTab('overview')}
                className="p-1.5 rounded-full text-ink-faint hover:text-ink hover:bg-card transition-all cursor-pointer"
                title={tr("Затвори История на транзакциите", "Close Trade History")}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse font-sans tabular-nums text-xs min-w-[700px]">
              <thead>
                <tr className="bg-card/80 border-b border-border/40 text-[10px] uppercase font-bold text-ink-muted">
                  <th className="py-2.5 px-3">{tr("ДАТА", "DATE")}</th>
                  <th className="py-2.5 px-3">{tr("ТИКЕР", "TICKER")}</th>
                  <th className="py-2.5 px-3">{tr("ТИП", "TYPE")}</th>
                  <th className="py-2.5 px-3 text-right">{tr("АКЦИИ", "SHARES")}</th>
                  <th className="py-2.5 px-3 text-right">{tr("ЦЕНА", "PRICE")}</th>
                  <th className="py-2.5 px-3 text-right">{tr("ОБЩА СУМА", "TOTAL")}</th>
                  <th className="py-2.5 px-3 text-right">{tr("РЕАЛИЗИРАНА P/L", "REALIZED P/L")}</th>
                  <th className="py-2.5 px-3 text-center">{tr("ДЕЙСТВИЯ", "ACTIONS")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/20">
                {filteredHistory.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-ink-faint italic">
                      {tr("Няма регистрирани транзакции", "No recorded transactions")}
                    </td>
                  </tr>
                ) : (
                  filteredHistory.map((tx) => (
                    <tr key={tx.id} className="hover:bg-indigo-500/10 transition-all cursor-pointer text-xs group">
                      <td className="py-2.5 px-3 font-mono text-ink-muted text-xs">{formatDateDDMMYYYY(tx.date)}</td>
                      <td className="py-2.5 px-3 font-black text-ink">{tx.ticker}</td>
                      <td className="py-2.5 px-3 font-extrabold">
                        <span className={`px-2 py-0.5 rounded text-[10px] ${
                          tx.type === 'Покупка' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-purple-500/20 text-purple-300'
                        }`}>
                          {tx.type === 'Покупка' ? tr('Покупка', 'Buy') : tr('Продажба', 'Sell')}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-ink">{tx.shares}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-ink">{(tx.currency === 'EUR' ? '€' : tx.currency === 'GBP' ? '£' : '$')}{(tx.type === 'Продажба' && tx.sellPrice !== undefined ? tx.sellPrice : tx.buyPrice).toFixed(2)}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-black text-ink">{(tx.currency === 'EUR' ? '€' : tx.currency === 'GBP' ? '£' : '$')}{(tx.shares * (tx.type === 'Продажба' && tx.sellPrice !== undefined ? tx.sellPrice : tx.buyPrice)).toFixed(2)}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-black">
                        <span className={tx.pnlVal !== undefined ? (tx.pnlVal >= 0 ? 'text-emerald-400' : 'text-rose-400') : 'text-ink-faint'}>
                          {tx.pnlVal !== undefined ? `${tx.pnlVal >= 0 ? '+' : '-'}${tx.currency === 'EUR' ? '€' : tx.currency === 'GBP' ? '£' : '$'}${Math.abs(tx.pnlVal).toFixed(2)}` : '—'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenEditTxModal(tx);
                            }}
                            className="p-1 rounded-md text-indigo-400 hover:text-indigo-300 hover:bg-indigo-500/20 transition-all cursor-pointer"
                            title={tr("Редактирай транзакция", "Edit transaction")}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteTransaction(tx.id);
                            }}
                            className="p-1 rounded-md text-ink-faint hover:text-rose-400 hover:bg-rose-500/20 transition-all cursor-pointer"
                            title={tr("Изтрий транзакция", "Delete transaction")}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}





      {/* ======================================================================== */}
      {/* ADD / EDIT ASSET MODAL DIALOG                                            */}
      {/* ======================================================================== */}
      {isAddModalOpen && (() => {
        const modalExistingPos = positions.find(p => p.ticker.toUpperCase() === ticker.trim().toUpperCase());
        const sharesVal = parseFloat(shares) || 0;
        const sellPriceVal = parseFloat(sellPrice) || 0;
        const buyPriceVal = parseFloat(buyPrice) || (modalExistingPos ? modalExistingPos.buyPrice : 0);
        const feeVal = parseFloat(fee) || 0;
        const previewGrossRevenue = sharesVal * sellPriceVal;
        const previewCost = sharesVal * buyPriceVal;
        const previewNetRevenue = previewGrossRevenue - feeVal;
        const previewRealizedPnL = previewNetRevenue - previewCost;
        const previewReturnPct = previewCost > 0 ? (previewRealizedPnL / previewCost) * 100 : 0;
        const currSym = positionCurrency === 'EUR' ? '€' : (positionCurrency === 'GBP' ? '£' : '$');

        return (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-bg border border-border rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 max-h-[92vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-border/40 pb-3">
                <h3 className="text-sm font-extrabold uppercase text-ink flex items-center gap-2">
                  {editingId ? (
                    <>
                      <Edit3 className="w-5 h-5 text-indigo-400" />
                      <span>{tr("Редактиране на Актив", "Edit Position")}</span>
                    </>
                  ) : txType === 'Продажба' ? (
                    <>
                      <TrendingDown className="w-5 h-5 text-rose-400" />
                      <span className="text-rose-400">{tr("Продажба на Актив (SELL)", "Sell Position (SELL)")}</span>
                    </>
                  ) : (
                    <>
                      <PlusCircle className="w-5 h-5 text-emerald-400" />
                      <span>{tr("Добавяне на Нов Актив (BUY)", "Add New Position (BUY)")}</span>
                    </>
                  )}
                </h3>
                <button 
                  onClick={handleCloseAddModal}
                  className="p-1 rounded-full text-ink-faint hover:text-ink hover:bg-card transition-all cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {formError && (
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-bold text-center">
                  {formError}
                </div>
              )}

              <form onSubmit={handleSubmitPosition} className="space-y-3 text-xs">
                {/* Transaction Type Switcher */}
                {!editingId && (
                  <div>
                    <label className="block text-[10px] text-ink-faint font-extrabold uppercase mb-1.5">{tr("ТИП ТРАНЗАЦИЯ", "TRANSACTION TYPE")}</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleSwitchTxType('Покупка')}
                        className={`py-2 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                          txType === 'Покупка'
                            ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30 border border-emerald-400'
                            : 'bg-card text-ink-muted border border-border hover:text-ink hover:bg-card/80'
                        }`}
                      >
                        <TrendingUp className="w-3.5 h-3.5" />
                        {tr("🟢 BUY (Покупка)", "🟢 BUY")}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSwitchTxType('Продажба')}
                        className={`py-2 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                          txType === 'Продажба'
                            ? 'bg-rose-600 text-white shadow-md shadow-rose-600/30 border border-rose-400'
                            : 'bg-card text-ink-muted border border-border hover:text-ink hover:bg-card/80'
                        }`}
                      >
                        <TrendingDown className="w-3.5 h-3.5" />
                        {tr("🔴 SELL (Продажба)", "🔴 SELL")}
                      </button>
                    </div>
                  </div>
                )}

                {/* Existing Position Helper for BUY (Merge Notification) */}
                {txType === 'Покупка' && !editingId && modalExistingPos && (
                  <div className="p-3 rounded-xl border bg-emerald-500/10 border-emerald-500/30 text-emerald-300 flex flex-col gap-1.5 text-xs animate-in fade-in duration-200">
                    <div className="flex items-center gap-2 font-bold">
                      <Briefcase className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>
                        {isEn ? (<>You already hold: <strong className="text-ink font-mono">{modalExistingPos.shares}</strong> sh. of {modalExistingPos.ticker} (Current avg. price: <strong className="text-ink font-mono">{currSym}{modalExistingPos.buyPrice.toFixed(2)}</strong>)</>) : (<>Вече притежавате: <strong className="text-ink font-mono">{modalExistingPos.shares}</strong> бр. {modalExistingPos.ticker} (Текуща ср. цена: <strong className="text-ink font-mono">{currSym}{modalExistingPos.buyPrice.toFixed(2)}</strong>)</>)}
                      </span>
                    </div>
                    <p className="text-[11px] text-ink-muted leading-tight">
                      {tr("ℹ️ Новите акции ще бъдат обединени в съществуващия ред и автоматично ще преизчислят средно-претеглената цена (без дублиращи се редове).", "ℹ️ New shares will be merged into the existing row and automatically recalculate your weighted average price (no duplicate rows).")}
                    </p>
                    {sharesVal > 0 && parseFloat(buyPrice) > 0 && (
                      <div className="text-[11px] font-black text-emerald-400 font-mono mt-0.5 bg-emerald-950/40 px-2.5 py-1.5 rounded-lg border border-emerald-500/20 flex items-center justify-between">
                        <span>{tr("➔ Нова ср. цена след покупката:", "➔ New avg. price after buy:")}</span>
                        <strong className="text-emerald-300 text-xs font-mono">
                          {(modalExistingPos.shares + sharesVal).toFixed(4)} {tr("бр.", "sh.")} @ {currSym}{(((modalExistingPos.shares * modalExistingPos.buyPrice) + (sharesVal * parseFloat(buyPrice))) / (modalExistingPos.shares + sharesVal)).toFixed(2)}
                        </strong>
                      </div>
                    )}
                  </div>
                )}

                {/* Existing Position Helper for SELL */}
                {txType === 'Продажба' && !editingId && (
                  <div className={`p-2.5 rounded-xl border flex items-center justify-between text-xs ${
                    modalExistingPos 
                      ? 'bg-indigo-500/10 border-indigo-500/30 text-indigo-300' 
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                  }`}>
                    {modalExistingPos ? (
                      <>
                        <div className="flex items-center gap-1.5">
                          <Briefcase className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                          <span>
                            {isEn ? (<>You hold: <strong className="text-ink font-mono">{modalExistingPos.shares}</strong> sh. (Avg. buy: <strong className="text-ink font-mono">{currSym}{modalExistingPos.buyPrice.toFixed(2)}</strong>)</>) : (<>Притежавате: <strong className="text-ink font-mono">{modalExistingPos.shares}</strong> бр. (Ср. покупна: <strong className="text-ink font-mono">{currSym}{modalExistingPos.buyPrice.toFixed(2)}</strong>)</>)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShares(modalExistingPos.shares.toString())}
                          className="px-2 py-0.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[10px] font-black uppercase transition-all cursor-pointer shrink-0 ml-2"
                        >
                          {tr("Продай всички", "Sell all")} ({modalExistingPos.shares})
                        </button>
                      </>
                    ) : (
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <Info className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>{tr("Няма намерена активна позиция с този тикер в портфолиото. Продажбата ще бъде записана в историята на транзакциите.", "No active position found with this ticker in your portfolio. The sale will be recorded in transaction history.")}</span>
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-ink-faint font-extrabold uppercase mb-1">
                      {tr("ТИКЕР", "TICKER")} <span className="text-rose-400 font-black">* ({tr("Задължително", "Required")})</span>
                    </label>
                    <input
                      type="text"
                      placeholder={tr("напр. AAPL или SAP.DE", "e.g. AAPL or SAP.DE")}
                      value={ticker}
                      onChange={e => handleTickerChange(e.target.value)}
                      className="w-full bg-bg text-ink font-bold border border-border px-3 py-2 rounded-xl focus:outline-none uppercase"
                      required
                    />
                    <span className="text-[9px] text-indigo-400 mt-1 block leading-tight">
                      {tr("САЩ (AAPL), Германия (.DE), Амстердам (.AS) и др.", "US (AAPL), Germany (.DE), Amsterdam (.AS), etc.")}
                    </span>
                  </div>
                  <div>
                    <label className="block text-[10px] text-ink-faint font-extrabold uppercase mb-1">
                      {tr("ИМЕ НА АКТИВА", "ASSET NAME")} <span className="text-ink-muted text-[9px]">({tr("По желание", "Optional")})</span>
                    </label>
                    <input
                      type="text"
                      placeholder={tr("напр. Apple Inc.", "e.g. Apple Inc.")}
                      value={companyName}
                      onChange={e => setCompanyName(e.target.value)}
                      className="w-full bg-bg text-ink font-bold border border-border px-3 py-2 rounded-xl focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] text-ink-faint font-extrabold uppercase mb-1">
                    {tr("ПЛАТЕНА ТАКСА", "FEE PAID")} ({currSym} fee) <span className="text-ink-muted text-[9px]">({tr("По желание", "Optional")})</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={fee}
                    onChange={e => setFee(e.target.value)}
                    className="w-full bg-bg text-ink font-bold border border-border px-3 py-2 rounded-xl focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-ink-faint font-extrabold uppercase mb-1">
                      {txType === 'Продажба' && !editingId ? tr('БРОЙ ЗА ПРОДАЖБА', 'SHARES TO SELL') : tr('БРОЙ АКЦИИ', 'NUMBER OF SHARES')} <span className="text-rose-400 font-black">*</span>
                    </label>
                    <input
                      type="number"
                      step="any"
                      placeholder={tr("напр. 15", "e.g. 15")}
                      value={shares}
                      onChange={e => setShares(e.target.value)}
                      className="w-full bg-bg text-ink font-bold border border-border px-3 py-2 rounded-xl focus:outline-none"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-indigo-400 font-black uppercase mb-1 flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-indigo-400" />
                      📅 {tr("ДАТА НА СДЕЛКАТА", "TRADE DATE")}
                    </label>
                    <input
                      type="date"
                      value={buyDate}
                      onChange={e => setBuyDate(e.target.value)}
                      onClick={(e) => { try { (e.target as any).showPicker(); } catch (err) {} }}
                      className="w-full bg-bg text-ink font-bold border border-indigo-500/50 px-3 py-2 rounded-xl focus:outline-none cursor-pointer hover:border-indigo-400"
                      required
                    />
                  </div>
                </div>

                {(!txType || txType === 'Покупка' || editingId) && (
                  <div>
                    <label className="block text-[10px] text-ink-faint font-extrabold uppercase mb-1">
                      {tr("ГОДИШЕН ДИВИДЕНТ ЗА 1 АКЦИЯ", "ANNUAL DIVIDEND PER SHARE")} ({currSym}) <span className="text-ink-muted text-[9px]">({tr("По желание", "Optional")})</span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      placeholder={tr("напр. 1.25", "e.g. 1.25")}
                      value={annualDiv}
                      onChange={e => setAnnualDiv(e.target.value)}
                      className="w-full bg-bg text-ink font-bold border border-border px-3 py-2 rounded-xl focus:outline-none text-emerald-400"
                    />
                  </div>
                )}

                {/* Currency Selector & Live Exchange Rate Auto-converter */}
                <div className="p-3 bg-bg/50 rounded-2xl border border-border/50 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] text-ink-faint font-extrabold uppercase">{tr("ВАЛУТА НА АКТИВА", "ASSET CURRENCY")}</label>
                    <span className="text-[10px] text-indigo-400 font-bold">
                      {tr("Курс:", "Rate:")} 1 EUR = ${eurUsdRate.toFixed(4)} USD
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPositionCurrency('USD')}
                      className={`py-1.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        positionCurrency === 'USD'
                          ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30 border border-indigo-400'
                          : 'bg-bg text-ink-muted border border-border hover:text-ink'
                      }`}
                    >
                      🇺🇸 USD ($)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPositionCurrency('EUR')}
                      className={`py-1.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        positionCurrency === 'EUR'
                          ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30 border border-indigo-400'
                          : 'bg-bg text-ink-muted border border-border hover:text-ink'
                      }`}
                    >
                      🇪🇺 EUR (€)
                    </button>
                  </div>

                  {/* Price inputs: Dedicated Selling Price + Cost basis for SELL */}
                  {txType === 'Продажба' && !editingId ? (
                    <div className="space-y-2.5 pt-1">
                      {/* 1. Selling Price (Required) */}
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-rose-400 font-black uppercase mb-1">
                            {tr("ЦЕНА НА ПРОДАЖБА", "SELL PRICE")} ({currSym}) <span className="text-rose-400">* ({tr("Задължително", "Required")})</span>
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            placeholder="0.00"
                            value={sellPrice}
                            onChange={e => setSellPrice(e.target.value)}
                            className="w-full bg-bg text-ink font-mono font-bold border border-rose-500/60 focus:border-rose-400 px-3 py-2 rounded-xl focus:outline-none"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-ink-faint font-extrabold uppercase mb-1">
                            {tr("ПРЕИЗЧИСЛЕНА В", "CONVERTED TO")} {positionCurrency === 'USD' ? 'EUR (€)' : 'USD ($)'}
                          </label>
                          <div className="w-full bg-card/60 text-rose-400 font-mono font-extrabold border border-border/50 px-3 py-2 rounded-xl text-xs flex items-center h-[38px]">
                            {sellPrice && !isNaN(parseFloat(sellPrice)) ? (
                              positionCurrency === 'USD'
                                ? `€${(parseFloat(sellPrice) / eurUsdRate).toFixed(2)} EUR`
                                : `$${(parseFloat(sellPrice) * eurUsdRate).toFixed(2)} USD`
                            ) : (
                              positionCurrency === 'USD' ? '€0.00 EUR' : '$0.00 USD'
                            )}
                          </div>
                        </div>
                      </div>

                      {/* 2. Buy Price / Cost Basis */}
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-ink-faint font-extrabold uppercase mb-1">
                            {tr("ПОКУПНА ЦЕНА / БАЗА", "COST BASIS / BUY PRICE")} ({currSym})
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            placeholder="0.00"
                            value={buyPrice}
                            onChange={e => setBuyPrice(e.target.value)}
                            className="w-full bg-bg text-ink font-mono font-bold border border-border px-3 py-2 rounded-xl focus:outline-none"
                          />
                          <span className="text-[9px] text-ink-faint mt-0.5 block">
                            {modalExistingPos ? tr('Автоматично заредена от портфолиото', 'Auto-filled from portfolio') : tr('Покупна цена за точен P&L', 'Buy price for accurate P&L')}
                          </span>
                        </div>
                        <div>
                          <label className="block text-[10px] text-ink-faint font-extrabold uppercase mb-1">
                            {tr("ПРЕИЗЧИСЛЕНА В", "CONVERTED TO")} {positionCurrency === 'USD' ? 'EUR (€)' : 'USD ($)'}
                          </label>
                          <div className="w-full bg-card/60 text-indigo-400 font-mono font-extrabold border border-border/50 px-3 py-2 rounded-xl text-xs flex items-center h-[38px]">
                            {buyPrice && !isNaN(parseFloat(buyPrice)) ? (
                              positionCurrency === 'USD'
                                ? `€${(parseFloat(buyPrice) / eurUsdRate).toFixed(2)} EUR`
                                : `$${(parseFloat(buyPrice) * eurUsdRate).toFixed(2)} USD`
                            ) : (
                              positionCurrency === 'USD' ? '€0.00 EUR' : '$0.00 USD'
                            )}
                          </div>
                        </div>
                      </div>

                      {/* 3. Live P&L Preview Card */}
                      {sharesVal > 0 && sellPriceVal > 0 && (
                        <div className={`p-3 rounded-2xl border transition-all ${
                          previewRealizedPnL >= 0 
                            ? 'bg-emerald-500/10 border-emerald-500/30' 
                            : 'bg-rose-500/10 border-rose-500/30'
                        }`}>
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-black uppercase flex items-center gap-1 text-ink">
                              {previewRealizedPnL >= 0 ? (
                                <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                              ) : (
                                <ArrowDownRight className="w-4 h-4 text-rose-400" />
                              )}
                              {tr("Реализирана P/L:", "Realized P/L:")}
                            </span>
                            <span className={`text-xs font-black font-mono ${
                              previewRealizedPnL >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}>
                              {previewRealizedPnL >= 0 ? '+' : ''}{currSym}{previewRealizedPnL.toFixed(2)} ({previewRealizedPnL >= 0 ? '+' : ''}{previewReturnPct.toFixed(2)}%)
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-[10px] text-ink-muted pt-2 mt-2 border-t border-border/30">
                            <div>
                              <span className="block text-[9px] uppercase font-bold text-ink-faint">{tr("Приход (Бруто)", "Proceeds (Gross)")}</span>
                              <span className="font-mono font-bold text-ink">{currSym}{previewGrossRevenue.toFixed(2)}</span>
                            </div>
                            <div>
                              <span className="block text-[9px] uppercase font-bold text-ink-faint">{tr("Разход (База)", "Cost Basis")}</span>
                              <span className="font-mono font-bold text-ink">{currSym}{previewCost.toFixed(2)}</span>
                            </div>
                            <div>
                              <span className="block text-[9px] uppercase font-bold text-ink-faint">{tr("Такса", "Fee")}</span>
                              <span className="font-mono font-bold text-ink">{currSym}{feeVal.toFixed(2)}</span>
                            </div>
                          </div>
                          <div className="mt-2 pt-2 border-t border-border/30 flex items-center justify-between text-[11px]">
                            <span className="font-extrabold text-ink-muted flex items-center gap-1">
                              <Coins className="w-3.5 h-3.5 text-amber-400" />
                              {tr("Постъпление в свободен кеш:", "Net proceeds to cash:")}
                            </span>
                            <span className="font-mono font-black text-emerald-400">+{currSym}{previewNetRevenue.toFixed(2)}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <label className="block text-[10px] text-ink-faint font-extrabold uppercase mb-1">
                          {tr("ЦЕНА ЗАКУПУВАНЕ", "BUY PRICE")} ({currSym}) <span className="text-rose-400 font-black">* ({tr("Задължително", "Required")})</span>
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          placeholder="0.00"
                          value={buyPrice}
                          onChange={e => setBuyPrice(e.target.value)}
                          className="w-full bg-bg text-ink font-mono font-bold border border-border px-3 py-2 rounded-xl focus:outline-none"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-ink-faint font-extrabold uppercase mb-1">
                          {tr("ПРЕИЗЧИСЛЕНА В", "CONVERTED TO")} {positionCurrency === 'USD' ? 'EUR (€)' : 'USD ($)'}
                        </label>
                        <div className="w-full bg-card/60 text-emerald-400 font-mono font-extrabold border border-border/50 px-3 py-2 rounded-xl text-xs flex items-center h-[38px]">
                          {buyPrice && !isNaN(parseFloat(buyPrice)) ? (
                            positionCurrency === 'USD'
                              ? `€${(parseFloat(buyPrice) / eurUsdRate).toFixed(2)} EUR`
                              : `$${(parseFloat(buyPrice) * eurUsdRate).toFixed(2)} USD`
                          ) : (
                            positionCurrency === 'USD' ? '€0.00 EUR' : '$0.00 USD'
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  className={`w-full py-2.5 px-4 rounded-xl text-white font-extrabold text-xs uppercase flex items-center justify-center gap-1.5 shadow-md transition-all cursor-pointer mt-4 ${
                    editingId
                      ? 'bg-indigo-600 hover:bg-indigo-500 shadow-indigo-600/20'
                      : txType === 'Продажба'
                        ? 'bg-rose-600 hover:bg-rose-500 shadow-rose-600/20'
                        : 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-600/20'
                  }`}
                >
                  {editingId ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>{tr("Запази промяната", "Save Changes")}</span>
                    </>
                  ) : txType === 'Продажба' ? (
                    <>
                      <TrendingDown className="w-4 h-4" />
                      <span>{tr("Потвърди Продажбата (Sell)", "Confirm Sale (Sell)")}</span>
                    </>
                  ) : (
                    <>
                      <PlusCircle className="w-4 h-4" />
                      <span>{tr("Купи актив (Buy)", "Buy Asset (Buy)")}</span>
                    </>
                  )}
                </button>
              </form>
            </div>
          </div>
        );
      })()}

      {/* ======================================================================== */}
      {/* CASH MANAGEMENT MODAL DIALOG                                              */}
      {/* ======================================================================== */}
      {isCashModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-bg border border-border rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-border/40 pb-3">
              <h3 className="text-sm font-extrabold uppercase text-ink flex items-center gap-2">
                <Coins className="w-5 h-5 text-emerald-400" />
                {tr("Управление на Кеша", "Cash Management")}
              </h3>
              <button 
                onClick={() => setIsCashModalOpen(false)}
                className="p-1 rounded-full text-ink-faint hover:text-ink hover:bg-card transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block text-[10px] text-ink-faint font-extrabold uppercase mb-1">{tr("НАЛИЧЕН КЕШ", "AVAILABLE CASH")} ({baseSymbol})</label>
                <input
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  value={cashInput}
                  onChange={e => {
                    setCashInput(e.target.value);
                    if (onUpdateCash) onUpdateCash(parseFloat(e.target.value) || 0);
                  }}
                  className="w-full bg-bg text-ink font-bold border border-border px-3.5 py-2.5 rounded-xl focus:outline-none font-mono text-base"
                />
              </div>

              <div className="bg-card/40 p-3 rounded-2xl border border-border/40 text-xs text-ink-faint space-y-1.5">
                <div className="flex justify-between">
                  <span>{tr("Обща стойност на портфейла:", "Total portfolio value:")}</span>
                  <span className="font-extrabold text-ink">{baseSymbol}{totalPortfolioValue.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                </div>
                <div className="flex justify-between">
                  <span>{tr("Свободен кеш:", "Free cash:")}</span>
                  <span className="font-extrabold text-emerald-400">{baseSymbol}{(parseFloat(cashInput) || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleSaveCash}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs uppercase flex items-center justify-center gap-1.5 shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
              >
                {tr("Запази кеш", "Save Cash")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================================== */}
      {/* TRANSACTION HISTORY MODAL DIALOG                                         */}
      {/* ======================================================================== */}
      {isHistoryModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={(e) => e.stopPropagation()}>
          <div className="bg-bg border border-border rounded-3xl max-w-4xl w-full p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 relative">
            
            {/* Top Close Button (Absolute Top Right) */}
            <button 
              onClick={() => setIsHistoryModalOpen(false)}
              className="absolute top-5 right-5 p-1.5 rounded-full text-ink-faint hover:text-ink hover:bg-card/80 transition-all cursor-pointer z-10"
              title={tr("Затвори История на транзакциите", "Close Trade History")}
            >
              <X className="w-5 h-5" />
            </button>

            {/* Header Content */}
            <div className="border-b border-border/40 pb-3 space-y-3 pr-10">
              <div className="flex flex-wrap items-center gap-3">
                <h3 className="text-sm font-extrabold uppercase text-ink flex items-center gap-2">
                  <History className="w-5 h-5 text-indigo-400" />
                  {tr("История на транзакциите", "Transaction History")}
                </h3>
                <span className={`text-xs font-black px-2.5 py-1 rounded-full border ${
                  realizedPnLSum >= 0
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                    : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                }`}>
                  {tr("Общо реализирана П/З:", "Total Realized P/L:")} {realizedPnLSum >= 0 ? '+' : '-'}{baseSymbol}{Math.abs(realizedPnLSum).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>

              {/* Controls: Date Filters & Clear All */}
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold text-ink-faint">{tr("ОТ:", "FROM:")}</span>
                  <input
                    type="date"
                    value={historyFromDate}
                    onChange={e => setHistoryFromDate(e.target.value)}
                    onClick={(e) => { try { (e.target as any).showPicker(); } catch (err) {} }}
                    className="bg-bg text-ink text-[11px] font-bold border border-border px-2.5 py-1 rounded-xl focus:outline-none cursor-pointer"
                  />
                  <span className="text-[10px] font-bold text-ink-faint">{tr("ДО:", "TO:")}</span>
                  <input
                    type="date"
                    value={historyToDate}
                    onChange={e => setHistoryToDate(e.target.value)}
                    onClick={(e) => { try { (e.target as any).showPicker(); } catch (err) {} }}
                    className="bg-bg text-ink text-[11px] font-bold border border-border px-2.5 py-1 rounded-xl focus:outline-none cursor-pointer"
                  />
                </div>

                {filteredHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAllHistory}
                    className="px-2.5 py-1 rounded-xl text-[10px] font-black uppercase bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 transition-all cursor-pointer"
                    title={tr("Изчисти всички транзакции и нулирай Realized P/L", "Clear all transactions and reset Realized P/L")}
                  >
                    {tr("Изчисти историята", "Clear History")}
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto max-h-[450px] overflow-y-auto pr-1 custom-mini-scroll">
              <table className="w-full text-left border-collapse font-sans tabular-nums text-xs">
                <thead>
                  <tr className="border-b border-border/40 text-[9px] font-extrabold uppercase text-ink-faint sticky top-0 bg-bg z-10">
                    <th className="py-2.5 px-3">{tr("ДАТА", "DATE")}</th>
                    <th className="py-2.5 px-3">{tr("ТИКЕР", "TICKER")}</th>
                    <th className="py-2.5 px-3 text-center">{tr("ТИП", "TYPE")}</th>
                    <th className="py-2.5 px-3 text-right">{tr("АКЦИИ", "SHARES")}</th>
                    <th className="py-2.5 px-3 text-right">{tr("ПОК. ЦЕНА", "BUY PRICE")}</th>
                    <th className="py-2.5 px-3 text-right">{tr("ПРОД. ЦЕНА", "SELL PRICE")}</th>
                    <th className="py-2.5 px-3 text-right">{tr("РЕАЛИЗИРАНА П/З", "REALIZED P/L")}</th>
                    <th className="py-2.5 px-3 text-right">{tr("ВЪЗВРЪЩАЕМОСТ", "RETURN")}</th>
                    <th className="py-2.5 px-2 text-center">{tr("ИЗТРИЙ", "DELETE")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40 text-ink">
                  {filteredHistory.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-ink-faint font-bold text-xs">
                        {tr("Няма записани транзакции в историята. При всяка покупка или продажба през бутоните BUY / SELL сделките се отчитат тук.", "No transactions recorded yet. Every buy or sell made via the BUY / SELL buttons will appear here.")}
                      </td>
                    </tr>
                  ) : (
                    filteredHistory.map(tx => {
                      const txSymbol = tx.currency === 'EUR' ? '€' : (tx.currency === 'GBP' ? '£' : '$');
                      const isSold = tx.type === 'Продажба' || (tx.pnlVal !== undefined && tx.pnlVal !== 0);
                      const isProfit = (tx.pnlVal || 0) >= 0;

                      return (
                        <tr key={tx.id} className="hover:bg-indigo-500/10 transition-colors text-xs">
                          <td className="py-2.5 px-3 text-ink-faint font-mono text-xs">{formatDateDDMMYYYY(tx.date)}</td>
                          <td className="py-2.5 px-3 font-extrabold flex items-center gap-1">
                            <span>{tx.ticker}</span>
                            {tx.currency && (
                              <span className="text-[8px] font-black text-indigo-400 bg-indigo-500/10 px-1 py-0.2 rounded">
                                {tx.currency}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${
                              tx.type === 'Покупка' 
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' 
                                : 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                            }`}>
                              {tx.type === 'Покупка' ? tr('⊕ Покупка', '⊕ Buy') : tr('⊖ Продажба', '⊖ Sell')}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-extrabold">{tx.shares}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-ink-muted">
                            {txSymbol}{tx.buyPrice.toFixed(2)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-ink">
                            {tx.sellPrice ? `${txSymbol}${tx.sellPrice.toFixed(2)}` : '-'}
                          </td>
                          <td className={`py-2.5 px-3 text-right font-mono font-extrabold ${
                            isSold 
                              ? (isProfit ? 'text-emerald-400' : 'text-rose-400') 
                              : 'text-ink-faint'
                          }`}>
                            {isSold 
                              ? `${isProfit ? '+' : '-'}${txSymbol}${Math.abs(tx.pnlVal || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                              : '-'}
                          </td>
                          <td className={`py-2.5 px-3 text-right font-mono font-extrabold ${
                            isSold 
                              ? (isProfit ? 'text-emerald-400' : 'text-rose-400') 
                              : 'text-ink-faint'
                          }`}>
                            {isSold 
                              ? `${isProfit ? '+' : ''}${(tx.pnlPct || 0).toFixed(2)}%`
                              : '-'}
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleOpenEditTxModal(tx)}
                                className="p-1 rounded text-indigo-400 hover:text-indigo-300 hover:bg-indigo-500/20 transition-all cursor-pointer"
                                title={tr("Редактирай транзакция", "Edit transaction")}
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteTransaction(tx.id)}
                                className="p-1 rounded text-ink-faint hover:text-rose-400 hover:bg-rose-500/10 transition-all cursor-pointer"
                                title={tr("Изтрий транзакция", "Delete transaction")}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================================== */}
      {/* DIVIDEND LEDGER MODAL DIALOG                                             */}
      {/* ======================================================================== */}
      {isDividendsModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-bg border border-border rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-border/40 pb-3">
              <h3 className="text-sm font-extrabold uppercase text-ink flex items-center gap-2">
                <Coins className="w-5 h-5 text-emerald-400" />
                {tr("Получени Дивиденти (Мини Леджър)", "Dividends Received (Mini Ledger)")}
              </h3>
              <div className="flex items-center gap-2">
                <span className="text-xs font-extrabold text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/20">
                  {tr("Общо:", "Total:")} {baseSymbol}{totalDivEarned.toFixed(2)}
                </span>
                <button 
                  onClick={() => setIsDividendsModalOpen(false)}
                  className="p-1 rounded-full text-ink-faint hover:text-ink hover:bg-card transition-all cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Entry Mode Switcher */}
            <div className="flex items-center gap-2 bg-card/60 p-1 rounded-2xl border border-border/60">
              <button
                type="button"
                onClick={() => setDivMode('single')}
                className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  divMode === 'single'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-ink-muted hover:text-ink hover:bg-card/50'
                }`}
              >
                <span>{tr("👤 По отделна акция", "👤 By Individual Stock")}</span>
              </button>
              <button
                type="button"
                onClick={() => setDivMode('bulk')}
                className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  divMode === 'bulk'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-ink-muted hover:text-ink hover:bg-card/50'
                }`}
              >
                <span>{tr("📦 Месечен / Сумарен (Бърз)", "📦 Monthly / Bulk (Quick)")}</span>
              </button>
            </div>

            {/* Add Dividend Form */}
            <form onSubmit={handleAddDividendRecord} className="flex flex-col gap-2 bg-card/40 p-3.5 rounded-2xl border border-border/40">
              {divMode === 'single' ? (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder={tr("Тикер (AAPL)", "Ticker (AAPL)")}
                    value={divTicker}
                    onChange={e => setDivTicker(e.target.value)}
                    className="w-24 bg-bg text-ink font-bold border border-border px-2.5 py-1.5 rounded-xl text-xs uppercase focus:outline-none focus:border-emerald-500"
                    required
                  />
                  <input
                    type="number"
                    step="0.01"
                    placeholder={tr("Сума $", "Amount $")}
                    value={divAmount}
                    onChange={e => setDivAmount(e.target.value)}
                    className="flex-1 bg-bg text-ink font-bold border border-border px-2.5 py-1.5 rounded-xl text-xs focus:outline-none focus:border-emerald-500"
                    required
                  />
                  <input
                    type="date"
                    value={divDate}
                    onChange={e => setDivDate(e.target.value)}
                    onClick={(e) => { try { (e.target as any).showPicker(); } catch (err) {} }}
                    className="w-28 bg-bg text-ink text-[10px] font-bold border border-border px-2 py-1.5 rounded-xl focus:outline-none cursor-pointer"
                  />
                  <button
                    type="submit"
                    className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold transition-all cursor-pointer shrink-0"
                    title={tr("Добави дивидент", "Add dividend")}
                  >
                    <PlusCircle className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder={tr("Период / Описание (напр. Дивиденти Август 2026)", "Period / Description (e.g. Dividends Aug 2026)")}
                      value={divBulkNote}
                      onChange={e => setDivBulkNote(e.target.value)}
                      className="flex-1 bg-bg text-ink font-bold border border-border px-2.5 py-1.5 rounded-xl text-xs focus:outline-none focus:border-indigo-500"
                      required
                    />
                    <input
                      type="number"
                      step="0.01"
                      placeholder={tr("Обща сума $", "Total amount $")}
                      value={divAmount}
                      onChange={e => setDivAmount(e.target.value)}
                      className="w-28 bg-bg text-ink font-bold border border-border px-2.5 py-1.5 rounded-xl text-xs focus:outline-none focus:border-indigo-500"
                      required
                    />
                    <input
                      type="date"
                      value={divDate}
                      onChange={e => setDivDate(e.target.value)}
                      onClick={(e) => { try { (e.target as any).showPicker(); } catch (err) {} }}
                      className="w-28 bg-bg text-ink text-[10px] font-bold border border-border px-2 py-1.5 rounded-xl focus:outline-none cursor-pointer"
                    />
                    <button
                      type="submit"
                      className="p-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold transition-all cursor-pointer shrink-0"
                      title={tr("Запиши сумарен дивидент", "Save bulk dividend")}
                    >
                      <PlusCircle className="w-4 h-4" />
                    </button>
                  </div>
                  
                  <label className="flex items-center gap-2 text-[11px] font-bold text-ink-muted cursor-pointer select-none">
                    <input 
                      type="checkbox"
                      checked={divAutoCash}
                      onChange={e => setDivAutoCash(e.target.checked)}
                      className="rounded text-indigo-600 focus:ring-indigo-500 w-3.5 h-3.5"
                    />
                    <span>{tr("Добави сумата автоматично към Кеш баланса на портфолиото", "Automatically add amount to portfolio Cash balance")}</span>
                  </label>
                </div>
              )}
            </form>

            {/* Dividend History List */}
            <div className="space-y-1.5 mt-2 max-h-[320px] overflow-y-auto pr-1 custom-mini-scroll">
              <div className="flex items-center justify-between text-[10px] font-bold text-ink-faint border-b border-border/40 pb-1 uppercase">
                <span>📋 {tr("История", "History")} ({divRecords.length})</span>
                <span>{tr("СУМА", "AMOUNT")}</span>
              </div>

              {divRecords.map(rec => {
                const isBulk = rec.ticker.startsWith('📦');
                return (
                  <div 
                    key={rec.id} 
                    className={`flex items-center justify-between p-2.5 rounded-xl border text-xs ${
                      isBulk 
                        ? 'bg-indigo-500/10 border-indigo-500/30 text-indigo-200 font-bold' 
                        : 'bg-card/30 border-white/5 text-ink'
                    }`}
                  >
                    <div className="flex items-center gap-2 overflow-hidden">
                      <span className="font-extrabold shrink-0 truncate max-w-[220px]">{rec.ticker}</span>
                      <span className="text-[10px] text-ink-faint font-mono shrink-0">{formatDateDDMMYYYY(rec.date)}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-extrabold text-emerald-400">
                        +{rec.currency === 'EUR' ? '€' : rec.currency === 'GBP' ? '£' : '$'}{rec.amount.toFixed(2)}
                      </span>
                      <button 
                        onClick={() => handleDeleteDividendRecord(rec.id)}
                        className="text-ink-faint hover:text-red-400 transition-colors cursor-pointer"
                        title={tr("Изтрий запис", "Delete record")}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ======================================================================== */}
      {/* GEMINI AI AUDIT MODAL DIALOG                                              */}
      {/* ======================================================================== */}
      {isAiAuditOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-bg border border-border rounded-3xl max-w-xl w-full p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-sm font-extrabold uppercase text-ink flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-400" />
                {tr("✨ AI Инвестиционен Одит & Анализ на Диверсификацията", "✨ AI Portfolio Audit & Diversification Analysis")}
              </h3>
              <button 
                onClick={() => setIsAiAuditOpen(false)}
                className="p-1 rounded-full text-ink-faint hover:text-ink hover:bg-white/10"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-ink-muted leading-relaxed">
              <div className="p-3 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 text-indigo-200">
                <span className="font-extrabold block text-indigo-300 mb-1">{tr("🤖 Gemini AI Портфейлен Анализ:", "🤖 Gemini AI Portfolio Analysis:")}</span>
                {isEn ? (<>Your portfolio shows strong current growth <strong>(+62.42%)</strong>, primarily driven by technology sector exposure (AAPL & QCOM).</>) : (<>Портфейлът ви показва изключително силен текущ растеж <strong>(+62.42%)</strong>, воден главно от експозицията в технологичния сектор (AAPL & QCOM).</>)}
              </div>

              <div className="space-y-2">
                <h4 className="font-extrabold text-ink uppercase text-[10px]">{tr("📊 Ключови констатации:", "📊 Key Findings:")}</h4>
                <ul className="space-y-1.5 list-disc list-inside text-ink-faint">
                  <li><strong className="text-ink">{tr("Концентрация на риска:", "Risk Concentration:")}</strong> {tr("65.1% от капитала е в AAPL. Препоръчва се ребалансиране към отбранителни или дивидентни сектори.", "65.1% of capital is in AAPL. Consider rebalancing into defensive or dividend sectors.")}</li>
                  <li><strong className="text-ink">{tr("Пасивен приход:", "Passive Income:")}</strong> {tr(`Прогнозиран годишен дивидентен поток от $${totalDivEarned.toFixed(2)} осигурява здрава доходна възвръщаемост.`, `Projected annual dividend flow of $${totalDivEarned.toFixed(2)} provides steady income yield.`)}</li>
                  <li><strong className="text-ink">{tr("Марж на безопасност (Moat):", "Margin of Safety (Moat):")}</strong> {tr("Акциите се търгуват близо до тяхната fair price оценка с +6.7% марж.", "Holdings trade near their fair value estimate with a +6.7% margin of safety.")}</li>
                </ul>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => setIsAiAuditOpen(false)}
                className="py-2 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold text-xs uppercase"
              >
                {tr("Затвори Одита", "Close Audit")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Stock Chart Modal Popup */}
      {tvModalTicker && (() => {
        const matchedPos = positions.find(p => p.ticker.toUpperCase() === tvModalTicker.toUpperCase());
        const matchedStock = stocks.find(s => s.ticker.toUpperCase() === tvModalTicker.toUpperCase());
        const chartPrice = matchedStock?.currentPrice ?? matchedPos?.buyPrice ?? 0;
        const chartName = matchedPos?.companyName ?? matchedStock?.companyName ?? tvModalTicker;
        const chartCurrency = matchedStock?.currency ?? matchedPos?.currency ?? 'USD';

        return (
          <div 
            className="fixed inset-0 z-[9999] flex items-center justify-center p-3 bg-bg/80 backdrop-blur-md font-sans"
            onClick={(e) => { if (e.target === e.currentTarget) setTvModalTicker(null); }}
          >
            <div className="w-full max-w-4xl bg-card border-2 border-indigo-500/40 rounded-3xl p-5 shadow-2xl relative max-h-[88vh] flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40 pb-3 mb-3">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-5 h-5 text-indigo-400" />
                  <h3 className="text-sm font-extrabold uppercase text-ink">
                    {tr("Графика", "Chart")} — {tvModalTicker}
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <div className="inline-flex rounded-xl border border-border bg-bg p-0.5 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => setTvChartMode('interactive')}
                      className={`px-2.5 py-1 rounded-lg cursor-pointer transition-colors ${
                        tvChartMode === 'interactive'
                          ? 'bg-indigo-600 text-white'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {tr("Интерактивна", "Interactive")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTvChartMode('tradingview')}
                      className={`px-2.5 py-1 rounded-lg cursor-pointer transition-colors ${
                        tvChartMode === 'tradingview'
                          ? 'bg-indigo-600 text-white'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      TradingView
                    </button>
                  </div>
                  <button
                    onClick={() => setTvModalTicker(null)}
                    className="p-1.5 rounded-full hover:bg-card/60 text-ink-muted hover:text-ink transition-colors cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>
              <div className="flex-1 w-full rounded-2xl overflow-hidden bg-bg p-2 sm:p-4">
                {tvChartMode === 'interactive' ? (
                  <GoogleFinanceChart
                    ticker={tvModalTicker}
                    companyName={chartName}
                    currentPrice={chartPrice}
                    currency={chartCurrency}
                    initialTimeframe="1Y"
                    height={380}
                  />
                ) : (
                  <iframe
                    title={`TradingView Chart for ${tvModalTicker}`}
                    src={`https://s.tradingview.com/widgetembed/?frameElementId=tradingview_1&symbol=${tvModalTicker}&interval=D&hidesidetoolbar=0&symboledit=1&saveimage=1&toolbarbg=f1f3f6&studies=[]&theme=dark&style=1&timezone=Etc%2FUTC`}
                    className="w-full h-[420px] border-0 rounded-2xl"
                  />
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* EDIT TRANSACTION MODAL DIALOG */}
      {isEditTxModalOpen && editingTx && (
        <div className="fixed inset-0 z-[999999] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={(e) => e.stopPropagation()}>
          <div className="bg-bg border border-border rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-border/40 pb-3">
              <h3 className="text-sm font-extrabold uppercase text-ink flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-indigo-400" />
                {tr("Редактиране на Транзакция", "Edit Transaction")}
              </h3>
              <button 
                onClick={() => { setIsEditTxModalOpen(false); setEditingTx(null); }}
                className="p-1 rounded-full text-ink-faint hover:text-ink hover:bg-card transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditTx} className="space-y-4 text-xs font-sans">
              <div>
                <label className="block text-[11px] font-bold text-ink-muted uppercase mb-1">{tr("Тикер / Символ", "Ticker / Symbol")}</label>
                <input
                  type="text"
                  value={editingTx.ticker}
                  onChange={e => setEditingTx({ ...editingTx, ticker: e.target.value })}
                  className="w-full bg-card border border-border rounded-xl px-3 py-2 text-ink font-mono font-bold text-xs outline-none focus:border-indigo-500"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-ink-muted uppercase mb-1">{tr("Тип Сделка", "Trade Type")}</label>
                  <select
                    value={editingTx.type}
                    onChange={e => setEditingTx({ ...editingTx, type: e.target.value as 'Покупка' | 'Продажба' })}
                    className="w-full bg-card border border-border rounded-xl px-3 py-2 text-ink font-bold text-xs outline-none focus:border-indigo-500 cursor-pointer"
                  >
                    <option value="Покупка">{tr("⊕ Покупка", "⊕ Buy")}</option>
                    <option value="Продажба">{tr("⊖ Продажба", "⊖ Sell")}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-ink-muted uppercase mb-1">{tr("Валута", "Currency")}</label>
                  <select
                    value={editingTx.currency || 'USD'}
                    onChange={e => setEditingTx({ ...editingTx, currency: e.target.value as 'USD' | 'EUR' | 'GBP' })}
                    className="w-full bg-card border border-border rounded-xl px-3 py-2 text-ink font-bold text-xs outline-none focus:border-indigo-500 cursor-pointer"
                  >
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-ink-muted uppercase mb-1">{tr("Дата", "Date")}</label>
                  <input
                    type="date"
                    value={editingTx.date}
                    onChange={e => setEditingTx({ ...editingTx, date: e.target.value })}
                    onClick={(e) => { try { (e.target as any).showPicker(); } catch (err) {} }}
                    className="w-full bg-card border border-border rounded-xl px-3 py-2 text-ink font-bold text-xs outline-none focus:border-indigo-500 cursor-pointer"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-ink-muted uppercase mb-1">{tr("Брой Акции", "Shares")}</label>
                  <input
                    type="number"
                    step="any"
                    value={editingTx.shares}
                    onChange={e => setEditingTx({ ...editingTx, shares: parseFloat(e.target.value) || 0 })}
                    className="w-full bg-card border border-border rounded-xl px-3 py-2 text-ink font-mono font-bold text-xs outline-none focus:border-indigo-500"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-ink-muted uppercase mb-1">
                    {editingTx.type === 'Продажба' ? tr('Покупна цена (База)', 'Buy Price (Cost Basis)') : tr('Цена за акция', 'Price per Share')}
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={editingTx.buyPrice}
                    onChange={e => {
                      const bPrice = parseFloat(e.target.value) || 0;
                      const sPrice = editingTx.sellPrice !== undefined ? parseFloat(String(editingTx.sellPrice)) : undefined;
                      const sh = parseFloat(String(editingTx.shares)) || 0;
                      let newPnl = editingTx.pnlVal;
                      let newPct = editingTx.pnlPct;
                      if (editingTx.type === 'Продажба' && sPrice !== undefined) {
                        newPnl = (sPrice - bPrice) * sh;
                        newPct = bPrice > 0 ? ((sPrice - bPrice) / bPrice) * 100 : 0;
                      }
                      setEditingTx({ ...editingTx, buyPrice: bPrice, pnlVal: newPnl, pnlPct: newPct });
                    }}
                    className="w-full bg-card border border-border rounded-xl px-3 py-2 text-ink font-mono font-bold text-xs outline-none focus:border-indigo-500"
                    required
                  />
                </div>
                {editingTx.type === 'Продажба' ? (
                  <div>
                    <label className="block text-[11px] font-bold text-rose-400 uppercase mb-1">{tr("Цена на продажба", "Sell Price")}</label>
                    <input
                      type="number"
                      step="any"
                      value={editingTx.sellPrice !== undefined ? editingTx.sellPrice : ''}
                      onChange={e => {
                        const sPrice = e.target.value === '' ? undefined : parseFloat(e.target.value);
                        const bPrice = parseFloat(String(editingTx.buyPrice)) || 0;
                        const sh = parseFloat(String(editingTx.shares)) || 0;
                        let newPnl = editingTx.pnlVal;
                        let newPct = editingTx.pnlPct;
                        if (sPrice !== undefined) {
                          newPnl = (sPrice - bPrice) * sh;
                          newPct = bPrice > 0 ? ((sPrice - bPrice) / bPrice) * 100 : 0;
                        }
                        setEditingTx({ ...editingTx, sellPrice: sPrice, pnlVal: newPnl, pnlPct: newPct });
                      }}
                      placeholder="0.00"
                      className="w-full bg-card border border-rose-500/50 rounded-xl px-3 py-2 text-ink font-mono font-bold text-xs outline-none focus:border-rose-400"
                      required
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] font-bold text-ink-muted uppercase mb-1">{tr("Реализирана P/L ($)", "Realized P/L ($)")}</label>
                    <input
                      type="number"
                      step="any"
                      value={editingTx.pnlVal !== undefined ? editingTx.pnlVal : ''}
                      onChange={e => setEditingTx({ ...editingTx, pnlVal: e.target.value === '' ? undefined : parseFloat(e.target.value) })}
                      placeholder="0.00"
                      className="w-full bg-card border border-border rounded-xl px-3 py-2 text-ink font-mono font-bold text-xs outline-none focus:border-indigo-500"
                    />
                  </div>
                )}
              </div>

              {editingTx.type === 'Продажба' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-ink-muted uppercase mb-1">{tr("Реализирана P/L", "Realized P/L")}</label>
                    <input
                      type="number"
                      step="any"
                      value={editingTx.pnlVal !== undefined ? editingTx.pnlVal : ''}
                      onChange={e => setEditingTx({ ...editingTx, pnlVal: e.target.value === '' ? undefined : parseFloat(e.target.value) })}
                      placeholder="0.00"
                      className="w-full bg-card border border-border rounded-xl px-3 py-2 text-ink font-mono font-bold text-xs outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-ink-muted uppercase mb-1">{tr("Възвръщаемост (%)", "Return (%)")}</label>
                    <input
                      type="number"
                      step="any"
                      value={editingTx.pnlPct !== undefined ? Number(editingTx.pnlPct).toFixed(2) : ''}
                      onChange={e => setEditingTx({ ...editingTx, pnlPct: e.target.value === '' ? undefined : parseFloat(e.target.value) })}
                      placeholder="0.00%"
                      className="w-full bg-card border border-border rounded-xl px-3 py-2 text-ink font-mono font-bold text-xs outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-border/40">
                <button
                  type="button"
                  onClick={() => { setIsEditTxModalOpen(false); setEditingTx(null); }}
                  className="px-4 py-2 rounded-xl border border-border text-ink-muted font-bold text-xs hover:bg-card transition-all cursor-pointer"
                >
                  {tr("Отказ", "Cancel")}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold text-xs shadow-md transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  {tr("Запази Промените", "Save Changes")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================================== */}
      {/* REAL-TIME CLOUD SYNC MODAL DIALOG                                        */}
      {/* ======================================================================== */}
      {/* User Account & Authentication Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        currentUser={currentUser}
      />

      {/* Universal Broker Portfolio Import Modal */}
      <BrokerImportModal
        isOpen={isBrokerImportOpen}
        onClose={() => setIsBrokerImportOpen(false)}
        onImport={handleBrokerImport}
      />

    </div>
  );
}
