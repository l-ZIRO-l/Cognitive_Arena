import { Router } from 'express';
import { generateReadablePassword, hashPassword, normalizeEmail } from '../crypto.ts';
import {
  countActiveOrgSeats,
  createOrganization,
  createUser,
  findDemoInquiryById,
  findOrganizationById,
  findUserByEmail,
  findUserById,
  getDb,
  getPlatformActivityOverview,
  listDemoInquiries,
  listDemoUsers,
  listOrganizationsWithStats,
  listUsersByOrganization,
  updateDemoInquiry,
  updateManagedUser,
  updateOrganizationRecord,
  updateUserPasswordHash,
} from '../db.ts';
import { requireAuth, requireRole } from '../middleware/auth.ts';
import type { InquiryStatus, OrgStatus } from '../types.ts';

export const ownerRouter = Router();

// Enforce Owner-only access across every route in this router
ownerRouter.use(requireAuth, requireRole('owner'));

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_DEMO_HOURS = new Set([24, 48, 72, 168]);

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

/**
 * GET /api/owner/overview?range=7d|30d|90d|all
 * Returns platform KPIs, live daily assessment activity series, organizations, and recent inquiries.
 */
ownerRouter.get('/overview', (req, res) => {
  try {
    const rawRange = typeof req.query.range === 'string' ? req.query.range : '30d';
    const range: '7d' | '30d' | '90d' | 'all' =
      rawRange === '7d' || rawRange === '30d' || rawRange === '90d' || rawRange === 'all'
        ? rawRange
        : '30d';

    const { metrics, activitySeries } = getPlatformActivityOverview(range);
    const organizations = listOrganizationsWithStats();
    const inquiries = listDemoInquiries();
    const demos = listDemoUsers();

    res.json({
      range,
      metrics,
      activitySeries,
      organizations,
      inquiries,
      demos,
    });
  } catch (error) {
    console.error('Owner overview failed:', error);
    res.status(500).json({ error: 'Unable to load Owner Console overview.' });
  }
});

/**
 * POST /api/owner/organizations
 * Creates a new client organization with a paid seat limit.
 */
ownerRouter.post('/organizations', (req, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    const name = sanitizeText(body?.name, 100);
    const rawSeats = Number(body?.seatLimit);

    if (name.length < 2) {
      res.status(400).json({ error: 'Organization name must be at least 2 characters.' });
      return;
    }

    if (!Number.isFinite(rawSeats) || rawSeats < 1 || rawSeats > 5000) {
      res.status(400).json({ error: 'Seat limit must be between 1 and 5,000.' });
      return;
    }

    const org = createOrganization({ name, seatLimit: Math.floor(rawSeats) });
    res.status(201).json({ organization: org });
  } catch (error) {
    console.error('Create organization failed:', error);
    res.status(500).json({ error: 'Unable to create organization.' });
  }
});

/**
 * PATCH /api/owner/organizations/:orgId
 * Updates organization name, paid seat limit, or active/paused status.
 */
ownerRouter.patch('/organizations/:orgId', (req, res) => {
  try {
    const orgId = sanitizeText(req.params.orgId, 80);
    const existing = findOrganizationById(orgId);
    if (!existing) {
      res.status(404).json({ error: 'Organization not found.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const patch: { name?: string; status?: OrgStatus; seatLimit?: number } = {};

    if (body?.name !== undefined) {
      const cleanName = sanitizeText(body.name, 100);
      if (cleanName.length < 2) {
        res.status(400).json({ error: 'Organization name must be at least 2 characters.' });
        return;
      }
      patch.name = cleanName;
    }

    if (body?.status !== undefined) {
      if (body.status !== 'active' && body.status !== 'paused') {
        res.status(400).json({ error: 'Status must be active or paused.' });
        return;
      }
      patch.status = body.status;
    }

    if (body?.seatLimit !== undefined) {
      const seats = Number(body.seatLimit);
      if (!Number.isFinite(seats) || seats < 0 || seats > 5000) {
        res.status(400).json({ error: 'Seat limit must be between 0 and 5,000.' });
        return;
      }
      const activeUsed = countActiveOrgSeats(orgId);
      if (Math.floor(seats) < activeUsed) {
        res.status(409).json({
          error: `Cannot lower seat limit below currently active seats (${activeUsed}).`,
        });
        return;
      }
      patch.seatLimit = Math.floor(seats);
    }

    const updated = updateOrganizationRecord(orgId, patch);
    res.json({ organization: updated });
  } catch (error) {
    console.error('Update organization failed:', error);
    res.status(500).json({ error: 'Unable to update organization.' });
  }
});

/**
 * GET /api/owner/organizations/:orgId/users
 * Lists all Organization Admins and Members for an organization (no password hashes).
 */
ownerRouter.get('/organizations/:orgId/users', (req, res) => {
  try {
    const orgId = sanitizeText(req.params.orgId, 80);
    const org = findOrganizationById(orgId);
    if (!org) {
      res.status(404).json({ error: 'Organization not found.' });
      return;
    }

    const users = listUsersByOrganization(orgId);
    res.json({
      organization: org,
      activeSeatsUsed: countActiveOrgSeats(orgId),
      users,
    });
  } catch (error) {
    console.error('List org users failed:', error);
    res.status(500).json({ error: 'Unable to load organization members.' });
  }
});

/**
 * POST /api/owner/organizations/:orgId/users
 * Provisions one or more Org Admin / Member seats atomically inside SQLite,
 * enforcing the organization's paid seat limit and returning a one-time Credential Sheet.
 */
ownerRouter.post('/organizations/:orgId/users', (req, res) => {
  try {
    const orgId = sanitizeText(req.params.orgId, 80);
    const org = findOrganizationById(orgId);
    if (!org) {
      res.status(404).json({ error: 'Organization not found.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const rawList = Array.isArray(body?.users) ? body.users : [body];

    if (rawList.length === 0 || rawList.length > 100) {
      res.status(400).json({ error: 'Provide between 1 and 100 users per provisioning batch.' });
      return;
    }

    interface PreparedMember {
      email: string;
      name: string;
      role: 'org_admin' | 'member';
      groupName: string;
      plainPassword: string;
      passwordHash: string;
    }

    const prepared: PreparedMember[] = [];
    const seenEmails = new Set<string>();

    for (let i = 0; i < rawList.length; i++) {
      const entry = rawList[i] as Record<string, unknown>;
      const email = normalizeEmail(sanitizeText(entry?.email, 160));
      const name = sanitizeText(entry?.name, 100) || email.split('@')[0] || 'Member';
      const role = entry?.role === 'org_admin' ? 'org_admin' : 'member';
      const groupName = sanitizeText(entry?.groupName, 80);
      const customPassword = typeof entry?.password === 'string' ? entry.password.trim() : '';

      if (!EMAIL_PATTERN.test(email)) {
        res.status(400).json({ error: `Row ${i + 1}: "${email || '(empty)'}" is not a valid email.` });
        return;
      }

      if (seenEmails.has(email)) {
        res.status(400).json({ error: `Duplicate email in batch: ${email}.` });
        return;
      }
      seenEmails.add(email);

      if (customPassword.length > 0 && (customPassword.length < 8 || customPassword.length > 128)) {
        res.status(400).json({
          error: `Password for ${email} must be between 8 and 128 characters.`,
        });
        return;
      }

      const plainPassword = customPassword || generateReadablePassword();
      prepared.push({
        email,
        name,
        role,
        groupName,
        plainPassword,
        passwordHash: hashPassword(plainPassword),
      });
    }

    const db = getDb();
    db.exec('BEGIN IMMEDIATE');
    try {
      const freshOrg = findOrganizationById(orgId);
      if (!freshOrg) {
        db.exec('ROLLBACK');
        res.status(404).json({ error: 'Organization not found.' });
        return;
      }

      const activeSeats = countActiveOrgSeats(orgId);
      if (activeSeats + prepared.length > freshOrg.seatLimit) {
        db.exec('ROLLBACK');
        const remaining = Math.max(0, freshOrg.seatLimit - activeSeats);
        res.status(409).json({
          error: `Seat limit exceeded for ${freshOrg.name}. Remaining seats: ${remaining} (limit ${freshOrg.seatLimit}).`,
        });
        return;
      }

      for (const item of prepared) {
        if (findUserByEmail(item.email)) {
          db.exec('ROLLBACK');
          res.status(409).json({ error: `An account already exists for ${item.email}.` });
          return;
        }
      }

      const credentials: Array<{
        id: string;
        name: string;
        email: string;
        role: 'org_admin' | 'member';
        orgName: string;
        groupName: string;
        password: string;
      }> = [];

      for (const item of prepared) {
        const created = createUser({
          email: item.email,
          name: item.name,
          passwordHash: item.passwordHash,
          role: item.role,
          orgId: freshOrg.id,
          groupName: item.groupName,
          expiresAt: null,
        });
        credentials.push({
          id: created.id,
          name: created.name,
          email: created.email,
          role: item.role,
          orgName: freshOrg.name,
          groupName: created.groupName,
          password: item.plainPassword,
        });
      }

      db.exec('COMMIT');
      res.status(201).json({ credentials });
    } catch (txErr) {
      db.exec('ROLLBACK');
      throw txErr;
    }
  } catch (error) {
    console.error('Provision org users failed:', error);
    res.status(500).json({ error: 'Unable to provision seats right now.' });
  }
});

/**
 * POST /api/owner/users/:userId/reset-password
 * Generates a fresh readable password (or applies a validated custom password) and
 * immediately revokes all existing sessions for that user.
 */
ownerRouter.post('/users/:userId/reset-password', (req, res) => {
  try {
    const userId = sanitizeText(req.params.userId, 80);
    const user = findUserById(userId);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (user.role === 'owner') {
      res.status(403).json({ error: 'Owner password cannot be reset through this endpoint.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const customPassword = typeof body?.password === 'string' ? body.password.trim() : '';
    if (customPassword.length > 0 && (customPassword.length < 8 || customPassword.length > 128)) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
      return;
    }

    const nextPlain = customPassword || generateReadablePassword();
    updateUserPasswordHash(user.id, hashPassword(nextPlain));

    const org = user.orgId ? findOrganizationById(user.orgId) : null;
    res.json({
      credential: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        orgName: org?.name ?? null,
        groupName: user.groupName,
        password: nextPlain,
        expiresAt: user.expiresAt,
      },
    });
  } catch (error) {
    console.error('Owner reset password failed:', error);
    res.status(500).json({ error: 'Unable to reset user password.' });
  }
});

/**
 * PATCH /api/owner/users/:userId
 * Activates/deactivates a user seat, updates cohort group, or extends demo expiration.
 */
ownerRouter.patch('/users/:userId', (req, res) => {
  try {
    const userId = sanitizeText(req.params.userId, 80);
    const user = findUserById(userId);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (user.role === 'owner') {
      res.status(403).json({ error: 'Owner account cannot be modified here.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const patch: { isActive?: boolean; groupName?: string; expiresAt?: string | null } = {};

    if (typeof body?.isActive === 'boolean') {
      // Enforce seat cap when reactivating an org user
      if (body.isActive && !user.isActive && user.orgId && (user.role === 'member' || user.role === 'org_admin')) {
        const org = findOrganizationById(user.orgId);
        if (org && countActiveOrgSeats(org.id) >= org.seatLimit) {
          res.status(409).json({
            error: `Cannot reactivate seat: ${org.name} is at its seat limit (${org.seatLimit}).`,
          });
          return;
        }
      }
      patch.isActive = body.isActive;
    }

    if (body?.groupName !== undefined) {
      patch.groupName = sanitizeText(body.groupName, 80);
    }

    if (body?.extendHours !== undefined && user.role === 'demo') {
      const hours = Number(body.extendHours);
      if (!ALLOWED_DEMO_HOURS.has(hours)) {
        res.status(400).json({ error: 'Demo duration must be 24, 48, 72, or 168 hours.' });
        return;
      }
      const nowMs = Date.now();
      const existingExpiryMs = user.expiresAt ? Date.parse(user.expiresAt) : NaN;
      const baseMs =
        Number.isFinite(existingExpiryMs) && existingExpiryMs > nowMs ? existingExpiryMs : nowMs;
      patch.expiresAt = new Date(baseMs + hours * 60 * 60 * 1000).toISOString();
      patch.isActive = true;
    }

    const updated = updateManagedUser(user.id, patch);
    res.json({
      ok: true,
      user: updated
        ? {
            id: updated.id,
            email: updated.email,
            name: updated.name,
            role: updated.role,
            groupName: updated.groupName,
            isActive: updated.isActive,
            expiresAt: updated.expiresAt,
          }
        : null,
    });
  } catch (error) {
    console.error('Update managed user failed:', error);
    res.status(500).json({ error: 'Unable to update user.' });
  }
});

/**
 * GET /api/owner/inquiries
 */
ownerRouter.get('/inquiries', (_req, res) => {
  try {
    res.json({ inquiries: listDemoInquiries() });
  } catch (error) {
    console.error('List inquiries failed:', error);
    res.status(500).json({ error: 'Unable to load direct inquiries.' });
  }
});

/**
 * PATCH /api/owner/inquiries/:inquiryId
 * Updates inquiry triage status (`new`, `demo_issued`, `archived`).
 */
ownerRouter.patch('/inquiries/:inquiryId', (req, res) => {
  try {
    const inquiryId = sanitizeText(req.params.inquiryId, 80);
    const body = req.body as Record<string, unknown>;
    const status = body?.status as InquiryStatus;

    if (status !== 'new' && status !== 'demo_issued' && status !== 'archived') {
      res.status(400).json({ error: 'Invalid inquiry status.' });
      return;
    }

    const updated = updateDemoInquiry(inquiryId, { status });
    if (!updated) {
      res.status(404).json({ error: 'Inquiry not found.' });
      return;
    }

    res.json({ inquiry: updated });
  } catch (error) {
    console.error('Update inquiry failed:', error);
    res.status(500).json({ error: 'Unable to update inquiry status.' });
  }
});

/**
 * GET /api/owner/demos
 */
ownerRouter.get('/demos', (_req, res) => {
  try {
    res.json({ demos: listDemoUsers() });
  } catch (error) {
    console.error('List demos failed:', error);
    res.status(500).json({ error: 'Unable to load demo accounts.' });
  }
});

/**
 * POST /api/owner/demos
 * Issues a temporary expiring demo account (standalone or linked to a Direct Inquiry).
 * Returns the one-time generated credential so the Owner can copy or email it to the prospect.
 */
ownerRouter.post('/demos', (req, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    const email = normalizeEmail(sanitizeText(body?.email, 160));
    const name = sanitizeText(body?.name, 100) || 'Demo Visitor';
    const durationHours = Number(body?.durationHours ?? 48);
    const inquiryId = sanitizeText(body?.inquiryId, 80);
    const customPassword = typeof body?.password === 'string' ? body.password.trim() : '';

    if (!EMAIL_PATTERN.test(email)) {
      res.status(400).json({ error: 'Enter a valid email address for the demo account.' });
      return;
    }

    if (!ALLOWED_DEMO_HOURS.has(durationHours)) {
      res.status(400).json({ error: 'Duration must be 24, 48, 72, or 168 hours.' });
      return;
    }

    if (customPassword.length > 0 && (customPassword.length < 8 || customPassword.length > 128)) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
      return;
    }

    const plainPassword = customPassword || generateReadablePassword();
    const passwordHash = hashPassword(plainPassword);
    const expiresAt = new Date(Date.now() + durationHours * 60 * 60 * 1000).toISOString();

    const existing = findUserByEmail(email);
    let demoUserId: string;
    let demoUserName: string;

    if (existing) {
      if (existing.role !== 'demo') {
        res.status(409).json({
          error: `${email} already belongs to a ${existing.role.replace('_', ' ')} account.`,
        });
        return;
      }
      updateUserPasswordHash(existing.id, passwordHash);
      const refreshed = updateManagedUser(existing.id, {
        name,
        isActive: true,
        expiresAt,
      })!;
      demoUserId = refreshed.id;
      demoUserName = refreshed.name;
    } else {
      const created = createUser({
        email,
        name,
        passwordHash,
        role: 'demo',
        orgId: null,
        groupName: 'Demo Trial',
        expiresAt,
      });
      demoUserId = created.id;
      demoUserName = created.name;
    }

    if (inquiryId && findDemoInquiryById(inquiryId)) {
      updateDemoInquiry(inquiryId, { status: 'demo_issued', issuedUserId: demoUserId });
    }

    res.status(201).json({
      credential: {
        id: demoUserId,
        name: demoUserName,
        email,
        role: 'demo' as const,
        orgName: null,
        groupName: 'Demo Trial',
        password: plainPassword,
        expiresAt,
      },
    });
  } catch (error) {
    console.error('Issue demo failed:', error);
    res.status(500).json({ error: 'Unable to issue temporary demo credentials.' });
  }
});
