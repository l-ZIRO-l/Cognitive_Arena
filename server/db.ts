import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashSessionToken, normalizeEmail } from './crypto.ts';
import type {
  AuthenticatedUser,
  DemoInquiryRecord,
  GameKey,
  GameRunRecord,
  InquiryStatus,
  OrganizationRecord,
  OrgStatus,
  UserRecord,
  UserRole,
} from './types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'cognitive_arena.db');

// Confine database file strictly inside the project's data directory
if (!DB_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid database path configuration.');
}

let dbInstance: DatabaseSync | null = null;

/**
 * Returns the singleton SQLite database connection, initializing WAL mode,
 * foreign-key enforcement, and the complete relational schema on first access.
 *
 * Designed as a clean SQL repository boundary so migrating to PostgreSQL later
 * only requires swapping this module while keeping all Express routes unchanged.
 */
export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  initSchema(db);
  dbInstance = db;
  return db;
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS organizations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
      seat_limit INTEGER NOT NULL DEFAULT 25 CHECK (seat_limit >= 0),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('owner', 'org_admin', 'member', 'demo')),
      org_id TEXT REFERENCES organizations(id) ON DELETE SET NULL,
      group_name TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      expires_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_users_org_id ON users(org_id);
    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
    CREATE INDEX IF NOT EXISTS idx_users_org_group ON users(org_id, group_name);

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

    CREATE TABLE IF NOT EXISTS game_runs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      org_id TEXT REFERENCES organizations(id) ON DELETE SET NULL,
      game_id TEXT NOT NULL CHECK (game_id IN ('motion', 'deductive', 'inductive', 'switch', 'grid')),
      score INTEGER NOT NULL CHECK (score >= 0 AND score <= 100),
      milestone TEXT NOT NULL,
      primary_metric_label TEXT NOT NULL,
      primary_metric_value TEXT NOT NULL,
      secondary_metric_label TEXT NOT NULL,
      secondary_metric_value TEXT NOT NULL,
      completed_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_game_runs_user_game ON game_runs(user_id, game_id, completed_at DESC);
    CREATE INDEX IF NOT EXISTS idx_game_runs_org_completed ON game_runs(org_id, completed_at DESC);

    CREATE TABLE IF NOT EXISTS demo_inquiries (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'demo_issued', 'archived')),
      issued_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_demo_inquiries_status_created ON demo_inquiries(status, created_at DESC);
  `);
}

/* ---------- Row Mappers ---------- */

type RawRow = Record<string, unknown>;

function mapOrganization(row: RawRow): OrganizationRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    status: row.status as OrgStatus,
    seatLimit: Number(row.seat_limit),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapUser(row: RawRow): UserRecord {
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    passwordHash: String(row.password_hash),
    role: row.role as UserRole,
    orgId: row.org_id ? String(row.org_id) : null,
    groupName: String(row.group_name ?? ''),
    isActive: Number(row.is_active) === 1,
    expiresAt: row.expires_at ? String(row.expires_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapGameRun(row: RawRow): GameRunRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    orgId: row.org_id ? String(row.org_id) : null,
    gameId: row.game_id as GameKey,
    score: Number(row.score),
    milestone: String(row.milestone),
    primaryMetricLabel: String(row.primary_metric_label),
    primaryMetricValue: String(row.primary_metric_value),
    secondaryMetricLabel: String(row.secondary_metric_label),
    secondaryMetricValue: String(row.secondary_metric_value),
    completedAt: String(row.completed_at),
  };
}

function mapDemoInquiry(row: RawRow): DemoInquiryRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    phone: String(row.phone ?? ''),
    description: String(row.description),
    status: row.status as InquiryStatus,
    issuedUserId: row.issued_user_id ? String(row.issued_user_id) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

/* ---------- Core Repository Helpers (100% Parameterized) ---------- */

export function hasOwnerAccount(): boolean {
  const db = getDb();
  const row = db
    .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'owner'")
    .get() as RawRow | undefined;
  return Number(row?.cnt ?? 0) > 0;
}

export function findUserByEmail(email: string): UserRecord | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM users WHERE email = ? LIMIT 1')
    .get(normalizeEmail(email)) as RawRow | undefined;
  return row ? mapUser(row) : null;
}

export function findUserById(userId: string): UserRecord | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE id = ? LIMIT 1').get(userId) as
    | RawRow
    | undefined;
  return row ? mapUser(row) : null;
}

export function createUser(input: {
  email: string;
  name: string;
  passwordHash: string;
  role: UserRole;
  orgId?: string | null;
  groupName?: string;
  expiresAt?: string | null;
}): UserRecord {
  const db = getDb();
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const normalized = normalizeEmail(input.email);

  db.prepare(
    `INSERT INTO users (id, email, name, password_hash, role, org_id, group_name, is_active, expires_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
  ).run(
    id,
    normalized,
    input.name.trim(),
    input.passwordHash,
    input.role,
    input.orgId ?? null,
    (input.groupName ?? '').trim(),
    input.expiresAt ?? null,
    now,
    now
  );

  return findUserById(id)!;
}

export function updateUserPasswordHash(userId: string, passwordHash: string): void {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
    passwordHash,
    now,
    userId
  );
  // Revoke existing sessions whenever a password is changed
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

export function createSession(userId: string, tokenHash: string, ttlHours = 12): string {
  const db = getDb();
  const now = new Date();
  const expires = new Date(now.getTime() + ttlHours * 60 * 60 * 1000);
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(tokenHash, userId, expires.toISOString(), now.toISOString());
  return expires.toISOString();
}

export function deleteSessionByRawToken(rawToken: string): void {
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashSessionToken(rawToken));
}

export function pruneExpiredSessions(): void {
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString());
}

/**
 * Resolves a raw Bearer token to an active, non-expired AuthenticatedUser.
 * Enforces: valid session, active user, non-expired demo account, and active organization.
 */
export function resolveAuthenticatedUser(rawToken: string): AuthenticatedUser | null {
  const db = getDb();
  const tokenHash = hashSessionToken(rawToken);
  const nowIso = new Date().toISOString();

  const row = db
    .prepare(
      `SELECT
         u.id, u.email, u.name, u.role, u.org_id, u.group_name, u.is_active, u.expires_at,
         o.name AS org_name, o.status AS org_status,
         s.expires_at AS session_expires_at
       FROM sessions s
       INNER JOIN users u ON u.id = s.user_id
       LEFT JOIN organizations o ON o.id = u.org_id
       WHERE s.token_hash = ?
       LIMIT 1`
    )
    .get(tokenHash) as RawRow | undefined;

  if (!row) return null;

  if (String(row.session_expires_at) <= nowIso) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  if (Number(row.is_active) !== 1) return null;

  // Enforce demo / trial expiration
  if (row.expires_at && String(row.expires_at) <= nowIso) return null;

  // Enforce organization active status for org-bound roles
  const role = row.role as UserRole;
  if ((role === 'org_admin' || role === 'member') && row.org_id && row.org_status === 'paused') {
    return null;
  }

  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    role,
    orgId: row.org_id ? String(row.org_id) : null,
    orgName: row.org_name ? String(row.org_name) : null,
    groupName: String(row.group_name ?? ''),
    expiresAt: row.expires_at ? String(row.expires_at) : null,
  };
}

export function findOrganizationById(orgId: string): OrganizationRecord | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM organizations WHERE id = ? LIMIT 1').get(orgId) as
    | RawRow
    | undefined;
  return row ? mapOrganization(row) : null;
}

export function createOrganization(input: { name: string; seatLimit: number }): OrganizationRecord {
  const db = getDb();
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO organizations (id, name, status, seat_limit, created_at, updated_at)
     VALUES (?, ?, 'active', ?, ?, ?)`
  ).run(id, input.name.trim(), Math.max(0, Math.floor(input.seatLimit)), now, now);
  return findOrganizationById(id)!;
}

export function insertGameRun(input: Omit<GameRunRecord, 'id' | 'completedAt'>): GameRunRecord {
  const db = getDb();
  const id = crypto.randomUUID();
  const completedAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO game_runs (
      id, user_id, org_id, game_id, score, milestone,
      primary_metric_label, primary_metric_value,
      secondary_metric_label, secondary_metric_value, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.userId,
    input.orgId ?? null,
    input.gameId,
    Math.max(0, Math.min(100, Math.round(input.score))),
    input.milestone,
    input.primaryMetricLabel,
    input.primaryMetricValue,
    input.secondaryMetricLabel,
    input.secondaryMetricValue,
    completedAt
  );
  const row = db.prepare('SELECT * FROM game_runs WHERE id = ? LIMIT 1').get(id) as RawRow;
  return mapGameRun(row);
}

const DEFAULT_MILESTONES: Record<GameKey, string> = {
  motion: 'Level 1',
  deductive: 'Unranked',
  inductive: 'Unranked',
  switch: 'Unranked',
  grid: 'Round 1',
};

const ALL_GAMES: GameKey[] = ['motion', 'deductive', 'inductive', 'switch', 'grid'];

function rankMilestone(gameId: GameKey, label: string): number {
  if (gameId === 'motion') {
    const match = label.match(/Level\s+(\d+)/i);
    return match ? Number(match[1]) : 0;
  }
  if (gameId === 'grid') {
    const match = label.match(/(\d+)\s+Dots?/i);
    return match ? Number(match[1]) : 0;
  }
  if (label.startsWith('Hard')) return 3;
  if (label.startsWith('Medium')) return 2;
  if (label.startsWith('Easy')) return 1;
  return 0;
}

export function listGameRunsByUserId(userId: string): GameRunRecord[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM game_runs WHERE user_id = ? ORDER BY completed_at DESC')
    .all(userId) as RawRow[];
  return rows.map(mapGameRun);
}

export function getBestScoreForUserGame(userId: string, gameId: GameKey): number {
  const db = getDb();
  const row = db
    .prepare('SELECT MAX(score) AS best_score FROM game_runs WHERE user_id = ? AND game_id = ?')
    .get(userId, gameId) as RawRow | undefined;
  return row?.best_score != null ? Number(row.best_score) : 0;
}

export interface AggregatedGameStats {
  bestScore: number;
  runsPlayed: number;
  highestMilestone: string;
  recentRuns: Array<{
    id: string;
    completedAt: string;
    score: number;
    primaryMetricLabel: string;
    primaryMetricValue: string;
    secondaryMetricLabel: string;
    secondaryMetricValue: string;
  }>;
}

export interface AggregatedUserProfile {
  email: string;
  createdAt: string;
  games: Record<GameKey, AggregatedGameStats>;
}

/**
 * Aggregates a user's persistent SQLite game runs into the exact profile shape
 * consumed by the Games Hub, Briefing, and Post-Run Summary views.
 */
export function buildUserProfileSummary(user: {
  id: string;
  email: string;
  createdAt: string;
}): AggregatedUserProfile {
  const allRuns = listGameRunsByUserId(user.id);
  const games = {} as Record<GameKey, AggregatedGameStats>;

  for (const gameId of ALL_GAMES) {
    const gameRuns = allRuns.filter((r) => r.gameId === gameId);
    let bestScore = 0;
    let highestMilestone = DEFAULT_MILESTONES[gameId];
    let highestRank = -1;

    // Iterate newest-first so ties naturally preserve the most recent milestone wording
    for (const run of gameRuns) {
      if (run.score > bestScore) {
        bestScore = run.score;
      }
      const rank = rankMilestone(gameId, run.milestone);
      if (rank > highestRank) {
        highestRank = rank;
        highestMilestone = run.milestone;
      }
    }

    games[gameId] = {
      bestScore,
      runsPlayed: gameRuns.length,
      highestMilestone,
      recentRuns: gameRuns.slice(0, 8).map((r) => ({
        id: r.id,
        completedAt: r.completedAt,
        score: r.score,
        primaryMetricLabel: r.primaryMetricLabel,
        primaryMetricValue: r.primaryMetricValue,
        secondaryMetricLabel: r.secondaryMetricLabel,
        secondaryMetricValue: r.secondaryMetricValue,
      })),
    };
  }

  return {
    email: user.email,
    createdAt: user.createdAt,
    games,
  };
}

export function insertDemoInquiry(input: {
  name: string;
  email: string;
  phone?: string;
  description: string;
}): DemoInquiryRecord {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO demo_inquiries (id, name, email, phone, description, status, issued_user_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'new', NULL, ?, ?)`
  ).run(
    id,
    input.name.trim(),
    normalizeEmail(input.email),
    (input.phone ?? '').trim(),
    input.description.trim(),
    now,
    now
  );
  const row = db.prepare('SELECT * FROM demo_inquiries WHERE id = ? LIMIT 1').get(id) as RawRow;
  return mapDemoInquiry(row);
}

/**
 * Returns non-sensitive schema health counts for internal verification / health endpoints.
 */
export function getDatabaseSummary(): {
  tables: string[];
  organizationCount: number;
  userCount: number;
  runCount: number;
  inquiryCount: number;
} {
  const db = getDb();
  const tableRows = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    )
    .all() as RawRow[];
  const orgCnt = db.prepare('SELECT COUNT(*) AS cnt FROM organizations').get() as RawRow;
  const userCnt = db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as RawRow;
  const runCnt = db.prepare('SELECT COUNT(*) AS cnt FROM game_runs').get() as RawRow;
  const inqCnt = db.prepare('SELECT COUNT(*) AS cnt FROM demo_inquiries').get() as RawRow;

  return {
    tables: tableRows.map((r) => String(r.name)),
    organizationCount: Number(orgCnt.cnt),
    userCount: Number(userCnt.cnt),
    runCount: Number(runCnt.cnt),
    inquiryCount: Number(inqCnt.cnt),
  };
}

/* ---------- Phase 4: Owner God View Repository Helpers ---------- */

export interface OrganizationOverviewRow {
  id: string;
  name: string;
  status: OrgStatus;
  seatLimit: number;
  activeSeatsUsed: number;
  totalMembers: number;
  adminCount: number;
  totalRuns: number;
  avgScore: number;
  createdAt: string;
  updatedAt: string;
}

export interface ManagedUserSummary {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  orgId: string | null;
  orgName: string | null;
  groupName: string;
  isActive: boolean;
  expiresAt: string | null;
  runsPlayed: number;
  avgScore: number;
  bestScore: number;
  lastRunAt: string | null;
  createdAt: string;
}

export interface ActivityPoint {
  date: string;
  label: string;
  runs: number;
}

export function countActiveOrgSeats(orgId: string): number {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM users
       WHERE org_id = ? AND role IN ('org_admin', 'member') AND is_active = 1`
    )
    .get(orgId) as RawRow | undefined;
  return Number(row?.cnt ?? 0);
}

export function listOrganizationsWithStats(): OrganizationOverviewRow[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT
         o.id, o.name, o.status, o.seat_limit, o.created_at, o.updated_at,
         (SELECT COUNT(*) FROM users u WHERE u.org_id = o.id AND u.role IN ('org_admin', 'member') AND u.is_active = 1) AS active_seats_used,
         (SELECT COUNT(*) FROM users u WHERE u.org_id = o.id AND u.role IN ('org_admin', 'member')) AS total_members,
         (SELECT COUNT(*) FROM users u WHERE u.org_id = o.id AND u.role = 'org_admin') AS admin_count,
         (SELECT COUNT(*) FROM game_runs r WHERE r.org_id = o.id) AS total_runs,
         (SELECT COALESCE(ROUND(AVG(r.score)), 0) FROM game_runs r WHERE r.org_id = o.id) AS avg_score
       FROM organizations o
       ORDER BY o.created_at DESC`
    )
    .all() as RawRow[];

  return rows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    status: row.status as OrgStatus,
    seatLimit: Number(row.seat_limit),
    activeSeatsUsed: Number(row.active_seats_used ?? 0),
    totalMembers: Number(row.total_members ?? 0),
    adminCount: Number(row.admin_count ?? 0),
    totalRuns: Number(row.total_runs ?? 0),
    avgScore: Number(row.avg_score ?? 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }));
}

export function updateOrganizationRecord(
  orgId: string,
  patch: { name?: string; status?: OrgStatus; seatLimit?: number }
): OrganizationRecord | null {
  const existing = findOrganizationById(orgId);
  if (!existing) return null;

  const db = getDb();
  const now = new Date().toISOString();
  const nextName = patch.name !== undefined ? patch.name.trim() : existing.name;
  const nextStatus = patch.status !== undefined ? patch.status : existing.status;
  const nextSeatLimit =
    patch.seatLimit !== undefined ? Math.max(0, Math.floor(patch.seatLimit)) : existing.seatLimit;

  db.prepare(
    `UPDATE organizations
     SET name = ?, status = ?, seat_limit = ?, updated_at = ?
     WHERE id = ?`
  ).run(nextName, nextStatus, nextSeatLimit, now, orgId);

  // Immediately revoke all sessions belonging to members/admins of a paused organization
  if (nextStatus === 'paused') {
    db.prepare(
      `DELETE FROM sessions
       WHERE user_id IN (
         SELECT id FROM users WHERE org_id = ? AND role IN ('org_admin', 'member')
       )`
    ).run(orgId);
  }

  return findOrganizationById(orgId);
}

export function listUsersByOrganization(orgId: string): ManagedUserSummary[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT
         u.id, u.email, u.name, u.role, u.org_id, u.group_name, u.is_active, u.expires_at, u.created_at,
         o.name AS org_name,
         (SELECT COUNT(*) FROM game_runs r WHERE r.user_id = u.id) AS runs_played,
         (SELECT COALESCE(ROUND(AVG(r.score)), 0) FROM game_runs r WHERE r.user_id = u.id) AS avg_score,
         (SELECT COALESCE(MAX(r.score), 0) FROM game_runs r WHERE r.user_id = u.id) AS best_score,
         (SELECT MAX(r.completed_at) FROM game_runs r WHERE r.user_id = u.id) AS last_run_at
       FROM users u
       LEFT JOIN organizations o ON o.id = u.org_id
       WHERE u.org_id = ? AND u.role IN ('org_admin', 'member')
       ORDER BY
         CASE u.role WHEN 'org_admin' THEN 0 ELSE 1 END,
         u.is_active DESC,
         u.created_at DESC`
    )
    .all(orgId) as RawRow[];

  return rows.map((row) => ({
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    role: row.role as UserRole,
    orgId: row.org_id ? String(row.org_id) : null,
    orgName: row.org_name ? String(row.org_name) : null,
    groupName: String(row.group_name ?? ''),
    isActive: Number(row.is_active) === 1,
    expiresAt: row.expires_at ? String(row.expires_at) : null,
    runsPlayed: Number(row.runs_played ?? 0),
    avgScore: Number(row.avg_score ?? 0),
    bestScore: Number(row.best_score ?? 0),
    lastRunAt: row.last_run_at ? String(row.last_run_at) : null,
    createdAt: String(row.created_at),
  }));
}

export function listDemoUsers(): ManagedUserSummary[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT
         u.id, u.email, u.name, u.role, u.org_id, u.group_name, u.is_active, u.expires_at, u.created_at,
         NULL AS org_name,
         (SELECT COUNT(*) FROM game_runs r WHERE r.user_id = u.id) AS runs_played,
         (SELECT COALESCE(ROUND(AVG(r.score)), 0) FROM game_runs r WHERE r.user_id = u.id) AS avg_score,
         (SELECT COALESCE(MAX(r.score), 0) FROM game_runs r WHERE r.user_id = u.id) AS best_score,
         (SELECT MAX(r.completed_at) FROM game_runs r WHERE r.user_id = u.id) AS last_run_at
       FROM users u
       WHERE u.role = 'demo'
       ORDER BY u.created_at DESC`
    )
    .all() as RawRow[];

  return rows.map((row) => ({
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    role: 'demo',
    orgId: null,
    orgName: null,
    groupName: String(row.group_name ?? ''),
    isActive: Number(row.is_active) === 1,
    expiresAt: row.expires_at ? String(row.expires_at) : null,
    runsPlayed: Number(row.runs_played ?? 0),
    avgScore: Number(row.avg_score ?? 0),
    bestScore: Number(row.best_score ?? 0),
    lastRunAt: row.last_run_at ? String(row.last_run_at) : null,
    createdAt: String(row.created_at),
  }));
}

export function updateManagedUser(
  userId: string,
  patch: { isActive?: boolean; groupName?: string; expiresAt?: string | null; name?: string }
): UserRecord | null {
  const existing = findUserById(userId);
  if (!existing) return null;

  const db = getDb();
  const now = new Date().toISOString();
  const nextActive = patch.isActive !== undefined ? (patch.isActive ? 1 : 0) : existing.isActive ? 1 : 0;
  const nextGroup = patch.groupName !== undefined ? patch.groupName.trim() : existing.groupName;
  const nextExpires = patch.expiresAt !== undefined ? patch.expiresAt : existing.expiresAt;
  const nextName = patch.name !== undefined ? patch.name.trim() || existing.name : existing.name;

  db.prepare(
    `UPDATE users
     SET name = ?, is_active = ?, group_name = ?, expires_at = ?, updated_at = ?
     WHERE id = ?`
  ).run(nextName, nextActive, nextGroup, nextExpires, now, userId);

  if (nextActive === 0) {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  }

  return findUserById(userId);
}

export function listDemoInquiries(): DemoInquiryRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT *
       FROM demo_inquiries
       ORDER BY
         CASE status WHEN 'new' THEN 0 WHEN 'demo_issued' THEN 1 ELSE 2 END,
         created_at DESC`
    )
    .all() as RawRow[];
  return rows.map(mapDemoInquiry);
}

export function findDemoInquiryById(inquiryId: string): DemoInquiryRecord | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM demo_inquiries WHERE id = ? LIMIT 1')
    .get(inquiryId) as RawRow | undefined;
  return row ? mapDemoInquiry(row) : null;
}

export function updateDemoInquiry(
  inquiryId: string,
  patch: { status?: InquiryStatus; issuedUserId?: string | null }
): DemoInquiryRecord | null {
  const existing = findDemoInquiryById(inquiryId);
  if (!existing) return null;

  const db = getDb();
  const now = new Date().toISOString();
  const nextStatus = patch.status ?? existing.status;
  const nextIssuedUserId =
    patch.issuedUserId !== undefined ? patch.issuedUserId : existing.issuedUserId;

  db.prepare(
    `UPDATE demo_inquiries
     SET status = ?, issued_user_id = ?, updated_at = ?
     WHERE id = ?`
  ).run(nextStatus, nextIssuedUserId, now, inquiryId);

  return findDemoInquiryById(inquiryId);
}

export function getPlatformActivityOverview(range: '7d' | '30d' | '90d' | 'all'): {
  metrics: {
    totalOrgs: number;
    activeOrgs: number;
    totalSeatsUsed: number;
    totalSeatLimit: number;
    pendingInquiries: number;
    activeDemos: number;
    totalRuns: number;
    runsLast7Days: number;
    runsPrev7Days: number;
    avgPlatformScore: number;
  };
  activitySeries: ActivityPoint[];
} {
  const db = getDb();
  const now = new Date();
  const nowIso = now.toISOString();

  const orgRow = db
    .prepare(
      `SELECT
         COUNT(*) AS total_orgs,
         SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_orgs,
         COALESCE(SUM(seat_limit), 0) AS total_seat_limit
       FROM organizations`
    )
    .get() as RawRow;

  const seatRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM users
       WHERE role IN ('org_admin', 'member') AND is_active = 1`
    )
    .get() as RawRow;

  const inqRow = db
    .prepare("SELECT COUNT(*) AS cnt FROM demo_inquiries WHERE status = 'new'")
    .get() as RawRow;

  const demoRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM users
       WHERE role = 'demo' AND is_active = 1 AND (expires_at IS NULL OR expires_at > ?)`
    )
    .get(nowIso) as RawRow;

  const runsRow = db
    .prepare(
      `SELECT COUNT(*) AS total_runs, COALESCE(ROUND(AVG(score)), 0) AS avg_score
       FROM game_runs`
    )
    .get() as RawRow;

  const d7Ago = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const d14Ago = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000).toISOString();

  const last7Row = db
    .prepare('SELECT COUNT(*) AS cnt FROM game_runs WHERE completed_at >= ?')
    .get(d7Ago) as RawRow;
  const prev7Row = db
    .prepare('SELECT COUNT(*) AS cnt FROM game_runs WHERE completed_at >= ? AND completed_at < ?')
    .get(d14Ago, d7Ago) as RawRow;

  // Build continuous daily buckets for smooth area chart rendering
  const daySpan = range === '7d' ? 7 : range === '30d' ? 30 : range === '90d' ? 90 : 30;
  const startDate = new Date(now);
  startDate.setUTCHours(0, 0, 0, 0);
  startDate.setUTCDate(startDate.getUTCDate() - (daySpan - 1));

  const dayRows = db
    .prepare(
      `SELECT substr(completed_at, 1, 10) AS day_key, COUNT(*) AS cnt
       FROM game_runs
       WHERE completed_at >= ?
       GROUP BY day_key
       ORDER BY day_key ASC`
    )
    .all(startDate.toISOString()) as RawRow[];

  const countsByDay = new Map<string, number>();
  for (const r of dayRows) {
    countsByDay.set(String(r.day_key), Number(r.cnt));
  }

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const activitySeries: ActivityPoint[] = [];

  for (let i = 0; i < daySpan; i++) {
    const dt = new Date(startDate);
    dt.setUTCDate(startDate.getUTCDate() + i);
    const key = dt.toISOString().slice(0, 10);
    const label = `${monthNames[dt.getUTCMonth()]} ${dt.getUTCDate()}`;
    activitySeries.push({
      date: key,
      label,
      runs: countsByDay.get(key) ?? 0,
    });
  }

  return {
    metrics: {
      totalOrgs: Number(orgRow.total_orgs ?? 0),
      activeOrgs: Number(orgRow.active_orgs ?? 0),
      totalSeatsUsed: Number(seatRow.cnt ?? 0),
      totalSeatLimit: Number(orgRow.total_seat_limit ?? 0),
      pendingInquiries: Number(inqRow.cnt ?? 0),
      activeDemos: Number(demoRow.cnt ?? 0),
      totalRuns: Number(runsRow.total_runs ?? 0),
      runsLast7Days: Number(last7Row.cnt ?? 0),
      runsPrev7Days: Number(prev7Row.cnt ?? 0),
      avgPlatformScore: Number(runsRow.avg_score ?? 0),
    },
    activitySeries,
  };
}

/* ---------- Phase 5: Organization Admin Portal Queries (Strictly Tenant-Scoped) ---------- */

const ALL_GAME_KEYS: GameKey[] = ['motion', 'deductive', 'inductive', 'switch', 'grid'];

export interface OrgGameBreakdown {
  gameId: GameKey;
  runsPlayed: number;
  avgScore: number;
  bestScore: number;
  uniquePlayers: number;
}

export interface OrgMemberGameStat {
  runsPlayed: number;
  avgScore: number;
  bestScore: number;
  highestMilestone: string;
}

export interface OrgMemberAnalyticsRow {
  id: string;
  name: string;
  email: string;
  role: 'org_admin' | 'member';
  groupName: string;
  isActive: boolean;
  runsPlayed: number;
  avgScore: number;
  bestScore: number;
  gamesCompleted: number;
  lastRunAt: string | null;
  createdAt: string;
  gameStats: Record<GameKey, OrgMemberGameStat>;
}

export interface OrgGroupSummaryRow {
  groupName: string;
  memberCount: number;
  activeParticipants: number;
  totalRuns: number;
  avgScore: number;
  bestScore: number;
  gameAverages: Record<GameKey, number>;
}

export interface OrgRunExportRow {
  runId: string;
  memberId: string;
  memberName: string;
  memberEmail: string;
  groupName: string;
  gameId: GameKey;
  score: number;
  milestone: string;
  primaryMetricLabel: string;
  primaryMetricValue: string;
  secondaryMetricLabel: string;
  secondaryMetricValue: string;
  completedAt: string;
}

export interface OrgAdminOverviewData {
  organization: {
    id: string;
    name: string;
    status: OrgStatus;
    seatLimit: number;
    activeSeatsUsed: number;
    createdAt: string;
  };
  metrics: {
    totalMembers: number;
    activeMembers: number;
    participatingMembers: number;
    cohortCount: number;
    totalRuns: number;
    runsLast7Days: number;
    runsPrev7Days: number;
    avgScore: number;
    topScore: number;
  };
  activitySeries: ActivityPoint[];
  cohortActivity: Record<
    string,
    {
      totalRuns: number;
      runsLast7Days: number;
      runsPrev7Days: number;
      avgScore: number;
      topScore: number;
      participatingMembers: number;
      totalMembers: number;
      activitySeries: ActivityPoint[];
    }
  >;
  gameBreakdown: OrgGameBreakdown[];
  groups: OrgGroupSummaryRow[];
  members: OrgMemberAnalyticsRow[];
}

export function getOrganizationAdminOverview(
  orgId: string,
  range: '7d' | '30d' | '90d' | 'all'
): OrgAdminOverviewData | null {
  const org = findOrganizationById(orgId);
  if (!org) return null;

  const db = getDb();
  const now = new Date();
  const activeSeatsUsed = countActiveOrgSeats(orgId);

  // Fetch all users belonging strictly to this org
  const userRows = db
    .prepare(
      `SELECT id, name, email, role, group_name, is_active, created_at
       FROM users
       WHERE org_id = ? AND role IN ('org_admin', 'member')
       ORDER BY
         CASE role WHEN 'member' THEN 0 ELSE 1 END,
         is_active DESC,
         name COLLATE NOCASE ASC`
    )
    .all(orgId) as RawRow[];

  // Fetch all runs strictly scoped to users in this org (including each user's cohort label)
  const runRows = db
    .prepare(
      `SELECT
         r.user_id, r.game_id, r.score, r.milestone, r.completed_at, u.group_name
       FROM game_runs r
       INNER JOIN users u ON u.id = r.user_id
       WHERE u.org_id = ? AND u.role IN ('org_admin', 'member')
       ORDER BY r.completed_at DESC`
    )
    .all(orgId) as RawRow[];

  // Aggregate per-user, per-game, and overall stats in one clean pass
  const userRunMap = new Map<
    string,
    {
      runsPlayed: number;
      scoreSum: number;
      bestScore: number;
      lastRunAt: string | null;
      byGame: Record<
        GameKey,
        { runsPlayed: number; scoreSum: number; bestScore: number; highestMilestone: string }
      >;
    }
  >();

  const gameAgg: Record<
    GameKey,
    { runsPlayed: number; scoreSum: number; bestScore: number; players: Set<string> }
  > = {
    motion: { runsPlayed: 0, scoreSum: 0, bestScore: 0, players: new Set() },
    deductive: { runsPlayed: 0, scoreSum: 0, bestScore: 0, players: new Set() },
    inductive: { runsPlayed: 0, scoreSum: 0, bestScore: 0, players: new Set() },
    switch: { runsPlayed: 0, scoreSum: 0, bestScore: 0, players: new Set() },
    grid: { runsPlayed: 0, scoreSum: 0, bestScore: 0, players: new Set() },
  };

  const d7Ago = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const d14Ago = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000).toISOString();

  let totalRuns = 0;
  let totalScoreSum = 0;
  let topScore = 0;
  let runsLast7Days = 0;
  let runsPrev7Days = 0;

  let daySpan = range === '7d' ? 7 : range === '30d' ? 30 : range === '90d' ? 90 : 30;
  if (range === 'all' && runRows.length > 0) {
    const earliestIso = String(runRows[runRows.length - 1].completed_at);
    const earliestMs = Date.parse(earliestIso);
    if (!Number.isNaN(earliestMs)) {
      const diffDays = Math.ceil((now.getTime() - earliestMs) / (24 * 60 * 60 * 1000)) + 1;
      daySpan = Math.max(14, Math.min(180, diffDays));
    }
  }
  const startDate = new Date(now);
  startDate.setUTCHours(0, 0, 0, 0);
  startDate.setUTCDate(startDate.getUTCDate() - (daySpan - 1));
  const startDateIso = startDate.toISOString();
  const countsByDay = new Map<string, number>();

  // Per-cohort daily run counts and 7-day trend accumulators
  const cohortTrendMap = new Map<
    string,
    {
      countsByDay: Map<string, number>;
      runsLast7Days: number;
      runsPrev7Days: number;
    }
  >();

  for (const r of runRows) {
    const userId = String(r.user_id);
    const gameKey = String(r.game_id) as GameKey;
    const score = Number(r.score ?? 0);
    const milestone = String(r.milestone ?? '—');
    const completedAt = String(r.completed_at);
    const runGroupLabel = String(r.group_name ?? '').trim() || 'Unassigned';

    if (!ALL_GAME_KEYS.includes(gameKey)) continue;

    totalRuns += 1;
    totalScoreSum += score;
    if (score > topScore) topScore = score;

    let cTrend = cohortTrendMap.get(runGroupLabel);
    if (!cTrend) {
      cTrend = { countsByDay: new Map(), runsLast7Days: 0, runsPrev7Days: 0 };
      cohortTrendMap.set(runGroupLabel, cTrend);
    }

    if (completedAt >= d7Ago) {
      runsLast7Days += 1;
      cTrend.runsLast7Days += 1;
    } else if (completedAt >= d14Ago) {
      runsPrev7Days += 1;
      cTrend.runsPrev7Days += 1;
    }

    if (completedAt >= startDateIso) {
      const dayKey = completedAt.slice(0, 10);
      countsByDay.set(dayKey, (countsByDay.get(dayKey) ?? 0) + 1);
      cTrend.countsByDay.set(dayKey, (cTrend.countsByDay.get(dayKey) ?? 0) + 1);
    }

    const ga = gameAgg[gameKey];
    ga.runsPlayed += 1;
    ga.scoreSum += score;
    if (score > ga.bestScore) ga.bestScore = score;
    ga.players.add(userId);

    let entry = userRunMap.get(userId);
    if (!entry) {
      entry = {
        runsPlayed: 0,
        scoreSum: 0,
        bestScore: 0,
        lastRunAt: null,
        byGame: {
          motion: { runsPlayed: 0, scoreSum: 0, bestScore: 0, highestMilestone: '—' },
          deductive: { runsPlayed: 0, scoreSum: 0, bestScore: 0, highestMilestone: '—' },
          inductive: { runsPlayed: 0, scoreSum: 0, bestScore: 0, highestMilestone: '—' },
          switch: { runsPlayed: 0, scoreSum: 0, bestScore: 0, highestMilestone: '—' },
          grid: { runsPlayed: 0, scoreSum: 0, bestScore: 0, highestMilestone: '—' },
        },
      };
      userRunMap.set(userId, entry);
    }

    entry.runsPlayed += 1;
    entry.scoreSum += score;
    if (score > entry.bestScore) entry.bestScore = score;
    if (!entry.lastRunAt || completedAt > entry.lastRunAt) {
      entry.lastRunAt = completedAt;
    }

    const ug = entry.byGame[gameKey];
    ug.runsPlayed += 1;
    ug.scoreSum += score;
    if (score >= ug.bestScore) {
      ug.bestScore = score;
      ug.highestMilestone = milestone;
    }
  }

  const members: OrgMemberAnalyticsRow[] = userRows.map((u) => {
    const id = String(u.id);
    const agg = userRunMap.get(id);
    const gameStats = {} as Record<GameKey, OrgMemberGameStat>;
    let gamesCompleted = 0;

    for (const key of ALL_GAME_KEYS) {
      const g = agg?.byGame[key];
      const played = g?.runsPlayed ?? 0;
      if (played > 0) gamesCompleted += 1;
      gameStats[key] = {
        runsPlayed: played,
        avgScore: played > 0 ? Math.round((g?.scoreSum ?? 0) / played) : 0,
        bestScore: g?.bestScore ?? 0,
        highestMilestone: played > 0 ? g?.highestMilestone ?? '—' : '—',
      };
    }

    return {
      id,
      name: String(u.name),
      email: String(u.email),
      role: (u.role === 'org_admin' ? 'org_admin' : 'member') as 'org_admin' | 'member',
      groupName: String(u.group_name ?? '').trim(),
      isActive: Number(u.is_active) === 1,
      runsPlayed: agg?.runsPlayed ?? 0,
      avgScore: agg && agg.runsPlayed > 0 ? Math.round(agg.scoreSum / agg.runsPlayed) : 0,
      bestScore: agg?.bestScore ?? 0,
      gamesCompleted,
      lastRunAt: agg?.lastRunAt ?? null,
      createdAt: String(u.created_at),
      gameStats,
    };
  });

  // Build cohort/group summaries across all org members
  const groupBuckets = new Map<
    string,
    {
      memberCount: number;
      activeParticipants: number;
      totalRuns: number;
      scoreSum: number;
      bestScore: number;
      gameSums: Record<GameKey, { sum: number; count: number }>;
    }
  >();

  for (const m of members) {
    const gLabel = m.groupName || 'Unassigned';
    let bucket = groupBuckets.get(gLabel);
    if (!bucket) {
      bucket = {
        memberCount: 0,
        activeParticipants: 0,
        totalRuns: 0,
        scoreSum: 0,
        bestScore: 0,
        gameSums: {
          motion: { sum: 0, count: 0 },
          deductive: { sum: 0, count: 0 },
          inductive: { sum: 0, count: 0 },
          switch: { sum: 0, count: 0 },
          grid: { sum: 0, count: 0 },
        },
      };
      groupBuckets.set(gLabel, bucket);
    }

    bucket.memberCount += 1;
    if (m.runsPlayed > 0) bucket.activeParticipants += 1;
    bucket.totalRuns += m.runsPlayed;
    bucket.scoreSum += m.avgScore * m.runsPlayed;
    if (m.bestScore > bucket.bestScore) bucket.bestScore = m.bestScore;

    for (const key of ALL_GAME_KEYS) {
      const gs = m.gameStats[key];
      if (gs.runsPlayed > 0) {
        bucket.gameSums[key].sum += gs.avgScore * gs.runsPlayed;
        bucket.gameSums[key].count += gs.runsPlayed;
      }
    }
  }

  const groups: OrgGroupSummaryRow[] = Array.from(groupBuckets.entries())
    .map(([groupName, b]) => {
      const gameAverages = {} as Record<GameKey, number>;
      for (const key of ALL_GAME_KEYS) {
        const gs = b.gameSums[key];
        gameAverages[key] = gs.count > 0 ? Math.round(gs.sum / gs.count) : 0;
      }
      return {
        groupName,
        memberCount: b.memberCount,
        activeParticipants: b.activeParticipants,
        totalRuns: b.totalRuns,
        avgScore: b.totalRuns > 0 ? Math.round(b.scoreSum / b.totalRuns) : 0,
        bestScore: b.bestScore,
        gameAverages,
      };
    })
    .sort((a, b) => {
      if (a.groupName === 'Unassigned') return 1;
      if (b.groupName === 'Unassigned') return -1;
      return b.totalRuns - a.totalRuns || a.groupName.localeCompare(b.groupName);
    });

  const gameBreakdown: OrgGameBreakdown[] = ALL_GAME_KEYS.map((key) => {
    const ga = gameAgg[key];
    return {
      gameId: key,
      runsPlayed: ga.runsPlayed,
      avgScore: ga.runsPlayed > 0 ? Math.round(ga.scoreSum / ga.runsPlayed) : 0,
      bestScore: ga.bestScore,
      uniquePlayers: ga.players.size,
    };
  });

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const daySlots: Array<{ key: string; label: string }> = [];
  for (let i = 0; i < daySpan; i++) {
    const dt = new Date(startDate);
    dt.setUTCDate(startDate.getUTCDate() + i);
    daySlots.push({
      key: dt.toISOString().slice(0, 10),
      label: `${monthNames[dt.getUTCMonth()]} ${dt.getUTCDate()}`,
    });
  }

  const activitySeries: ActivityPoint[] = daySlots.map((slot) => ({
    date: slot.key,
    label: slot.label,
    runs: countsByDay.get(slot.key) ?? 0,
  }));

  const cohortActivity: OrgAdminOverviewData['cohortActivity'] = {};
  for (const grp of groups) {
    const cTrend = cohortTrendMap.get(grp.groupName);
    cohortActivity[grp.groupName] = {
      totalRuns: grp.totalRuns,
      runsLast7Days: cTrend?.runsLast7Days ?? 0,
      runsPrev7Days: cTrend?.runsPrev7Days ?? 0,
      avgScore: grp.avgScore,
      topScore: grp.bestScore,
      participatingMembers: grp.activeParticipants,
      totalMembers: grp.memberCount,
      activitySeries: daySlots.map((slot) => ({
        date: slot.key,
        label: slot.label,
        runs: cTrend?.countsByDay.get(slot.key) ?? 0,
      })),
    };
  }

  const memberOnlyList = members.filter((m) => m.role === 'member');
  const activeMembers = memberOnlyList.filter((m) => m.isActive).length;
  const participatingMembers = members.filter((m) => m.runsPlayed > 0).length;

  return {
    organization: {
      id: org.id,
      name: org.name,
      status: org.status,
      seatLimit: org.seatLimit,
      activeSeatsUsed,
      createdAt: org.createdAt,
    },
    metrics: {
      totalMembers: members.length,
      activeMembers,
      participatingMembers,
      cohortCount: groups.length,
      totalRuns,
      runsLast7Days,
      runsPrev7Days,
      avgScore: totalRuns > 0 ? Math.round(totalScoreSum / totalRuns) : 0,
      topScore,
    },
    activitySeries,
    cohortActivity,
    gameBreakdown,
    groups,
    members,
  };
}

export function listOrgMemberRuns(
  orgId: string,
  memberId: string
): {
  member: {
    id: string;
    name: string;
    email: string;
    role: 'org_admin' | 'member';
    groupName: string;
    isActive: boolean;
  };
  runs: GameRunRecord[];
} | null {
  const db = getDb();
  const userRow = db
    .prepare(
      `SELECT id, name, email, role, group_name, is_active
       FROM users
       WHERE id = ? AND org_id = ? AND role IN ('org_admin', 'member')
       LIMIT 1`
    )
    .get(memberId, orgId) as RawRow | undefined;

  if (!userRow) return null;

  const runRows = db
    .prepare(
      `SELECT *
       FROM game_runs
       WHERE user_id = ?
       ORDER BY completed_at DESC
       LIMIT 150`
    )
    .all(memberId) as RawRow[];

  return {
    member: {
      id: String(userRow.id),
      name: String(userRow.name),
      email: String(userRow.email),
      role: userRow.role === 'org_admin' ? 'org_admin' : 'member',
      groupName: String(userRow.group_name ?? '').trim(),
      isActive: Number(userRow.is_active) === 1,
    },
    runs: runRows.map(mapGameRun),
  };
}

export function listOrgExportRuns(
  orgId: string,
  filters: { groupName?: string; memberId?: string } = {}
): OrgRunExportRow[] {
  const db = getDb();
  const conditions: string[] = ["u.org_id = ?", "u.role IN ('org_admin', 'member')"];
  const params: Array<string> = [orgId];

  if (filters.memberId) {
    conditions.push('u.id = ?');
    params.push(filters.memberId);
  }

  if (filters.groupName) {
    if (filters.groupName === 'Unassigned') {
      conditions.push("(TRIM(COALESCE(u.group_name, '')) = '')");
    } else {
      conditions.push('TRIM(u.group_name) = ?');
      params.push(filters.groupName);
    }
  }

  const rows = db
    .prepare(
      `SELECT
         r.id AS run_id,
         u.id AS member_id,
         u.name AS member_name,
         u.email AS member_email,
         u.group_name AS group_name,
         r.game_id,
         r.score,
         r.milestone,
         r.primary_metric_label,
         r.primary_metric_value,
         r.secondary_metric_label,
         r.secondary_metric_value,
         r.completed_at
       FROM game_runs r
       INNER JOIN users u ON u.id = r.user_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY r.completed_at DESC
       LIMIT 5000`
    )
    .all(...params) as RawRow[];

  return rows.map((row) => ({
    runId: String(row.run_id),
    memberId: String(row.member_id),
    memberName: String(row.member_name),
    memberEmail: String(row.member_email),
    groupName: String(row.group_name ?? '').trim() || 'Unassigned',
    gameId: String(row.game_id) as GameKey,
    score: Number(row.score ?? 0),
    milestone: String(row.milestone ?? ''),
    primaryMetricLabel: String(row.primary_metric_label ?? ''),
    primaryMetricValue: String(row.primary_metric_value ?? ''),
    secondaryMetricLabel: String(row.secondary_metric_label ?? ''),
    secondaryMetricValue: String(row.secondary_metric_value ?? ''),
    completedAt: String(row.completed_at),
  }));
}

