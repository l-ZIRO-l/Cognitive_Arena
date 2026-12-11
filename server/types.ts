export type UserRole = 'owner' | 'org_admin' | 'member' | 'demo';
export type OrgStatus = 'active' | 'paused';
export type InquiryStatus = 'new' | 'demo_issued' | 'archived';
export type GameKey = 'motion' | 'deductive' | 'inductive' | 'switch' | 'grid';

export interface OrganizationRecord {
  id: string;
  name: string;
  status: OrgStatus;
  seatLimit: number;
  createdAt: string;
  updatedAt: string;
}

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: UserRole;
  orgId: string | null;
  groupName: string;
  isActive: boolean;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Safe public projection of a user (never includes passwordHash). */
export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  orgId: string | null;
  orgName: string | null;
  groupName: string;
  expiresAt: string | null;
}

export interface GameRunRecord {
  id: string;
  userId: string;
  orgId: string | null;
  gameId: GameKey;
  score: number;
  milestone: string;
  primaryMetricLabel: string;
  primaryMetricValue: string;
  secondaryMetricLabel: string;
  secondaryMetricValue: string;
  completedAt: string;
}

export interface DemoInquiryRecord {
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
