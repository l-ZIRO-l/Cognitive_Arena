import type { LevelDefinition } from '../types/game';
import type { GameId } from '../types/platform';
import {
  createCognitiveSession,
  difficultyToRank,
  getCachedGameBank,
  registerGameAdapter,
  type CognitiveSession,
} from './cognitiveEngine';
import {
  DIFFICULTY_META,
  getDeductiveQuestionBank,
  type DeductiveDifficulty,
  type DeductivePuzzle,
} from './deductiveEngine';
import {
  evaluateGridRound,
  generateGridRound,
  generateSymmetryQuestion,
  getGridQuestionBank,
  GRID_ROUND_CONFIGS,
  PASS_BENCHMARK_PCT,
  TOTAL_GRID_TIME_SEC,
  type DotMatrix,
  type GridRoundData,
  type GridRoundResult,
  type GridValidationQuestion,
  type SymmetryValidationQuestion,
} from './gridChallengeEngine';
import {
  getInductiveQuestionBank,
  INDUCTIVE_TIER_META,
  type InductiveGridData,
  type InductivePuzzle,
  type InductiveTier,
} from './inductiveEngine';
import { getMotionQuestionBank } from './levels';
import {
  calculateLevelScore,
  cloneBlocks,
  coordKey,
  coordsEqual,
  DIRS,
  getBallReachablePaths,
  getBlockReachableOffsets,
  translateBlock,
  type ReachableOffset,
} from './puzzleEngine';
import {
  applyPermutation,
  getSwitchQuestionBank,
  permToSpacedString,
  rowsEqual,
  SWITCH_DIFFICULTY_META,
  type SwitchDifficulty,
  type SwitchPuzzle,
} from './switchEngine';
import type { TieredQuestionBank } from './questionBank';

/**
 * Typed mapping of every game ID to its puzzle payload type.
 * Adding a future Game #6 only requires:
 *   1. Adding its entry here
 *   2. Registering its lightweight adapter below
 * It then automatically inherits adaptive difficulty, bank caching,
 * pattern diversity, and cross-session non-repeating memory.
 */
export interface GamePuzzleTypeMap {
  motion: LevelDefinition;
  deductive: DeductivePuzzle;
  inductive: InductivePuzzle;
  switch: SwitchPuzzle;
  grid: GridValidationQuestion;
}

let adaptersInitialized = false;

export function ensureGameAdaptersRegistered(): void {
  if (adaptersInitialized) return;
  adaptersInitialized = true;

  // 1. Motion Challenge Adapter
  registerGameAdapter<LevelDefinition>({
    id: 'motion',
    getId: (item) => `motion-${item.id}`,
    getPatternKey: (item) => `${item.rows}x${item.cols}-par${item.parMoves}`,
    buildBank: () => getMotionQuestionBank(),
  });

  // 2. Deductive Challenge Adapter
  registerGameAdapter<DeductivePuzzle>({
    id: 'deductive',
    getId: (item) => item.id,
    getPatternKey: (item) => `sym-${item.answer}`,
    buildBank: () => getDeductiveQuestionBank(),
  });

  // 3. Inductive Challenge Adapter
  registerGameAdapter<InductivePuzzle>({
    id: 'inductive',
    getId: (item) => item.id,
    getPatternKey: (item) => item.patternId,
    buildBank: () => getInductiveQuestionBank(),
  });

  // 4. Switch Challenge Adapter
  registerGameAdapter<SwitchPuzzle>({
    id: 'switch',
    getId: (item) => item.id,
    getPatternKey: (item) => item.layers.map((l) => l.correctOptionIdx).join('-'),
    buildBank: () => getSwitchQuestionBank(),
  });

  // 5. Grid Challenge Adapter
  registerGameAdapter<GridValidationQuestion>({
    id: 'grid',
    getId: (item) => item.id,
    getPatternKey: (item) => `${item.mode}-${item.isCorrect ? 'T' : 'F'}`,
    buildBank: () => getGridQuestionBank(),
  });
}

// Auto-register on module import so any consumer gets instant access
ensureGameAdaptersRegistered();

/**
 * Typed factory creating a unified CognitiveSession for any game.
 * Starts every player on Easy (skill = 15) and tracks cross-session uniqueness
 * per account email so consecutive runs always deliver fresh unseen puzzles.
 */
export function createGameSession<K extends GameId>(
  gameId: K,
  accountId?: string
): CognitiveSession<GamePuzzleTypeMap[K]> {
  ensureGameAdaptersRegistered();
  return createCognitiveSession<GamePuzzleTypeMap[K]>(gameId, accountId);
}

/**
 * Typed accessor for any registered game's cached 50/50/50 question bank.
 */
export function getGameBank<K extends GameId>(
  gameId: K
): TieredQuestionBank<GamePuzzleTypeMap[K]> {
  ensureGameAdaptersRegistered();
  return getCachedGameBank<GamePuzzleTypeMap[K]>(gameId);
}

// ============================================================================
// SINGLE ENGINE GATEWAY EXPORTS
// Re-exported here so Game UI modules depend ONLY on this single facade
// rather than double-wiring into individual puzzle engine files.
// ============================================================================

export {
  // Core adaptive utility
  difficultyToRank,
  // Motion board helpers
  calculateLevelScore,
  cloneBlocks,
  coordKey,
  coordsEqual,
  DIRS,
  getBallReachablePaths,
  getBlockReachableOffsets,
  translateBlock,
  // Deductive metadata
  DIFFICULTY_META,
  // Inductive metadata
  INDUCTIVE_TIER_META,
  // Switch helpers & metadata
  applyPermutation,
  permToSpacedString,
  rowsEqual,
  SWITCH_DIFFICULTY_META,
  // Grid round lifecycle & helpers
  evaluateGridRound,
  generateGridRound,
  generateSymmetryQuestion,
  GRID_ROUND_CONFIGS,
  PASS_BENCHMARK_PCT,
  TOTAL_GRID_TIME_SEC,
};

export type {
  CognitiveSession,
  DeductiveDifficulty,
  DeductivePuzzle,
  DotMatrix,
  GridRoundData,
  GridRoundResult,
  GridValidationQuestion,
  InductiveGridData,
  InductivePuzzle,
  InductiveTier,
  ReachableOffset,
  SwitchDifficulty,
  SwitchPuzzle,
  SymmetryValidationQuestion,
};
