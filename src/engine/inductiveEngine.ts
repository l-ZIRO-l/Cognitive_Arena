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

export type InductiveSymbolId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type InductiveTier = StandardDifficulty;

export interface InductiveCellCoord {
  row: number;
  col: number;
}

export interface InductiveGridData {
  size: 3 | 4;
  cells: InductiveSymbolId[][];
  /** Coordinates forming the active pattern (for post-answer visual highlight) */
  patternCells: InductiveCellCoord[];
}

export interface InductiveOption extends InductiveGridData {
  id: number; // 0..3
  isCorrect: boolean;
}

export interface InductivePuzzle {
  id: string;
  patternId: string;
  level: number;
  tier: InductiveTier;
  size: 3 | 4;
  ruleLabel: string;
  targetSymbol: InductiveSymbolId;
  examples: [InductiveGridData, InductiveGridData];
  options: [InductiveOption, InductiveOption, InductiveOption, InductiveOption];
  correctIndices: [number, number];
}

export const INDUCTIVE_TIER_META: Record<
  InductiveTier,
  { label: string; stars: 1 | 2 | 3; gridLabel: string }
> = {
  easy: { label: 'Easy', stars: 1, gridLabel: '3×3' },
  medium: { label: 'Medium', stars: 2, gridLabel: '3×3' },
  hard: { label: 'Hard', stars: 3, gridLabel: '4×4' },
};

export function getInductiveTierForLevel(level: number): InductiveTier {
  if (level <= 3) return 'easy';
  if (level <= 7) return 'medium';
  return 'hard';
}

/**
 * Adaptive tier progression (unified 0–100 rubric):
 * - Easy -> Medium after 3 consecutive Easy solves
 * - Medium -> Hard after 4 consecutive Medium solves
 * - Wrong / timeout drops 1 tier immediately
 */
export function nextAdaptiveInductiveTier(
  current: InductiveTier,
  wasCorrect: boolean,
  consecutiveCorrectAtTier: number
): { next: InductiveTier; nextStreak: number } {
  return stepAdaptiveDifficulty(current, wasCorrect, consecutiveCorrectAtTier);
}

interface PatternSpec {
  id: string;
  label: string;
  size: 3 | 4;
  getVariants: () => InductiveCellCoord[][];
  matches: (cells: InductiveSymbolId[][], targetSym: InductiveSymbolId) => boolean;
}

function makePattern(
  id: string,
  label: string,
  size: 3 | 4,
  variants: Array<Array<[number, number]>>
): PatternSpec {
  const coordVariants: InductiveCellCoord[][] = variants.map((v) =>
    v.map(([row, col]) => ({ row, col }))
  );

  return {
    id,
    label,
    size,
    getVariants: () => coordVariants,
    matches: (cells, targetSym) =>
      coordVariants.some((variant) =>
        variant.every(({ row, col }) => cells[row][col] === targetSym)
      ),
  };
}

// ---------- TIER 1: EASY (3x3 — Clear Single-Axis & Corner Patterns) ----------
const EASY_PATTERNS: PatternSpec[] = [
  makePattern('row-3', 'Full Row of Same Symbol', 3, [
    [[0, 0], [0, 1], [0, 2]],
    [[1, 0], [1, 1], [1, 2]],
    [[2, 0], [2, 1], [2, 2]],
  ]),
  makePattern('col-3', 'Full Column of Same Symbol', 3, [
    [[0, 0], [1, 0], [2, 0]],
    [[0, 1], [1, 1], [2, 1]],
    [[0, 2], [1, 2], [2, 2]],
  ]),
  makePattern('diag-3', 'Full Diagonal of Same Symbol', 3, [
    [[0, 0], [1, 1], [2, 2]],
    [[0, 2], [1, 1], [2, 0]],
  ]),
  makePattern('corners-3', 'Four Corners Match', 3, [
    [[0, 0], [0, 2], [2, 0], [2, 2]],
  ]),
];

// ---------- TIER 2: MEDIUM (3x3 — Geometric Compound Shapes) ----------
const MEDIUM_PATTERNS: PatternSpec[] = [
  makePattern('plus-3', 'Plus (+) Shape', 3, [
    [[0, 1], [1, 0], [1, 1], [1, 2], [2, 1]],
  ]),
  makePattern('x-3', 'X-Cross (Both Diagonals)', 3, [
    [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]],
  ]),
  makePattern('square-2x2-3', '2×2 Square Cluster', 3, [
    [[0, 0], [0, 1], [1, 0], [1, 1]],
    [[0, 1], [0, 2], [1, 1], [1, 2]],
    [[1, 0], [1, 1], [2, 0], [2, 1]],
    [[1, 1], [1, 2], [2, 1], [2, 2]],
  ]),
  makePattern('t-shape-3', 'T-Shape Formation', 3, [
    [[0, 0], [0, 1], [0, 2], [1, 1], [2, 1]],
    [[2, 0], [2, 1], [2, 2], [1, 1], [0, 1]],
    [[0, 0], [1, 0], [2, 0], [1, 1], [1, 2]],
    [[0, 2], [1, 2], [2, 2], [1, 1], [1, 0]],
  ]),
  makePattern('l-corner-3', 'L-Bracket Edge', 3, [
    [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]],
    [[0, 2], [1, 2], [2, 2], [2, 1], [2, 0]],
    [[0, 0], [0, 1], [0, 2], [1, 0], [2, 0]],
    [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]],
  ]),
];

// ---------- TIER 3: HARD (4x4 — Rich Spatial & Compound Formations) ----------
const HARD_PATTERNS: PatternSpec[] = [
  makePattern('row-4', 'Full 4-Cell Row', 4, [
    [[0, 0], [0, 1], [0, 2], [0, 3]],
    [[1, 0], [1, 1], [1, 2], [1, 3]],
    [[2, 0], [2, 1], [2, 2], [2, 3]],
    [[3, 0], [3, 1], [3, 2], [3, 3]],
  ]),
  makePattern('col-4', 'Full 4-Cell Column', 4, [
    [[0, 0], [1, 0], [2, 0], [3, 0]],
    [[0, 1], [1, 1], [2, 1], [3, 1]],
    [[0, 2], [1, 2], [2, 2], [3, 2]],
    [[0, 3], [1, 3], [2, 3], [3, 3]],
  ]),
  makePattern('diag-4', 'Full 4-Cell Diagonal', 4, [
    [[0, 0], [1, 1], [2, 2], [3, 3]],
    [[0, 3], [1, 2], [2, 1], [3, 0]],
  ]),
  makePattern('corners-4', 'Four Outer Corners Match', 4, [
    [[0, 0], [0, 3], [3, 0], [3, 3]],
  ]),
  makePattern('center-2x2-4', 'Center 2×2 Core', 4, [
    [[1, 1], [1, 2], [2, 1], [2, 2]],
  ]),
  makePattern('x-4', 'Full 4×4 X-Cross', 4, [
    [[0, 0], [1, 1], [2, 2], [3, 3], [0, 3], [1, 2], [2, 1], [3, 0]],
  ]),
  makePattern('diamond-4', 'Outer Midpoint Diamond', 4, [
    [[0, 1], [0, 2], [1, 0], [2, 0], [1, 3], [2, 3], [3, 1], [3, 2]],
  ]),
  makePattern('corners-plus-core-4', 'Four Corners + Inner Diagonal', 4, [
    [[0, 0], [0, 3], [3, 0], [3, 3], [1, 1], [2, 2]],
    [[0, 0], [0, 3], [3, 0], [3, 3], [1, 2], [2, 1]],
  ]),
  makePattern('checker-corners-4', 'Dual 2×2 Opposite Quadrants', 4, [
    [[0, 0], [0, 1], [1, 0], [1, 1], [2, 2], [2, 3], [3, 2], [3, 3]],
    [[0, 2], [0, 3], [1, 2], [1, 3], [2, 0], [2, 1], [3, 0], [3, 1]],
  ]),
  makePattern('l-tetro-4', 'Border L-Frame', 4, [
    [[0, 0], [1, 0], [2, 0], [3, 0], [3, 1], [3, 2], [3, 3]],
    [[0, 3], [1, 3], [2, 3], [3, 3], [3, 2], [3, 1], [3, 0]],
    [[0, 0], [0, 1], [0, 2], [0, 3], [1, 0], [2, 0], [3, 0]],
    [[0, 0], [0, 1], [0, 2], [0, 3], [1, 3], [2, 3], [3, 3]],
  ]),
];

const TIER_PATTERNS: Record<InductiveTier, PatternSpec[]> = {
  easy: EASY_PATTERNS,
  medium: MEDIUM_PATTERNS,
  hard: HARD_PATTERNS,
};

function pickFrom<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)];
}

const ALL_SYMBOLS: InductiveSymbolId[] = [0, 1, 2, 3, 4, 5, 6, 7];

function matchesAnySymbol(
  pattern: PatternSpec,
  cells: InductiveSymbolId[][],
  excludeSymbol?: InductiveSymbolId
): boolean {
  return ALL_SYMBOLS.some(
    (sym) => sym !== excludeSymbol && pattern.matches(cells, sym)
  );
}

function serializeGrid(cells: InductiveSymbolId[][]): string {
  return cells.map((row) => row.join(',')).join('|');
}

function buildGuaranteedCleanGrid(
  size: 3 | 4,
  pool: InductiveSymbolId[]
): InductiveSymbolId[][] {
  const safePool = pool.length >= 4 ? pool : ALL_SYMBOLS;
  const cells: InductiveSymbolId[][] = [];
  for (let r = 0; r < size; r++) {
    const row: InductiveSymbolId[] = [];
    for (let c = 0; c < size; c++) {
      const idx = (r * 2 + c * 3) % safePool.length;
      row.push(safePool[idx]);
    }
    cells.push(row);
  }
  return cells;
}

function buildMatchingGrid(
  pattern: PatternSpec,
  chosenVariant: InductiveCellCoord[],
  targetSym: InductiveSymbolId,
  fillerPool: InductiveSymbolId[],
  allowTargetNoise: boolean,
  rng: () => number
): InductiveGridData {
  const { size } = pattern;
  const variantSet = new Set(chosenVariant.map((c) => `${c.row},${c.col}`));

  for (let attempt = 0; attempt < 60; attempt++) {
    const cells: InductiveSymbolId[][] = Array.from({ length: size }, () =>
      Array.from({ length: size }, () => fillerPool[0])
    );

    for (const { row, col } of chosenVariant) {
      cells[row][col] = targetSym;
    }

    let strayTargetUsed = false;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (variantSet.has(`${r},${c}`)) continue;
        if (allowTargetNoise && !strayTargetUsed && rng() < 0.12) {
          cells[r][c] = targetSym;
          strayTargetUsed = true;
        } else {
          cells[r][c] = pickFrom(fillerPool, rng);
        }
      }
    }

    if (
      pattern.matches(cells, targetSym) &&
      !matchesAnySymbol(pattern, cells, targetSym)
    ) {
      return {
        size,
        cells,
        patternCells: chosenVariant,
      };
    }
  }

  const fallback = buildGuaranteedCleanGrid(size, fillerPool);
  for (const { row, col } of chosenVariant) {
    fallback[row][col] = targetSym;
  }
  return {
    size,
    cells: fallback,
    patternCells: chosenVariant,
  };
}

function buildDistractorGrid(
  pattern: PatternSpec,
  targetSym: InductiveSymbolId,
  fillerPool: InductiveSymbolId[],
  strategy: 'broken_pattern' | 'scattered_target',
  rng: () => number
): InductiveGridData {
  const { size } = pattern;
  const variants = pattern.getVariants();

  for (let attempt = 0; attempt < 80; attempt++) {
    const baseVariant = pickFrom(variants, rng);
    const cells: InductiveSymbolId[][] = Array.from({ length: size }, () =>
      Array.from({ length: size }, () => pickFrom(fillerPool, rng))
    );

    if (strategy === 'broken_pattern') {
      for (const { row, col } of baseVariant) {
        cells[row][col] = targetSym;
      }
      const breakIndices = seededShuffle(
        Array.from({ length: baseVariant.length }, (_, i) => i),
        rng
      );
      const numBreaks = baseVariant.length >= 5 ? 2 : 1;
      for (let b = 0; b < numBreaks; b++) {
        const cellToBreak = baseVariant[breakIndices[b]];
        cells[cellToBreak.row][cellToBreak.col] = pickFrom(fillerPool, rng);
      }
    } else {
      const allCoords: InductiveCellCoord[] = [];
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          allCoords.push({ row: r, col: c });
        }
      }
      const targetCount = Math.min(baseVariant.length, size === 3 ? 3 : 5);
      const pickedCoords = seededShuffle(allCoords, rng).slice(0, targetCount);
      for (const { row, col } of pickedCoords) {
        cells[row][col] = targetSym;
      }
    }

    // CRITICAL INVARIANT: Must NOT match `pattern` for targetSym OR ANY other symbol!
    if (!matchesAnySymbol(pattern, cells)) {
      return { size, cells, patternCells: [] };
    }
  }

  const safeCells = buildGuaranteedCleanGrid(size, fillerPool);
  return { size, cells: safeCells, patternCells: [] };
}

/**
 * Generates a mathematically verified Inductive Challenge round.
 */
export function generateInductivePuzzle(
  level: number,
  previousPatternId?: string,
  forcedTier?: InductiveTier,
  rng: () => number = Math.random,
  forcedPattern?: PatternSpec,
  customId?: string
): InductivePuzzle {
  const tier = forcedTier ?? getInductiveTierForLevel(level);
  const pool = TIER_PATTERNS[tier];
  const eligible =
    pool.length > 1 && previousPatternId
      ? pool.filter((p) => p.id !== previousPatternId)
      : pool;
  const pattern = forcedPattern ?? pickFrom(eligible, rng);

  const shuffledSyms = seededShuffle(ALL_SYMBOLS, rng);
  const targetSymbol = shuffledSyms[0];
  const fillerCount = tier === 'easy' ? 4 : tier === 'medium' ? 5 : 6;
  const fillerPool = shuffledSyms.slice(1, 1 + fillerCount);

  const variants = seededShuffle(pattern.getVariants(), rng);
  const pickVariant = (idx: number) => variants[idx % variants.length];
  const allowNoise = tier === 'hard';

  const example1 = buildMatchingGrid(pattern, pickVariant(0), targetSymbol, fillerPool, allowNoise, rng);
  const example2 = buildMatchingGrid(pattern, pickVariant(1), targetSymbol, fillerPool, allowNoise, rng);

  const matchA = buildMatchingGrid(pattern, pickVariant(2), targetSymbol, fillerPool, allowNoise, rng);
  let matchB = buildMatchingGrid(pattern, pickVariant(3), targetSymbol, fillerPool, allowNoise, rng);
  for (let tries = 0; tries < 10 && serializeGrid(matchB.cells) === serializeGrid(matchA.cells); tries++) {
    matchB = buildMatchingGrid(pattern, pickVariant(3 + tries), targetSymbol, fillerPool, allowNoise, rng);
  }

  const wrongA = buildDistractorGrid(pattern, targetSymbol, fillerPool, 'broken_pattern', rng);
  let wrongB = buildDistractorGrid(pattern, targetSymbol, fillerPool, 'scattered_target', rng);
  for (let tries = 0; tries < 10 && serializeGrid(wrongB.cells) === serializeGrid(wrongA.cells); tries++) {
    wrongB = buildDistractorGrid(pattern, targetSymbol, fillerPool, 'broken_pattern', rng);
  }

  const rawOptions = seededShuffle(
    [
      { ...matchA, isCorrect: true },
      { ...matchB, isCorrect: true },
      { ...wrongA, isCorrect: false },
      { ...wrongB, isCorrect: false },
    ],
    rng
  );

  const options = rawOptions.map((opt, idx) => ({
    ...opt,
    id: idx,
  })) as [InductiveOption, InductiveOption, InductiveOption, InductiveOption];

  const correctIndices = options
    .filter((o) => o.isCorrect)
    .map((o) => o.id) as [number, number];

  return {
    id: customId ?? `${pattern.id}-L${level}-${Math.floor(rng() * 1e6)}`,
    patternId: pattern.id,
    level,
    tier,
    size: pattern.size,
    ruleLabel: pattern.label,
    targetSymbol,
    examples: [example1, example2],
    options,
    correctIndices,
  };
}

function serializeInductiveSignature(p: InductivePuzzle): string {
  return [
    p.patternId,
    p.targetSymbol,
    serializeGrid(p.examples[0].cells),
    serializeGrid(p.examples[1].cells),
  ].join('#');
}

function buildInductiveTierPool(tier: InductiveTier, seed: number): InductivePuzzle[] {
  const rng = createSeededRng(seed);
  const patterns = TIER_PATTERNS[tier];
  const pool: InductivePuzzle[] = [];
  const seen = new Set<string>();
  let attempt = 0;

  while (pool.length < QUESTIONS_PER_DIFFICULTY && attempt < 4000) {
    attempt++;
    const idx = pool.length;
    // Rotate evenly across every pattern spec in the tier for balanced variety
    const pattern = patterns[idx % patterns.length];
    const puzzle = generateInductivePuzzle(
      (idx % 15) + 1,
      undefined,
      tier,
      rng,
      pattern,
      `ind-${tier}-q${idx + 1}`
    );
    const sig = serializeInductiveSignature(puzzle);
    if (!seen.has(sig)) {
      seen.add(sig);
      pool.push(puzzle);
    }
  }
  return pool;
}

let cachedInductiveBank: TieredQuestionBank<InductivePuzzle> | null = null;

/**
 * Returns the complete 150-question verified Inductive Challenge bank:
 * 50 Easy (3×3) + 50 Medium (3×3) + 50 Hard (4×4) unique pattern puzzles.
 */
export function getInductiveQuestionBank(): TieredQuestionBank<InductivePuzzle> {
  if (cachedInductiveBank) return cachedInductiveBank;
  cachedInductiveBank = {
    easy: buildInductiveTierPool('easy', 51001),
    medium: buildInductiveTierPool('medium', 52002),
    hard: buildInductiveTierPool('hard', 53003),
  };
  return cachedInductiveBank;
}

export function createInductiveSessionDeck(): TieredQuestionDeck<InductivePuzzle> {
  return new TieredQuestionDeck(getInductiveQuestionBank());
}
