import {
  ADAPTIVE_POINTS_BY_TIER,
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

export type SwitchShapeId = 0 | 1 | 2 | 3 | 4;

export type SwitchDifficulty = StandardDifficulty;

/** 1-indexed 4-element permutation: e.g. [2, 1, 3, 4] means out[0]=in[1], out[1]=in[0], out[2]=in[2], out[3]=in[3] */
export type Permutation = [number, number, number, number];

export interface SwitchLayer {
  layerIndex: number;
  options: [Permutation, Permutation, Permutation];
  correctOptionIdx: number;
  /** True when this layer is pre-selected & locked (Hard 3-layer mode) */
  isLocked: boolean;
}

export interface SwitchPuzzle {
  id: string;
  level: number;
  difficulty: SwitchDifficulty;
  topRow: [SwitchShapeId, SwitchShapeId, SwitchShapeId, SwitchShapeId];
  bottomRow: [SwitchShapeId, SwitchShapeId, SwitchShapeId, SwitchShapeId];
  layers: SwitchLayer[];
  /** Intermediate symbol rows after each layer (useful for post-answer visual trace) */
  solutionSteps: Array<[SwitchShapeId, SwitchShapeId, SwitchShapeId, SwitchShapeId]>;
}

export const SWITCH_DIFFICULTY_META: Record<
  SwitchDifficulty,
  { label: string; stars: 1 | 2 | 3; layersCount: 1 | 2 | 3; pointsReward: number }
> = {
  easy: { label: 'Easy', stars: 1, layersCount: 1, pointsReward: ADAPTIVE_POINTS_BY_TIER.easy },
  medium: { label: 'Medium', stars: 2, layersCount: 2, pointsReward: ADAPTIVE_POINTS_BY_TIER.medium },
  hard: { label: 'Hard', stars: 3, layersCount: 3, pointsReward: ADAPTIVE_POINTS_BY_TIER.hard },
};

export function permToString(p: Permutation): string {
  return p.join('');
}

export function permToSpacedString(p: Permutation): string {
  return p.join(' ');
}

export function applyPermutation(
  row: [SwitchShapeId, SwitchShapeId, SwitchShapeId, SwitchShapeId],
  perm: Permutation
): [SwitchShapeId, SwitchShapeId, SwitchShapeId, SwitchShapeId] {
  return [
    row[perm[0] - 1],
    row[perm[1] - 1],
    row[perm[2] - 1],
    row[perm[3] - 1],
  ];
}

export function rowsEqual(
  a: [SwitchShapeId, SwitchShapeId, SwitchShapeId, SwitchShapeId],
  b: [SwitchShapeId, SwitchShapeId, SwitchShapeId, SwitchShapeId]
): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
}

function generateAllPerms(): Permutation[] {
  const result: Permutation[] = [];
  const nums = [1, 2, 3, 4];
  const used = [false, false, false, false];
  const curr: number[] = [];

  const backtrack = () => {
    if (curr.length === 4) {
      result.push([curr[0], curr[1], curr[2], curr[3]]);
      return;
    }
    for (let i = 0; i < 4; i++) {
      if (used[i]) continue;
      used[i] = true;
      curr.push(nums[i]);
      backtrack();
      curr.pop();
      used[i] = false;
    }
  };
  backtrack();
  return result;
}

const ALL_PERMS: Permutation[] = generateAllPerms();
const NON_IDENTITY_PERMS: Permutation[] = ALL_PERMS.filter((p) => permToString(p) !== '1234');
const DERANGEMENT_PERMS: Permutation[] = ALL_PERMS.filter(
  (p) => p[0] !== 1 && p[1] !== 2 && p[2] !== 3 && p[3] !== 4
);

function pickFrom<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)];
}

/**
 * Counts how many valid selections across the unlocked layers transform `topRow` into `bottomRow`.
 * Guarantees every generated Switch puzzle has EXACTLY ONE valid answer combination!
 */
export function countValidSolutions(
  topRow: [SwitchShapeId, SwitchShapeId, SwitchShapeId, SwitchShapeId],
  bottomRow: [SwitchShapeId, SwitchShapeId, SwitchShapeId, SwitchShapeId],
  layers: SwitchLayer[]
): number {
  let count = 0;

  const dfs = (
    layerIdx: number,
    currRow: [SwitchShapeId, SwitchShapeId, SwitchShapeId, SwitchShapeId]
  ) => {
    if (layerIdx === layers.length) {
      if (rowsEqual(currRow, bottomRow)) count++;
      return;
    }
    const layer = layers[layerIdx];
    if (layer.isLocked) {
      dfs(layerIdx + 1, applyPermutation(currRow, layer.options[layer.correctOptionIdx]));
      return;
    }
    for (let optIdx = 0; optIdx < layer.options.length; optIdx++) {
      dfs(layerIdx + 1, applyPermutation(currRow, layer.options[optIdx]));
    }
  };

  dfs(0, topRow);
  return count;
}

/**
 * Adaptive difficulty transition (unified 0–100 rubric):
 * - Easy -> Medium after 3 consecutive Easy solves
 * - Medium -> Hard after 4 consecutive Medium solves
 * - Wrong / timeout immediately drops 1 tier
 */
export function getSwitchDifficultyForLevel(
  _level: number,
  current: SwitchDifficulty,
  lastWasCorrect: boolean | null,
  consecutiveCorrectAtTier = 0
): { next: SwitchDifficulty; nextStreak: number } {
  if (lastWasCorrect === null) {
    return { next: current, nextStreak: consecutiveCorrectAtTier };
  }
  return stepAdaptiveDifficulty(current, lastWasCorrect, consecutiveCorrectAtTier);
}

function pickDistractorPerms(
  correctPerm: Permutation,
  pool: Permutation[],
  rng: () => number
): [Permutation, Permutation] {
  const correctKey = permToString(correctPerm);
  const candidates = seededShuffle(
    pool.filter((p) => permToString(p) !== correctKey),
    rng
  );
  const close = candidates.filter((p) => {
    let matches = 0;
    for (let i = 0; i < 4; i++) {
      if (p[i] === correctPerm[i]) matches++;
    }
    return matches === 1 || matches === 2;
  });
  const source = close.length >= 2 ? close : candidates;
  return [source[0], source[1]];
}

/**
 * Generates a mathematically verified Switch Challenge puzzle
 * where EXACTLY ONE choice combination across the unlocked layers maps topRow -> bottomRow.
 */
export function generateSwitchPuzzle(
  level: number,
  difficulty: SwitchDifficulty,
  rng: () => number = Math.random,
  preferDerangement = false,
  customId?: string
): SwitchPuzzle {
  const layersCount = SWITCH_DIFFICULTY_META[difficulty].layersCount;
  const allShapes: SwitchShapeId[] = [0, 1, 2, 3, 4];
  const topRow = seededShuffle(allShapes, rng).slice(0, 4) as [
    SwitchShapeId,
    SwitchShapeId,
    SwitchShapeId,
    SwitchShapeId,
  ];

  const permPool =
    difficulty === 'hard' && preferDerangement
      ? DERANGEMENT_PERMS
      : NON_IDENTITY_PERMS;

  for (let attempt = 0; attempt < 80; attempt++) {
    const truePerms: Permutation[] = [];
    for (let l = 0; l < layersCount; l++) {
      truePerms.push(pickFrom(permPool, rng));
    }

    const steps: Array<[SwitchShapeId, SwitchShapeId, SwitchShapeId, SwitchShapeId]> = [topRow];
    let curr = topRow;
    for (const p of truePerms) {
      curr = applyPermutation(curr, p);
      steps.push(curr);
    }
    const bottomRow = curr;

    if (rowsEqual(topRow, bottomRow)) continue;

    const lockedLayerIdx = layersCount === 3 ? Math.floor(rng() * 3) : -1;

    const layers: SwitchLayer[] = truePerms.map((truePerm, lIdx) => {
      const [d1, d2] = pickDistractorPerms(
        truePerm,
        difficulty === 'easy' ? ALL_PERMS : NON_IDENTITY_PERMS,
        rng
      );
      const rawOpts = seededShuffle([truePerm, d1, d2], rng) as [
        Permutation,
        Permutation,
        Permutation,
      ];
      const correctOptionIdx = rawOpts.findIndex(
        (p) => permToString(p) === permToString(truePerm)
      );
      return {
        layerIndex: lIdx,
        options: rawOpts,
        correctOptionIdx,
        isLocked: lIdx === lockedLayerIdx,
      };
    });

    if (countValidSolutions(topRow, bottomRow, layers) === 1) {
      return {
        id: customId ?? `sw-L${level}-${difficulty}-${Math.floor(rng() * 1e6)}`,
        level,
        difficulty,
        topRow,
        bottomRow,
        layers,
        solutionSteps: steps,
      };
    }
  }

  const fallbackPerm: Permutation = [2, 1, 3, 4];
  const fallbackBottom = applyPermutation(topRow, fallbackPerm);
  return {
    id: customId ?? `sw-fb-L${level}`,
    level,
    difficulty: 'easy',
    topRow,
    bottomRow: fallbackBottom,
    layers: [
      {
        layerIndex: 0,
        options: [
          [1, 3, 4, 2],
          [1, 2, 3, 4],
          [2, 1, 3, 4],
        ],
        correctOptionIdx: 2,
        isLocked: false,
      },
    ],
    solutionSteps: [topRow, fallbackBottom],
  };
}

function serializeSwitchSignature(p: SwitchPuzzle): string {
  const layerSig = p.layers
    .map((l) => `${l.isLocked ? 'L' : 'U'}:${l.options.map(permToString).join(',')}`)
    .join('|');
  return `${p.topRow.join('')}>${p.bottomRow.join('')}:${layerSig}`;
}

function buildSwitchTierPool(difficulty: SwitchDifficulty, seed: number): SwitchPuzzle[] {
  const rng = createSeededRng(seed);
  const pool: SwitchPuzzle[] = [];
  const seen = new Set<string>();
  let attempt = 0;

  while (pool.length < QUESTIONS_PER_DIFFICULTY && attempt < 4000) {
    attempt++;
    const idx = pool.length + 1;
    // Half of the 50 Hard puzzles use pure derangement permutations for extra depth
    const preferDerangement = difficulty === 'hard' && idx % 2 === 0;
    const puzzle = generateSwitchPuzzle(
      (idx % 15) + 1,
      difficulty,
      rng,
      preferDerangement,
      `sw-${difficulty}-q${idx}`
    );
    const sig = serializeSwitchSignature(puzzle);
    if (!seen.has(sig)) {
      seen.add(sig);
      pool.push(puzzle);
    }
  }
  return pool;
}

let cachedSwitchBank: TieredQuestionBank<SwitchPuzzle> | null = null;

/**
 * Returns the complete 150-question verified Switch Challenge bank:
 * 50 Easy (1-layer) + 50 Medium (2-layer) + 50 Hard (3-layer w/ 1 locked) unique puzzles.
 */
export function getSwitchQuestionBank(): TieredQuestionBank<SwitchPuzzle> {
  if (cachedSwitchBank) return cachedSwitchBank;
  cachedSwitchBank = {
    easy: buildSwitchTierPool('easy', 61001),
    medium: buildSwitchTierPool('medium', 62002),
    hard: buildSwitchTierPool('hard', 63003),
  };
  return cachedSwitchBank;
}

export function createSwitchSessionDeck(): TieredQuestionDeck<SwitchPuzzle> {
  return new TieredQuestionDeck(getSwitchQuestionBank());
}
