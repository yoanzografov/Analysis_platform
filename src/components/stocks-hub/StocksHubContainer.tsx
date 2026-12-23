import React from 'react';
import {
  SlidersHorizontal,
  Building2,
  Globe,
  ArrowLeftRight,
  Calendar,
  FileText,
  Layers,
  ListFilter,
  Award,
  Activity,
  Table2,
  BarChart2,
} from 'lucide-react';
import { StocksHubSubView } from './types';
import AllStocksView from './AllStocksView';
import StockScreenerView from './StockScreenerView';
import StockComparisonView from './StockComparisonView';
import StocksByIndustryView from './StocksByIndustryView';
import StocksByCountryView from './StocksByCountryView';
import StockExchangesView from './StockExchangesView';
import StockListsView from './StockListsView';
import TopStocksView from './TopStocksView';
import EarningsCalendarView from './EarningsCalendarView';
import CorporateActionsView from './CorporateActionsView';
import EarningsReleasesView from './EarningsReleasesView';
import { useLanguage } from '../../contexts/LanguageContext';

export const STOCKS_HUB_NAV_ITEMS: Array<{
  id: StocksHubSubView;
  label: string;
  badge?: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'explorer', label: 'Анализ на акция', icon: BarChart2 },
  { id: 'screener', label: 'Stock Screener', icon: SlidersHorizontal },
  { id: 'all', label: 'All Stocks', icon: Table2 },
  { id: 'exchanges', label: 'Stock Exchanges', icon: Building2 },
  { id: 'countries', label: 'By Country', icon: Globe },
  { id: 'earnings', label: 'Earnings Calendar', icon: Calendar },
  { id: 'releases', label: 'Earnings Releases', badge: 'SEC', icon: FileText },
  { id: 'industry', label: 'By Industry', icon: Layers },
  { id: 'lists', label: 'Stock Lists', icon: ListFilter },
  { id: 'top', label: 'Top Stocks', icon: Award },
  { id: 'actions', label: 'Corporate Actions', icon: Activity },
];

interface StocksHubContainerProps {
  subView: Exclude<StocksHubSubView, 'explorer'>;
  onChangeSubView: (view: StocksHubSubView) => void;
  onSelectSymbol: (symbol: string, meta?: { name?: string; price?: number | null; changePct?: number | null; currency?: string; sector?: string }) => void;
}

export default function StocksHubContainer({
  subView,
  onChangeSubView,
  onSelectSymbol,
}: StocksHubContainerProps) {
  const { tx } = useLanguage();
  return (
    <div className="space-y-4">
      {/* Compact horizontal quick-switcher for mobile & fast switching */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none lg:hidden">
        {STOCKS_HUB_NAV_ITEMS.map(item => {
          const Icon = item.icon;
          const active = item.id === subView;
          const label = item.id === 'explorer' ? tx('Анализ на акция', 'Stock Analysis') : item.label;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeSubView(item.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 cursor-pointer transition-colors ${
                active
                  ? 'bg-indigo-600 text-white'
                  : 'border border-border bg-card text-ink-muted hover:text-ink'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {subView === 'all' && (
        <AllStocksView
          onSelectSymbol={onSelectSymbol}
          onOpenScreener={() => onChangeSubView('screener')}
        />
      )}
      {subView === 'screener' && <StockScreenerView onSelectSymbol={onSelectSymbol} />}
      {subView === 'compare' && <StockComparisonView onSelectSymbol={onSelectSymbol} />}
      {subView === 'industry' && (
        <StocksByIndustryView
          onSelectSymbol={onSelectSymbol}
          onOpenScreener={() => onChangeSubView('screener')}
        />
      )}
      {subView === 'countries' && (
        <StocksByCountryView
          onSelectSymbol={onSelectSymbol}
          onOpenScreener={() => onChangeSubView('screener')}
        />
      )}
      {subView === 'exchanges' && (
        <StockExchangesView
          onSelectSymbol={onSelectSymbol}
          onOpenScreener={() => onChangeSubView('screener')}
        />
      )}
      {subView === 'lists' && <StockListsView onSelectSymbol={onSelectSymbol} />}
      {subView === 'top' && <TopStocksView onSelectSymbol={onSelectSymbol} />}
      {subView === 'earnings' && <EarningsCalendarView onSelectSymbol={onSelectSymbol} />}
      {subView === 'actions' && <CorporateActionsView onSelectSymbol={onSelectSymbol} />}
      {subView === 'releases' && <EarningsReleasesView onSelectSymbol={onSelectSymbol} />}
    </div>
  );
}
