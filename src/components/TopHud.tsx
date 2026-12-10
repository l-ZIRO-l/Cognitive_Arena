import React from 'react';
import { LayoutGrid, Pause, Play, Volume2, VolumeX } from 'lucide-react';

interface TopHudProps {
  levelNumber: number;
  score: number;
  moves: number;
  timeLeftSec: number;
  totalTimeSec: number;
  isPaused: boolean;
  isMuted: boolean;
  playerEmail: string;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onBackToHub: () => void;
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const TopHud: React.FC<TopHudProps> = ({
  levelNumber,
  score,
  moves,
  timeLeftSec,
  totalTimeSec,
  isPaused,
  isMuted,
  playerEmail,
  onTogglePause,
  onToggleMute,
  onBackToHub,
}) => {
  const ratio = Math.max(0, Math.min(1, timeLeftSec / totalTimeSec));
  const isCritical = timeLeftSec <= 20;
  const isWarning = !isCritical && timeLeftSec <= 60;

  const progressColor = isCritical
    ? 'bg-[#EA4335]'
    : isWarning
      ? 'bg-[#FBBC04]'
      : 'bg-[#34A853]';

  const timeTextColor = isCritical
    ? 'text-[#F28B82]'
    : isWarning
      ? 'text-[#FDD663]'
      : 'text-white';

  return (
    <div className="w-full shrink-0 select-none">
      <header className="w-full bg-[#202124] text-white px-4 sm:px-6 lg:px-10 py-2.5">
        <div className="w-full max-w-[2000px] mx-auto flex items-center justify-between gap-2 sm:gap-4">
          {/* Left: Pause & Sound toggles */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onTogglePause}
              aria-label={isPaused ? 'Resume game' : 'Pause game'}
              title={isPaused ? 'Resume (Esc)' : 'Pause (Esc)'}
              className="w-10 h-10 rounded-lg bg-[#303134] hover:bg-[#3C4043] active:bg-[#4A4E52] text-[#E8EAED] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8AB4F8]"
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

          {/* Center: Clean 4-slot telemetry metrics */}
          <div className="flex-1 grid grid-cols-4 gap-1.5 sm:gap-3 max-w-[900px]">
            <div className="h-10 rounded-lg bg-[#303134] px-2 sm:px-4 flex items-center justify-center text-xs sm:text-sm font-medium whitespace-nowrap">
              <span className="text-[#BDC1C6] mr-1 hidden sm:inline">Level</span>
              <span className="font-mono tabular-nums font-semibold text-white">
                <span className="sm:hidden text-[#BDC1C6] mr-0.5">L</span>
                {levelNumber}
              </span>
            </div>

            <div className="h-10 rounded-lg bg-[#303134] px-2 sm:px-4 flex items-center justify-center text-xs sm:text-sm font-medium whitespace-nowrap">
              <span className="text-[#BDC1C6] mr-1.5 hidden sm:inline">Score:</span>
              <span className="font-mono tabular-nums font-semibold text-white">
                {score}
                <span className="text-[#9AA0A6] font-normal">/100</span>
              </span>
            </div>

            <div className="h-10 rounded-lg bg-[#303134] px-2 sm:px-4 flex items-center justify-center text-xs sm:text-sm font-medium whitespace-nowrap">
              <span className="text-[#BDC1C6] mr-1.5 hidden sm:inline">Moves:</span>
              <span className="font-mono tabular-nums font-semibold text-white">{moves}</span>
            </div>

            <div className="h-10 rounded-lg bg-[#303134] px-2 sm:px-4 flex items-center justify-center text-xs sm:text-sm font-medium whitespace-nowrap">
              <span className="text-[#BDC1C6] mr-1.5 hidden sm:inline">Time:</span>
              <span className={`font-mono tabular-nums font-semibold ${timeTextColor}`}>
                {formatClock(timeLeftSec)}
              </span>
            </div>
          </div>

          {/* Right: Title & Back to Games Hub */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden lg:flex flex-col items-end leading-tight">
              <span className="text-sm font-semibold tracking-tight text-white whitespace-nowrap">
                Motion Game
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
