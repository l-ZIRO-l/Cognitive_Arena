import { Router } from 'express';
import {
  buildUserProfileSummary,
  findUserById,
  getBestScoreForUserGame,
  insertGameRun,
} from '../db.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import type { GameKey } from '../types.ts';

export const runsRouter = Router();

const ALLOWED_GAME_IDS = new Set<GameKey>(['motion', 'deductive', 'inductive', 'switch', 'grid']);

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

/**
 * GET /api/runs/me
 * Returns the authenticated user's cloud-persisted profile & stats across all 5 games.
 */
runsRouter.get('/me', requireAuth, (req: AuthRequest, res) => {
  try {
    const authUser = req.authUser!;
    const dbUser = findUserById(authUser.id);
    const createdAt = dbUser?.createdAt ?? new Date().toISOString();

    const profile = buildUserProfileSummary({
      id: authUser.id,
      email: authUser.email,
      createdAt,
    });

    res.json({ profile });
  } catch (error) {
    console.error('Failed to load user runs profile:', error);
    res.status(500).json({ error: 'Unable to load your run history right now.' });
  }
});

/**
 * POST /api/runs
 * Persists a completed game run under the authenticated user's account and organization.
 * Always derives userId and orgId strictly from the verified session token.
 */
runsRouter.post('/', requireAuth, (req: AuthRequest, res) => {
  try {
    const authUser = req.authUser!;
    const body = req.body as Record<string, unknown>;

    const rawGameId = typeof body?.gameId === 'string' ? body.gameId.trim() : '';
    if (!ALLOWED_GAME_IDS.has(rawGameId as GameKey)) {
      res.status(400).json({ error: 'Invalid game identifier.' });
      return;
    }
    const gameId = rawGameId as GameKey;

    const rawScore = body?.score;
    if (typeof rawScore !== 'number' || !Number.isFinite(rawScore)) {
      res.status(400).json({ error: 'Score must be a valid finite number.' });
      return;
    }
    const score = Math.max(0, Math.min(100, Math.round(rawScore)));

    const milestone = sanitizeText(body?.milestone, 64);
    const primaryMetricLabel = sanitizeText(body?.primaryMetricLabel, 32);
    const primaryMetricValue = sanitizeText(body?.primaryMetricValue, 48);
    const secondaryMetricLabel = sanitizeText(body?.secondaryMetricLabel, 32);
    const secondaryMetricValue = sanitizeText(body?.secondaryMetricValue, 48);

    if (
      !milestone ||
      !primaryMetricLabel ||
      !primaryMetricValue ||
      !secondaryMetricLabel ||
      !secondaryMetricValue
    ) {
      res.status(400).json({ error: 'Run summary metrics are required.' });
      return;
    }

    const previousBest = getBestScoreForUserGame(authUser.id, gameId);
    const isNewBest = score > 0 && score > previousBest;

    const run = insertGameRun({
      userId: authUser.id,
      orgId: authUser.orgId,
      gameId,
      score,
      milestone,
      primaryMetricLabel,
      primaryMetricValue,
      secondaryMetricLabel,
      secondaryMetricValue,
    });

    const dbUser = findUserById(authUser.id);
    const profile = buildUserProfileSummary({
      id: authUser.id,
      email: authUser.email,
      createdAt: dbUser?.createdAt ?? new Date().toISOString(),
    });

    res.status(201).json({
      run,
      isNewBest,
      profile,
    });
  } catch (error) {
    console.error('Failed to record game run:', error);
    res.status(500).json({ error: 'Unable to save your game run right now.' });
  }
});
