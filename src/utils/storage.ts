import type {
  GameId,
  GameRunRecord,
  GameStats,
  UserAccountProfile,
} from '../types/platform';

import { MAX_NORMALIZED_SCORE } from './scoring';

const ACCOUNTS_KEY = 'cognitive_arena_accounts_v3';
const LEGACY_V2_ACCOUNTS_KEY = 'cognitive_arena_accounts_v2';
const LEGACY_PROFILES_KEY = 'motion_challenge_profiles_v1';
const ACTIVE_EMAIL_KEY = 'motion_challenge_active_email_v1';
const SOUND_MUTED_KEY = 'motion_challenge_sound_muted_v1';
const THEME_MODE_KEY = 'cognitive_arena_theme_v1';

const MAX_EMAIL_LENGTH = 254;
const MAX_STORED_ACCOUNTS = 25;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf']);
const EMAIL_REGEX = /^[^\s@]{1,64}@[^\s@]{1,189}\.[^\s@]{2,63}$/;

export function normalizeEmail(raw: string): string {
  if (typeof raw !== 'string') return '';
  // Strip ASCII control characters and normalize whitespace/case
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().toLowerCase();
}

export function isValidEmail(raw: string): boolean {
  const clean = normalizeEmail(raw);
  if (!clean || clean.length > MAX_EMAIL_LENGTH || FORBIDDEN_KEYS.has(clean)) {
    return false;
  }
  return EMAIL_REGEX.test(clean);
}

function safeFiniteInt(
  val: unknown,
  fallback = 0,
  min = 0,
  max = Number.MAX_SAFE_INTEGER
): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(val)));
}

function safeString(val: unknown, fallback: string, maxLen = 80): string {
  if (typeof val !== 'string') return fallback;
  const cleaned = val.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

function emptyGameStats(defaultMilestone: string): GameStats {
  return {
    bestScore: 0,
    runsPlayed: 0,
    highestMilestone: defaultMilestone,
    recentRuns: [],
  };
}

function sanitizeRunRecord(raw: unknown): GameRunRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Partial<GameRunRecord>;
  return {
    id: safeString(r.id, `${Date.now()}`, 64),
    completedAt: safeString(r.completedAt, new Date().toISOString(), 64),
    score: safeFiniteInt(r.score, 0, 0, MAX_NORMALIZED_SCORE),
    primaryMetricLabel: safeString(r.primaryMetricLabel, 'Score', 32),
    primaryMetricValue: safeString(r.primaryMetricValue, '0', 32),
    secondaryMetricLabel: safeString(r.secondaryMetricLabel, 'Peak', 32),
    secondaryMetricValue: safeString(r.secondaryMetricValue, '-', 32),
  };
}

function sanitizeGameStats(raw: unknown, defaultMilestone: string): GameStats {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return emptyGameStats(defaultMilestone);
  }
  const g = raw as Partial<GameStats>;
  const runs = Array.isArray(g.recentRuns)
    ? g.recentRuns
        .slice(0, 8)
        .map(sanitizeRunRecord)
        .filter((item): item is GameRunRecord => item !== null)
    : [];
  return {
    bestScore: safeFiniteInt(g.bestScore, 0, 0, MAX_NORMALIZED_SCORE),
    runsPlayed: safeFiniteInt(g.runsPlayed, 0, 0),
    highestMilestone: safeString(g.highestMilestone, defaultMilestone, 64),
    recentRuns: runs,
  };
}

function ensureCompleteProfile(email: string, raw?: unknown): UserAccountProfile {
  const safeRaw =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Partial<UserAccountProfile>)
      : undefined;
  const gamesObj =
    safeRaw?.games && typeof safeRaw.games === 'object' && !Array.isArray(safeRaw.games)
      ? safeRaw.games
      : undefined;

  return {
    email,
    createdAt: safeString(safeRaw?.createdAt, new Date().toISOString(), 64),
    games: {
      motion: sanitizeGameStats(gamesObj?.motion, 'Level 1'),
      deductive: sanitizeGameStats(gamesObj?.deductive, 'Unranked'),
      inductive: sanitizeGameStats(gamesObj?.inductive, 'Unranked'),
      switch: sanitizeGameStats(gamesObj?.switch, 'Unranked'),
      grid: sanitizeGameStats(gamesObj?.grid, 'Round 1'),
    },
  };
}

function readAllAccounts(): Record<string, UserAccountProfile> {
  const emptyMap = Object.create(null) as Record<string, UserAccountProfile>;
  if (typeof window === 'undefined') return emptyMap;
  try {
    const raw = window.localStorage.getItem(ACCOUNTS_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const normalized = Object.create(null) as Record<string, UserAccountProfile>;
        for (const [k, v] of Object.entries(parsed)) {
          if (FORBIDDEN_KEYS.has(k) || !isValidEmail(k)) continue;
          const cleanKey = normalizeEmail(k);
          if (FORBIDDEN_KEYS.has(cleanKey)) continue;
          normalized[cleanKey] = ensureCompleteProfile(cleanKey, v);
          if (Object.keys(normalized).length >= MAX_STORED_ACCOUNTS) break;
        }
        return normalized;
      }
    }

    // One-time silent migration from v2/v1 storage: preserve user emails & createdAt
    // while resetting stats cleanly to the unified 0–100 normalized capability scale.
    const legacyRaw =
      window.localStorage.getItem(LEGACY_V2_ACCOUNTS_KEY) ??
      window.localStorage.getItem(LEGACY_PROFILES_KEY);
    if (legacyRaw) {
      const legacy: unknown = JSON.parse(legacyRaw);
      if (legacy && typeof legacy === 'object' && !Array.isArray(legacy)) {
        const migrated = Object.create(null) as Record<string, UserAccountProfile>;
        for (const [rawEmail, rawOld] of Object.entries(legacy)) {
          if (FORBIDDEN_KEYS.has(rawEmail) || !isValidEmail(rawEmail)) continue;
          const email = normalizeEmail(rawEmail);
          if (FORBIDDEN_KEYS.has(email)) continue;
          const createdAt =
            rawOld && typeof rawOld === 'object' && !Array.isArray(rawOld)
              ? safeString((rawOld as { createdAt?: unknown }).createdAt, new Date().toISOString(), 64)
              : new Date().toISOString();
          migrated[email] = ensureCompleteProfile(email, { createdAt });
          if (Object.keys(migrated).length >= MAX_STORED_ACCOUNTS) break;
        }
        writeAllAccounts(migrated);
        return migrated;
      }
    }

    return emptyMap;
  } catch {
    return emptyMap;
  }
}

function writeAllAccounts(accounts: Record<string, UserAccountProfile>): void {
  try {
    window.localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function getSavedActiveEmail(): string | null {
  try {
    const email = window.localStorage.getItem(ACTIVE_EMAIL_KEY);
    return email && isValidEmail(email) ? normalizeEmail(email) : null;
  } catch {
    return null;
  }
}

export function setSavedActiveEmail(email: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (email && isValidEmail(email)) {
      window.localStorage.setItem(ACTIVE_EMAIL_KEY, normalizeEmail(email));
    } else {
      window.localStorage.removeItem(ACTIVE_EMAIL_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getAccountByEmail(rawEmail: string): UserAccountProfile | null {
  const email = normalizeEmail(rawEmail);
  if (!isValidEmail(email)) return null;
  const accounts = readAllAccounts();
  return accounts[email] ?? null;
}

export function getOrCreateAccount(rawEmail: string): UserAccountProfile {
  const email = normalizeEmail(rawEmail);
  if (!isValidEmail(email)) {
    return ensureCompleteProfile('guest@local.arena');
  }
  const accounts = readAllAccounts();
  if (accounts[email]) {
    setSavedActiveEmail(email);
    return accounts[email];
  }

  // Cap total local profiles to prevent localStorage bloat
  const existingKeys = Object.keys(accounts);
  if (existingKeys.length >= MAX_STORED_ACCOUNTS) {
    existingKeys.sort((a, b) =>
      accounts[a].createdAt.localeCompare(accounts[b].createdAt)
    );
    delete accounts[existingKeys[0]];
  }

  const fresh = ensureCompleteProfile(email);
  accounts[email] = fresh;
  writeAllAccounts(accounts);
  setSavedActiveEmail(email);
  return fresh;
}

export function recordGameRun(
  rawEmail: string,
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
  const email = normalizeEmail(rawEmail);
  const safeScore = safeFiniteInt(payload.score, 0, 0, MAX_NORMALIZED_SCORE);
  const safeMilestone = safeString(payload.milestone, 'Unranked', 64);
  const safeMilestoneRank = safeFiniteInt(payload.milestoneRank, 0, 0);

  if (!isValidEmail(email)) {
    return { account: ensureCompleteProfile('guest@local.arena'), isNewBest: false };
  }

  const accounts = readAllAccounts();
  const account = accounts[email] ?? ensureCompleteProfile(email);
  const current = account.games[gameId];

  const isNewBest = safeScore > 0 && safeScore > current.bestScore;
  const prevRank = payload.prevMilestoneRankFn
    ? payload.prevMilestoneRankFn(current.highestMilestone)
    : 0;
  const highestMilestone =
    safeMilestoneRank >= prevRank ? safeMilestone : current.highestMilestone;

  const entry: GameRunRecord = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    completedAt: new Date().toISOString(),
    score: safeScore,
    primaryMetricLabel: safeString(payload.primaryMetricLabel, 'Score', 32),
    primaryMetricValue: safeString(payload.primaryMetricValue, '0', 32),
    secondaryMetricLabel: safeString(payload.secondaryMetricLabel, 'Peak', 32),
    secondaryMetricValue: safeString(payload.secondaryMetricValue, '-', 32),
  };

  const updatedGame: GameStats = {
    bestScore: Math.max(current.bestScore, safeScore),
    runsPlayed: current.runsPlayed + 1,
    highestMilestone,
    recentRuns: [entry, ...current.recentRuns].slice(0, 8),
  };

  const updatedAccount: UserAccountProfile = {
    ...account,
    games: {
      ...account.games,
      [gameId]: updatedGame,
    },
  };

  accounts[email] = updatedAccount;
  writeAllAccounts(accounts);
  return { account: updatedAccount, isNewBest };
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
