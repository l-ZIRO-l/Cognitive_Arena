import {
  computeChanceCorrectedPct,
  GRID_SPRINT_SECONDS,
  type StandardDifficulty,
} from '../utils/scoring';
import {
  createSeededRng,
  QUESTIONS_PER_DIFFICULTY,
  seededShuffle,
  TieredQuestionDeck,
  type TieredQuestionBank,
} from './questionBank';

export type GridValidationMode = 'symmetry' | 'arithmetic';
export type MatrixOperator = '+' | '-';

export interface ConstellationDot {
  id: number;
  /** Normalized horizontal center coordinate in [0.11, 0.89] */
  x: number;
  /** Normalized vertical center coordinate in [0.11, 0.89] */
  y: number;
}

export type DotMatrix = boolean[][];

export interface SymmetryValidationQuestion {
  id: string;
  tier?: StandardDifficulty;
  mode: 'symmetry';
  matrixSize: number;
  leftMatrix: DotMatrix;
  rightMatrix: DotMatrix;
  isCorrect: boolean; // true = Symmetrical, false = Not Symmetrical
  explanation: string;
}

export interface ArithmeticValidationQuestion {
  id: string;
  tier?: StandardDifficulty;
  mode: 'arithmetic';
  operator: MatrixOperator;
  matrixSize: number;
  matrixA: DotMatrix;
  matrixB: DotMatrix;
  matrixC: DotMatrix;
  isCorrect: boolean; // true = Valid equation, false = Not Valid
  explanation: string;
}

export type GridValidationQuestion =
  | SymmetryValidationQuestion
  | ArithmeticValidationQuestion;

export interface GridRoundConfig {
  round: number;
  tierLabel: string;
  bankTier: StandardDifficulty;
  /** Normalized weight out of 100 total points (sum across 5 rounds = 100) */
  maxPoints: number;
  constellationSize: number;
  cycles: number;
  flashMs: number;
  validationMode: GridValidationMode;
  matrixSizes: number[];
  mutationCountRange: [number, number];
  minDotDistance: number;
}

export interface GridRoundData {
  config: GridRoundConfig;
  dots: ConstellationDot[];
  /** Ordered sequence of distinct dot IDs that flash during this round */
  targetSequence: number[];
  /** One validation question per memory flash cycle */
  questions: GridValidationQuestion[];
}

export interface GridRoundResult {
  round: number;
  tierLabel: string;
  validationMode: GridValidationMode;
  targetSequence: number[];
  selectedSequence: number[];
  exactMatches: number;
  wrongOrderHits: number;
  totalTargets: number;
  recallPct: number;
  validationCorrect: number;
  validationWrong: number;
  totalValidations: number;
  rawValidationPct: number;
  validationPct: number;
  combinedPct: number;
  passedBenchmark: boolean;
  pointsEarned: number;
  maxRoundPoints: number;
}

export const TOTAL_GRID_ROUNDS = 5;
export const MIN_GRID_SPAN_LEVEL = 1;
export const MAX_GRID_SPAN_LEVEL = 5;
export const TOTAL_GRID_TIME_SEC = GRID_SPRINT_SECONDS; // 5 minutes
export const PASS_BENCHMARK_PCT = 70;

export function nextAdaptiveGridSpanLevel(
  currentSpanLevel: number,
  passedBenchmark: boolean
): number {
  if (passedBenchmark) {
    return Math.min(MAX_GRID_SPAN_LEVEL, currentSpanLevel + 1);
  }
  return Math.max(MIN_GRID_SPAN_LEVEL, currentSpanLevel - 1);
}

/**
 * 5 escalating rounds whose maxPoints sum to exactly 100 (14 + 16 + 20 + 24 + 26 = 100).
 */
export const GRID_ROUND_CONFIGS: GridRoundConfig[] = [
  {
    round: 1,
    tierLabel: 'Easy · Warm-Up',
    bankTier: 'easy',
    maxPoints: 14,
    constellationSize: 8,
    cycles: 3,
    flashMs: 2500,
    validationMode: 'symmetry',
    matrixSizes: [3],
    mutationCountRange: [2, 2],
    minDotDistance: 0.215,
  },
  {
    round: 2,
    tierLabel: 'Easy · Foundation',
    bankTier: 'easy',
    maxPoints: 16,
    constellationSize: 10,
    cycles: 4,
    flashMs: 2500,
    validationMode: 'arithmetic',
    matrixSizes: [3],
    mutationCountRange: [2, 2],
    minDotDistance: 0.2,
  },
  {
    round: 3,
    tierLabel: 'Medium · Symmetry',
    bankTier: 'medium',
    maxPoints: 20,
    constellationSize: 12,
    cycles: 5,
    flashMs: 2200,
    validationMode: 'symmetry',
    matrixSizes: [4],
    mutationCountRange: [1, 2],
    minDotDistance: 0.185,
  },
  {
    round: 4,
    tierLabel: 'Hard · Arithmetic',
    bankTier: 'hard',
    maxPoints: 24,
    constellationSize: 14,
    cycles: 6,
    flashMs: 2200,
    validationMode: 'arithmetic',
    matrixSizes: [4, 5],
    mutationCountRange: [1, 1],
    minDotDistance: 0.172,
  },
  {
    round: 5,
    tierLabel: 'Hard · Master',
    bankTier: 'hard',
    maxPoints: 26,
    constellationSize: 16,
    cycles: 7,
    flashMs: 2000,
    validationMode: 'symmetry',
    matrixSizes: [5],
    mutationCountRange: [1, 1],
    minDotDistance: 0.16,
  },
];

function randInt(min: number, max: number, rng: () => number = Math.random): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

export function createEmptyMatrix(size: number): DotMatrix {
  return Array.from({ length: size }, () => Array.from({ length: size }, () => false));
}

export function cloneMatrix(m: DotMatrix): DotMatrix {
  return m.map((row) => [...row]);
}

export function countActiveDots(m: DotMatrix): number {
  let count = 0;
  for (let r = 0; r < m.length; r++) {
    for (let c = 0; c < m[r].length; c++) {
      if (m[r][c]) count++;
    }
  }
  return count;
}

export function mirrorMatrixHorizontal(m: DotMatrix): DotMatrix {
  const n = m.length;
  return m.map((row) => row.map((_, c) => row[n - 1 - c]));
}

export function matricesEqual(a: DotMatrix, b: DotMatrix): boolean {
  if (a.length !== b.length) return false;
  for (let r = 0; r < a.length; r++) {
    for (let c = 0; c < a[r].length; c++) {
      if (a[r][c] !== b[r][c]) return false;
    }
  }
  return true;
}

export function isHorizontallyMirrored(left: DotMatrix, right: DotMatrix): boolean {
  return matricesEqual(mirrorMatrixHorizontal(left), right);
}

/** Matrix Addition (+): visual overlay / union (dot active if in A OR B). */
export function addMatrices(a: DotMatrix, b: DotMatrix): DotMatrix {
  const n = a.length;
  return Array.from({ length: n }, (_, r) =>
    Array.from({ length: n }, (_, c) => Boolean(a[r][c] || b[r][c]))
  );
}

/** Matrix Subtraction (-): dot removal / difference (dot active if in A AND NOT in B). */
export function subtractMatrices(a: DotMatrix, b: DotMatrix): DotMatrix {
  const n = a.length;
  return Array.from({ length: n }, (_, r) =>
    Array.from({ length: n }, (_, c) => Boolean(a[r][c] && !b[r][c]))
  );
}

function serializeMatrix(m: DotMatrix): string {
  return m.map((row) => row.map((v) => (v ? '1' : '0')).join('')).join('/');
}

/**
 * Generates a scattered constellation of non-overlapping circular dots inside
 * normalized coordinates [0.115, 0.885] using rejection sampling with guaranteed spacing.
 */
export function generateConstellation(count: number, minDistance: number): ConstellationDot[] {
  const margin = 0.115;
  const span = 1 - margin * 2;

  for (let relaxStep = 0; relaxStep < 6; relaxStep++) {
    const requiredDist = Math.max(0.145, minDistance - relaxStep * 0.008);
    const reqSq = requiredDist * requiredDist;

    for (let restart = 0; restart < 25; restart++) {
      const dots: ConstellationDot[] = [];
      let attempts = 0;
      const maxAttempts = count * 120;

      while (dots.length < count && attempts < maxAttempts) {
        attempts++;
        const x = margin + Math.random() * span;
        const y = margin + Math.random() * span;

        let ok = true;
        for (let i = 0; i < dots.length; i++) {
          const dx = dots[i].x - x;
          const dy = dots[i].y - y;
          if (dx * dx + dy * dy < reqSq) {
            ok = false;
            break;
          }
        }

        if (ok) {
          dots.push({ id: dots.length, x, y });
        }
      }

      if (dots.length === count) {
        return dots;
      }
    }
  }

  const cols = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);
  const cellW = span / cols;
  const cellH = span / rows;
  const slots: ConstellationDot[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (slots.length >= count) break;
      const jitterX = (Math.random() - 0.5) * cellW * 0.34;
      const jitterY = (Math.random() - 0.5) * cellH * 0.34;
      slots.push({
        id: slots.length,
        x: margin + (c + 0.5) * cellW + jitterX,
        y: margin + (r + 0.5) * cellH + jitterY,
      });
    }
  }
  return slots;
}

function generatePatternMatrix(
  size: number,
  targetActive: number,
  preferAsymmetric = false,
  rng: () => number = Math.random
): DotMatrix {
  const totalCells = size * size;
  const clampedTarget = Math.max(2, Math.min(totalCells - 2, targetActive));

  for (let attempt = 0; attempt < 30; attempt++) {
    const allCoords: Array<[number, number]> = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        allCoords.push([r, c]);
      }
    }
    const chosen = seededShuffle(allCoords, rng).slice(0, clampedTarget);
    const mat = createEmptyMatrix(size);
    for (const [r, c] of chosen) {
      mat[r][c] = true;
    }

    if (!preferAsymmetric || !matricesEqual(mat, mirrorMatrixHorizontal(mat))) {
      return mat;
    }
  }

  const mat = createEmptyMatrix(size);
  mat[0][0] = true;
  mat[1][0] = true;
  mat[size - 1][size - 1] = true;
  return mat;
}

function mutateMatrix(
  base: DotMatrix,
  flipCount: number,
  preserveDotCount: boolean,
  rng: () => number = Math.random
): DotMatrix {
  const n = base.length;
  const mutated = cloneMatrix(base);

  if (preserveDotCount) {
    const active: Array<[number, number]> = [];
    const inactive: Array<[number, number]> = [];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (mutated[r][c]) active.push([r, c]);
        else inactive.push([r, c]);
      }
    }
    if (active.length > 0 && inactive.length > 0) {
      const [ar, ac] = active[randInt(0, active.length - 1, rng)];
      const sortedInactive = [...inactive].sort((p1, p2) => {
        const d1 = Math.abs(p1[0] - ar) + Math.abs(p1[1] - ac);
        const d2 = Math.abs(p2[0] - ar) + Math.abs(p2[1] - ac);
        return d1 - d2;
      });
      const pickPool = sortedInactive.slice(0, Math.min(4, sortedInactive.length));
      const [ir, ic] = pickPool[randInt(0, pickPool.length - 1, rng)];
      mutated[ar][ac] = false;
      mutated[ir][ic] = true;
      return mutated;
    }
  }

  const coords: Array<[number, number]> = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      coords.push([r, c]);
    }
  }
  const picks = seededShuffle(coords, rng).slice(0, flipCount);
  for (const [r, c] of picks) {
    mutated[r][c] = !mutated[r][c];
  }

  const count = countActiveDots(mutated);
  if (count === 0) {
    mutated[0][0] = true;
  } else if (count === n * n) {
    mutated[0][0] = false;
  }
  return mutated;
}

export function generateSymmetryQuestion(
  round: number,
  index: number,
  matrixSize: number,
  isSymmetrical: boolean,
  mutationCountRange: [number, number],
  rng: () => number = Math.random,
  tier?: StandardDifficulty,
  customId?: string
): SymmetryValidationQuestion {
  const totalCells = matrixSize * matrixSize;
  const minDots = Math.max(3, Math.floor(totalCells * 0.34));
  const maxDots = Math.min(totalCells - 3, Math.ceil(totalCells * 0.56));
  const targetDots = randInt(minDots, maxDots, rng);

  const leftMatrix = generatePatternMatrix(matrixSize, targetDots, true, rng);
  const trueMirror = mirrorMatrixHorizontal(leftMatrix);

  let rightMatrix: DotMatrix;
  if (isSymmetrical) {
    rightMatrix = trueMirror;
  } else {
    const flips = randInt(mutationCountRange[0], mutationCountRange[1], rng);
    const preserveCount = round >= 3 && rng() < 0.5;
    let candidate = mutateMatrix(trueMirror, flips, preserveCount, rng);
    let guard = 0;
    while (isHorizontallyMirrored(leftMatrix, candidate) && guard < 15) {
      candidate = mutateMatrix(trueMirror, Math.max(1, flips), false, rng);
      guard++;
    }
    rightMatrix = candidate;
  }

  const verified = isHorizontallyMirrored(leftMatrix, rightMatrix);
  return {
    id: customId ?? `r${round}-q${index}-sym`,
    tier,
    mode: 'symmetry',
    matrixSize,
    leftMatrix,
    rightMatrix,
    isCorrect: verified,
    explanation: verified
      ? 'Exact left-right mirror reflection across the center axis.'
      : 'Dot positions do not match a mirror reflection across the center axis.',
  };
}

export function generateArithmeticQuestion(
  round: number,
  index: number,
  matrixSize: number,
  operator: MatrixOperator,
  isValid: boolean,
  mutationCountRange: [number, number],
  rng: () => number = Math.random,
  tier?: StandardDifficulty,
  customId?: string
): ArithmeticValidationQuestion {
  const totalCells = matrixSize * matrixSize;
  const matrixA = createEmptyMatrix(matrixSize);
  const matrixB = createEmptyMatrix(matrixSize);
  let trueC = createEmptyMatrix(matrixSize);

  const allCoords: Array<[number, number]> = [];
  for (let r = 0; r < matrixSize; r++) {
    for (let c = 0; c < matrixSize; c++) {
      allCoords.push([r, c]);
    }
  }
  const shuffled = seededShuffle(allCoords, rng);

  if (operator === '+') {
    const countA = Math.max(2, Math.floor(totalCells * (matrixSize === 3 ? 0.34 : 0.28)));
    const countB = Math.max(2, Math.floor(totalCells * (matrixSize === 3 ? 0.34 : 0.28)));
    const overlap = randInt(0, Math.min(2, countA - 1), rng);

    const coordsA = shuffled.slice(0, countA);
    const sharedFromA = seededShuffle(coordsA, rng).slice(0, overlap);
    const uniqueB = shuffled.slice(countA, countA + (countB - overlap));
    const coordsB = [...sharedFromA, ...uniqueB];

    for (const [r, c] of coordsA) matrixA[r][c] = true;
    for (const [r, c] of coordsB) matrixB[r][c] = true;
    trueC = addMatrices(matrixA, matrixB);
  } else {
    const countA = Math.min(
      totalCells - 2,
      Math.max(4, Math.floor(totalCells * (matrixSize === 3 ? 0.62 : 0.52)))
    );
    const removeFromA = Math.max(2, Math.floor(countA * 0.45));
    const extraOutsideA = round >= 4 && rng() < 0.4 ? 1 : 0;

    const coordsA = shuffled.slice(0, countA);
    const coordsToRemove = seededShuffle(coordsA, rng).slice(0, removeFromA);
    const coordsOutside = shuffled.slice(countA, countA + extraOutsideA);
    const coordsB = [...coordsToRemove, ...coordsOutside];

    for (const [r, c] of coordsA) matrixA[r][c] = true;
    for (const [r, c] of coordsB) matrixB[r][c] = true;
    trueC = subtractMatrices(matrixA, matrixB);
  }

  let matrixC: DotMatrix;
  if (isValid) {
    matrixC = cloneMatrix(trueC);
  } else {
    const flips = randInt(mutationCountRange[0], mutationCountRange[1], rng);
    const preserveCount = round >= 4 && rng() < 0.35;
    let candidate = mutateMatrix(trueC, flips, preserveCount, rng);
    let guard = 0;
    while (matricesEqual(candidate, trueC) && guard < 15) {
      candidate = mutateMatrix(trueC, Math.max(1, flips), false, rng);
      guard++;
    }
    matrixC = candidate;
  }

  const expected = operator === '+' ? addMatrices(matrixA, matrixB) : subtractMatrices(matrixA, matrixB);
  const verified = matricesEqual(matrixC, expected);

  return {
    id: customId ?? `r${round}-q${index}-arith`,
    tier,
    mode: 'arithmetic',
    operator,
    matrixSize,
    matrixA,
    matrixB,
    matrixC,
    isCorrect: verified,
    explanation:
      operator === '+'
        ? verified
          ? 'Valid: Matrix C contains every dot from Matrix A combined with Matrix B.'
          : 'Not Valid: Matrix C does not match the combined dots of Matrix A + Matrix B.'
        : verified
          ? 'Valid: Matrix C equals Matrix A with every dot from Matrix B removed.'
          : 'Not Valid: Matrix C does not match Matrix A with Matrix B dots removed.',
  };
}

function serializeGridQuestion(q: GridValidationQuestion): string {
  if (q.mode === 'symmetry') {
    return `sym:${q.matrixSize}:${serializeMatrix(q.leftMatrix)}=${serializeMatrix(q.rightMatrix)}`;
  }
  return `arith:${q.operator}:${q.matrixSize}:${serializeMatrix(q.matrixA)},${serializeMatrix(q.matrixB)}=${serializeMatrix(q.matrixC)}`;
}

/**
 * Builds 50 verified unique validation questions for a difficulty tier:
 * - 25 Mirror Symmetry questions (balanced True/False)
 * - 25 Matrix Arithmetic questions (balanced '+'/'-' and True/False)
 */
function buildGridTierPool(tier: StandardDifficulty, seed: number): GridValidationQuestion[] {
  const rng = createSeededRng(seed);
  const pool: GridValidationQuestion[] = [];
  const seen = new Set<string>();

  const symRound = tier === 'easy' ? 1 : tier === 'medium' ? 3 : 5;
  const arithRound = tier === 'easy' ? 2 : tier === 'medium' ? 3 : 4;
  const mutRange: [number, number] =
    tier === 'easy' ? [2, 2] : tier === 'medium' ? [1, 2] : [1, 1];

  const half = QUESTIONS_PER_DIFFICULTY / 2; // 25 Symmetry + 25 Arithmetic = 50

  // 25 Symmetry questions
  let symCount = 0;
  let guard = 0;
  while (symCount < half && guard < 2000) {
    guard++;
    const size = tier === 'easy' ? 3 : tier === 'medium' ? 4 : 5;
    const isSym = symCount % 2 === 0;
    const q = generateSymmetryQuestion(
      symRound,
      symCount,
      size,
      isSym,
      mutRange,
      rng,
      tier,
      `grid-${tier}-sym-${symCount + 1}`
    );
    const sig = serializeGridQuestion(q);
    if (!seen.has(sig)) {
      seen.add(sig);
      pool.push(q);
      symCount++;
    }
  }

  // 25 Arithmetic questions
  let arithCount = 0;
  guard = 0;
  while (arithCount < half && guard < 2000) {
    guard++;
    const size =
      tier === 'easy' ? 3 : tier === 'medium' ? 4 : arithCount % 2 === 0 ? 4 : 5;
    const op: MatrixOperator = arithCount % 2 === 0 ? '+' : '-';
    const isValid = Math.floor(arithCount / 2) % 2 === 0;
    const q = generateArithmeticQuestion(
      arithRound,
      arithCount,
      size,
      op,
      isValid,
      mutRange,
      rng,
      tier,
      `grid-${tier}-arith-${arithCount + 1}`
    );
    const sig = serializeGridQuestion(q);
    if (!seen.has(sig)) {
      seen.add(sig);
      pool.push(q);
      arithCount++;
    }
  }

  return pool;
}

let cachedGridBank: TieredQuestionBank<GridValidationQuestion> | null = null;

/**
 * Returns the complete 150-question verified Grid Challenge validation bank:
 * 50 Easy (3×3) + 50 Medium (4×4) + 50 Hard (4×4–5×5) unique symmetry & arithmetic checks.
 */
export function getGridQuestionBank(): TieredQuestionBank<GridValidationQuestion> {
  if (cachedGridBank) return cachedGridBank;
  cachedGridBank = {
    easy: buildGridTierPool('easy', 71001),
    medium: buildGridTierPool('medium', 72002),
    hard: buildGridTierPool('hard', 73003),
  };
  return cachedGridBank;
}

export function createGridSessionDeck(): TieredQuestionDeck<GridValidationQuestion> {
  return new TieredQuestionDeck(getGridQuestionBank());
}

export interface GridQuestionSource {
  drawForTier?: (
    tier: StandardDifficulty,
    predicate?: (item: GridValidationQuestion) => boolean
  ) => GridValidationQuestion;
  draw?: (
    tier: StandardDifficulty,
    predicate?: (item: GridValidationQuestion) => boolean
  ) => GridValidationQuestion;
}

/**
 * Generates a full Grid Challenge round drawing fresh non-repeating questions
 * from the 150-question Easy/Medium/Hard bank (with balanced True/False ground truth).
 * Supports continuous adaptive rounds during the 5-minute sprint (alternating Symmetry & Matrix +/-).
 */
export function generateGridRound(
  roundNumber: number,
  source?: GridQuestionSource,
  spanLevel?: number
): GridRoundData {
  const activeSource: GridQuestionSource = source ?? createGridSessionDeck();
  const drawQuestion = (
    tier: StandardDifficulty,
    predicate: (q: GridValidationQuestion) => boolean
  ): GridValidationQuestion => {
    if (activeSource.drawForTier) {
      return activeSource.drawForTier(tier, predicate);
    }
    return activeSource.draw!(tier, predicate);
  };

  const safeRound = Math.max(1, Math.floor(roundNumber));
  const clampedSpan = Math.max(
    MIN_GRID_SPAN_LEVEL,
    Math.min(MAX_GRID_SPAN_LEVEL, spanLevel ?? safeRound)
  );
  const baseConfig = GRID_ROUND_CONFIGS[clampedSpan - 1];
  const validationMode: GridValidationMode = safeRound % 2 === 1 ? 'symmetry' : 'arithmetic';
  const config: GridRoundConfig = {
    ...baseConfig,
    round: safeRound,
    validationMode,
    tierLabel: `${
      baseConfig.bankTier === 'easy'
        ? 'Easy'
        : baseConfig.bankTier === 'medium'
          ? 'Medium'
          : 'Hard'
    } · ${baseConfig.cycles} Dots`,
  };

  const dots = generateConstellation(config.constellationSize, config.minDotDistance);
  const targetSequence = seededShuffle(
    dots.map((d) => d.id),
    Math.random
  ).slice(0, config.cycles);

  const trueCount = Math.floor(config.cycles / 2) + (Math.random() < 0.5 ? config.cycles % 2 : 0);
  const truthFlags = seededShuffle(
    Array.from({ length: config.cycles }, (_, idx) => idx < trueCount),
    Math.random
  );

  const operators: MatrixOperator[] = seededShuffle(
    Array.from({ length: config.cycles }, (_, idx) => (idx % 2 === 0 ? '+' : '-')),
    Math.random
  );

  const questions: GridValidationQuestion[] = truthFlags.map((shouldBeTrue, idx) => {
    if (config.validationMode === 'symmetry') {
      return drawQuestion(
        config.bankTier,
        (q) => q.mode === 'symmetry' && q.isCorrect === shouldBeTrue
      );
    }
    const op = operators[idx];
    return drawQuestion(
      config.bankTier,
      (q) => q.mode === 'arithmetic' && q.operator === op && q.isCorrect === shouldBeTrue
    );
  });

  return {
    config,
    dots,
    targetSequence,
    questions,
  };
}

/**
 * Evaluates a completed round on the normalized 0–100 scale using:
 * - 60% Exact-Order Sequence Recall
 * - 40% Chance-Corrected Validation Accuracy (50/50 random guessing yields 0%)
 */
export function evaluateGridRound(
  roundData: GridRoundData,
  selectedSequence: number[],
  validationCorrect: number
): GridRoundResult {
  const { config, targetSequence } = roundData;
  const totalTargets = targetSequence.length;
  const targetSet = new Set(targetSequence);

  let exactMatches = 0;
  let wrongOrderHits = 0;

  for (let i = 0; i < selectedSequence.length; i++) {
    const pickedId = selectedSequence[i];
    if (i < totalTargets && pickedId === targetSequence[i]) {
      exactMatches++;
    } else if (targetSet.has(pickedId)) {
      wrongOrderHits++;
    }
  }

  const recallPct = Math.round((exactMatches / totalTargets) * 100);
  const totalValidations = config.cycles;
  const safeValCorrect = Math.max(0, Math.min(totalValidations, validationCorrect));
  const validationWrong = totalValidations - safeValCorrect;
  const rawValidationPct = Math.round((safeValCorrect / totalValidations) * 100);
  const validationPct = computeChanceCorrectedPct(safeValCorrect, totalValidations);
  const combinedPct = Math.round(recallPct * 0.6 + validationPct * 0.4);
  const passedBenchmark = combinedPct >= PASS_BENCHMARK_PCT;

  const pointsEarned = Math.round((config.maxPoints * combinedPct) / 100);

  return {
    round: config.round,
    tierLabel: config.tierLabel,
    validationMode: config.validationMode,
    targetSequence,
    selectedSequence,
    exactMatches,
    wrongOrderHits,
    totalTargets,
    recallPct,
    validationCorrect: safeValCorrect,
    validationWrong,
    totalValidations,
    rawValidationPct,
    validationPct,
    combinedPct,
    passedBenchmark,
    pointsEarned,
    maxRoundPoints: config.maxPoints,
  };
}
