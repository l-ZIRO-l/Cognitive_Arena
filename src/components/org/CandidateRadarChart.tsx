import React, { useMemo, useState } from 'react';
import type { GameId, ThemeMode } from '../../types/platform';

export interface RadarAxisPoint {
  gameId: GameId;
  label: string;
  domain: string;
  candidateScore: number;
  benchmarkScore: number;
  runsPlayed: number;
  accent: string;
}

interface CandidateRadarChartProps {
  axes: RadarAxisPoint[];
  benchmarkLabel: string;
  theme: ThemeMode;
  hasCandidateRuns: boolean;
}

/**
 * Custom 5-axis SVG Cognitive Profile Radar Chart comparing a candidate's
 * module performance against their Cohort or Organization benchmark average.
 */
export const CandidateRadarChart: React.FC<CandidateRadarChartProps> = ({
  axes,
  benchmarkLabel,
  theme,
  hasCandidateRuns,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const size = 340;
  const cx = size / 2;
  const cy = size / 2 + 4;
  const maxRadius = 112;
  const levels = [20, 40, 60, 80, 100];

  const getPoint = (index: number, value: number, radiusScale = 1) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / axes.length;
    const r = (Math.max(0, Math.min(100, value)) / 100) * maxRadius * radiusScale;
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
    };
  };

  const { ringPolygons, candidatePath, benchmarkPath, candidateCoords, labelCoords } = useMemo(() => {
    const rings = levels.map((lvl) =>
      axes
        .map((_, idx) => {
          const p = getPoint(idx, lvl);
          return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
        })
        .join(' ')
    );

    const cCoords = axes.map((a, idx) => getPoint(idx, a.candidateScore));
    const bCoords = axes.map((a, idx) => getPoint(idx, a.benchmarkScore));
    const lCoords = axes.map((a, idx) => {
      const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / axes.length;
      const lr = maxRadius + 30;
      const x = cx + lr * Math.cos(angle);
      const y = cy + lr * Math.sin(angle);
      let anchor: 'start' | 'middle' | 'end' = 'middle';
      if (Math.cos(angle) > 0.25) anchor = 'start';
      else if (Math.cos(angle) < -0.25) anchor = 'end';
      return { x, y, anchor, axis: a };
    });

    return {
      ringPolygons: rings,
      candidatePath: cCoords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
      benchmarkPath: bCoords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
      candidateCoords: cCoords,
      labelCoords: lCoords,
    };
  }, [axes]);

  const emeraldStroke = theme === 'dark' ? '#34D399' : '#10B981';
  const benchmarkStroke = theme === 'dark' ? '#94A3B8' : '#64748B';
  const gridStroke = theme === 'dark' ? 'rgba(255,255,255,0.09)' : 'rgba(17,19,21,0.08)';
  const labelFill = theme === 'dark' ? '#E5E7EB' : '#1F2937';
  const subLabelFill = theme === 'dark' ? '#9AA0A6' : '#6B7280';

  const hoveredAxis = hoveredIdx !== null ? axes[hoveredIdx] : null;

  return (
    <div className="relative flex flex-col items-center">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="w-full max-w-[350px] h-auto overflow-visible select-none"
        role="img"
        aria-label="Candidate 5-axis cognitive radar chart"
      >
        <defs>
          <radialGradient id="candidateRadarFill" cx="50%" cy="50%" r="55%">
            <stop offset="0%" stopColor={emeraldStroke} stopOpacity={theme === 'dark' ? 0.34 : 0.28} />
            <stop offset="100%" stopColor={emeraldStroke} stopOpacity={theme === 'dark' ? 0.1 : 0.08} />
          </radialGradient>
        </defs>

        {/* Concentric pentagonal rings */}
        {ringPolygons.map((pts, idx) => (
          <polygon
            key={levels[idx]}
            points={pts}
            fill="none"
            stroke={gridStroke}
            strokeWidth={idx === levels.length - 1 ? 1.2 : 0.9}
          />
        ))}

        {/* Scale markers on top vertical spoke */}
        {[40, 80, 100].map((lvl) => {
          const p = getPoint(0, lvl);
          return (
            <text
              key={lvl}
              x={p.x + 5}
              y={p.y + 3}
              fill={subLabelFill}
              fontSize="9"
              fontFamily="JetBrains Mono, monospace"
            >
              {lvl}
            </text>
          );
        })}

        {/* Radial spokes */}
        {axes.map((axis, idx) => {
          const end = getPoint(idx, 100);
          return (
            <line
              key={axis.gameId}
              x1={cx}
              y1={cy}
              x2={end.x}
              y2={end.y}
              stroke={gridStroke}
              strokeWidth="0.9"
            />
          );
        })}

        {/* Benchmark Baseline Polygon (Cohort / Org Avg) */}
        <polygon
          points={benchmarkPath}
          fill={benchmarkStroke}
          fillOpacity={theme === 'dark' ? 0.1 : 0.07}
          stroke={benchmarkStroke}
          strokeWidth="1.5"
          strokeDasharray="4 4"
          strokeLinejoin="round"
        />

        {/* Candidate Emerald Polygon */}
        {hasCandidateRuns && (
          <polygon
            points={candidatePath}
            fill="url(#candidateRadarFill)"
            stroke={emeraldStroke}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
        )}

        {/* Interactive Vertex Points */}
        {candidateCoords.map((pt, idx) => {
          const axis = axes[idx];
          const isHovered = hoveredIdx === idx;
          return (
            <g
              key={axis.gameId}
              onPointerEnter={() => setHoveredIdx(idx)}
              onPointerLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              {/* Generous invisible hover target */}
              <circle cx={pt.x} cy={pt.y} r="14" fill="transparent" />
              {hasCandidateRuns && (
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isHovered ? 6 : 4.2}
                  fill={theme === 'dark' ? '#1E1E1E' : '#FFFFFF'}
                  stroke={axis.runsPlayed > 0 ? emeraldStroke : subLabelFill}
                  strokeWidth={isHovered ? 2.8 : 2.2}
                />
              )}
            </g>
          );
        })}

        {/* Clean Axis Labels + Tabular Scores */}
        {labelCoords.map(({ x, y, anchor, axis }, idx) => (
          <g
            key={axis.gameId}
            onPointerEnter={() => setHoveredIdx(idx)}
            onPointerLeave={() => setHoveredIdx(null)}
            className="cursor-pointer"
          >
            <text
              x={x}
              y={y - 3}
              textAnchor={anchor}
              fill={labelFill}
              fontSize="11.5"
              fontWeight="600"
            >
              {axis.label}
            </text>
            <text
              x={x}
              y={y + 11}
              textAnchor={anchor}
              fill={axis.runsPlayed > 0 ? emeraldStroke : subLabelFill}
              fontSize="10.5"
              fontWeight="600"
              fontFamily="JetBrains Mono, monospace"
            >
              {axis.runsPlayed > 0 ? `${axis.candidateScore}` : '—'}
              {axis.benchmarkScore > 0 ? ` / ${axis.benchmarkScore}` : ''}
            </text>
          </g>
        ))}
      </svg>

      {/* Legend & Interactive Hover Readout */}
      <div className="mt-2 w-full flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7280] dark:text-[#9AA0A6] pt-3 border-t border-[#F1F3F4] dark:border-white/[0.07]">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 rounded-full bg-[#10B981] dark:bg-[#34D399]" />
            <span>Candidate Avg</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0 border-t-2 border-dashed border-[#64748B] dark:border-[#94A3B8]" />
            <span>{benchmarkLabel}</span>
          </span>
        </div>

        {hoveredAxis ? (
          <div className="font-mono tabular-nums text-[11px] text-[#111315] dark:text-white">
            {hoveredAxis.label}:{' '}
            <span className="font-semibold text-[#10B981] dark:text-[#34D399]">
              {hoveredAxis.runsPlayed > 0 ? `${hoveredAxis.candidateScore}/100` : 'Not played'}
            </span>
            {hoveredAxis.runsPlayed > 0 && hoveredAxis.benchmarkScore > 0 && (
              <span className="ml-1.5 text-[#6B7280] dark:text-[#9AA0A6]">
                ({hoveredAxis.candidateScore - hoveredAxis.benchmarkScore >= 0 ? '+' : ''}
                {hoveredAxis.candidateScore - hoveredAxis.benchmarkScore} vs avg)
              </span>
            )}
          </div>
        ) : !hasCandidateRuns ? (
          <span className="text-[11px]">Awaiting first completed assessment</span>
        ) : (
          <span className="text-[11px]">Hover any axis for exact delta</span>
        )}
      </div>
    </div>
  );
};
