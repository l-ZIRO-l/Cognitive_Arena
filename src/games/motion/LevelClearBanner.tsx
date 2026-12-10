import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import type { LevelClearSummary } from '../../types/game';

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
