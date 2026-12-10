import type { LevelDefinition } from '../types/game';
import type { GameId } from '../types/platform';
import {
  createCognitiveSession,
  getCachedGameBank,
  registerGameAdapter,
  type CognitiveSession,
} from './cognitiveEngine';
import { getDeductiveQuestionBank, type DeductivePuzzle } from './deductiveEngine';
import { getGridQuestionBank, type GridValidationQuestion } from './gridChallengeEngine';
import { getInductiveQuestionBank, type InductivePuzzle } from './inductiveEngine';
import { getMotionQuestionBank } from './levels';
import { getSwitchQuestionBank, type SwitchPuzzle } from './switchEngine';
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
