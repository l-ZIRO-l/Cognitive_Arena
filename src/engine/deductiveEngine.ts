import {
  stepAdaptiveDifficulty,
  type StandardDifficulty,
} from '../utils/scoring';
import {
  createSeededRng,
  QUESTIONS_PER_DIFFICULTY,
  seededShuffle,
  TieredQuestionDeck,
  type TieredQuestionBank,
} from './questionBank';

export type DeductiveDifficulty = StandardDifficulty;

export type SymbolId = 0 | 1 | 2 | 3 | 4;

export interface DeductivePuzzle {
  id: string;
  difficulty: DeductiveDifficulty;
  size: 3 | 4 | 5;
  /** Visible board: SymbolId (0..size-1) for revealed cells, null for blank or target cell */
  grid: Array<Array<SymbolId | null>>;
  /** Full underlying valid Latin square solution */
  solution: SymbolId[][];
  /** Coordinates of the highlighted `?` cell */
  target: { row: number; col: number };
  /** Guaranteed unique correct symbol for `target` */
  answer: SymbolId;
  /** Ordered symbol options to display in the picker dock */
  options: SymbolId[];
}

export const DIFFICULTY_META: Record<
  DeductiveDifficulty,
  { label: string; stars: 1 | 2 | 3; size: 3 | 4 | 5 }
> = {
  easy: { label: 'Easy', stars: 1, size: 3 },
  medium: { label: 'Medium', stars: 2, size: 4 },
  hard: { label: 'Hard', stars: 3, size: 5 },
};

/**
 * Generates a valid N×N Latin square using the supplied RNG.
 */
export function generateLatinSquare(
  size: 3 | 4 | 5,
  rng: () => number = Math.random
): SymbolId[][] {
  const rowPerm = seededShuffle(Array.from({ length: size }, (_, i) => i), rng);
  const colPerm = seededShuffle(Array.from({ length: size }, (_, i) => i), rng);
  const symPerm = seededShuffle(
    Array.from({ length: size }, (_, i) => i as SymbolId),
    rng
  );

  let base: number[][];
  if (size === 4 && rng() < 0.5) {
    base = [
      [0, 1, 2, 3],
      [1, 0, 3, 2],
      [2, 3, 0, 1],
      [3, 2, 1, 0],
    ];
  } else if (size === 5 && rng() < 0.5) {
    base = [
      [0, 1, 2, 3, 4],
      [1, 0, 4, 2, 3],
      [2, 4, 3, 1, 0],
      [3, 2, 0, 4, 1],
      [4, 3, 1, 0, 2],
    ];
  } else {
    base = Array.from({ length: size }, (_, r) =>
      Array.from({ length: size }, (__, c) => (r + c) % size)
    );
  }

  const square: SymbolId[][] = Array.from({ length: size }, (_, r) =>
    Array.from({ length: size }, (__, c) => symPerm[base[rowPerm[r]][colPerm[c]]])
  );

  if (rng() < 0.5) {
    return Array.from({ length: size }, (_, r) =>
      Array.from({ length: size }, (__, c) => square[c][r])
    );
  }

  return square;
}

/**
 * Checks whether a partial Latin square has at least one valid completion
 * when `target` is forced to `forcedSymbol`.
 */
function hasCompletionWithTargetValue(
  grid: Array<Array<SymbolId | null>>,
  size: number,
  targetRow: number,
  targetCol: number,
  forcedSymbol: SymbolId
): boolean {
  const rowUsed = new Array<number>(size).fill(0);
  const colUsed = new Array<number>(size).fill(0);
  const blanks: Array<{ r: number; c: number }> = [];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const val = r === targetRow && c === targetCol ? forcedSymbol : grid[r][c];
      if (val !== null) {
        const bit = 1 << val;
        if ((rowUsed[r] & bit) !== 0 || (colUsed[c] & bit) !== 0) {
          return false;
        }
        rowUsed[r] |= bit;
        colUsed[c] |= bit;
      } else {
        blanks.push({ r, c });
      }
    }
  }

  const fullMask = (1 << size) - 1;

  const solve = (remaining: number): boolean => {
    if (remaining === 0) return true;

    let bestIdx = -1;
    let bestCandidates = 0;
    let bestCount = size + 1;

    for (let i = 0; i < blanks.length; i++) {
      const cell = blanks[i];
      if (cell.r < 0) continue;
      const avail = fullMask & ~(rowUsed[cell.r] | colUsed[cell.c]);
      if (avail === 0) return false;

      let cnt = 0;
      let tmp = avail;
      while (tmp) {
        tmp &= tmp - 1;
        cnt++;
      }
      if (cnt < bestCount) {
        bestCount = cnt;
        bestIdx = i;
        bestCandidates = avail;
        if (cnt === 1) break;
      }
    }

    if (bestIdx === -1) return true;

    const { r, c } = blanks[bestIdx];
    blanks[bestIdx].r = -1;

    let cand = bestCandidates;
    while (cand) {
      const bit = cand & -cand;
      cand ^= bit;
      rowUsed[r] |= bit;
      colUsed[c] |= bit;
      if (solve(remaining - 1)) {
        blanks[bestIdx].r = r;
        return true;
      }
      rowUsed[r] ^= bit;
      colUsed[c] ^= bit;
    }

    blanks[bestIdx].r = r;
    return false;
  };

  return solve(blanks.length);
}

/**
 * Verifies that `expectedSymbol` is the ONLY symbol that can appear at `(targetRow, targetCol)`
 * across ALL valid Latin square completions of `grid`.
 */
export function isTargetUniquelyDetermined(
  grid: Array<Array<SymbolId | null>>,
  size: 3 | 4 | 5,
  targetRow: number,
  targetCol: number,
  expectedSymbol: SymbolId
): boolean {
  for (let sym = 0; sym < size; sym++) {
    if (sym === expectedSymbol) continue;
    if (hasCompletionWithTargetValue(grid, size, targetRow, targetCol, sym as SymbolId)) {
      return false;
    }
  }
  return true;
}

function countDirectRowColEliminations(
  grid: Array<Array<SymbolId | null>>,
  size: number,
  targetRow: number,
  targetCol: number
): number {
  const seen = new Set<SymbolId>();
  for (let c = 0; c < size; c++) {
    const v = grid[targetRow][c];
    if (v !== null) seen.add(v);
  }
  for (let r = 0; r < size; r++) {
    const v = grid[r][targetCol];
    if (v !== null) seen.add(v);
  }
  return seen.size;
}

function serializeDeductiveSignature(p: DeductivePuzzle): string {
  const g = p.grid.map((row) => row.map((v) => (v === null ? '.' : String(v))).join('')).join('/');
  return `${p.size}:${p.target.row},${p.target.col}:${g}`;
}

/**
 * Generates a single mathematically verified Deductive puzzle with a guaranteed unique answer.
 */
export function generateDeductivePuzzle(
  difficulty: DeductiveDifficulty,
  roundIndex: number,
  rng: () => number = Math.random,
  customId?: string
): DeductivePuzzle {
  const size = DIFFICULTY_META[difficulty].size;
  const solution = generateLatinSquare(size, rng);
  const targetRow = Math.floor(rng() * size);
  const targetCol = Math.floor(rng() * size);
  const answer = solution[targetRow][targetCol];

  const grid: Array<Array<SymbolId | null>> = solution.map((row) => [...row]);
  grid[targetRow][targetCol] = null;

  const levelBoost = Math.min(3, Math.floor(Math.max(0, roundIndex - 1) / 4));
  const targetBlanks =
    difficulty === 'easy'
      ? Math.min(4, 2 + (roundIndex % 3))
      : difficulty === 'medium'
        ? Math.min(8, 5 + levelBoost)
        : Math.min(15, 11 + levelBoost);

  const allOtherCoords: Array<{ r: number; c: number }> = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (r === targetRow && c === targetCol) continue;
      allOtherCoords.push({ r, c });
    }
  }

  const sameLine = seededShuffle(
    allOtherCoords.filter((p) => p.r === targetRow || p.c === targetCol),
    rng
  );
  const offLine = seededShuffle(
    allOtherCoords.filter((p) => p.r !== targetRow && p.c !== targetCol),
    rng
  );

  const removalOrder =
    difficulty === 'easy'
      ? seededShuffle(allOtherCoords, rng)
      : [
          ...sameLine.slice(0, Math.ceil(sameLine.length * 0.7)),
          ...offLine,
          ...sameLine.slice(Math.ceil(sameLine.length * 0.7)),
        ];

  let removed = 0;
  for (const pos of removalOrder) {
    if (removed >= targetBlanks) break;
    const saved = grid[pos.r][pos.c];
    grid[pos.r][pos.c] = null;

    const directOk =
      difficulty !== 'easy' ||
      countDirectRowColEliminations(grid, size, targetRow, targetCol) === size - 1;

    if (directOk && isTargetUniquelyDetermined(grid, size, targetRow, targetCol, answer)) {
      removed++;
    } else {
      grid[pos.r][pos.c] = saved;
    }
  }

  const options = Array.from({ length: size }, (_, i) => i as SymbolId);

  return {
    id: customId ?? `ded-${difficulty}-${roundIndex}-${Math.floor(rng() * 1e6)}`,
    difficulty,
    size,
    grid,
    solution,
    target: { row: targetRow, col: targetCol },
    answer,
    options,
  };
}

function buildDeductiveTierPool(
  difficulty: DeductiveDifficulty,
  seed: number
): DeductivePuzzle[] {
  const rng = createSeededRng(seed);
  const pool: DeductivePuzzle[] = [];
  const seen = new Set<string>();
  let attempt = 0;

  while (pool.length < QUESTIONS_PER_DIFFICULTY && attempt < 4000) {
    attempt++;
    const idx = pool.length + 1;
    const puzzle = generateDeductivePuzzle(
      difficulty,
      (idx % 12) + 1,
      rng,
      `ded-${difficulty}-q${idx}`
    );
    const sig = serializeDeductiveSignature(puzzle);
    if (!seen.has(sig)) {
      seen.add(sig);
      pool.push(puzzle);
    }
  }
  return pool;
}

let cachedDeductiveBank: TieredQuestionBank<DeductivePuzzle> | null = null;

/**
 * Returns the complete 150-question verified Deductive Challenge bank:
 * 50 Easy (3×3) + 50 Medium (4×4) + 50 Hard (5×5) unique Latin-square puzzles.
 */
export function getDeductiveQuestionBank(): TieredQuestionBank<DeductivePuzzle> {
  if (cachedDeductiveBank) return cachedDeductiveBank;
  cachedDeductiveBank = {
    easy: buildDeductiveTierPool('easy', 41001),
    medium: buildDeductiveTierPool('medium', 42002),
    hard: buildDeductiveTierPool('hard', 43003),
  };
  return cachedDeductiveBank;
}

export function createDeductiveSessionDeck(): TieredQuestionDeck<DeductivePuzzle> {
  return new TieredQuestionDeck(getDeductiveQuestionBank());
}

/**
 * Adaptive difficulty transition (unified 0–100 rubric):
 * - Easy -> Medium after 3 consecutive Easy solves
 * - Medium -> Hard after 4 consecutive Medium solves
 * - Wrong / timeout immediately drops 1 tier and resets streak
 */
export function nextAdaptiveDifficulty(
  current: DeductiveDifficulty,
  wasCorrect: boolean,
  consecutiveCorrectAtTier: number
): { next: DeductiveDifficulty; nextStreak: number } {
  return stepAdaptiveDifficulty(current, wasCorrect, consecutiveCorrectAtTier);
}
