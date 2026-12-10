export const MAX_NORMALIZED_SCORE = 100;

export type StandardDifficulty = 'easy' | 'medium' | 'hard';

/** Global continuous sprint durations (seconds) */
export const LOGIC_SPRINT_SECONDS = 240; // 4 minutes (Deductive, Inductive, Switch)
export const GRID_SPRINT_SECONDS = 300; // 5 minutes (Grid Challenge)

/**
 * Clamps any numeric score strictly into the normalized integer range [0, 100].
 */
export function clampNormalizedScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(MAX_NORMALIZED_SCORE, Math.round(value)));
}

/**
 * Formats seconds as M:SS (e.g. 240 -> "4:00", 5 -> "0:05").
 */
export function formatSprintClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Unified anti-spam adaptive scoring rubric shared across the 4-minute Logic & Pattern sprints
 * (Deductive, Inductive, Switch):
 * - Easy solve:   +2 net pts (promote to Medium after 3 consecutive Easy solves)
 * - Medium solve: +3 net pts (promote to Hard after 4 consecutive Medium solves)
 * - Hard solve:   +4 net pts
 * - Wrong answer: -1 net pt (floored at 0) + step down 1 tier + brief feedback lock
 *
 * Benchmark for 100% throughput in 4 minutes: 90 net pts (~25 accurate solves: 3E + 4M + 18H).
 * Final 0–100 score = round(min(100, (netPoints / 90) * 100) * (correct / attempted)).
 * Multiplying by accuracy guarantees blind spamming yields near-zero scores.
 */
export const ADAPTIVE_POINTS_BY_TIER: Record<StandardDifficulty, number> = {
  easy: 2,
  medium: 3,
  hard: 4,
};

export const ADAPTIVE_WRONG_PENALTY = -1;
export const ADAPTIVE_TARGET_NET_POINTS = 90;

export interface AdaptiveSprintEvaluation {
  score: number;
  accuracyPct: number;
  attempted: number;
  throughputPct: number;
}

/**
 * Computes the anti-spam, accuracy-gated normalized 0–100 score from
 * net difficulty-weighted points and exact correct/wrong answer counts.
 */
export function computeAccuracyGatedScore(
  netPoints: number,
  correctCount: number,
  wrongCount: number
): AdaptiveSprintEvaluation {
  const safeCorrect = Math.max(0, Math.floor(correctCount));
  const safeWrong = Math.max(0, Math.floor(wrongCount));
  const attempted = safeCorrect + safeWrong;

  if (attempted === 0) {
    return { score: 0, accuracyPct: 0, attempted: 0, throughputPct: 0 };
  }

  const accuracy = safeCorrect / attempted;
  const accuracyPct = Math.round(accuracy * 100);
  const safeNet = Math.max(0, netPoints);
  const throughput = Math.min(100, (safeNet / ADAPTIVE_TARGET_NET_POINTS) * 100);

  return {
    score: clampNormalizedScore(throughput * accuracy),
    accuracyPct,
    attempted,
    throughputPct: Math.round(throughput),
  };
}

/**
 * Psychometric chance-corrected accuracy for binary (True/False) validation checks:
 * - 100% correct -> 100%
 * - 50/50 random guessing -> 0%
 */
export function computeChanceCorrectedPct(correct: number, total: number): number {
  if (total <= 0) return 0;
  const clampedCorrect = Math.max(0, Math.min(total, correct));
  const wrong = total - clampedCorrect;
  const net = Math.max(0, clampedCorrect - wrong);
  return Math.round((net / total) * 100);
}

/** Motion Challenge skip evaluation rules (exclusive to Motion) */
export const MOTION_SKIP_PENALTY = -1;
export const MOTION_SKIP_COOLDOWN_SEC = 10;

export interface MotionSprintEvaluation {
  score: number;
  rawPoints: number;
  completionRatePct: number;
  attempted: number;
}

/**
 * Computes the strict completion-rate-gated 0–100 score for Motion Challenge:
 * - Each skipped board applies -1 pt to rawPoints (floored at 0) and counts as attempted.
 * - Final score = round(min(100, rawPoints) * (levelsCleared / (levelsCleared + levelsSkipped))).
 * - Zero skips yields 100% of capped rawPoints; excessive skipping strictly scales down the score.
 */
export function computeMotionEvaluation(
  rawPoints: number,
  levelsCleared: number,
  levelsSkipped: number
): MotionSprintEvaluation {
  const safeCleared = Math.max(0, Math.floor(levelsCleared));
  const safeSkipped = Math.max(0, Math.floor(levelsSkipped));
  const attempted = safeCleared + safeSkipped;
  const cappedRaw = Math.max(0, Math.min(MAX_NORMALIZED_SCORE, Math.round(rawPoints)));

  if (attempted === 0) {
    return { score: 0, rawPoints: cappedRaw, completionRatePct: 0, attempted: 0 };
  }

  const completionRate = safeCleared / attempted;
  return {
    score: clampNormalizedScore(cappedRaw * completionRate),
    rawPoints: cappedRaw,
    completionRatePct: Math.round(completionRate * 100),
    attempted,
  };
}

export interface CapabilityBand {
  label: string;
  colorClass: string;
}

/**
 * Maps a normalized 0–100 score into a clear capability band for candidate evaluation.
 */
export function getCapabilityBand(score: number): CapabilityBand {
  const s = clampNormalizedScore(score);
  if (s >= 90) return { label: 'Exceptional', colorClass: 'text-[#1E8E3E]' };
  if (s >= 75) return { label: 'Proficient', colorClass: 'text-[#1A73E8]' };
  if (s >= 55) return { label: 'Competent', colorClass: 'text-[#00897B]' };
  if (s >= 35) return { label: 'Developing', colorClass: 'text-[#E37400]' };
  return { label: 'Needs Practice', colorClass: 'text-[#D93025]' };
}
