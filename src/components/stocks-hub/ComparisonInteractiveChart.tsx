import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { RefreshCw } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';

export interface SeriesConfig {
  symbol: string;
  color: string;
}

interface ComparisonInteractiveChartProps {
  data: Array<Record<string, any>>;
  series: SeriesConfig[];
  latestValues: Record<string, number | null>;
  formatValue: (val: number | null | undefined, compact?: boolean) => string;
  metricLabel: string;
  isPercentageMetric: boolean;
  showGrid: boolean;
  showEndBadges: boolean;
  logScale: boolean;
  showDots: boolean;
  loading: boolean;
  error: string | null;
}

export default function ComparisonInteractiveChart({
  data,
  series,
  latestValues,
  formatValue,
  metricLabel,
  isPercentageMetric,
  showGrid,
  showEndBadges,
  logScale,
  showDots,
  loading,
  error,
}: ComparisonInteractiveChartProps) {
  const { tx } = useLanguage();
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 760, height: 370 });

  // Hover & Drag-to-Measure state (1:1 GoogleFinanceChart experience)
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [dragStartIndex, setDragStartIndex] = useState<number | null>(null);
  const [dragEndIndex, setDragEndIndex] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Reset drag selection when data or metric changes
  useEffect(() => {
    setDragStartIndex(null);
    setDragEndIndex(null);
    setHoverIndex(null);
    setIsDragging(false);
  }, [data, metricLabel]);

  // Responsive container width
  useEffect(() => {
    const updateDim = () => {
      if (containerRef.current) {
        const w = containerRef.current.clientWidth;
        if (w > 120) {
          setDimensions({ width: w, height: w < 520 ? 310 : 375 });
        }
      }
    };
    updateDim();
    const ro = new ResizeObserver(updateDim);
    if (containerRef.current) ro.observe(containerRef.current);
    window.addEventListener('resize', updateDim);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateDim);
    };
  }, []);

  useEffect(() => {
    if (!isDragging) return;
    const onUp = () => setIsDragging(false);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchend', onUp);
    return () => {
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchend', onUp);
    };
  }, [isDragging]);

  const margin = { top: 20, right: 86, bottom: 26, left: 10 };
  const plotWidth = Math.max(20, dimensions.width - margin.left - margin.right);
  const plotHeight = Math.max(20, dimensions.height - margin.top - margin.bottom);

  // Determine whether log scale can safely apply (all visible points strictly > 0)
  const allNumericValues = useMemo(() => {
    const vals: number[] = [];
    for (const row of data) {
      for (const s of series) {
        const v = row[s.symbol];
        if (typeof v === 'number' && Number.isFinite(v)) vals.push(v);
      }
    }
    return vals;
  }, [data, series]);

  const effectiveLog = logScale && allNumericValues.length > 0 && allNumericValues.every(v => v > 0);

  const { minVal, maxVal, yTicks } = useMemo(() => {
    if (allNumericValues.length === 0) {
      return { minVal: 0, maxVal: 100, yTicks: [0, 25, 50, 75, 100] };
    }
    let min = Math.min(...allNumericValues);
    let max = Math.max(...allNumericValues);
    if (min === max) {
      min = min === 0 ? -1 : min * 0.92;
      max = max === 0 ? 1 : max * 1.08;
    }
    if (effectiveLog) {
      const logMin = Math.log10(min);
      const logMax = Math.log10(max);
      const pad = (logMax - logMin) * 0.08;
      const lo = Math.pow(10, logMin - pad);
      const hi = Math.pow(10, logMax + pad);
      const ticks: number[] = [];
      for (let i = 0; i <= 5; i++) {
        ticks.push(Math.pow(10, logMin - pad + ((logMax - logMin + 2 * pad) * i) / 5));
      }
      return { minVal: lo, maxVal: hi, yTicks: ticks };
    } else {
      const span = max - min;
      const pad = span * 0.08;
      const lo = min - pad;
      const hi = max + pad;
      const ticks: number[] = [];
      for (let i = 0; i <= 5; i++) {
        ticks.push(lo + ((hi - lo) * i) / 5);
      }
      return { minVal: lo, maxVal: hi, yTicks: ticks };
    }
  }, [allNumericValues, effectiveLog]);

  const getX = useCallback(
    (index: number) => {
      if (data.length <= 1) return margin.left + plotWidth / 2;
      return margin.left + (index / (data.length - 1)) * plotWidth;
    },
    [data.length, margin.left, plotWidth]
  );

  const getY = useCallback(
    (val: number) => {
      if (effectiveLog) {
        const lMin = Math.log10(Math.max(1e-9, minVal));
        const lMax = Math.log10(Math.max(1e-9, maxVal));
        const lVal = Math.log10(Math.max(1e-9, val));
        const ratio = (lVal - lMin) / (lMax - lMin || 1);
        return margin.top + plotHeight - ratio * plotHeight;
      }
      const ratio = (val - minVal) / (maxVal - minVal || 1);
      return margin.top + plotHeight - ratio * plotHeight;
    },
    [effectiveLog, minVal, maxVal, margin.top, plotHeight]
  );

  const getIndexFromClientX = useCallback(
    (clientX: number) => {
      if (!containerRef.current || data.length === 0) return 0;
      const rect = containerRef.current.getBoundingClientRect();
      const relX = clientX - rect.left - margin.left;
      const clamped = Math.max(0, Math.min(plotWidth, relX));
      return Math.round((clamped / (plotWidth || 1)) * (data.length - 1));
    },
    [data.length, margin.left, plotWidth]
  );

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!data.length) return;
    const idx = getIndexFromClientX(e.clientX);
    setDragStartIndex(idx);
    setDragEndIndex(idx);
    setHoverIndex(idx);
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!data.length) return;
    const idx = getIndexFromClientX(e.clientX);
    setHoverIndex(idx);
    if (isDragging) setDragEndIndex(idx);
  };

  const handlePointerUp = () => {
    if (isDragging) {
      setIsDragging(false);
      if (dragStartIndex !== null && dragEndIndex !== null && Math.abs(dragEndIndex - dragStartIndex) < 2) {
        setDragStartIndex(null);
        setDragEndIndex(null);
      }
    }
  };

  // Drag-to-measure stats for ALL compared series
  const dragStats = useMemo(() => {
    if (dragStartIndex === null || dragEndIndex === null || dragStartIndex === dragEndIndex || data.length === 0) {
      return null;
    }
    const startIdx = Math.max(0, Math.min(dragStartIndex, dragEndIndex));
    const endIdx = Math.min(data.length - 1, Math.max(dragStartIndex, dragEndIndex));
    const startDate = data[startIdx]?.date;
    const endDate = data[endIdx]?.date;

    const perSeries = series.map(s => {
      const v0 = data[startIdx]?.[s.symbol];
      const v1 = data[endIdx]?.[s.symbol];
      if (typeof v0 !== 'number' || typeof v1 !== 'number') {
        return { ...s, deltaText: '—', positive: true };
      }
      if (isPercentageMetric) {
        // Difference in percentage points (or true compounded return if Total Return / Stock Price %)
        const compounded = (100 + v0) > 0 ? (((100 + v1) / (100 + v0)) - 1) * 100 : (v1 - v0);
        const diff = metricLabel.includes('Return') || metricLabel.includes('Price (%)') ? compounded : (v1 - v0);
        return {
          ...s,
          deltaText: `${diff >= 0 ? '+' : ''}${diff.toFixed(2)}%`,
          positive: diff >= 0,
        };
      }
      const pct = v0 !== 0 ? ((v1 - v0) / Math.abs(v0)) * 100 : 0;
      return {
        ...s,
        deltaText: `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`,
        positive: pct >= 0,
      };
    });

    return { startIdx, endIdx, startDate, endDate, perSeries };
  }, [dragStartIndex, dragEndIndex, data, series, isPercentageMetric, metricLabel]);

  // Build SVG polyline paths (and area path when single series)
  const paths = useMemo(() => {
    return series.map(s => {
      const segs: string[] = [];
      let started = false;
      let firstX = 0;
      let lastX = 0;
      let lastY = 0;
      let lastVal: number | null = null;
      const dotPts: Array<{ x: number; y: number; v: number }> = [];

      for (let i = 0; i < data.length; i++) {
        const v = data[i][s.symbol];
        if (typeof v !== 'number' || !Number.isFinite(v)) continue;
        const x = getX(i);
        const y = getY(v);
        if (!started) {
          segs.push(`M ${x.toFixed(1)} ${y.toFixed(1)}`);
          firstX = x;
          started = true;
        } else {
          segs.push(`L ${x.toFixed(1)} ${y.toFixed(1)}`);
        }
        lastX = x;
        lastY = y;
        lastVal = v;
        if (showDots || data.length <= 16) {
          dotPts.push({ x, y, v });
        }
      }

      const d = segs.join(' ');
      const baseBottom = margin.top + plotHeight;
      const areaD =
        series.length === 1 && started
          ? `${d} L ${lastX.toFixed(1)} ${baseBottom} L ${firstX.toFixed(1)} ${baseBottom} Z`
          : '';

      return { ...s, d, areaD, lastX, lastY, lastVal, dotPts };
    });
  }, [series, data, getX, getY, showDots, margin.top, plotHeight]);

  // Anti-overlap right-axis end-value badge positions (exact GoogleFinanceChart / StockAnalysis polish!)
  const rightBadges = useMemo(() => {
    if (!showEndBadges) return [];
    const items = paths
      .map(p => {
        const v = p.lastVal ?? latestValues[p.symbol] ?? null;
        if (v == null || !Number.isFinite(v)) return null;
        return {
          symbol: p.symbol,
          color: p.color,
          val: v,
          rawY: getY(v),
          y: getY(v),
          label: formatValue(v, true),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => a.rawY - b.rawY);

    const minGap = 21;
    for (let i = 1; i < items.length; i++) {
      if (items[i].y - items[i - 1].y < minGap) {
        items[i].y = items[i - 1].y + minGap;
      }
    }
    const maxY = margin.top + plotHeight - 4;
    if (items.length > 0 && items[items.length - 1].y > maxY) {
      items[items.length - 1].y = maxY;
      for (let i = items.length - 2; i >= 0; i--) {
        if (items[i + 1].y - items[i].y < minGap) {
          items[i].y = items[i + 1].y - minGap;
        }
      }
    }
    return items;
  }, [showEndBadges, paths, latestValues, getY, formatValue, margin.top, plotHeight]);

  // X-axis evenly spaced date ticks
  const xTicks = useMemo(() => {
    if (data.length === 0) return [];
    const targetCount = dimensions.width < 520 ? 4 : 7;
    if (data.length <= targetCount) {
      return data.map((row, idx) => ({ idx, label: row.date.slice(0, 7) }));
    }
    const ticks: Array<{ idx: number; label: string }> = [];
    const spanYears =
      (Date.parse(data[data.length - 1].date) - Date.parse(data[0].date)) / (365.25 * 86400_000);
    for (let i = 0; i < targetCount; i++) {
      const idx = Math.round((i / (targetCount - 1)) * (data.length - 1));
      const d = data[idx]?.date || '';
      const label =
        spanYears >= 3
          ? d.slice(0, 4)
          : new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
      ticks.push({ idx, label });
    }
    return ticks;
  }, [data, dimensions.width]);

  const hoverRow = hoverIndex !== null ? data[hoverIndex] : null;
  const hoverX = hoverIndex !== null ? getX(hoverIndex) : 0;
  const zeroY = !effectiveLog && minVal < 0 && maxVal > 0 ? getY(0) : null;

  return (
    <div ref={containerRef} className="relative w-full select-none">
      {/* Drag-to-Measure Banner (just like Stocks chart!) */}
      {dragStats && (
        <div className="mx-4 mb-2 px-3 py-1.5 rounded-lg border border-indigo-500/35 bg-indigo-500/10 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono text-[11px] font-bold text-ink-muted">
              {dragStats.startDate} → {dragStats.endDate}:
            </span>
            {dragStats.perSeries.map(ps => (
              <span key={ps.symbol} className="inline-flex items-center gap-1 font-mono font-black text-[11px]">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: ps.color }} />
                <span className="text-ink">{ps.symbol}</span>
                <span className={ps.positive ? 'text-emerald-400' : 'text-rose-400'}>{ps.deltaText}</span>
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setDragStartIndex(null);
              setDragEndIndex(null);
            }}
            className="text-[11px] font-bold text-ink-muted hover:text-ink cursor-pointer px-1.5"
            title={tx('Изчисти измерването', 'Clear measurement')}
          >
            ✕ {tx('Изчисти', 'Clear')}
          </button>
        </div>
      )}

      <div className="relative w-full" style={{ height: dimensions.height }}>
        {loading && (
          <div className="absolute inset-0 z-20 flex items-center justify-center gap-2 text-xs font-semibold text-ink-faint bg-card/70 backdrop-blur-2xs rounded-lg">
            <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" />
            <span>{tx(`Зареждане на ${metricLabel}...`, `Loading ${metricLabel}...`)}</span>
          </div>
        )}

        {!loading && error ? (
          <div className="h-full flex items-center justify-center text-xs text-amber-400">{error}</div>
        ) : !loading && data.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-ink-muted text-center px-6">
            {tx(`Няма налични исторически данни за „${metricLabel}“ за избраните активи.`, `No historical data available for "${metricLabel}" for the selected assets.`)}
          </div>
        ) : (
          <>
            <svg
              width={dimensions.width}
              height={dimensions.height}
              className="w-full h-full cursor-crosshair touch-none overflow-visible"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={() => {
                if (!isDragging) setHoverIndex(null);
              }}
            >
              <defs>
                {series.length === 1 && (
                  <linearGradient id="cmpAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={series[0].color} stopOpacity={0.22} />
                    <stop offset="80%" stopColor={series[0].color} stopOpacity={0.03} />
                    <stop offset="100%" stopColor={series[0].color} stopOpacity={0} />
                  </linearGradient>
                )}
              </defs>

              {/* Horizontal Dashed Gridlines + Right Y-Axis Labels */}
              {yTicks.map((tickVal, idx) => {
                const y = getY(tickVal);
                return (
                  <g key={idx}>
                    {showGrid && (
                      <line
                        x1={margin.left}
                        y1={y}
                        x2={margin.left + plotWidth}
                        y2={y}
                        stroke="currentColor"
                        className="text-border/60"
                        strokeDasharray="2 3"
                      />
                    )}
                    <text
                      x={margin.left + plotWidth + 8}
                      y={y + 3.5}
                      fill="currentColor"
                      className="text-ink-faint"
                      fontSize={10.5}
                      fontWeight={500}
                      fontFamily="monospace"
                    >
                      {formatValue(tickVal, true)}
                    </text>
                  </g>
                );
              })}

              {/* 0% Zero Baseline */}
              {zeroY !== null && (
                <line
                  x1={margin.left}
                  y1={zeroY}
                  x2={margin.left + plotWidth}
                  y2={zeroY}
                  stroke="currentColor"
                  className="text-ink-faint/50"
                  strokeWidth={1}
                  strokeDasharray="4 3"
                />
              )}

              {/* Bottom Baseline */}
              <line
                x1={margin.left}
                y1={margin.top + plotHeight}
                x2={margin.left + plotWidth}
                y2={margin.top + plotHeight}
                stroke="currentColor"
                className="text-border/80"
              />

              {/* X-Axis Dates */}
              {xTicks.map((t, i) => (
                <text
                  key={`${t.idx}-${i}`}
                  x={getX(t.idx)}
                  y={margin.top + plotHeight + 17}
                  textAnchor={i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle'}
                  fill="currentColor"
                  className="text-ink-faint"
                  fontSize={10.5}
                  fontWeight={500}
                  fontFamily="monospace"
                >
                  {t.label}
                </text>
              ))}

              {/* Drag-to-Measure Shaded Selection Zone */}
              {dragStats && (
                <g>
                  <rect
                    x={getX(dragStats.startIdx)}
                    y={margin.top}
                    width={Math.max(2, getX(dragStats.endIdx) - getX(dragStats.startIdx))}
                    height={plotHeight}
                    fill="#6366f1"
                    fillOpacity={0.14}
                  />
                  <line
                    x1={getX(dragStats.startIdx)}
                    y1={margin.top}
                    x2={getX(dragStats.startIdx)}
                    y2={margin.top + plotHeight}
                    stroke="#6366f1"
                    strokeWidth={1.5}
                    strokeDasharray="3 2"
                  />
                  <line
                    x1={getX(dragStats.endIdx)}
                    y1={margin.top}
                    x2={getX(dragStats.endIdx)}
                    y2={margin.top + plotHeight}
                    stroke="#6366f1"
                    strokeWidth={1.5}
                    strokeDasharray="3 2"
                  />
                </g>
              )}

              {/* Single-Series Soft Gradient Fill */}
              {paths.map(p => (p.areaD ? <path key={`area-${p.symbol}`} d={p.areaD} fill="url(#cmpAreaGrad)" /> : null))}

              {/* Crisp Series Lines + Optional Dots */}
              {paths.map(p => (
                <g key={p.symbol}>
                  {p.d && (
                    <path
                      d={p.d}
                      fill="none"
                      stroke={p.color}
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  {p.dotPts.map((pt, idx) => (
                    <circle key={idx} cx={pt.x} cy={pt.y} r={3} fill={p.color} stroke="#0f172a" strokeWidth={1} />
                  ))}
                </g>
              ))}

              {/* Right-Axis Colored End-Value Badges positioned at line endpoints */}
              {rightBadges.map(b => (
                <g key={`badge-${b.symbol}`} transform={`translate(${margin.left + plotWidth + 4}, ${b.y - 9.5})`}>
                  <rect width={78} height={19} rx={4} fill={b.color} />
                  <text
                    x={39}
                    y={13}
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize={10}
                    fontWeight="bold"
                    fontFamily="monospace"
                  >
                    {b.label}
                  </text>
                </g>
              ))}

              {/* Vertical Hover Crosshair + Snapping Glowing Dots */}
              {hoverRow && (
                <g className="pointer-events-none">
                  <line
                    x1={hoverX}
                    y1={margin.top}
                    x2={hoverX}
                    y2={margin.top + plotHeight}
                    stroke="currentColor"
                    className="text-ink-muted/60"
                    strokeWidth={1}
                    strokeDasharray="3 3"
                  />
                  {series.map(s => {
                    const v = hoverRow[s.symbol];
                    if (typeof v !== 'number' || !Number.isFinite(v)) return null;
                    const cy = getY(v);
                    return (
                      <g key={`dot-${s.symbol}`}>
                        <circle cx={hoverX} cy={cy} r={6} fill={s.color} fillOpacity={0.22} />
                        <circle cx={hoverX} cy={cy} r={3.5} fill={s.color} stroke="#ffffff" strokeWidth={1.5} />
                      </g>
                    );
                  })}
                </g>
              )}
            </svg>

            {/* Floating Dark Glass Tooltip (1:1 Stocks style) */}
            {hoverRow && (
              <div
                className="pointer-events-none absolute top-3 z-30 rounded-xl border border-indigo-500/35 bg-stone-950/95 backdrop-blur-md shadow-2xl px-3 py-2 text-xs space-y-1 min-w-[165px]"
                style={{
                  left: hoverX > plotWidth * 0.62 ? Math.max(10, hoverX - 188) : Math.min(dimensions.width - 190, hoverX + 14),
                }}
              >
                <div className="font-mono text-[11px] font-bold text-stone-400 border-b border-stone-800 pb-1">
                  {hoverRow.date}
                </div>
                {series.map(s => {
                  const v = hoverRow[s.symbol];
                  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
                  return (
                    <div key={s.symbol} className="flex items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-1.5 font-mono font-bold text-stone-200">
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                        {s.symbol}
                      </span>
                      <span className="font-mono font-black text-white">{formatValue(v)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* Subtle Drag Hint Footer */}
      {!dragStats && data.length > 2 && (
        <div className="px-4 pb-2.5 text-[10px] text-ink-faint text-right">
          💡 {tx('Кликни и влачи върху графиката, за да измериш точната промяна между две дати', 'Click and drag across the chart to measure exact change between two dates')}
        </div>
      )}
    </div>
  );
}
