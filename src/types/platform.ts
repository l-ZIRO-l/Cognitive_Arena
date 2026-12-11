export type GameId = 'motion' | 'deductive' | 'inductive' | 'switch' | 'grid';

export type AppView = 'LANDING' | 'LOGIN' | 'OWNER' | 'ORG_ADMIN' | 'HUB' | 'BRIEFING' | 'PLAYING';

export type ThemeMode = 'light' | 'dark';

export type UserRole = 'owner' | 'org_admin' | 'member' | 'demo';

export type OrgStatus = 'active' | 'paused';

export type InquiryStatus = 'new' | 'demo_issued' | 'archived';

export interface AuthSessionUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  orgId: string | null;
  orgName: string | null;
  groupName: string;
  expiresAt: string | null;
}

export interface GameCatalogEntry {
  id: GameId;
  title: string;
  shortTitle: string;
  category: string;
  tagline: string;
  description: string;
  sessionFormat: string;
  difficultyRange: string;
  howToPlay: string[];
  scoringRules: string[];
  accentColor: string;
}

export interface GameRunRecord {
  id: string;
  completedAt: string;
  score: number;
  primaryMetricLabel: string;
  primaryMetricValue: string;
  secondaryMetricLabel: string;
  secondaryMetricValue: string;
}

export interface GameStats {
  bestScore: number;
  runsPlayed: number;
  highestMilestone: string;
  recentRuns: GameRunRecord[];
}

export interface UserAccountProfile {
  email: string;
  createdAt: string;
  games: Record<GameId, GameStats>;
}

/* ---------- Phase 4: Owner Console (God View) Types ---------- */

export interface OwnerPlatformMetrics {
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
}

export interface OwnerActivityPoint {
  date: string;
  label: string;
  runs: number;
}

export interface OwnerOrganizationRow {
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

export interface OwnerManagedUser {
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

export interface OwnerInquiryRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  description: string;
  status: InquiryStatus;
  issuedUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OneTimeCredential {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  orgName: string | null;
  groupName: string;
  password: string;
  expiresAt?: string | null;
}

export interface OwnerOverviewResponse {
  range: '7d' | '30d' | '90d' | 'all';
  metrics: OwnerPlatformMetrics;
  activitySeries: OwnerActivityPoint[];
  organizations: OwnerOrganizationRow[];
  inquiries: OwnerInquiryRecord[];
  demos: OwnerManagedUser[];
}

/* ---------- Phase 5: Organization Admin Portal Types ---------- */

export interface OrgGameBreakdown {
  gameId: GameId;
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
  gameStats: Record<GameId, OrgMemberGameStat>;
}

export interface OrgGroupSummaryRow {
  groupName: string;
  memberCount: number;
  activeParticipants: number;
  totalRuns: number;
  avgScore: number;
  bestScore: number;
  gameAverages: Record<GameId, number>;
}

export interface OrgCohortActivitySlice {
  totalRuns: number;
  runsLast7Days: number;
  runsPrev7Days: number;
  avgScore: number;
  topScore: number;
  participatingMembers: number;
  totalMembers: number;
  activitySeries: OwnerActivityPoint[];
}

export interface OrgAdminOverviewResponse {
  range: '7d' | '30d' | '90d' | 'all';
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
  activitySeries: OwnerActivityPoint[];
  cohortActivity: Record<string, OrgCohortActivitySlice>;
  gameBreakdown: OrgGameBreakdown[];
  groups: OrgGroupSummaryRow[];
  members: OrgMemberAnalyticsRow[];
}

export interface OrgMemberRunDetail {
  id: string;
  userId: string;
  orgId: string | null;
  gameId: GameId;
  score: number;
  milestone: string;
  primaryMetricLabel: string;
  primaryMetricValue: string;
  secondaryMetricLabel: string;
  secondaryMetricValue: string;
  completedAt: string;
}

export interface OrgMemberRunHistoryResponse {
  member: {
    id: string;
    name: string;
    email: string;
    role: 'org_admin' | 'member';
    groupName: string;
    isActive: boolean;
  };
  runs: OrgMemberRunDetail[];
}

