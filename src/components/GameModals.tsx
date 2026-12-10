import React from 'react';
import { Award, CheckCircle2, LayoutGrid, Play, RotateCcw, Trophy } from 'lucide-react';
import type { LevelClearSummary } from '../types/game';
import type { UserAccountProfile } from '../types/platform';
import { getCapabilityBand } from '../utils/scoring';

interface PauseOverlayProps {
  levelNumber: number;
  levelName: string;
  onResume: () => void;
  onRestartRun: () => void;
  onBackToHub: () => void;
}

export const PauseOverlay: React.FC<PauseOverlayProps> = ({
  levelNumber,
  levelName,
  onResume,
  onRestartRun,
  onBackToHub,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 bg-[#202124]/45 backdrop-blur-md flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-title"
    >
      <div className="w-full max-w-[380px] bg-white rounded-2xl border border-[#DADCE0] shadow-xl p-7 text-center">
        <div className="text-xs font-medium text-[#5F6368] font-mono tabular-nums">
          Level {levelNumber} · {levelName}
        </div>
        <h2 id="pause-title" className="mt-1.5 text-2xl font-bold text-[#202124] tracking-tight">
          Challenge Paused
        </h2>
        <p className="mt-2 text-sm text-[#5F6368]">
          The timer is paused and the puzzle board is hidden until you resume.
        </p>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full h-11 px-5 rounded-lg bg-[#1A73E8] hover:bg-[#1765CC] text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current" aria-hidden="true" />
            <span>Resume Challenge</span>
          </button>
          <button
            type="button"
            onClick={onRestartRun}
            className="w-full h-11 px-5 rounded-lg bg-white hover:bg-[#F8F9FA] text-[#3C4043] border border-[#DADCE0] text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>Restart 4-Minute Run</span>
          </button>
          <button
            type="button"
            onClick={onBackToHub}
            className="w-full h-10 px-4 rounded-lg text-xs font-medium text-[#5F6368] hover:text-[#202124] hover:bg-[#F1F3F4] transition-colors whitespace-nowrap"
          >
            Back to Games Hub
          </button>
        </div>
      </div>
    </div>
  );
};

interface LevelClearBannerProps {
  summary: LevelClearSummary;
}

export const LevelClearBanner: React.FC<LevelClearBannerProps> = ({ summary }) => {
  return (
    <div
      className="fixed inset-x-0 top-20 z-40 flex justify-center px-4 pointer-events-none"
      role="status"
      aria-live="polite"
    >
      <div className="bg-white border border-[#DADCE0] rounded-xl shadow-[0_4px_20px_rgba(32,33,36,0.12)] px-5 py-3 flex items-center gap-3.5">
        <CheckCircle2 className="w-5 h-5 text-[#34A853] shrink-0" aria-hidden="true" />
        <div className="flex items-center gap-2.5 text-sm">
          <span className="font-semibold text-[#202124]">
            Level {summary.levelNumber} Clear
          </span>
          <span className="text-[#DADCE0]" aria-hidden="true">
            |
          </span>
          <span className="font-mono tabular-nums font-semibold text-[#1E8E3E]">
            +{summary.pointsAwarded} pts
          </span>
          <span className="text-[#5F6368] text-xs font-mono tabular-nums hidden sm:inline">
            · {summary.movesTaken}/{summary.parMoves} moves
            {summary.isOptimal ? ' (Optimal)' : ''}
          </span>
        </div>
      </div>
    </div>
  );
};

interface GameOverModalProps {
  score: number;
  levelsCleared: number;
  totalMoves: number;
  efficiencyPct: number;
  isNewBest: boolean;
  account: UserAccountProfile;
  onPlayAgain: () => void;
  onBackToHub: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  score,
  levelsCleared,
  totalMoves,
  efficiencyPct,
  isNewBest,
  account,
  onPlayAgain,
  onBackToHub,
}) => {
  const stats = account.games.motion;
  const band = getCapabilityBand(score);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#202124]/45 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="summary-title"
    >
      <div className="w-full max-w-[520px] bg-white rounded-2xl border border-[#DADCE0] shadow-2xl overflow-hidden my-auto">
        <div className="px-7 pt-7 pb-5 border-b border-[#F1F3F4]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs text-[#5F6368]">{account.email}</div>
              <h2
                id="summary-title"
                className="mt-0.5 text-2xl font-bold text-[#202124] tracking-tight"
              >
                Time&apos;s Up — Challenge Complete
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
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <div className="text-xs text-[#5F6368]">Score</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#202124]">
                {score}
                <span className="text-sm font-normal text-[#5F6368]">/100</span>
              </div>
              <div className={`text-[11px] font-semibold mt-0.5 ${band.colorClass}`}>
                {band.label}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#5F6368]">Levels Cleared</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#202124]">
                {levelsCleared}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#5F6368]">Total Moves</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#202124]">
                {totalMoves}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#5F6368]">Efficiency</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#1A73E8]">
                {efficiencyPct}%
              </div>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-[#F1F3F4] flex items-center justify-between text-xs text-[#5F6368]">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#3C4043]">
              <Award className="w-4 h-4 text-[#E37400]" aria-hidden="true" />
              Personal Best:{' '}
              <strong className="font-mono tabular-nums">{stats.bestScore}/100</strong>
            </span>
            <span className="font-mono tabular-nums">
              Peak {stats.highestMilestone} · {stats.runsPlayed}{' '}
              {stats.runsPlayed === 1 ? 'run' : 'runs'}
            </span>
          </div>

          {stats.recentRuns.length > 0 && (
            <div className="mt-5">
              <div className="text-xs font-semibold text-[#3C4043] mb-2">Recent Runs</div>
              <div className="border border-[#E8EAED] rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8F9FA] text-[#5F6368] border-b border-[#E8EAED]">
                    <tr>
                      <th className="py-2 px-3 font-medium">Date</th>
                      <th className="py-2 px-3 font-medium text-right">Levels</th>
                      <th className="py-2 px-3 font-medium text-right">Moves</th>
                      <th className="py-2 px-3 font-medium text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F3F4] font-mono tabular-nums">
                    {stats.recentRuns.slice(0, 4).map((run) => (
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
                        <td className="py-2 px-3 text-right">{run.secondaryMetricValue}</td>
                        <td className="py-2 px-3 text-right font-semibold">
                          {run.score}/100
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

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
