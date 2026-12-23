import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { MetricTooltipEntry } from '../data/statisticsTooltips';

interface Props {
  label: string;
  tooltip: MetricTooltipEntry | null;
  liveFormulaHint?: string;
  allowClickBubble?: boolean;
}

export default function MetricTooltipLabel({ label, tooltip, liveFormulaHint, allowClickBubble = false }: Props) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; placement: 'top' | 'bottom' } | null>(null);
  const triggerRef = useRef<HTMLSpanElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);

  const cancelClose = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const scheduleClose = () => {
    cancelClose();
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
    }, 80);
  };

  const computePosition = () => {
    if (!triggerRef.current || typeof window === 'undefined') return;
    const rect = triggerRef.current.getBoundingClientRect();
    const popWidth = Math.min(340, window.innerWidth - 24);
    const estHeight = 180;
    const spaceAbove = rect.top;
    const placement: 'top' | 'bottom' = spaceAbove > estHeight ? 'top' : 'bottom';
    const rawLeft = rect.left;
    const clampedLeft = Math.max(12, Math.min(rawLeft, window.innerWidth - popWidth - 12));
    const top = placement === 'top' ? rect.top - 10 : rect.bottom + 10;
    setCoords({ top, left: clampedLeft, placement });
  };

  const handleOpen = () => {
    cancelClose();
    computePosition();
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const onScrollOrResize = () => computePosition();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        popoverRef.current &&
        !popoverRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, [open]);

  useEffect(() => () => cancelClose(), []);

  if (!tooltip) {
    return <span>{label}</span>;
  }

  const displayFormula = tooltip.formula || liveFormulaHint;

  return (
    <>
      <span
        ref={triggerRef}
        tabIndex={0}
        onMouseEnter={handleOpen}
        onMouseLeave={scheduleClose}
        onFocus={handleOpen}
        onBlur={scheduleClose}
        onClick={(e) => {
          if (allowClickBubble) {
            setOpen(false);
            return;
          }
          e.stopPropagation();
          if (open) {
            setOpen(false);
          } else {
            handleOpen();
          }
        }}
        className="inline-flex items-center gap-1 underline decoration-dotted decoration-ink-faint/60 underline-offset-[3px] hover:text-indigo-400 hover:decoration-indigo-400 transition-colors cursor-pointer focus:outline-none focus:text-indigo-400"
      >
        {label}
      </span>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="tooltip"
            onMouseEnter={cancelClose}
            onMouseLeave={scheduleClose}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: Math.min(340, window.innerWidth - 24),
              transform: coords.placement === 'top' ? 'translateY(-100%)' : 'translateY(0)',
            }}
            className="z-[9999] rounded-xl border border-indigo-500/35 bg-card/98 backdrop-blur-md shadow-2xl p-3.5 text-left pointer-events-auto animate-in fade-in zoom-in-95 duration-120"
          >
            <div className="text-[13px] font-black text-ink tracking-tight leading-snug">
              {tooltip.title}
            </div>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-muted font-normal">
              {tooltip.description}
            </p>
            {displayFormula && (
              <div className="mt-2.5 px-2.5 py-2 rounded-lg bg-bg/90 border border-border/80 font-mono text-[10.5px] leading-relaxed text-indigo-400 font-semibold break-words">
                {displayFormula}
              </div>
            )}
            {liveFormulaHint && tooltip.formula && liveFormulaHint !== tooltip.formula && (
              <div className="mt-1.5 text-[10px] font-mono text-ink-faint leading-snug">
                {liveFormulaHint}
              </div>
            )}
            {tooltip.note && (
              <p className="mt-2 pt-2 border-t border-border/50 text-[10.5px] text-ink-faint leading-snug">
                {tooltip.note}
              </p>
            )}
          </div>,
          document.body
        )}
    </>
  );
}
