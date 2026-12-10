import type { GameId } from '../types/platform';
import type { StandardDifficulty } from '../utils/scoring';
import { randomShuffle, type TieredQuestionBank } from './questionBank';

/**
 * ============================================================================
 * UNIFIED COGNITIVE ENGINE
 * ============================================================================
 * Single core engine shared across all cognitive games (and future additions):
 * 1. AdaptiveDifficultyController — equal Easy start (skill = 15/100), quality-
 *    weighted progression (accuracy + speed/efficiency), and anti-yo-yo buffer.
 * 2. Cross-Session Anti-Repeat Scheduler — guarantees unique non-repeating
 *    questions both within a sprint and across consecutive "Play Again" runs.
 * 3. Centralized Plugin Adapter Registry — new games only provide their pure
 *    puzzle generator and automatically inherit difficulty, caching, & history.
 * ============================================================================
 */

export const INITIAL_ADAPTIVE_SKILL = 15; // Always start in Easy for a fair warm-up
export const EASY_TO_MEDIUM_SKILL = 35;
export const MEDIUM_TO_HARD_SKILL = 70;
const MAX_REMEMBERED_PER_TIER = 40; // Keep 40 of 50 seen IDs per tier across runs
const SEEN_STORAGE_KEY = 'cognitive_arena_seen_questions_v1';

/**
 * Default fluency timing windows (ms) per tier for timed logic/pattern games.
 * Solves at or faster than `fastMs` earn maximum quality (1.0 -> +18 skill);
 * solves at or slower than `slowMs` earn baseline quality (0.0 -> +8 skill).
 */
export const TIER_FLUENCY_WINDOWS_MS: Record<
  StandardDifficulty,
  { fastMs: number; slowMs: number }
> = {
  easy: { fastMs: 3500, slowMs: 12000 },
  medium: { fastMs: 5500, slowMs: 17000 },
  hard: { fastMs: 8000, slowMs: 24000 },
};

export interface DifficultySignal {
  /** Whether the user answered/cleared the item successfully. */
  correct: boolean;
  /**
   * Optional normalized response quality in [0, 1]
   * (e.g., move efficiency in Motion or combined accuracy margin in Grid).
   * If omitted, computed automatically from `responseTimeMs` when provided.
   */
  quality?: number;
  /** Optional elapsed response time in milliseconds (for speed-aware adaptation). */
  responseTimeMs?: number;
  /**
   * Optional scaling weight for multi-trial rounds (default 1.0; Grid uses 1.25
   * because each round evaluates 3–7 memory + verification cycles at once).
   */
  weight?: number;
}

export interface AdaptiveDifficultySnapshot {
  skill: number; // 0–100 continuous internal proficiency
  tier: StandardDifficulty; // 'easy' | 'medium' | 'hard'
  peakTier: StandardDifficulty | null;
  peakSkill: number;
  streak: number;
  bestStreak: number;
  missStreak: number;
}

export interface DifficultyUpdateResult extends AdaptiveDifficultySnapshot {
  previousTier: StandardDifficulty;
  previousSkill: number;
  deltaSkill: number;
  transition: 'up' | 'down' | 'stay';
  /** Maps current skill into 1..5 sub-levels (e.g. Grid 3..7 dot span). */
  subLevel: number;
}

export function difficultyToRank(tier: StandardDifficulty | null): number {
  if (tier === 'hard') return 3;
  if (tier === 'medium') return 2;
  if (tier === 'easy') return 1;
  return 0;
}

export function skillToTier(skill: number): StandardDifficulty {
  if (skill >= MEDIUM_TO_HARD_SKILL) return 'hard';
  if (skill >= EASY_TO_MEDIUM_SKILL) return 'medium';
  return 'easy';
}

/**
 * Maps continuous skill [0, 100] into 1-indexed discrete sub-levels [1, totalLevels].
 * For totalLevels = 5 (Grid 3..7 dots):
 *   0–19 -> 1 (3 dots)   [initial skill 15 starts here]
 *  20–39 -> 2 (4 dots)
 *  40–59 -> 3 (5 dots)
 *  60–79 -> 4 (6 dots)
 *  80–100 -> 5 (7 dots)
 */
export function skillToSubLevel(skill: number, totalLevels = 5): number {
  const clamped = Math.max(0, Math.min(100, skill));
  const bucketSize = 100 / totalLevels;
  return Math.max(1, Math.min(totalLevels, Math.floor(clamped / bucketSize) + 1));
}

export function computeResponseQuality(
  tier: StandardDifficulty,
  signal: Pick<DifficultySignal, 'quality' | 'responseTimeMs'>
): number {
  if (typeof signal.quality === 'number' && Number.isFinite(signal.quality)) {
    return Math.max(0, Math.min(1, signal.quality));
  }
  if (typeof signal.responseTimeMs === 'number' && Number.isFinite(signal.responseTimeMs)) {
    const { fastMs, slowMs } = TIER_FLUENCY_WINDOWS_MS[tier];
    if (signal.responseTimeMs <= fastMs) return 1;
    if (signal.responseTimeMs >= slowMs) return 0;
    return 1 - (signal.responseTimeMs - fastMs) / (slowMs - fastMs);
  }
  return 0.5;
}

function clampSkill(value: number): number {
  if (!Number.isFinite(value)) return INITIAL_ADAPTIVE_SKILL;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Shared continuous adaptive difficulty engine used identically by all games.
 * - Always starts on Easy (skill = 15) so every user gets a fair warm-up.
 * - Fluent, accurate solves climb quickly (+15 to +18).
 * - Careful, slower solves climb gently (+8 to +11) so learners stay in flow.
 * - Mistakes apply a controlled drop (-12, or -15 on consecutive misses) with a
 *   natural buffer so an established player isn't immediately yo-yo'd on one slip.
 */
export class AdaptiveDifficultyController {
  private skill: number = INITIAL_ADAPTIVE_SKILL;
  private peakTier: StandardDifficulty | null = null;
  private peakSkill: number = INITIAL_ADAPTIVE_SKILL;
  private streak = 0;
  private bestStreak = 0;
  private missStreak = 0;

  reset(): void {
    this.skill = INITIAL_ADAPTIVE_SKILL;
    this.peakTier = null;
    this.peakSkill = INITIAL_ADAPTIVE_SKILL;
    this.streak = 0;
    this.bestStreak = 0;
    this.missStreak = 0;
  }

  getSnapshot(): AdaptiveDifficultySnapshot {
    return {
      skill: this.skill,
      tier: skillToTier(this.skill),
      peakTier: this.peakTier,
      peakSkill: this.peakSkill,
      streak: this.streak,
      bestStreak: this.bestStreak,
      missStreak: this.missStreak,
    };
  }

  getTier(): StandardDifficulty {
    return skillToTier(this.skill);
  }

  getSubLevel(totalLevels = 5): number {
    return skillToSubLevel(this.skill, totalLevels);
  }

  /**
   * Computes the next state for a response WITHOUT mutating internal state
   * (useful for previews like Grid Challenge's Round Review screen).
   */
  previewResponse(signal: DifficultySignal, subLevelCount = 5): DifficultyUpdateResult {
    const previousSkill = this.skill;
    const previousTier = skillToTier(previousSkill);
    const weight = Math.max(0.5, Math.min(2, signal.weight ?? 1));

    let nextSkill = previousSkill;
    let nextStreak = this.streak;
    let nextBestStreak = this.bestStreak;
    let nextMissStreak = this.missStreak;
    let nextPeakTier = this.peakTier;

    if (signal.correct) {
      const quality = computeResponseQuality(previousTier, signal);
      // Ranges from +8 (slow/careful) to +18 (fast/optimal) at weight = 1.0
      const rawGain = (8 + quality * 10) * weight;
      nextSkill = clampSkill(previousSkill + rawGain);
      nextStreak = this.streak + 1;
      nextBestStreak = Math.max(this.bestStreak, nextStreak);
      nextMissStreak = 0;

      if (difficultyToRank(previousTier) > difficultyToRank(this.peakTier)) {
        nextPeakTier = previousTier;
      }
    } else {
      nextStreak = 0;
      nextMissStreak = this.missStreak + 1;
      // Single slip drops -12 (preserves established tier buffer); consecutive misses drop -15
      const baseDrop = nextMissStreak >= 2 ? 15 : 12;
      nextSkill = clampSkill(previousSkill - baseDrop * weight);
    }

    const nextTier = skillToTier(nextSkill);
    const nextPeakSkill = Math.max(this.peakSkill, nextSkill);
    const deltaSkill = nextSkill - previousSkill;
    const prevRank = difficultyToRank(previousTier);
    const nextRank = difficultyToRank(nextTier);
    const transition: 'up' | 'down' | 'stay' =
      nextRank > prevRank ? 'up' : nextRank < prevRank ? 'down' : 'stay';

    return {
      skill: nextSkill,
      tier: nextTier,
      peakTier: nextPeakTier,
      peakSkill: nextPeakSkill,
      streak: nextStreak,
      bestStreak: nextBestStreak,
      missStreak: nextMissStreak,
      previousTier,
      previousSkill,
      deltaSkill,
      transition,
      subLevel: skillToSubLevel(nextSkill, subLevelCount),
    };
  }

  /**
   * Applies a user response to update the adaptive skill rating and tier.
   */
  recordResponse(signal: DifficultySignal, subLevelCount = 5): DifficultyUpdateResult {
    const result = this.previewResponse(signal, subLevelCount);
    this.skill = result.skill;
    this.peakTier = result.peakTier;
    this.peakSkill = result.peakSkill;
    this.streak = result.streak;
    this.bestStreak = result.bestStreak;
    this.missStreak = result.missStreak;
    return result;
  }
}

// ============================================================================
// CROSS-SESSION NON-REPEATING QUESTION HISTORY STORE
// ============================================================================

type SeenHistoryMap = Record<string, string[]>;

function normalizeAccountKey(accountId?: string): string {
  const cleaned = (accountId ?? 'guest').trim().toLowerCase();
  return cleaned.length > 0 ? cleaned : 'guest';
}

function historyStorageKey(accountId: string | undefined, gameId: string, tier: StandardDifficulty): string {
  return `${normalizeAccountKey(accountId)}::${gameId}::${tier}`;
}

function readSeenHistory(): SeenHistoryMap {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(SEEN_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as SeenHistoryMap) : {};
  } catch {
    return {};
  }
}

function writeSeenHistory(map: SeenHistoryMap): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota / private-browsing errors cleanly
  }
}

function getTierSeenOrder(
  accountId: string | undefined,
  gameId: string,
  tier: StandardDifficulty
): string[] {
  const map = readSeenHistory();
  const key = historyStorageKey(accountId, gameId, tier);
  const list = map[key];
  return Array.isArray(list) ? list : [];
}

function recordTierSeenId(
  accountId: string | undefined,
  gameId: string,
  tier: StandardDifficulty,
  questionId: string,
  poolSize: number
): void {
  const map = readSeenHistory();
  const key = historyStorageKey(accountId, gameId, tier);
  const existing = Array.isArray(map[key]) ? map[key] : [];
  const filtered = existing.filter((id) => id !== questionId);
  filtered.push(questionId);

  const cap = Math.min(MAX_REMEMBERED_PER_TIER, Math.max(10, poolSize - 5));
  map[key] = filtered.length > cap ? filtered.slice(filtered.length - cap) : filtered;
  writeSeenHistory(map);
}

// ============================================================================
// GAME ADAPTER PLUGIN CONTRACT & CENTRAL ENGINE REGISTRY
// ============================================================================

export interface CognitiveGameAdapter<T> {
  /** Unique game identifier (matches GameId or future extensible game IDs). */
  id: GameId;
  /** Stable unique question ID used for within-session & cross-session deduplication. */
  getId: (item: T) => string;
  /** Optional structural pattern key to prevent back-to-back identical rules/layouts. */
  getPatternKey?: (item: T) => string;
  /** Builds or returns the verified 50-Easy / 50-Medium / 50-Hard bank for this game. */
  buildBank: () => TieredQuestionBank<T>;
}

const adapterRegistry = new Map<string, CognitiveGameAdapter<unknown>>();
const bankCache = new Map<string, TieredQuestionBank<unknown>>();

/**
 * Registers a game adapter into the unified Cognitive Engine.
 * Future games call this once to inherit adaptive difficulty, bank caching,
 * and cross-session non-repeating scheduling automatically.
 */
export function registerGameAdapter<T>(adapter: CognitiveGameAdapter<T>): void {
  adapterRegistry.set(adapter.id, adapter as CognitiveGameAdapter<unknown>);
}

export function getRegisteredGameIds(): GameId[] {
  return Array.from(adapterRegistry.keys()) as GameId[];
}

export function getGameAdapter<T>(gameId: GameId): CognitiveGameAdapter<T> {
  const adapter = adapterRegistry.get(gameId);
  if (!adapter) {
    throw new Error(`CognitiveEngine: no adapter registered for game "${gameId}".`);
  }
  return adapter as CognitiveGameAdapter<T>;
}

export function getCachedGameBank<T>(gameId: GameId): TieredQuestionBank<T> {
  const cached = bankCache.get(gameId);
  if (cached) return cached as TieredQuestionBank<T>;
  const adapter = getGameAdapter<T>(gameId);
  const built = adapter.buildBank();
  bankCache.set(gameId, built as TieredQuestionBank<unknown>);
  return built;
}

/**
 * Unified session controller powering every game run:
 * - Drives AdaptiveDifficultyController (equal Easy start, quality-weighted ramp)
 * - Serves unique questions prioritizing completely unseen items across runs
 * - Prevents back-to-back identical patterns
 */
export class CognitiveSession<T> {
  private readonly adapter: CognitiveGameAdapter<T>;
  private readonly bank: TieredQuestionBank<T>;
  private readonly accountId?: string;
  private readonly difficulty = new AdaptiveDifficultyController();
  private readonly sessionUsedIds = new Set<string>();
  private lastServedId: string | null = null;
  private lastPatternKey: string | null = null;

  constructor(adapter: CognitiveGameAdapter<T>, bank: TieredQuestionBank<T>, accountId?: string) {
    this.adapter = adapter;
    this.bank = bank;
    this.accountId = accountId;
  }

  getDifficulty(): AdaptiveDifficultySnapshot {
    return this.difficulty.getSnapshot();
  }

  getTier(): StandardDifficulty {
    return this.difficulty.getTier();
  }

  getSubLevel(totalLevels = 5): number {
    return this.difficulty.getSubLevel(totalLevels);
  }

  previewResponse(signal: DifficultySignal, subLevelCount = 5): DifficultyUpdateResult {
    return this.difficulty.previewResponse(signal, subLevelCount);
  }

  recordResponse(signal: DifficultySignal, subLevelCount = 5): DifficultyUpdateResult {
    return this.difficulty.recordResponse(signal, subLevelCount);
  }

  /**
   * Resets difficulty back to Easy (skill = 15) and clears in-session draws,
   * while intentionally preserving cross-session history so "Play Again"
   * serves fresh unseen questions.
   */
  reset(): void {
    this.difficulty.reset();
    this.sessionUsedIds.clear();
    this.lastServedId = null;
    this.lastPatternKey = null;
  }

  /**
   * Draws the next unique question matching the player's current adaptive tier.
   */
  drawNext(predicate?: (item: T) => boolean): T {
    return this.drawForTier(this.difficulty.getTier(), predicate);
  }

  /**
   * Draws a unique question from a specific difficulty tier while enforcing:
   * 1. Cross-session unseen questions first (shuffled fresh)
   * 2. In-session unseen questions second (oldest cross-session first / FIFO)
   * 3. Pattern diversity (avoids back-to-back same patternKey when possible)
   */
  drawForTier(tier: StandardDifficulty, predicate?: (item: T) => boolean): T {
    const pool = this.bank[tier];
    const matching = predicate ? pool.filter(predicate) : [...pool];
    const candidates = matching.length > 0 ? matching : [...pool];

    const seenOrder = getTierSeenOrder(this.accountId, this.adapter.id, tier);
    const seenRank = new Map<string, number>();
    seenOrder.forEach((id, idx) => seenRank.set(id, idx));

    const notUsedThisSession = candidates.filter(
      (item) => !this.sessionUsedIds.has(this.adapter.getId(item))
    );

    let orderedPool: T[];
    if (notUsedThisSession.length > 0) {
      const completelyUnseen = notUsedThisSession.filter(
        (item) => !seenRank.has(this.adapter.getId(item))
      );
      if (completelyUnseen.length > 0) {
        orderedPool = randomShuffle(completelyUnseen);
      } else {
        // Every remaining in-session item was seen in a previous run: pick oldest-seen first
        orderedPool = [...notUsedThisSession].sort(
          (a, b) =>
            (seenRank.get(this.adapter.getId(a)) ?? 0) -
            (seenRank.get(this.adapter.getId(b)) ?? 0)
        );
      }
    } else {
      // Exhausted all matching items in this tier during a single run; reshuffle avoiding immediate repeat
      const avoidImmediate = candidates.filter(
        (item) => this.adapter.getId(item) !== this.lastServedId
      );
      orderedPool = randomShuffle(avoidImmediate.length > 0 ? avoidImmediate : candidates);
    }

    // Prefer a different patternKey from the immediately preceding question
    let chosen = orderedPool[0];
    if (this.adapter.getPatternKey && this.lastPatternKey !== null) {
      const diverse = orderedPool.find(
        (item) => this.adapter.getPatternKey!(item) !== this.lastPatternKey
      );
      if (diverse !== undefined) {
        chosen = diverse;
      }
    }

    const chosenId = this.adapter.getId(chosen);
    this.sessionUsedIds.add(chosenId);
    this.lastServedId = chosenId;
    this.lastPatternKey = this.adapter.getPatternKey ? this.adapter.getPatternKey(chosen) : null;
    recordTierSeenId(this.accountId, this.adapter.id, tier, chosenId, pool.length);

    return chosen;
  }
}

/**
 * Creates a fresh unified cognitive session for any registered game.
 */
export function createCognitiveSession<T>(gameId: GameId, accountId?: string): CognitiveSession<T> {
  const adapter = getGameAdapter<T>(gameId);
  const bank = getCachedGameBank<T>(gameId);
  return new CognitiveSession<T>(adapter, bank, accountId);
}
