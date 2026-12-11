import React, { useMemo, useState } from 'react';
import { GAME_DOMAIN_META as GAME_LABELS } from '../../data/gameCatalog';
import type { GameId, OrgMemberRunDetail, ThemeMode } from '../../types/platform';

interface CandidateProgressionChartProps {
  runs: OrgMemberRunDetail[];
  selectedGame: GameId | 'all';
  theme: ThemeMode;
}

function formatRunDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return iso.slice(0, 10);
  }
}

/**
 * Interactive chronological SVG score progression chart showing candidate
 * learning trajectory, consistency band, and per-run metric tooltips.
 */
export const CandidateProgressionChart: React.FC<CandidateProgressionChartProps> = ({
  runs,
  selectedGame,
  theme,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  // Filter and sort chronologically (oldest -> newest)
  const series = useMemo(() => {
    const filtered =
      selectedGame === 'all' ? runs : runs.filter((r) => r.gameId === selectedGame);
    return [...filtered].sort((a, b) => a.completedAt.localeCompare(b.completedAt));
  }, [runs, selectedGame]);

  const stats = useMemo(() => {
    if (series.length === 0) {
      return { avg: 0, peak: 0, delta: 0, stdDev: 0 };
    }
    const scores = series.map((r) => r.score);
    const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
    const peak = Math.max(...scores);
    const delta = series.length >= 2 ? series[series.length - 1].score - series[0].score : 0;
    const variance =
      scores.reduce((acc, s) => acc + Math.pow(s - avg, 2), 0) / scores.length;
    const stdDev = Math.round(Math.sqrt(variance) * 10) / 10;
    return { avg, peak, delta, stdDev };
  }, [series]);

  const width = 560;
  const height = 225;
  const padLeft = 34;
  const padRight = 16;
  const padTop = 20;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { coords, linePath, areaPath, avgY } = useMemo(() => {
    if (series.length === 0) {
      return { coords: [], linePath: '', areaPath: '', avgY: padTop + plotH / 2 };
    }

    const pts = series.map((run, idx) => {
      const ratioX = series.length > 1 ? idx / (series.length - 1) : 0.5;
      const x = padLeft + ratioX * plotW;
      const y = padTop + plotH - (Math.max(0, Math.min(100, run.score)) / 100) * plotH;
      return { x, y, run, idx };
    });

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
    const area =
      pts.length > 1
        ? `${d} L ${pts[pts.length - 1].x.toFixed(2)} ${baseY.toFixed(2)} L ${pts[0].x.toFixed(2)} ${baseY.toFixed(2)} Z`
        : '';

    const ay = padTop + plotH - (stats.avg / 100) * plotH;
    return { coords: pts, linePath: d, areaPath: area, avgY: ay };
  }, [series, plotW, plotH, stats.avg]);

  const strokeColor =
    selectedGame === 'all'
      ? theme === 'dark'
        ? '#34D399'
        : '#10B981'
      : GAME_LABELS[selectedGame].accent;
  const gridColor = theme === 'dark' ? 'rgba(255,255,255,0.07)' : 'rgba(17,19,21,0.06)';
  const labelColor = theme === 'dark' ? '#8E95A0' : '#8A94A6';
  const activePt = hoverIdx !== null && coords[hoverIdx] ? coords[hoverIdx] : null;

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (coords.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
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

  if (series.length === 0) {
    return (
      <div className="h-[260px] rounded-2xl bg-[#F7F9FC] dark:bg-[#1C1C1C] flex flex-col items-center justify-center text-center px-6">
        <p className="text-sm font-medium text-[#111315] dark:text-white">
          No completed runs{selectedGame !== 'all' ? ` in ${GAME_LABELS[selectedGame].title}` : ''} yet
        </p>
        <p className="mt-1 text-xs text-[#6B7280] dark:text-[#9AA0A6]">
          Score progression and consistency metrics appear automatically once the candidate finishes a sprint.
        </p>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col">
      {/* Compact Real Math Progression Metrics */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-[#6B7280] dark:text-[#9AA0A6] mb-3">
        <span>
          Avg <strong className="text-[#111315] dark:text-white">{stats.avg}/100</strong>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          Peak <strong className="text-[#111315] dark:text-white">{stats.peak}/100</strong>
        </span>
        {series.length >= 2 && (
          <>
            <span aria-hidden="true">·</span>
            <span>
              Trend{' '}
              <strong
                className={
                  stats.delta >= 0
                    ? 'text-[#10B981] dark:text-[#34D399]'
                    : 'text-[#D97706] dark:text-[#FBBF24]'
                }
              >
                {stats.delta >= 0 ? '+' : ''}
                {stats.delta} pts
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>Spread ±{stats.stdDev}</span>
          </>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-[215px] overflow-visible select-none"
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setHoverIdx(null)}
        role="img"
        aria-label="Candidate score progression over time"
      >
        <defs>
          <linearGradient id="candidateProgFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity={theme === 'dark' ? 0.28 : 0.22} />
            <stop offset="100%" stopColor={strokeColor} stopOpacity={0.01} />
          </linearGradient>
        </defs>

        {/* Horizontal score grid lines (0, 25, 50, 75, 100) */}
        {[0, 25, 50, 75, 100].map((val) => {
          const y = padTop + plotH - (val / 100) * plotH;
          return (
            <g key={val}>
              <line x1={padLeft} x2={width - padRight} y1={y} y2={y} stroke={gridColor} strokeWidth="1" />
              <text
                x={padLeft - 8}
                y={y + 3.5}
                textAnchor="end"
                fill={labelColor}
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {val}
              </text>
            </g>
          );
        })}

        {/* Subtle dashed candidate average line */}
        <line
          x1={padLeft}
          x2={width - padRight}
          y1={avgY}
          y2={avgY}
          stroke={strokeColor}
          strokeWidth="1"
          strokeDasharray="4 4"
          opacity="0.45"
        />

        {areaPath && <path d={areaPath} fill="url(#candidateProgFill)" />}

        {coords.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke={strokeColor}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Active hover hairline */}
        {activePt && (
          <line
            x1={activePt.x}
            x2={activePt.x}
            y1={padTop}
            y2={padTop + plotH}
            stroke={strokeColor}
            strokeWidth="1"
            strokeDasharray="3 3"
            opacity="0.6"
          />
        )}

        {/* Data points */}
        {coords.map((pt) => {
          const isHovered = hoverIdx === pt.idx;
          const dotColor =
            selectedGame === 'all' ? GAME_LABELS[pt.run.gameId].accent : strokeColor;
          return (
            <circle
              key={pt.run.id}
              cx={pt.x}
              cy={pt.y}
              r={isHovered ? 6 : 3.8}
              fill={theme === 'dark' ? '#202020' : '#FFFFFF'}
              stroke={dotColor}
              strokeWidth={isHovered ? 2.6 : 2}
            />
          );
        })}

        {/* X-Axis start/mid/end dates */}
        {(() => {
          const indices =
            coords.length <= 4
              ? coords.map((_, i) => i)
              : [0, Math.floor((coords.length - 1) / 2), coords.length - 1];
          return indices.map((idx) => {
            const pt = coords[idx];
            if (!pt) return null;
            return (
              <text
                key={`${pt.run.id}-lbl`}
                x={pt.x}
                y={height - 6}
                textAnchor={idx === 0 ? 'start' : idx === coords.length - 1 ? 'end' : 'middle'}
                fill={labelColor}
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {formatRunDate(pt.run.completedAt)}
              </text>
            );
          });
        })()}
      </svg>

      {/* Hover Tooltip */}
      {activePt && (
        <div className="pointer-events-none absolute top-7 right-2 rounded-2xl bg-white/95 dark:bg-[#2B2B2B]/95 border border-[#E8EAED] dark:border-white/12 px-3.5 py-2 shadow-[0_8px_24px_rgba(17,19,21,0.10)] text-xs space-y-0.5">
          <div className="flex items-center gap-2 font-semibold text-[#111315] dark:text-white">
            <span>{GAME_LABELS[activePt.run.gameId].title}</span>
            <span className="font-mono text-[#10B981] dark:text-[#34D399]">
              {activePt.run.score}/100
            </span>
          </div>
          <div className="text-[11px] font-mono text-[#6B7280] dark:text-[#9AA0A6]">
            {formatRunDate(activePt.run.completedAt)} · {activePt.run.milestone}
          </div>
          <div className="text-[11px] text-[#5F6368] dark:text-[#D1D5DB]">
            {activePt.run.primaryMetricLabel}: {activePt.run.primaryMetricValue}
          </div>
        </div>
      )}
    </div>
  );
};
