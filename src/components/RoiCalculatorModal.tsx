import { useState, useEffect } from 'react';
import { Calculator, X, Calendar, Play, RotateCcw, TrendingUp, Info, ExternalLink } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  baseCurrency?: 'USD' | 'EUR';
  initialInvested?: number;
  initialReturned?: number;
  initialYears?: number;
  standalone?: boolean;
}

export default function RoiCalculatorModal({ 
  isOpen, 
  onClose, 
  baseCurrency = 'USD',
  initialInvested,
  initialReturned,
  initialYears,
  standalone = false
}: Props) {
  const { tx } = useLanguage();
  const [amountInvested, setAmountInvested] = useState('118.19');
  const [amountReturned, setAmountReturned] = useState('346.18');
  const [timeMode, setTimeMode] = useState<'dates' | 'length'>('dates');
  const [fromDate, setFromDate] = useState('2021-08-25');
  const [toDate, setToDate] = useState('2026-08-25');
  const [lengthYears, setLengthYears] = useState('5');
  const [showCagrTooltip, setShowCagrTooltip] = useState(false);

  useEffect(() => {
    if (isOpen) {
      if (initialInvested && initialInvested > 0) {
        setAmountInvested(initialInvested.toFixed(2));
      }
      if (initialReturned && initialReturned > 0) {
        setAmountReturned(initialReturned.toFixed(2));
      }
      if (initialYears && initialYears > 0) {
        setTimeMode('length');
        setLengthYears(String(initialYears));
      }
    }
  }, [isOpen, initialInvested, initialReturned, initialYears]);

  if (!isOpen) return null;

  const symbol = baseCurrency === 'EUR' ? '€' : '$';

  const invested = Math.max(0, parseFloat(amountInvested) || 0);
  const returned = Math.max(0, parseFloat(amountReturned) || 0);
  const gain = returned - invested;
  const roiPct = invested > 0 ? (gain / invested) * 100 : 0;

  // Calculate duration in years
  let years = 1;
  if (timeMode === 'dates') {
    if (fromDate && toDate) {
      const d1 = new Date(fromDate).getTime();
      const d2 = new Date(toDate).getTime();
      const diffDays = Math.max(1, (d2 - d1) / (1000 * 3600 * 24));
      years = diffDays / 365.25;
    }
  } else {
    years = Math.max(0.01, parseFloat(lengthYears) || 1);
  }

  // Annualized ROI = ((Returned / Invested) ^ (1 / Years) - 1) * 100
  let annualizedRoiPct = 0;
  if (invested > 0 && returned > 0 && years > 0) {
    annualizedRoiPct = (Math.pow(returned / invested, 1 / years) - 1) * 100;
  }

  // Donut chart percentages
  const totalVal = Math.max(returned, invested);
  const investedSharePct = totalVal > 0 ? Math.min(100, Math.max(0, (invested / totalVal) * 100)) : 50;
  const profitSharePct = Math.max(0, 100 - investedSharePct);

  const handleClear = () => {
    setAmountInvested('');
    setAmountReturned('');
    setFromDate('');
    setToDate('');
    setLengthYears('1');
  };

  return (
    <div
      className={
        standalone
          ? 'w-full py-2 sm:py-4 font-sans'
          : 'fixed inset-0 z-[1000000] flex items-center justify-center p-3 sm:p-4 bg-bg/80 backdrop-blur-md font-sans'
      }
      onClick={standalone ? undefined : onClose}
    >
      <div
        className={
          standalone
            ? 'w-full max-w-3xl mx-auto bg-card border border-border rounded-3xl p-5 sm:p-6 shadow-2xl space-y-5'
            : 'w-full max-w-2xl max-h-[92dvh] overflow-y-auto bg-card border border-border rounded-3xl p-5 sm:p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150'
        }
        onClick={e => e.stopPropagation()}
      >
        
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-border/40 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
              <Calculator className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black uppercase text-ink tracking-wide">
                CAGR Calculator (Compound Annual Growth Rate &amp; ROI)
              </h3>
              <p className="text-[11px] text-ink-faint">
                {tx(
                  'Калкулатор за съставен годишен темп на растеж (CAGR) и обща възвръщаемост (ROI)',
                  'Calculate Compound Annual Growth Rate (CAGR) and total Return on Investment (ROI)'
                )}
              </p>
            </div>
          </div>
          {!standalone && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  window.open(`${window.location.origin}${window.location.pathname}#cagr-calculator`, '_blank');
                }}
                className="px-2.5 py-1 text-[10px] font-bold text-emerald-400 hover:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 rounded-lg transition-all cursor-pointer flex items-center gap-1 whitespace-nowrap"
                title={tx('Отвори в нов прозорец', 'Open in new window')}
              >
                <ExternalLink className="w-3 h-3" />
                <span>{tx('Нов прозорец', 'New Window')}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-full text-ink-faint hover:text-ink hover:bg-card-hover transition-all cursor-pointer"
                title={tx('Затвори', 'Close')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          )}
        </div>

        {/* Main Grid: Inputs on Left, Results on Right */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          
          {/* Left Column: Form Controls */}
          <div className="bg-bg/40 p-4 rounded-2xl border border-border/60 space-y-3.5 text-xs">
            <div>
              <label className="block text-[10px] text-ink-faint font-extrabold uppercase mb-1">
                {tx('ВЛОЖЕНА СУМА (Amount Invested)', 'AMOUNT INVESTED')}
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 font-bold text-ink-faint">{symbol}</span>
                <input
                  type="number"
                  step="any"
                  value={amountInvested}
                  onChange={e => setAmountInvested(e.target.value)}
                  placeholder="118.19"
                  className="w-full bg-bg text-ink font-mono font-bold border border-border pl-7 pr-3 py-2 rounded-xl focus:outline-none focus:border-indigo-500 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] text-ink-faint font-extrabold uppercase mb-1">
                {tx('КРАЙНА СУМА / ПОЛУЧЕНИ ПАРИ (Amount Returned)', 'AMOUNT RETURNED / ENDING VALUE')}
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 font-bold text-ink-faint">{symbol}</span>
                <input
                  type="number"
                  step="any"
                  value={amountReturned}
                  onChange={e => setAmountReturned(e.target.value)}
                  placeholder="346.18"
                  className="w-full bg-bg text-ink font-mono font-bold border border-border pl-7 pr-3 py-2 rounded-xl focus:outline-none focus:border-emerald-500 text-sm text-emerald-400"
                />
              </div>
            </div>

            {/* Time Mode Radio Options */}
            <div>
              <label className="block text-[10px] text-ink-faint font-extrabold uppercase mb-1.5">
                {tx('ВРЕМЕТРАЕНЕ НА ИНВЕСТИЦИЯТА:', 'INVESTMENT DURATION:')}
              </label>
              <div className="flex items-center gap-4 text-ink font-extrabold text-xs">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="timeMode"
                    checked={timeMode === 'dates'}
                    onChange={() => setTimeMode('dates')}
                    className="accent-indigo-500"
                  />
                  <span>{tx('Чрез Дати', 'Use Dates')}</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="timeMode"
                    checked={timeMode === 'length'}
                    onChange={() => setTimeMode('length')}
                    className="accent-indigo-500"
                  />
                  <span>{tx('Чрез Години', 'Use Length')}</span>
                </label>
              </div>
            </div>

            {/* Dynamic Time Inputs */}
            {timeMode === 'dates' ? (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <label className="block text-[9px] text-ink-faint font-bold uppercase mb-1">
                    {tx('ОТ ДАТА', 'FROM DATE')}
                  </label>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={e => setFromDate(e.target.value)}
                    onClick={(e) => { try { (e.target as any).showPicker(); } catch (err) {} }}
                    className="w-full bg-bg text-ink font-mono font-bold border border-border px-2.5 py-1.5 rounded-xl focus:outline-none cursor-pointer text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[9px] text-ink-faint font-bold uppercase mb-1">
                    {tx('ДО ДАТА', 'TO DATE')}
                  </label>
                  <input
                    type="date"
                    value={toDate}
                    onChange={e => setToDate(e.target.value)}
                    onClick={(e) => { try { (e.target as any).showPicker(); } catch (err) {} }}
                    className="w-full bg-bg text-ink font-mono font-bold border border-border px-2.5 py-1.5 rounded-xl focus:outline-none cursor-pointer text-xs"
                  />
                </div>
              </div>
            ) : (
              <div className="pt-1">
                <label className="block text-[9px] text-ink-faint font-bold uppercase mb-1">
                  {tx('ПРОДЪЛЖИТЕЛНОСТ (ГОДИНИ)', 'DURATION (YEARS)')}
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={lengthYears}
                  onChange={e => setLengthYears(e.target.value)}
                  placeholder="5"
                  className="w-full bg-bg text-ink font-mono font-bold border border-border px-3 py-2 rounded-xl focus:outline-none text-xs"
                />
              </div>
            )}

            {/* Buttons */}
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={handleClear}
                className="px-4 py-2 rounded-xl bg-card hover:bg-card-hover border border-border text-ink-muted hover:text-ink font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {tx('Изчисти', 'Clear')}
              </button>
            </div>
          </div>

          {/* Right Column: Results Box & Chart */}
          <div className="flex flex-col justify-between space-y-4">
            <div className="bg-emerald-600/90 text-white rounded-2xl p-3.5 shadow-md flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4" />
                {tx('Резултати (Results)', 'Results')}
              </span>
              <span className="text-[10px] font-extrabold bg-white/20 px-2 py-0.5 rounded-full">
                CAGR &amp; ROI
              </span>
            </div>

            {/* Table of Results */}
            <div className="bg-bg/60 rounded-2xl border border-border/60 divide-y divide-border/40 text-xs font-sans relative">
              <div className="flex items-center justify-between px-3.5 py-2.5">
                <span className="font-bold text-ink-faint">{tx('Печалба (Investment Gain):', 'Investment Gain:')}</span>
                <span className={`font-mono font-extrabold ${gain >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {gain >= 0 ? '+' : ''}{symbol}{gain.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex items-center justify-between px-3.5 py-2.5">
                <span className="font-bold text-ink-faint">{tx('Общ ROI (Total ROI %):', 'Total ROI (%):')}</span>
                <span className={`font-mono font-black ${roiPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {roiPct >= 0 ? '+' : ''}{roiPct.toFixed(2)}%
                </span>
              </div>

              {/* Annualized ROI with Hover CAGR Popup Comment */}
              <div className="flex items-center justify-between px-3.5 py-2.5 relative">
                <div 
                  className="relative flex items-center gap-1.5 cursor-pointer select-none group/cagr"
                  onMouseEnter={() => setShowCagrTooltip(true)}
                  onMouseLeave={() => setShowCagrTooltip(false)}
                  onClick={() => setShowCagrTooltip(!showCagrTooltip)}
                >
                  <span className="font-bold text-ink-faint group-hover/cagr:text-emerald-400 transition-colors border-b border-dashed border-ink-faint/50">
                    {tx('CAGR (Годишен темп на растеж):', 'Annualized ROI (CAGR):')}
                  </span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-black bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 tracking-tight">
                    CAGR
                  </span>
                  <Info className="w-3.5 h-3.5 text-emerald-400/80 group-hover/cagr:text-emerald-400 transition-colors" />

                  {/* Floating Tooltip / Comment Popup in Platform Theme */}
                  {showCagrTooltip && (
                    <div className="absolute left-0 bottom-full mb-2 w-72 sm:w-84 p-3.5 bg-card border border-border rounded-2xl shadow-2xl z-[1000005] text-xs animate-in fade-in zoom-in-95 duration-150">
                      <div className="flex items-center justify-between pb-1.5 border-b border-border/40">
                        <div className="flex items-center gap-1.5 font-black text-emerald-400 text-xs uppercase tracking-wide">
                          <TrendingUp className="w-3.5 h-3.5" />
                          <span>CAGR (Compound Annual Growth Rate)</span>
                        </div>
                        <span className="text-[9px] bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-extrabold px-1.5 py-0.5 rounded">
                          {tx('Коментар', 'Note')}
                        </span>
                      </div>
                      <div className="pt-2 space-y-1.5 text-[11px] leading-relaxed text-ink font-sans">
                        <p>
                          <strong className="text-emerald-400">
                            {tx('Annualized ROI е еквивалентен на CAGR', 'Annualized ROI is equivalent to CAGR')}
                          </strong>{' '}
                          {tx(
                            '— съставният годишен темп на растеж на вашата инвестиция със сложна лихва.',
                            '— the compound annual growth rate of your investment.'
                          )}
                        </p>
                        <p className="text-ink-muted">
                          {tx(
                            'Той изчислява каква средна годишна доходност е генерирал капиталът ви за всяка една година през периода от ',
                            'It measures the smoothed annual rate of return generated each year over the period of '
                          )}
                          <strong>
                            {years.toFixed(2)} {years === 1 ? tx('година', 'year') : tx('години', 'years')}
                          </strong>.
                        </p>
                        <div className="mt-1 p-2 rounded-xl bg-bg border border-border text-emerald-400 font-mono text-[10px] space-y-0.5">
                          <div className="font-bold text-ink">{tx('Формула:', 'Formula:')}</div>
                          <div>
                            {tx(
                              'CAGR = (Крайна сума / Начална сума)^(1 / Години) - 1',
                              'CAGR = (Ending Value / Beginning Value)^(1 / Years) - 1'
                            )}
                          </div>
                        </div>
                      </div>
                      {/* Triangle tail */}
                      <div className="absolute top-full left-8 -mt-1 w-2.5 h-2.5 bg-card border-r border-b border-border transform rotate-45" />
                    </div>
                  )}
                </div>

                <span className={`font-mono font-black ${annualizedRoiPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {annualizedRoiPct >= 0 ? '+' : ''}{annualizedRoiPct.toFixed(2)}%
                </span>
              </div>

              <div className="flex items-center justify-between px-3.5 py-2.5">
                <span className="font-bold text-ink-faint">
                  {tx('Времетраене (Investment Length):', 'Investment Length:')}
                </span>
                <span className="font-mono font-bold text-ink">
                  {years.toFixed(3)} {tx('години', 'years')}
                </span>
              </div>
            </div>

            {/* Donut Chart Visual Representation */}
            <div className="bg-bg/40 p-3 rounded-2xl border border-border/40 flex items-center justify-around gap-4">
              <div className="relative w-20 h-20 shrink-0">
                <svg viewBox="0 0 36 36" className="w-full h-full transform -rotate-90">
                  <path
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    fill="none"
                    stroke="#3b82f6"
                    strokeWidth="4"
                    strokeDasharray={`${investedSharePct}, 100`}
                  />
                  <path
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    fill="none"
                    stroke="#84cc16"
                    strokeWidth="4"
                    strokeDasharray={`${profitSharePct}, 100`}
                    strokeDashoffset={`-${investedSharePct}`}
                  />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center text-[10px] font-black text-ink font-mono">
                  {roiPct.toFixed(0)}%
                </div>
              </div>

              <div className="space-y-1 text-xs">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-md bg-blue-500 inline-block" />
                  <span className="font-bold text-ink-faint text-[11px]">
                    {tx('Вложени (Invested):', 'Invested:')} {investedSharePct.toFixed(0)}%
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-md bg-lime-500 inline-block" />
                  <span className="font-bold text-ink-faint text-[11px]">
                    {tx('Печалба (Profit):', 'Profit:')} {profitSharePct.toFixed(0)}%
                  </span>
                </div>
              </div>
            </div>

          </div>
        </div>

        {/* Footer Button */}
        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs uppercase flex items-center justify-center gap-1.5 shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
        >
          {tx('Готово', 'Done')}
        </button>

      </div>
    </div>
  );
}
