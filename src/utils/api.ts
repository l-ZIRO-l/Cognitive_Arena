import type {
  AuthSessionUser,
  GameId,
  InquiryStatus,
  OneTimeCredential,
  OrgAdminOverviewResponse,
  OrgMemberRunHistoryResponse,
  OrgStatus,
  OwnerInquiryRecord,
  OwnerManagedUser,
  OwnerOverviewResponse,
  UserAccountProfile,
} from '../types/platform';

/**
 * In-memory Bearer token store.
 * Kept strictly in JavaScript memory (never persisted to localStorage or sessionStorage)
 * to minimize token exposure surface.
 */
let activeBearerToken: string | null = null;

export function getAuthToken(): string | null {
  return activeBearerToken;
}

export function setAuthToken(token: string): void {
  activeBearerToken = token;
}

export function clearAuthToken(): void {
  activeBearerToken = null;
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: Record<string, unknown>;
    auth?: boolean;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (options.auth && activeBearerToken) {
    headers['Authorization'] = `Bearer ${activeBearerToken}`;
  }

  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError('Unable to reach the server. Please check your connection and try again.', 0);
  }

  let data: Record<string, unknown> = {};
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    // Fallback when non-JSON response is returned
  }

  if (!response.ok) {
    const message =
      typeof data.error === 'string' && data.error.trim().length > 0
        ? data.error
        : 'Request failed. Please try again.';
    throw new ApiError(message, response.status);
  }

  return data as T;
}

export interface AuthStatusResponse {
  ownerBootstrapRequired: boolean;
  ownerEmail?: string;
}

export interface AuthLoginResponse {
  token: string;
  sessionExpiresAt: string;
  user: AuthSessionUser;
}

export interface DemoInquiryResponse {
  ok: true;
  inquiry: {
    id: string;
    createdAt: string;
  };
}

export interface SubmitGameRunPayload {
  gameId: GameId;
  score: number;
  milestone: string;
  primaryMetricLabel: string;
  primaryMetricValue: string;
  secondaryMetricLabel: string;
  secondaryMetricValue: string;
}

export interface SubmitGameRunResponse {
  isNewBest: boolean;
  profile: UserAccountProfile;
}

export function fetchAuthStatus(): Promise<AuthStatusResponse> {
  return apiRequest<AuthStatusResponse>('/api/auth/status');
}

export function bootstrapOwner(payload: {
  email: string;
  name: string;
  password: string;
}): Promise<AuthLoginResponse> {
  return apiRequest<AuthLoginResponse>('/api/auth/bootstrap-owner', {
    method: 'POST',
    body: payload,
  });
}

export function loginWithCredentials(email: string, password: string): Promise<AuthLoginResponse> {
  return apiRequest<AuthLoginResponse>('/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });
}

export function fetchCurrentUser(): Promise<{ user: AuthSessionUser }> {
  return apiRequest<{ user: AuthSessionUser }>('/api/auth/me', {
    method: 'GET',
    auth: true,
  });
}

export async function logoutSession(): Promise<void> {
  if (!activeBearerToken) return;
  try {
    await apiRequest<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
      auth: true,
    });
  } catch {
    // Best-effort revocation; always clear local in-memory token
  } finally {
    clearAuthToken();
  }
}

export function submitDemoInquiry(payload: {
  name: string;
  email: string;
  phone?: string;
  description: string;
}): Promise<DemoInquiryResponse> {
  return apiRequest<DemoInquiryResponse>('/api/inquiries', {
    method: 'POST',
    body: payload,
  });
}

export async function fetchMyRunsProfile(): Promise<UserAccountProfile> {
  const data = await apiRequest<{ profile: UserAccountProfile }>('/api/runs/me', {
    method: 'GET',
    auth: true,
  });
  return data.profile;
}

export function submitGameRun(payload: SubmitGameRunPayload): Promise<SubmitGameRunResponse> {
  return apiRequest<SubmitGameRunResponse>('/api/runs', {
    method: 'POST',
    body: payload as unknown as Record<string, unknown>,
    auth: true,
  });
}

/* ---------- Phase 4: Owner Console API Methods ---------- */

export function fetchOwnerOverview(
  range: '7d' | '30d' | '90d' | 'all' = '30d'
): Promise<OwnerOverviewResponse> {
  return apiRequest<OwnerOverviewResponse>(`/api/owner/overview?range=${encodeURIComponent(range)}`, {
    method: 'GET',
    auth: true,
  });
}

export function createOwnerOrganization(payload: {
  name: string;
  seatLimit: number;
}): Promise<{ organization: { id: string; name: string; status: OrgStatus; seatLimit: number } }> {
  return apiRequest('/api/owner/organizations', {
    method: 'POST',
    body: payload,
    auth: true,
  });
}

export function updateOwnerOrganization(
  orgId: string,
  patch: { name?: string; status?: OrgStatus; seatLimit?: number }
): Promise<{ organization: { id: string; name: string; status: OrgStatus; seatLimit: number } }> {
  return apiRequest(`/api/owner/organizations/${encodeURIComponent(orgId)}`, {
    method: 'PATCH',
    body: patch,
    auth: true,
  });
}

export function fetchOwnerOrgUsers(orgId: string): Promise<{
  organization: { id: string; name: string; status: OrgStatus; seatLimit: number };
  activeSeatsUsed: number;
  users: OwnerManagedUser[];
}> {
  return apiRequest(`/api/owner/organizations/${encodeURIComponent(orgId)}/users`, {
    method: 'GET',
    auth: true,
  });
}

export function provisionOwnerOrgUsers(
  orgId: string,
  users: Array<{
    email: string;
    name: string;
    role: 'org_admin' | 'member';
    groupName?: string;
    password?: string;
  }>
): Promise<{ credentials: OneTimeCredential[] }> {
  return apiRequest(`/api/owner/organizations/${encodeURIComponent(orgId)}/users`, {
    method: 'POST',
    body: { users },
    auth: true,
  });
}

export function resetOwnerUserPassword(
  userId: string,
  password?: string
): Promise<{ credential: OneTimeCredential }> {
  return apiRequest(`/api/owner/users/${encodeURIComponent(userId)}/reset-password`, {
    method: 'POST',
    body: password ? { password } : {},
    auth: true,
  });
}

export function updateOwnerManagedUser(
  userId: string,
  patch: { isActive?: boolean; groupName?: string; extendHours?: number }
): Promise<{
  ok: boolean;
  user?: {
    id: string;
    email: string;
    name: string;
    role: string;
    groupName: string;
    isActive: boolean;
    expiresAt: string | null;
  } | null;
}> {
  return apiRequest(`/api/owner/users/${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    body: patch,
    auth: true,
  });
}

export function updateOwnerInquiryStatus(
  inquiryId: string,
  status: InquiryStatus
): Promise<{ inquiry: OwnerInquiryRecord }> {
  return apiRequest(`/api/owner/inquiries/${encodeURIComponent(inquiryId)}`, {
    method: 'PATCH',
    body: { status },
    auth: true,
  });
}

export function issueOwnerDemoAccount(payload: {
  email: string;
  name: string;
  durationHours: 24 | 48 | 72 | 168;
  inquiryId?: string;
  password?: string;
}): Promise<{ credential: OneTimeCredential }> {
  return apiRequest('/api/owner/demos', {
    method: 'POST',
    body: payload,
    auth: true,
  });
}

/* ---------- Phase 5: Organization Admin Portal API Methods ---------- */

export function fetchOrgOverview(
  range: '7d' | '30d' | '90d' | 'all' = '30d'
): Promise<OrgAdminOverviewResponse> {
  return apiRequest<OrgAdminOverviewResponse>(`/api/org/overview?range=${encodeURIComponent(range)}`, {
    method: 'GET',
    auth: true,
  });
}

export function fetchOrgMemberRuns(memberId: string): Promise<OrgMemberRunHistoryResponse> {
  return apiRequest<OrgMemberRunHistoryResponse>(
    `/api/org/members/${encodeURIComponent(memberId)}/runs`,
    {
      method: 'GET',
      auth: true,
    }
  );
}

export function updateOrgMemberGroup(
  memberId: string,
  groupName: string
): Promise<{ member: { id: string; name: string; email: string; groupName: string } }> {
  return apiRequest(`/api/org/members/${encodeURIComponent(memberId)}/group`, {
    method: 'PATCH',
    body: { groupName },
    auth: true,
  });
}

export function resetOrgMemberPassword(
  memberId: string,
  password?: string
): Promise<{ credential: OneTimeCredential }> {
  return apiRequest(`/api/org/members/${encodeURIComponent(memberId)}/reset-password`, {
    method: 'POST',
    body: password ? { password } : {},
    auth: true,
  });
}

/**
 * Downloads a tenant-scoped CSV or JSON report using the in-memory Bearer token.
 * Never passes session tokens in URL query parameters and never uses window.open.
 */
export async function downloadOrgExport(options: {
  format: 'csv' | 'json';
  scope: 'summary' | 'runs';
  group?: string;
  memberId?: string;
}): Promise<void> {
  const params = new URLSearchParams();
  params.set('format', options.format);
  params.set('scope', options.scope);
  if (options.group) params.set('group', options.group);
  if (options.memberId) params.set('memberId', options.memberId);

  const headers: Record<string, string> = {};
  if (activeBearerToken) {
    headers['Authorization'] = `Bearer ${activeBearerToken}`;
  }

  let response: Response;
  try {
    response = await fetch(`/api/org/export?${params.toString()}`, {
      method: 'GET',
      headers,
    });
  } catch {
    throw new ApiError('Unable to reach the server to download the export.', 0);
  }

  if (!response.ok) {
    let message = 'Unable to export report.';
    try {
      const data = (await response.json()) as Record<string, unknown>;
      if (typeof data.error === 'string' && data.error.trim()) {
        message = data.error;
      }
    } catch {
      // Fallback message
    }
    throw new ApiError(message, response.status);
  }

  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const match = disposition.match(/filename="([^"]+)"/i);
  const fallbackName = `cognitive-arena-${options.scope}-${new Date().toISOString().slice(0, 10)}.${options.format}`;
  const filename = match?.[1] ?? fallbackName;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

