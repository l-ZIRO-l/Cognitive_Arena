export const QUESTIONS_PER_DIFFICULTY = 50;

export interface TieredQuestionBank<T> {
  easy: readonly T[];
  medium: readonly T[];
  hard: readonly T[];
}

/**
 * Deterministic fast PRNG (Mulberry32) used to synthesize reproducible,
 * mathematically verified 50-Easy / 50-Medium / 50-Hard question banks.
 */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(items: readonly T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function randomShuffle<T>(items: readonly T[]): T[] {
  return seededShuffle(items, Math.random);
}
