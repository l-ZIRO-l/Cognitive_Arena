import type { BlockColor, DifficultyTier, LevelDefinition } from '../types/game';
import type { StandardDifficulty } from '../utils/scoring';
import {
  MOTION_EASY_BANK,
  MOTION_HARD_BANK,
  MOTION_MEDIUM_BANK,
  type CompactMotionPuzzle,
} from './motionBankData';
import { TieredQuestionDeck, type TieredQuestionBank } from './questionBank';

const COLORS: BlockColor[] = ['blue', 'emerald', 'coral', 'amber', 'violet', 'teal'];

const TIER_LABELS: Record<StandardDifficulty, DifficultyTier> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};

function inflateCompactLevel(
  raw: CompactMotionPuzzle,
  difficulty: StandardDifficulty,
  bankIndex: number
): LevelDefinition {
  return {
    id: bankIndex + 1,
    name: raw.n,
    tier: TIER_LABELS[difficulty],
    rows: raw.r,
    cols: raw.c,
    hole: { row: raw.h[0], col: raw.h[1] },
    initialBall: { row: raw.b[0], col: raw.b[1] },
    obstacles: raw.o.map(([row, col]) => ({ row, col })),
    blocks: raw.k.map((cellPairs, idx) => ({
      id: `b${idx + 1}`,
      color: COLORS[idx % COLORS.length],
      cells: cellPairs.map(([row, col]) => ({ row, col })),
    })),
    parMoves: raw.p,
  };
}

let cachedBank: TieredQuestionBank<LevelDefinition> | null = null;

/**
 * Returns the complete 150-puzzle BFS-verified Motion Challenge bank:
 * 50 Easy + 50 Medium + 50 Hard distinct boards.
 */
export function getMotionQuestionBank(): TieredQuestionBank<LevelDefinition> {
  if (cachedBank) return cachedBank;
  cachedBank = {
    easy: MOTION_EASY_BANK.map((raw, i) => inflateCompactLevel(raw, 'easy', i)),
    medium: MOTION_MEDIUM_BANK.map((raw, i) => inflateCompactLevel(raw, 'medium', 50 + i)),
    hard: MOTION_HARD_BANK.map((raw, i) => inflateCompactLevel(raw, 'hard', 100 + i)),
  };
  return cachedBank;
}

/**
 * Maps sequential level number in a 4-minute run to its difficulty pool:
 * - Levels 1–5:  Easy   (50-puzzle pool)
 * - Levels 6–10: Medium (50-puzzle pool)
 * - Levels 11+:  Hard   (50-puzzle pool)
 */
export function getMotionDifficultyForLevel(levelNumber: number): StandardDifficulty {
  if (levelNumber <= 5) return 'easy';
  if (levelNumber <= 10) return 'medium';
  return 'hard';
}

export function createMotionSessionDeck(): TieredQuestionDeck<LevelDefinition> {
  return new TieredQuestionDeck(getMotionQuestionBank());
}

/**
 * Convenience deterministic lookup (used for previews / tests).
 */
export function getLevelByNumber(levelNumber: number): LevelDefinition {
  const bank = getMotionQuestionBank();
  const tier = getMotionDifficultyForLevel(levelNumber);
  const pool = bank[tier];
  const offset =
    tier === 'easy'
      ? Math.max(0, levelNumber - 1)
      : tier === 'medium'
        ? Math.max(0, levelNumber - 6)
        : Math.max(0, levelNumber - 11);
  return {
    ...pool[offset % pool.length],
    id: levelNumber,
  };
}
