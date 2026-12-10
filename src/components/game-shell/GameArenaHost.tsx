import React, { Suspense } from 'react';
import { GAME_REGISTRY } from '../../games/registry';
import type { GameId } from '../../types/platform';
import type { GameRuntimeProps } from './types';

interface GameArenaHostProps extends GameRuntimeProps {
  gameId: GameId;
}

const GameLoadingFallback: React.FC = () => (
  <div className="min-h-screen bg-[#F5F6F8] dark:bg-[#1A1A1A] flex items-center justify-center">
    <div className="flex items-center gap-3 text-sm font-medium text-[#5F6368] dark:text-[#A8B0BA]">
      <span className="inline-grid grid-cols-2 gap-1 animate-pulse" aria-hidden="true">
        <span className="w-2 h-2 rounded-full bg-[#1A73E8]" />
        <span className="w-2 h-2 rounded-full bg-[#111315] dark:bg-white" />
        <span className="w-2 h-2 rounded-full bg-[#111315] dark:bg-white" />
        <span className="w-2 h-2 rounded-full bg-[#111315] dark:bg-white" />
      </span>
      <span>Loading challenge…</span>
    </div>
  </div>
);

/**
 * Single runtime host that mounts any registered cognitive challenge by `gameId`.
 * Replaces the 5-way switch & lazy-import fan-out in App.tsx with one clean layer.
 */
export const GameArenaHost: React.FC<GameArenaHostProps> = ({ gameId, ...runtimeProps }) => {
  const ActiveGame = GAME_REGISTRY[gameId] ?? GAME_REGISTRY.motion;

  return (
    <Suspense fallback={<GameLoadingFallback />}>
      <ActiveGame {...runtimeProps} />
    </Suspense>
  );
};
