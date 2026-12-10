import React from 'react';
import { LayoutGrid, Pause, Play, Star, Volume2, VolumeX } from 'lucide-react';
import { formatSprintClock } from '../../utils/scoring';

interface SprintHudProps {
  gameTitle: string;
  playerEmail: string;
  timeLeftSec: number;
  totalTimeSec: number;
  isPaused: boolean;
  isMuted: boolean;
  pauseDisabled?: boolean;
  barAccent?: 'green' | 'teal';
  warningThresholdSec?: number;
  criticalThresholdSec?: number;
  /** Up to 4 telemetry cells displayed in the centered metrics strip. */
  slots: React.ReactNode[];
  onTogglePause: () => void;
  onToggleMute: () => void;
  onBackToHub: () => void;
}

/**
 * Unified dark charcoal top assessment HUD + smooth GPU-scaled countdown progress bar
 * shared across all 5 cognitive challenges.
 */
export const SprintHud: React.FC<SprintHudProps> = ({
  gameTitle,
  playerEmail,
  timeLeftSec,
  totalTimeSec,
  isPaused,
  isMuted,
  pauseDisabled = false,
  barAccent = 'green',
  warningThresholdSec = 45,
  criticalThresholdSec = 15,
  slots,
  onTogglePause,
  onToggleMute,
  onBackToHub,
}) => {
  const ratio = Math.max(0, Math.min(1, timeLeftSec / totalTimeSec));
  const isCritical = timeLeftSec <= criticalThresholdSec;
  const isWarning = !isCritical && timeLeftSec <= warningThresholdSec;

  const progressColor = isCritical
    ? 'bg-[#EA4335]'
    : isWarning
      ? 'bg-[#FBBC04]'
      : barAccent === 'teal'
        ? 'bg-[#00897B]'
        : 'bg-[#34A853]';

  const gridColsClass =
    slots.length === 3 ? 'grid-cols-3 max-w-[760px]' : 'grid-cols-4 max-w-[920px]';

  return (
    <div className="w-full shrink-0 select-none">
      <header className="w-full bg-[#202124] text-white px-4 sm:px-6 lg:px-10 py-2.5">
        <div className="w-full max-w-[2000px] mx-auto flex items-center justify-between gap-2 sm:gap-4">
          {/* Left: Pause & Sound toggles */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={pauseDisabled}
              onClick={onTogglePause}
              aria-label={isPaused ? 'Resume game' : 'Pause game'}
              title={isPaused ? 'Resume (Esc)' : 'Pause (Esc)'}
              className="w-10 h-10 rounded-lg bg-[#303134] hover:bg-[#3C4043] active:bg-[#4A4E52] disabled:opacity-40 text-[#E8EAED] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8AB4F8]"
            >
              {isPaused ? (
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              ) : (
                <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? 'Unmute sound effects' : 'Mute sound effects'}
              title={isMuted ? 'Unmute sound' : 'Mute sound'}
              className="w-10 h-10 rounded-lg bg-[#303134] hover:bg-[#3C4043] active:bg-[#4A4E52] text-[#E8EAED] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8AB4F8]"
            >
              {isMuted ? (
                <VolumeX className="w-4 h-4 text-[#F28B82]" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Center: Clean metric slots */}
          <div className={`flex-1 grid ${gridColsClass} gap-1.5 sm:gap-3`}>
            {slots.map((slot, idx) => (
              <React.Fragment key={idx}>{slot}</React.Fragment>
            ))}
          </div>

          {/* Right: Game title & Back to Hub */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden lg:flex flex-col items-end leading-tight">
              <span className="text-sm font-semibold tracking-tight text-white whitespace-nowrap">
                {gameTitle}
              </span>
              <span className="text-[11px] text-[#9AA0A6] max-w-[170px] truncate">
                {playerEmail}
              </span>
            </div>
            <button
              type="button"
              onClick={onBackToHub}
              aria-label="Back to games hub"
              title="Back to Games Hub"
              className="w-10 h-10 rounded-lg bg-[#303134] hover:bg-[#3C4043] text-[#BDC1C6] hover:text-white flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8AB4F8]"
            >
              <LayoutGrid className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Smooth GPU-composited full-width countdown bar */}
      <div
        className="w-full h-[5px] bg-[#E8EAED] overflow-hidden"
        role="progressbar"
        aria-label="Remaining challenge time"
        aria-valuemin={0}
        aria-valuemax={totalTimeSec}
        aria-valuenow={Math.max(0, Math.round(timeLeftSec))}
      >
        <div
          className={`h-full w-full origin-left ${progressColor} transition-colors duration-300`}
          style={{
            transform: `scaleX(${ratio})`,
            transitionProperty: 'transform, background-color',
            transitionDuration: '280ms, 300ms',
            transitionTimingFunction: 'linear, ease',
          }}
        />
      </div>
    </div>
  );
};

/* ---------- Reusable HUD Slot Primitives ---------- */

export const HudAccuracySlot: React.FC<{ correctCount: number; wrongCount: number }> = ({
  correctCount,
  wrongCount,
}) => (
  <div className="h-10 rounded-lg bg-[#303134] px-2 sm:px-4 flex items-center justify-center gap-1.5 text-xs sm:text-sm font-medium whitespace-nowrap font-mono tabular-nums">
    <span className="text-[#81C995] font-semibold">{correctCount}✓</span>
    <span className="text-[#9AA0A6]">/</span>
    <span className="text-[#F28B82] font-semibold">{wrongCount}✗</span>
  </div>
);

export const HudScoreSlot: React.FC<{
  score: number;
  feedbackOutcome?: 'correct' | 'wrong' | null;
  deltaPoints?: number;
}> = ({ score, feedbackOutcome, deltaPoints }) => (
  <div
    className={`h-10 rounded-lg px-2 sm:px-4 flex items-center justify-center text-xs sm:text-sm font-medium whitespace-nowrap transition-colors duration-200 ${
      feedbackOutcome === 'correct'
        ? 'bg-[#1E8E3E]/30 ring-1 ring-[#34A853]/70'
        : feedbackOutcome === 'wrong'
          ? 'bg-[#D93025]/30 ring-1 ring-[#EA4335]/70'
          : 'bg-[#303134]'
    }`}
  >
    <span className="text-[#BDC1C6] mr-1.5 hidden sm:inline">Score:</span>
    <span className="font-mono tabular-nums font-semibold text-white">
      {score}
      <span className="text-[#9AA0A6] font-normal">/100</span>
    </span>
    {feedbackOutcome && typeof deltaPoints === 'number' && (
      <span
        className={`ml-1.5 font-mono tabular-nums text-xs font-bold ${
          feedbackOutcome === 'correct' ? 'text-[#81C995]' : 'text-[#F28B82]'
        }`}
      >
        {deltaPoints > 0 ? `+${deltaPoints}` : deltaPoints}
      </span>
    )}
  </div>
);

export const HudTimerSlot: React.FC<{
  timeLeftSec: number;
  warningThresholdSec?: number;
  criticalThresholdSec?: number;
}> = ({ timeLeftSec, warningThresholdSec = 45, criticalThresholdSec = 15 }) => {
  const isCritical = timeLeftSec <= criticalThresholdSec;
  const isWarning = !isCritical && timeLeftSec <= warningThresholdSec;
  const timeColor = isCritical
    ? 'text-[#F28B82]'
    : isWarning
      ? 'text-[#FDD663]'
      : 'text-white';

  return (
    <div className="h-10 rounded-lg bg-[#303134] px-2 sm:px-4 flex items-center justify-center text-xs sm:text-sm font-medium whitespace-nowrap">
      <span className="text-[#BDC1C6] mr-1.5 hidden sm:inline">Time:</span>
      <span className={`font-mono tabular-nums font-semibold ${timeColor}`}>
        {formatSprintClock(timeLeftSec)}
      </span>
    </div>
  );
};

export const HudDifficultySlot: React.FC<{ stars: number; label: string }> = ({ stars, label }) => (
  <div className="h-10 rounded-lg bg-[#303134] px-2 sm:px-4 flex items-center justify-center gap-1.5 text-xs sm:text-sm font-medium whitespace-nowrap">
    <span className="inline-flex items-center gap-0.5 text-[#FBBC04]" aria-hidden="true">
      {Array.from({ length: stars }).map((_, i) => (
        <Star key={i} className="w-3 h-3 fill-current" />
      ))}
    </span>
    <span className="text-white font-semibold hidden sm:inline">{label}</span>
  </div>
);
