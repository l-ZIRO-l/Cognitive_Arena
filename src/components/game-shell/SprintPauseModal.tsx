import React from 'react';
import { Play, RotateCcw } from 'lucide-react';

interface SprintPauseModalProps {
  titleId: string;
  contextLine?: string;
  title?: string;
  description: string;
  resumeLabel?: string;
  restartLabel?: string;
  onResume: () => void;
  onRestart: () => void;
  onBackToHub: () => void;
}

/**
 * Shared Pause Privacy Veil modal used identically across all 5 cognitive challenges.
 */
export const SprintPauseModal: React.FC<SprintPauseModalProps> = ({
  titleId,
  contextLine,
  title = 'Challenge Paused',
  description,
  resumeLabel = 'Resume Challenge',
  restartLabel = 'Restart Session',
  onResume,
  onRestart,
  onBackToHub,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 bg-[#202124]/45 backdrop-blur-md flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className="w-full max-w-[380px] bg-white rounded-2xl border border-[#DADCE0] shadow-xl p-7 text-center">
        {contextLine && (
          <div className="text-xs font-medium text-[#5F6368] font-mono tabular-nums">
            {contextLine}
          </div>
        )}
        <h2 id={titleId} className="mt-1.5 text-2xl font-bold text-[#202124] tracking-tight">
          {title}
        </h2>
        <p className="mt-2 text-sm text-[#5F6368]">{description}</p>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full h-11 px-5 rounded-lg bg-[#1A73E8] hover:bg-[#1765CC] text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current" aria-hidden="true" />
            <span>{resumeLabel}</span>
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full h-11 px-5 rounded-lg bg-white hover:bg-[#F8F9FA] text-[#3C4043] border border-[#DADCE0] text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>{restartLabel}</span>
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
