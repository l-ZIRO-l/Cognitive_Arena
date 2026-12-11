import React, { useId, useMemo, useState } from 'react';
import type { OwnerActivityPoint, ThemeMode } from '../../types/platform';

interface ActivityAreaChartProps {
  points: OwnerActivityPoint[];
  theme: ThemeMode;
  ariaLabel?: string;
  heightClassName?: string;
  /** Optional custom content inside the point-anchored popover (e.g., timestamped per-game runs). */
  renderTooltip?: (point: OwnerActivityPoint) => React.ReactNode;
}

/**
 * Smooth, responsive curved-path SVG area chart in luminous emerald-mint,
 * with a dynamic floating popover anchored directly over the hovered day.
 */
export const ActivityAreaChart: React.FC<ActivityAreaChartProps> = ({
  points,
  theme,
  ariaLabel = 'Assessment run activity chart',
  heightClassName = 'h-[210px] sm:h-[230px]',
  renderTooltip,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const gradientId = useId().replace(/:/g, '');

  const width = 920;
  const height = 220;
  const padLeft = 14;
  const padRight = 14;
  const padTop = 26;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { coords, linePath, areaPath, tickIndices } = useMemo(() => {
    const safePoints = points.length > 0 ? points : [{ date: '', label: 'Today', runs: 0 }];
    const maxVal = Math.max(4, ...safePoints.map((p) => p.runs));

    const pts = safePoints.map((p, idx) => {
      const ratioX = safePoints.length > 1 ? idx / (safePoints.length - 1) : 0.5;
      const x = padLeft + ratioX * plotW;
      const y = padTop + plotH - (p.runs / maxVal) * plotH;
      return { x, y, ...p };
    });

    // Smooth monotone-clamped cubic spline segments
    let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];

      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = Math.min(padTop + plotH, Math.max(padTop, p1.y + (p2.y - p0.y) / 6));
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = Math.min(padTop + plotH, Math.max(padTop, p2.y - (p3.y - p1.y) / 6));

      d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
    }

    const baseY = padTop + plotH;
    const area = `${d} L ${pts[pts.length - 1].x.toFixed(2)} ${baseY.toFixed(2)} L ${pts[0].x.toFixed(2)} ${baseY.toFixed(2)} Z`;

    const desiredTicks = Math.min(7, pts.length);
    const ticks: number[] = [];
    if (pts.length <= desiredTicks) {
      for (let i = 0; i < pts.length; i++) ticks.push(i);
    } else {
      for (let t = 0; t < desiredTicks; t++) {
        ticks.push(Math.round((t * (pts.length - 1)) / (desiredTicks - 1)));
      }
    }

    return { coords: pts, linePath: d, areaPath: area, tickIndices: ticks };
  }, [points, plotW, plotH]);

  const activePoint = hoverIdx !== null && coords[hoverIdx] ? coords[hoverIdx] : null;
  const strokeColor = theme === 'dark' ? '#34D399' : '#10B981';
  const gridColor = theme === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(17,19,21,0.05)';
  const labelColor = theme === 'dark' ? '#8E95A0' : '#8A94A6';

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || coords.length === 0) return;
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    let nearest = 0;
    let minDist = Infinity;
    for (let i = 0; i < coords.length; i++) {
      const dist = Math.abs(coords[i].x - relX);
      if (dist < minDist) {
        minDist = dist;
        nearest = i;
      }
    }
    setHoverIdx(nearest);
  };

  // Compute smart anchored popover placement directly over the hovered day
  const popoverPlacement = useMemo(() => {
    if (!activePoint) return null;
    const leftPct = (activePoint.x / width) * 100;
    const topPct = (activePoint.y / height) * 100;
    const placeBelow = activePoint.y < 72;

    let translateX = '-50%';
    if (leftPct < 15) translateX = '-10%';
    else if (leftPct > 85) translateX = '-90%';

    const translateY = placeBelow ? '14px' : 'calc(-100% - 14px)';

    return {
      left: `${leftPct.toFixed(2)}%`,
      top: `${topPct.toFixed(2)}%`,
      transform: `translate(${translateX}, ${translateY})`,
    };
  }, [activePoint, width, height]);

  return (
    <div className="relative w-full select-none">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className={`w-full ${heightClassName} overflow-visible`}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setHoverIdx(null)}
        role="img"
        aria-label={ariaLabel}
      >
        <defs>
          <linearGradient id={`emeraldFill-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity={theme === 'dark' ? 0.28 : 0.24} />
            <stop offset="100%" stopColor={strokeColor} stopOpacity={0.01} />
          </linearGradient>
        </defs>

        {/* Subtle horizontal baseline grid */}
        {[0, 0.33, 0.66, 1].map((frac) => {
          const y = padTop + plotH * frac;
          return (
            <line
              key={frac}
              x1={padLeft}
              x2={width - padRight}
              y1={y}
              y2={y}
              stroke={gridColor}
              strokeWidth="1"
            />
          );
        })}

        {/* Soft luminous area fill */}
        <path d={areaPath} fill={`url(#emeraldFill-${gradientId})`} />

        {/* Crisp emerald curve */}
        <path
          d={linePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Subtle dots for active days when viewing compact timelines */}
        {coords.length <= 35 &&
          coords.map((pt, idx) =>
            pt.runs > 0 && idx !== hoverIdx ? (
              <circle
                key={`${pt.date}-dot-${idx}`}
                cx={pt.x}
                cy={pt.y}
                r="2.8"
                fill={strokeColor}
                opacity="0.7"
              />
            ) : null
          )}

        {/* Interactive hover guide & focal marker */}
        {activePoint && (
          <g>
            <line
              x1={activePoint.x}
              x2={activePoint.x}
              y1={padTop}
              y2={padTop + plotH}
              stroke={strokeColor}
              strokeWidth="1"
              strokeDasharray="3 3"
              opacity="0.65"
            />
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r="9"
              fill={strokeColor}
              opacity="0.16"
            />
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r="5.5"
              fill={theme === 'dark' ? '#222222' : '#FFFFFF'}
              stroke={strokeColor}
              strokeWidth="2.5"
            />
          </g>
        )}

        {/* X-Axis date labels */}
        {tickIndices.map((idx) => {
          const pt = coords[idx];
          if (!pt) return null;
          return (
            <text
              key={`${pt.date}-${idx}`}
              x={pt.x}
              y={height - 6}
              textAnchor={idx === 0 ? 'start' : idx === coords.length - 1 ? 'end' : 'middle'}
              fill={labelColor}
              fontSize="11"
              fontFamily="JetBrains Mono, monospace"
            >
              {pt.label}
            </text>
          );
        })}
      </svg>

      {/* Point-anchored floating popover directly over the hovered day */}
      {activePoint && popoverPlacement && (
        <div
          style={popoverPlacement}
          className="pointer-events-none absolute z-30 rounded-2xl bg-white/96 dark:bg-[#262626]/96 backdrop-blur-md border border-[#E5E8EE] dark:border-white/[0.14] shadow-[0_12px_32px_rgba(17,19,21,0.14)] dark:shadow-[0_14px_36px_rgba(0,0,0,0.45)] transition-[left,top] duration-75"
        >
          {renderTooltip ? (
            renderTooltip(activePoint)
          ) : (
            <div className="px-3.5 py-2 flex items-center gap-2 text-xs whitespace-nowrap">
              <span className="w-2 h-2 rounded-full bg-[#10B981] shrink-0" />
              <span className="text-[#5F6368] dark:text-[#9AA0A6] font-mono">
                {activePoint.label}
              </span>
              <span aria-hidden="true" className="text-[#DADCE0] dark:text-white/20">
                ·
              </span>
              <span className="font-mono font-semibold tabular-nums text-[#111315] dark:text-white">
                {activePoint.runs} {activePoint.runs === 1 ? 'run' : 'runs'}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
