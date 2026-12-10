import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { GameRuntimeProps } from '../components/game-shell/types';
import type { GameId } from '../types/platform';

/**
 * Central lazy-loaded registry of all playable cognitive game modules.
 * Adding Game #6 requires only adding one entry here (and its adapter in `gameAdapters.ts`).
 */
export const GAME_REGISTRY: Record<GameId, LazyExoticComponent<ComponentType<GameRuntimeProps>>> = {
  motion: lazy(() =>
    import('./motion/MotionGame').then((m) => ({ default: m.MotionGame }))
  ),
  deductive: lazy(() =>
    import('./deductive/DeductiveGame').then((m) => ({ default: m.DeductiveGame }))
  ),
  inductive: lazy(() =>
    import('./inductive/InductiveGame').then((m) => ({ default: m.InductiveGame }))
  ),
  switch: lazy(() =>
    import('./switch/SwitchGame').then((m) => ({ default: m.SwitchGame }))
  ),
  grid: lazy(() =>
    import('./grid/GridChallengeGame').then((m) => ({ default: m.GridChallengeGame }))
  ),
};
