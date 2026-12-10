import type { BlockColor, DifficultyTier, LevelDefinition } from '../types/game';
import type { StandardDifficulty } from '../utils/scoring';
import {
  MOTION_EASY_BANK,
  MOTION_HARD_BANK,
  MOTION_MEDIUM_BANK,
  type CompactMotionPuzzle,
} from './motionBankData';
import type { TieredQuestionBank } from './questionBank';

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
