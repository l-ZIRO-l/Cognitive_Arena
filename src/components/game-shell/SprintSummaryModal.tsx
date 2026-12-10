import React from 'react';
import { Award, LayoutGrid, RotateCcw, Trophy } from 'lucide-react';
import type { GameStats } from '../../types/platform';
import { getCapabilityBand } from '../../utils/scoring';
import type { SummaryKpiItem, SummaryTableConfig } from './types';

interface SprintSummaryModalProps {
  titleId: string;
  title: string;
  subtitle: string;
  score: number;
  isNewBest: boolean;
  /** Additional 3 KPI cards displayed beside the unified Score/100 + Capability Band card. */
  kpis: SummaryKpiItem[];
  gameStats: GameStats;
  /** Optional custom game-specific breakdown rendered between the KPIs and Personal Best bar. */
  extraContent?: React.ReactNode;
  /** If provided, renders the Recent Runs table with these column labels. */
  tableConfig?: SummaryTableConfig;
  onPlayAgain: () => void;
  onBackToHub: () => void;
}

/**
 * Shared End-of-Sprint Evaluation modal used across all 5 cognitive challenges.
 * Standardizes the 0–100 score + Capability Band readout, Personal Best bar,
 * Recent Runs history table, and Play Again / Games Hub actions.
 */
export const SprintSummaryModal: React.FC<SprintSummaryModalProps> = ({
  titleId,
  title,
  subtitle,
  score,
  isNewBest,
  kpis,
  gameStats,
  extraContent,
  tableConfig,
  onPlayAgain,
  onBackToHub,
}) => {
  const band = getCapabilityBand(score);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#202124]/45 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className="w-full max-w-[540px] bg-white rounded-2xl border border-[#DADCE0] shadow-2xl overflow-hidden my-auto">
        <div className="px-7 pt-7 pb-5 border-b border-[#F1F3F4]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs text-[#5F6368]">{subtitle}</div>
              <h2
                id={titleId}
                className="mt-0.5 text-2xl font-bold text-[#202124] tracking-tight"
              >
                {title}
              </h2>
            </div>
            {isNewBest && (
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1E8E3E] shrink-0">
                <Trophy className="w-4 h-4" aria-hidden="true" />
                <span>New Best</span>
              </div>
            )}
          </div>
        </div>

        <div className="px-7 py-6">
          {/* Unified 4-card KPI strip: Normalized Score/100 + 3 game-specific metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <div className="text-xs text-[#5F6368]">Score</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#202124]">
                {score}
                <span className="text-sm font-normal text-[#5F6368]">/100</span>
              </div>
              <div className={`mt-0.5 text-[11px] font-semibold ${band.colorClass}`}>
                {band.label}
              </div>
            </div>

            {kpis.map((kpi) => (
              <div key={kpi.label}>
                <div className="text-xs text-[#5F6368]">{kpi.label}</div>
                <div
                  className={
                    kpi.valueClassName ??
                    'mt-1 text-2xl font-bold font-mono tabular-nums text-[#202124]'
                  }
                >
                  {kpi.value}
                </div>
                {kpi.subtext && (
                  <div className="mt-0.5 text-[11px] font-mono tabular-nums text-[#5F6368]">
                    {kpi.subtext}
                  </div>
                )}
              </div>
            ))}
          </div>

          {extraContent}

          {/* Personal Best & Run Count strip */}
          <div className="mt-5 pt-4 border-t border-[#F1F3F4] flex items-center justify-between text-xs text-[#5F6368]">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#3C4043]">
              <Award className="w-4 h-4 text-[#E37400]" aria-hidden="true" />
              Personal Best:{' '}
              <strong className="font-mono tabular-nums">{gameStats.bestScore}/100</strong>
            </span>
            <span className="font-mono tabular-nums">
              Peak {gameStats.highestMilestone} · {gameStats.runsPlayed}{' '}
              {gameStats.runsPlayed === 1 ? 'run' : 'runs'}
            </span>
          </div>

          {/* Recent Runs Table */}
          {tableConfig && gameStats.recentRuns.length > 0 && (
            <div className="mt-5">
              <div className="text-xs font-semibold text-[#3C4043] mb-2">Recent Runs</div>
              <div className="border border-[#E8EAED] rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8F9FA] text-[#5F6368] border-b border-[#E8EAED]">
                    <tr>
                      <th className="py-2 px-3 font-medium">Date</th>
                      <th className="py-2 px-3 font-medium text-right">
                        {tableConfig.primaryHeader}
                      </th>
                      <th className="py-2 px-3 font-medium text-right">
                        {tableConfig.secondaryHeader}
                      </th>
                      <th className="py-2 px-3 font-medium text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F3F4] font-mono tabular-nums">
                    {gameStats.recentRuns.slice(0, 4).map((run) => (
                      <tr key={run.id} className="text-[#202124]">
                        <td className="py-2 px-3 font-sans text-[#5F6368]">
                          {new Date(run.completedAt).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="py-2 px-3 text-right">{run.primaryMetricValue}</td>
                        <td
                          className={`py-2 px-3 text-right ${
                            tableConfig.secondarySans ? 'font-sans' : ''
                          }`}
                        >
                          {run.secondaryMetricValue}
                        </td>
                        <td className="py-2 px-3 text-right font-semibold">{run.score}/100</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Primary Actions */}
          <div className="mt-6 flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={onPlayAgain}
              className="flex-1 h-11 px-5 rounded-lg bg-[#1A73E8] hover:bg-[#1765CC] text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Play Again</span>
            </button>
            <button
              type="button"
              onClick={onBackToHub}
              className="h-11 px-5 rounded-lg bg-white hover:bg-[#F8F9FA] text-[#3C4043] border border-[#DADCE0] text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <LayoutGrid className="w-4 h-4" aria-hidden="true" />
              <span>Games Hub</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
