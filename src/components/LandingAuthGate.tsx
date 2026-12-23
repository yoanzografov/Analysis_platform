import React from 'react';
import { 
  Lock, 
  ShieldCheck, 
  TrendingUp, 
  PieChart, 
  Sparkles, 
  CheckSquare, 
  LogIn, 
  UserPlus, 
  Zap, 
  Database,
  Sun,
  Moon,
  X,
  Compass
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import LanguageToggle from './LanguageToggle';

interface LandingAuthGateProps {
  onOpenAuth: (mode?: 'login' | 'signup') => void;
  onContinueAsGuest?: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

export function LandingAuthGate({ onOpenAuth, onContinueAsGuest, isDark, onToggleTheme }: LandingAuthGateProps) {
  const { tx } = useLanguage();
  const [showLogoModal, setShowLogoModal] = React.useState(false);

  return (
    <div className="min-h-screen bg-bg text-ink font-sans flex flex-col selection:bg-indigo-500 selection:text-white transition-colors duration-150 relative overflow-hidden">
      
      {/* Background Subtle Gradient Orbs */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-96 bg-indigo-500/10 blur-[120px] pointer-events-none rounded-full" />
      <div className="absolute bottom-0 right-0 w-96 h-96 bg-emerald-500/10 blur-[140px] pointer-events-none rounded-full" />

      {/* Navigation Header Bar */}
      <header className="w-full border-b border-border/80 bg-bg-card/80 backdrop-blur-md sticky top-0 z-50 px-6 py-3 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-3 cursor-pointer group" onClick={() => setShowLogoModal(true)} title={tx('Виж логото в пълен размер', 'View logo full size')}>
          <img 
            src="/rayves-logo.jpg" 
            alt="RayVes Capital" 
            className="h-10 w-auto rounded-xl border border-amber-500/30 object-contain shadow-xs bg-white p-0.5 group-hover:scale-105 transition-transform" 
          />
          <div>
            <h1 className="text-base sm:text-lg font-black text-indigo-400 tracking-tight uppercase flex items-center gap-2 group-hover:text-indigo-300 transition-colors">
              RAYVES CAPITAL
            </h1>
            <p className="text-[11px] text-ink-muted hidden sm:block">Investing Today. Building Tomorrow. For Our Children. For Their Future.</p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <LanguageToggle compact />

          <button
            onClick={onToggleTheme}
            className="p-2 rounded-xl border border-border bg-bg text-ink-muted hover:text-ink hover:border-indigo-500/30 transition-all cursor-pointer"
            title={isDark ? tx('Светла тема', 'Light theme') : tx('Тъмна тема', 'Dark theme')}
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-400" />}
          </button>

          {onContinueAsGuest && (
            <button
              onClick={onContinueAsGuest}
              className="px-3 py-2 rounded-xl bg-card hover:bg-card-hover border border-border text-ink-muted hover:text-ink text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1.5"
              title={tx('Разгледай платформата като гост', 'Explore the platform as a guest')}
            >
              <Compass className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden xs:inline">{tx('Гост', 'Guest')}</span>
            </button>
          )}

          <button
            onClick={() => onOpenAuth('login')}
            className="px-3 sm:px-4 py-2 rounded-xl bg-indigo-500/15 text-indigo-400 hover:bg-indigo-500/25 border border-indigo-500/30 text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1.5"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>{tx('Вход', 'Sign In')}</span>
          </button>

          <button
            onClick={() => onOpenAuth('signup')}
            className="px-3 sm:px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold shadow-md shadow-indigo-600/30 transition-all cursor-pointer flex items-center gap-1.5"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{tx('Регистрация', 'Sign Up')}</span>
          </button>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1 max-w-6xl mx-auto px-6 py-10 flex flex-col items-center text-center justify-center relative z-10 space-y-8">
        
        {/* Main Logo Card */}
        <div 
          onClick={() => setShowLogoModal(true)}
          className="p-3 bg-white rounded-3xl border border-amber-500/40 shadow-2xl transition-transform hover:scale-[1.03] cursor-pointer group"
          title={tx('Кликнете за преглед в пълен размер', 'Click to view full size')}
        >
          <img 
            src="/rayves-logo.jpg" 
            alt="RayVes Capital - Investing Today. Building Tomorrow." 
            className="w-64 sm:w-80 h-auto rounded-2xl object-contain group-hover:brightness-105 transition-all" 
          />
        </div>

        {/* Floating Protected Badge */}
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 text-xs font-extrabold tracking-wide uppercase animate-pulse">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>🔒 {tx('Защитена Платформа за Членове', 'Protected Members Platform')}</span>
        </div>

        {/* Hero Title & Description */}
        <div className="space-y-4 max-w-3xl">
          <h2 className="text-3xl sm:text-5xl font-black text-ink tracking-tight leading-tight uppercase">
            {tx('Инвестирайте Интелигентно с', 'Invest Smarter with')}{' '}
            <span className="text-indigo-400 underline decoration-indigo-500/40 decoration-4">
              {tx('Фундаментални Данни', 'Fundamental Data')}
            </span>
          </h2>
          <p className="text-sm sm:text-base text-ink-muted leading-relaxed max-w-2xl mx-auto">
            {tx(
              'Влезте във вашия акаунт или се регистрирайте безплатно, за да отключите пълния достъп до интерактивните финансови коефициенти, личния си портфейл и автоматичните сигнали за оценка.',
              'Sign in to your account or register for free to unlock full access to interactive financial ratios, your personal portfolio tracker, valuation charts, and fair value signals.'
            )}
          </p>
        </div>

        {/* Action CTA Buttons */}
        <div className="flex flex-col sm:flex-row items-center gap-4 w-full sm:w-auto">
          <button
            onClick={() => onOpenAuth('signup')}
            className="w-full sm:w-auto px-8 py-4 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-sm uppercase tracking-wider shadow-xl shadow-indigo-600/40 transition-all transform hover:-translate-y-0.5 active:translate-y-0 cursor-pointer flex items-center justify-center gap-2.5"
          >
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span>{tx('Безплатна Регистрация', 'Free Registration')}</span>
          </button>

          <button
            onClick={() => onOpenAuth('login')}
            className="w-full sm:w-auto px-8 py-4 rounded-2xl bg-bg-card hover:bg-bg-card-hover border border-border text-ink font-extrabold text-sm uppercase tracking-wider shadow-md transition-all transform hover:-translate-y-0.5 active:translate-y-0 cursor-pointer flex items-center justify-center gap-2.5"
          >
            <LogIn className="w-4 h-4 text-indigo-400" />
            <span>{tx('Влез в Акаунта', 'Sign In')}</span>
          </button>
        </div>

        {onContinueAsGuest && (
          <div className="pt-1">
            <button
              onClick={onContinueAsGuest}
              className="text-xs sm:text-sm font-extrabold text-ink-muted hover:text-indigo-400 transition-colors flex items-center gap-2 cursor-pointer group py-1 px-3 rounded-xl hover:bg-card border border-transparent hover:border-border"
            >
              <Compass className="w-4 h-4 text-amber-400 group-hover:rotate-45 transition-transform" />
              <span>{tx('Продължи като Гост (Демо преглед на платформата)', 'Continue as Guest (Platform Preview)')}</span>
              <span className="text-indigo-400 group-hover:translate-x-1 transition-transform">→</span>
            </button>
          </div>
        )}

        {/* Feature Highlights Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 w-full pt-8 text-left">
          
          <div className="bg-bg-card border border-border/80 rounded-2xl p-6 shadow-md hover:border-indigo-500/40 transition-all space-y-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 flex items-center justify-center">
              <CheckSquare className="w-5 h-5" />
            </div>
            <h3 className="font-extrabold text-sm text-ink uppercase tracking-wide">Stock Checklist Table</h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              {tx(
                '54 финансови показателя с автоматично изчисляване на значки (🟢 Зелен, 🟡 Жълт, 🔴 Червен).',
                '54 financial indicators with automatic signal badges (🟢 Green, 🟡 Yellow, 🔴 Red).'
              )}
            </p>
          </div>

          <div className="bg-bg-card border border-border/80 rounded-2xl p-6 shadow-md hover:border-indigo-500/40 transition-all space-y-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center justify-center">
              <PieChart className="w-5 h-5" />
            </div>
            <h3 className="font-extrabold text-sm text-ink uppercase tracking-wide">{tx('Персонален Портфейл', 'Personal Portfolio')}</h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              {tx(
                'Автоматично синхронизиране на транзакции, позиции и дивиденти в реално време през Firebase Cloud.',
                'Real-time cloud sync for transactions, positions, and dividends via Firebase Cloud.'
              )}
            </p>
          </div>

          <div className="bg-bg-card border border-border/80 rounded-2xl p-6 shadow-md hover:border-indigo-500/40 transition-all space-y-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center justify-center">
              <Zap className="w-5 h-5" />
            </div>
            <h3 className="font-extrabold text-sm text-ink uppercase tracking-wide">{tx('Живи Пазарни Котировки', 'Live Market Quotes')}</h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              {tx(
                'Интеграция с Yahoo Finance и TradingView за акции, индекси и валутни курсове.',
                'Cross-verified Yahoo Finance, SEC EDGAR, and TradingView data for stocks, indices, and FX.'
              )}
            </p>
          </div>

          <div className="bg-bg-card border border-border/80 rounded-2xl p-6 shadow-md hover:border-indigo-500/40 transition-all space-y-3">
            <div className="w-10 h-10 rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/20 flex items-center justify-center">
              <Database className="w-5 h-5" />
            </div>
            <h3 className="font-extrabold text-sm text-ink uppercase tracking-wide">{tx('Защитена Сигурност', 'Isolated Security')}</h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              {tx(
                'Всеки потребител има самостоятелно криптирано пространство за личните си инвестиции.',
                'Every user has a private isolated workspace for their personal portfolio and saved views.'
              )}
            </p>
          </div>

        </div>

      </main>

      {/* Footer Notice */}
      <footer className="w-full border-t border-border/60 py-4 text-center text-xs text-ink-faint bg-bg-card/40">
        <div className="flex items-center justify-center gap-2">
          <Lock className="w-3.5 h-3.5 text-indigo-400" />
          <span>{tx('Данните в платформата са достъпни единствено за регистрирани потребители.', 'Personal portfolio data is strictly private to registered users.')}</span>
        </div>
      </footer>

      {/* Logo Preview Lightbox Modal */}
      {showLogoModal && (
        <div 
          className="fixed inset-0 z-[999999] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-in fade-in duration-150 cursor-pointer"
          onClick={() => setShowLogoModal(false)}
        >
          <div 
            className="relative max-w-lg w-full bg-white rounded-3xl p-5 shadow-2xl border border-amber-500/50 flex flex-col items-center gap-4 animate-in zoom-in-95 duration-150 cursor-default"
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

    </div>
  );
}
