import type {
  GameId,
  GameRunRecord,
  GameStats,
  UserAccountProfile,
} from '../types/platform';
import { MAX_NORMALIZED_SCORE } from './scoring';

const SOUND_MUTED_KEY = 'motion_challenge_sound_muted_v1';
const THEME_MODE_KEY = 'cognitive_arena_theme_v1';

const MAX_EMAIL_LENGTH = 254;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf']);
const EMAIL_REGEX = /^[^\s@]{1,64}@[^\s@]{1,189}\.[^\s@]{2,63}$/;

export function normalizeEmail(raw: string): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().toLowerCase();
}

export function isValidEmail(raw: string): boolean {
  const clean = normalizeEmail(raw);
  if (!clean || clean.length > MAX_EMAIL_LENGTH || FORBIDDEN_KEYS.has(clean)) {
    return false;
  }
  return EMAIL_REGEX.test(clean);
}

function emptyGameStats(defaultMilestone: string): GameStats {
  return {
    bestScore: 0,
    runsPlayed: 0,
    highestMilestone: defaultMilestone,
    recentRuns: [],
  };
}

/**
 * Pure in-memory profile initializer used before cloud run history loads from SQLite.
 * Game scores are never persisted to browser localStorage.
 */
export function createEmptyAccountProfile(
  rawEmail: string,
  createdAt = new Date().toISOString()
): UserAccountProfile {
  return {
    email: normalizeEmail(rawEmail) || rawEmail,
    createdAt,
    games: {
      motion: emptyGameStats('Level 1'),
      deductive: emptyGameStats('Unranked'),
      inductive: emptyGameStats('Unranked'),
      switch: emptyGameStats('Unranked'),
      grid: emptyGameStats('Round 1'),
    },
  };
}

/**
 * Pure in-memory optimistic state update so post-run summaries display immediately
 * while `POST /api/runs` saves the authoritative record to SQLite.
 */
export function applyRunOptimistically(
  account: UserAccountProfile,
  gameId: GameId,
  payload: {
    score: number;
    milestone: string;
    milestoneRank: number;
    prevMilestoneRankFn?: (prevLabel: string) => number;
    primaryMetricLabel: string;
    primaryMetricValue: string;
    secondaryMetricLabel: string;
    secondaryMetricValue: string;
  }
): { account: UserAccountProfile; isNewBest: boolean } {
  const safeScore = Math.max(0, Math.min(MAX_NORMALIZED_SCORE, Math.round(payload.score)));
  const current = account.games[gameId];
  const isNewBest = safeScore > 0 && safeScore > current.bestScore;
  const prevRank = payload.prevMilestoneRankFn
    ? payload.prevMilestoneRankFn(current.highestMilestone)
    : 0;
  const highestMilestone =
    payload.milestoneRank >= prevRank ? payload.milestone : current.highestMilestone;

  const entry: GameRunRecord = {
    id: `pending-${Date.now()}`,
    completedAt: new Date().toISOString(),
    score: safeScore,
    primaryMetricLabel: payload.primaryMetricLabel,
    primaryMetricValue: payload.primaryMetricValue,
    secondaryMetricLabel: payload.secondaryMetricLabel,
    secondaryMetricValue: payload.secondaryMetricValue,
  };

  return {
    isNewBest,
    account: {
      ...account,
      games: {
        ...account.games,
        [gameId]: {
          bestScore: Math.max(current.bestScore, safeScore),
          runsPlayed: current.runsPlayed + 1,
          highestMilestone,
          recentRuns: [entry, ...current.recentRuns].slice(0, 8),
        },
      },
    },
  };
}

export function getSavedMuted(): boolean {
  try {
    return window.localStorage.getItem(SOUND_MUTED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setSavedMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(SOUND_MUTED_KEY, String(muted));
  } catch {
    // Ignore storage errors
  }
}

export function getSavedTheme(): 'light' | 'dark' {
  try {
    const raw = window.localStorage.getItem(THEME_MODE_KEY);
    if (raw === 'dark' || raw === 'light') return raw;
    return 'light';
  } catch {
    return 'light';
  }
}

export function setSavedTheme(theme: 'light' | 'dark'): void {
  try {
    window.localStorage.setItem(THEME_MODE_KEY, theme);
  } catch {
    // Ignore storage errors
  }
}
