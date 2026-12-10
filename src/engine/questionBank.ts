import type { StandardDifficulty } from '../utils/scoring';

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

/**
 * Shuffled non-repeating deck over a 150-question bank (50 Easy, 50 Medium, 50 Hard).
 * Ensures players receive fresh, randomized questions across a session without repeats
 * until the entire 50-question tier pool is exhausted.
 */
export class TieredQuestionDeck<T> {
  private readonly bank: TieredQuestionBank<T>;
  private readonly queues: Record<StandardDifficulty, T[]>;

  constructor(bank: TieredQuestionBank<T>) {
    this.bank = bank;
    this.queues = {
      easy: randomShuffle(bank.easy),
      medium: randomShuffle(bank.medium),
      hard: randomShuffle(bank.hard),
    };
  }

  /**
   * Draws the next question for `difficulty` without replacement.
   * Accepts an optional predicate (e.g. avoid back-to-back same pattern or filter by mode).
   */
  draw(difficulty: StandardDifficulty, predicate?: (item: T) => boolean): T {
    let queue = this.queues[difficulty];
    if (queue.length === 0) {
      queue = randomShuffle(this.bank[difficulty]);
      this.queues[difficulty] = queue;
    }

    if (predicate) {
      const idx = queue.findIndex(predicate);
      if (idx !== -1) {
        const [picked] = queue.splice(idx, 1);
        return picked;
      }
      // Refill from full pool and search again if remaining items didn't match predicate
      const refreshed = randomShuffle(this.bank[difficulty]);
      const matchIdx = refreshed.findIndex(predicate);
      if (matchIdx !== -1) {
        const [picked] = refreshed.splice(matchIdx, 1);
        this.queues[difficulty] = refreshed;
        return picked;
      }
    }

    const picked = queue.pop();
    if (picked !== undefined) {
      return picked;
    }

    // Defensive fallback (should never happen with 50-item banks)
    return this.bank[difficulty][0];
  }
}
