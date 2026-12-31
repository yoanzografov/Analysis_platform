import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ExternalLink, Calendar, ShieldCheck, Percent, Loader2, AlertTriangle } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';

export const FOMC_SCHEDULE = [
  { date: new Date('2026-01-28T19:00:00Z'), label: '28 Януари 2026', labelEn: 'Jan 28, 2026', type: 'FOMC Rate Decision' },
  { date: new Date('2026-03-18T18:00:00Z'), label: '18 Март 2026', labelEn: 'Mar 18, 2026', type: 'FOMC Rate Decision & SEP' },
  { date: new Date('2026-04-29T18:00:00Z'), label: '29 Април 2026', labelEn: 'Apr 29, 2026', type: 'FOMC Rate Decision' },
  { date: new Date('2026-06-17T18:00:00Z'), label: '17 Юни 2026', labelEn: 'Jun 17, 2026', type: 'FOMC Rate Decision & SEP' },
  { date: new Date('2026-07-29T18:00:00Z'), label: '29 Юли 2026', labelEn: 'Jul 29, 2026', type: 'FOMC Rate Decision' },
  { date: new Date('2026-09-16T18:00:00Z'), label: '16 Септември 2026', labelEn: 'Sep 16, 2026', type: 'FOMC Rate Decision & SEP' },
  { date: new Date('2026-10-28T18:00:00Z'), label: '28 Октомври 2026', labelEn: 'Oct 28, 2026', type: 'FOMC Rate Decision' },
  { date: new Date('2026-12-09T19:00:00Z'), label: '9 Декември 2026', labelEn: 'Dec 9, 2026', type: 'FOMC Rate Decision & SEP' },
  { date: new Date('2027-01-27T19:00:00Z'), label: '27 Януари 2027', labelEn: 'Jan 27, 2027', type: 'FOMC Rate Decision' },
  { date: new Date('2027-03-17T18:00:00Z'), label: '17 Март 2027', labelEn: 'Mar 17, 2027', type: 'FOMC Rate Decision & SEP' },
  { date: new Date('2027-04-28T18:00:00Z'), label: '28 Април 2027', labelEn: 'Apr 28, 2027', type: 'FOMC Rate Decision' },
  { date: new Date('2027-06-16T18:00:00Z'), label: '16 Юни 2027', labelEn: 'Jun 16, 2027', type: 'FOMC Rate Decision & SEP' },
  { date: new Date('2027-07-28T18:00:00Z'), label: '28 Юли 2027', labelEn: 'Jul 28, 2027', type: 'FOMC Rate Decision' },
  { date: new Date('2027-09-15T18:00:00Z'), label: '15 Септември 2027', labelEn: 'Sep 15, 2027', type: 'FOMC Rate Decision & SEP' },
  { date: new Date('2027-10-27T18:00:00Z'), label: '27 Октомври 2027', labelEn: 'Oct 27, 2027', type: 'FOMC Rate Decision' },
  { date: new Date('2027-12-15T19:00:00Z'), label: '15 Декември 2027', labelEn: 'Dec 15, 2027', type: 'FOMC Rate Decision & SEP' }
];

export function getNextFomcMeeting(now: Date = new Date()) {
  const upcoming = FOMC_SCHEDULE.find(m => m.date.getTime() > now.getTime());
  if (upcoming) return upcoming;
  const fallbackDate = new Date(now.getTime() + 45 * 24 * 3600 * 1000);
  return {
    date: fallbackDate,
    label: fallbackDate.toLocaleDateString('bg-BG'),
    labelEn: fallbackDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    type: 'FOMC Rate Decision',
  };
}

interface FedWatchProbability {
  rangeLabel: string;
  deltaBps: number;
  actionLabel: string;
  probabilityPct: number;
}

interface LiveFedWatchData {
  meetingIso: string;
  meetingLabel: string;
  meetingType: string;
  currentRange: string | null;
  effr: number | null;
  futuresContract: string | null;
  futuresPrice: number | null;
  impliedPostMeetingRate: number | null;
  probabilities: FedWatchProbability[];
  source?: string;
  updatedAt?: string;
}

interface Props {
  onClose: () => void;
}

export default function CmeFedWatchModal({ onClose }: Props) {
  const { tx, isEn } = useLanguage();
  const now = new Date();
  const nextMeeting = getNextFomcMeeting(now);
  const [liveData, setLiveData] = useState<LiveFedWatchData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    const fn = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    fetch('/api/fedwatch')
      .then(res => (res.ok ? res.json() : null))
      .then(json => {
        if (!active) return;
        if (json && !json.error) {
          setLiveData(json);
        } else {
          setError(true);
        }
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const upcomingMeetings = FOMC_SCHEDULE.filter(m => m.date.getTime() > now.getTime());

  return createPortal(
    <div
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      className="fixed inset-0 z-[9999] flex items-center justify-center p-2.5 sm:p-4 bg-black/80 backdrop-blur-md font-sans"
    >
      <div className="w-full max-w-[640px] bg-card border border-border rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92dvh] animate-in fade-in zoom-in-95 duration-150 text-ink">
        
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-4 border-b border-border bg-card shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <img 
              src="https://www.google.com/s2/favicons?domain=cmegroup.com&sz=64" 
              alt="CME Group" 
              className="w-8 h-8 rounded-lg bg-white p-1 shrink-0"
            />
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-ink tracking-tight flex flex-wrap items-center gap-2">
                <span>CME FedWatch Tool</span>
                <span className="text-[10px] font-extrabold bg-indigo-500/20 text-indigo-400 border border-indigo-500/30 px-2 py-0.5 rounded-full uppercase">
                  {tx('Федерален Резерв (FOMC)', 'Federal Reserve (FOMC)')}
                </span>
              </h2>
              <p className="text-xs text-ink-muted truncate">
                {tx('Реални лихвени очаквания от CME 30-Day Fed Funds Futures (ZQ) и FRED', 'Live rate expectations from CME 30-Day Fed Funds Futures (ZQ) & FRED')}
              </p>
            </div>
          </div>
          
          <button 
            onClick={onClose}
            className="p-1.5 hover:bg-card-hover rounded-full transition-colors text-ink-muted hover:text-ink cursor-pointer shrink-0"
            title={tx('Затвори', 'Close')}
          >
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-5 flex-1 min-h-0 overflow-y-auto space-y-4 font-sans text-sm">
          
          {/* Next FOMC Meeting Card */}
          <div className="bg-indigo-500/10 border border-indigo-500/30 rounded-xl p-4 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-indigo-400 uppercase tracking-wider flex items-center gap-1.5">
                <Calendar size={14} className="text-indigo-400" />
                {tx('Следващо заседание на FOMC', 'Next FOMC Meeting')}
              </span>
              <span className="text-xs font-extrabold bg-indigo-500/25 text-indigo-200 border border-indigo-400/40 px-2.5 py-1 rounded-lg">
                {isEn ? nextMeeting.labelEn : (liveData?.meetingLabel || nextMeeting.label)}
              </span>
            </div>
            <p className="text-xs text-ink-muted">
              {tx('Комитетът за отворени пазари (FOMC) обявява решението си за целевия диапазон на основния лихвен процент в САЩ.', 'The Federal Open Market Committee (FOMC) announces its decision on the U.S. federal funds target rate range.')}
            </p>
          </div>

          {/* Live Target Rate Probabilities Box (derived strictly from live FRED + CME ZQ futures) */}
          <div className="flex flex-col gap-2.5 bg-bg/60 border border-border rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2">
              <span className="text-xs font-bold text-ink flex items-center gap-1.5">
                <Percent size={14} className="text-emerald-400" />
                {tx('Очаквана лихва (на живо от ZQ фючърси)', 'Implied Rate Probabilities (Live ZQ Futures)')}
              </span>
              <span className="text-xs text-ink-muted font-mono">
                {tx('Текуща (FRED):', 'Current (FRED):')}{' '}
                <strong className="text-ink">
                  {loading ? '...' : liveData?.currentRange || '—'}
                </strong>
                {liveData?.effr != null && (
                  <span className="text-[10px] text-ink-faint ml-1.5">(EFFR {liveData.effr.toFixed(2)}%)</span>
                )}
              </span>
            </div>

            {loading ? (
              <div className="py-6 flex items-center justify-center gap-2 text-xs text-ink-muted">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
                <span>{tx('Зареждане на реални CME 30-Day Fed Funds Futures (ZQ)...', 'Loading live CME 30-Day Fed Funds Futures (ZQ)...')}</span>
              </div>
            ) : error || !liveData || liveData.probabilities.length === 0 ? (
              <div className="py-4 px-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{tx('В момента няма налични live котировки за CME 30-Day Fed Funds Futures. Проверете директно в cmegroup.com.', 'Live CME 30-Day Fed Funds Futures quotes are currently unavailable. Check cmegroup.com directly.')}</span>
              </div>
            ) : (
              <>
                <div className={`grid grid-cols-1 ${liveData.probabilities.length > 1 ? 'sm:grid-cols-2' : ''} gap-3 pt-1`}>
                  {liveData.probabilities.map((prob, idx) => {
                    const isHike = prob.deltaBps > 0;
                    const isCut = prob.deltaBps < 0;
                    const accentText = isHike ? 'text-rose-400' : isCut ? 'text-emerald-400' : 'text-indigo-400';
                    const accentBar = isHike ? 'bg-rose-500' : isCut ? 'bg-emerald-500' : 'bg-indigo-500';
                    return (
                      <div key={`${prob.rangeLabel}-${idx}`} className="bg-card p-3 rounded-lg border border-border flex flex-col gap-1">
                        <span className="text-[11px] text-ink-muted font-semibold">
                          {prob.actionLabel} ({prob.rangeLabel})
                        </span>
                        <span className={`text-lg font-extrabold font-mono ${accentText}`}>
                          {prob.probabilityPct.toFixed(1)}%
                        </span>
                        <div className="w-full bg-border/50 h-1.5 rounded-full overflow-hidden mt-1">
                          <div
                            className={`${accentBar} h-full rounded-full transition-all duration-300`}
                            style={{ width: `${Math.min(100, Math.max(0, prob.probabilityPct))}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {liveData.futuresContract && liveData.futuresPrice !== null && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/40 text-[10px] font-mono text-ink-faint">
                    <span>
                      {tx('Фючърс:', 'Futures:')} <strong className="text-ink-muted">{liveData.futuresContract}</strong> @{' '}
                      <strong className="text-ink-muted">{liveData.futuresPrice.toFixed(3)}</strong>
                    </span>
                    {liveData.impliedPostMeetingRate !== null && (
                      <span>
                        {tx('Имплицитна лихва след срещата:', 'Implied post-meeting rate:')}{' '}
                        <strong className="text-indigo-400">{liveData.impliedPostMeetingRate.toFixed(2)}%</strong>
                      </span>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Full Schedule of Upcoming Meetings */}
          <div className="flex flex-col gap-2.5">
            <h3 className="text-xs font-extrabold text-ink-muted uppercase tracking-wider flex items-center gap-1.5">
              <ShieldCheck size={14} className="text-indigo-400" />
              {tx('Официален график на предстоящите срещи (2026 - 2027)', 'Official Upcoming FOMC Schedule (2026 - 2027)')}
            </h3>

            <div className="flex flex-col gap-1.5 max-h-[220px] overflow-y-auto pr-1">
              {upcomingMeetings.map((m, idx) => {
                const diffDays = Math.ceil((m.date.getTime() - now.getTime()) / (1000 * 3600 * 24));
                return (
                  <div 
                    key={idx}
                    className={`flex items-center justify-between p-2.5 rounded-xl border text-xs transition-colors ${
                      idx === 0 
                        ? 'bg-indigo-500/10 border-indigo-500/40 text-ink font-bold' 
                        : 'bg-bg/50 border-border text-ink-muted hover:bg-card-hover'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-full bg-indigo-500/20 text-indigo-400 font-mono text-[11px] flex items-center justify-center font-extrabold shrink-0">
                        #{idx + 1}
                      </span>
                      <div className="flex flex-col">
                        <span className="font-extrabold text-ink">{isEn ? m.labelEn : m.label}</span>
                        <span className="text-[10px] text-ink-faint">{m.type}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] font-mono bg-card px-2.5 py-1 rounded-lg border border-border text-indigo-400">
                        {tx(`след ${diffDays} дни`, `in ${diffDays} days`)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="p-3.5 border-t border-border bg-card shrink-0 flex flex-wrap justify-between items-center gap-2 text-xs">
          <a
            href="https://www.cmegroup.com/markets/interest-rates/cme-fedwatch-tool.html"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300 font-bold transition-colors no-underline"
          >
            <ExternalLink size={14} />
            {tx('Отвори официалния CME FedWatch Tool', 'Open Official CME FedWatch Tool')}
          </a>
          <span className="text-[11px] text-ink-faint">
            {tx('Източник: FRED & CME 30-Day Fed Funds Futures', 'Source: FRED & CME 30-Day Fed Funds Futures')}
          </span>
        </div>

      </div>
    </div>,
    document.body
  );
}
