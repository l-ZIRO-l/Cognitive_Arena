import { Router } from 'express';
import { generateReadablePassword, hashPassword } from '../crypto.ts';
import {
  findUserById,
  getOrganizationAdminOverview,
  listOrgExportRuns,
  listOrgMemberRuns,
  updateManagedUser,
  updateUserPasswordHash,
} from '../db.ts';
import { requireAuth, requireOrgScope, type AuthRequest } from '../middleware/auth.ts';

export const orgRouter = Router();

// Strictly enforce Organization Admin authentication + bound organization ID on every route
orgRouter.use(requireAuth, requireOrgScope);

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

/**
 * Neutralizes spreadsheet formula injection (CSV/Excel cells starting with =, +, -, @, tab, CR).
 */
function safeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '').replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function safeFilenameSlug(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'organization';
}

/**
 * GET /api/org/overview?range=7d|30d|90d|all
 * Returns tenant-scoped organization metrics, daily activity series, 5-game breakdown,
 * cohort group analytics, and member roster.
 */
orgRouter.get('/overview', (req: AuthRequest, res) => {
  try {
    const orgId = req.authUser!.orgId!;
    const rawRange = typeof req.query.range === 'string' ? req.query.range : '30d';
    const range: '7d' | '30d' | '90d' | 'all' =
      rawRange === '7d' || rawRange === '30d' || rawRange === '90d' || rawRange === 'all'
        ? rawRange
        : '30d';

    const overview = getOrganizationAdminOverview(orgId, range);
    if (!overview) {
      res.status(404).json({ error: 'Organization record not found.' });
      return;
    }

    res.json({ range, ...overview });
  } catch (error) {
    console.error('Org Admin overview failed:', error);
    res.status(500).json({ error: 'Unable to load organization dashboard.' });
  }
});

/**
 * GET /api/org/members/:memberId/runs
 * Returns an individual member's full run history, strictly verified inside the caller's org.
 */
orgRouter.get('/members/:memberId/runs', (req: AuthRequest, res) => {
  try {
    const orgId = req.authUser!.orgId!;
    const memberId = sanitizeText(req.params.memberId, 80);
    if (!memberId) {
      res.status(400).json({ error: 'Member ID is required.' });
      return;
    }

    const detail = listOrgMemberRuns(orgId, memberId);
    if (!detail) {
      res.status(404).json({ error: 'Member not found in your organization.' });
      return;
    }

    res.json(detail);
  } catch (error) {
    console.error('Org member runs lookup failed:', error);
    res.status(500).json({ error: 'Unable to load member assessment history.' });
  }
});

/**
 * PATCH /api/org/members/:memberId/group
 * Updates the cohort/group label for a member belonging strictly to the caller's organization.
 */
orgRouter.patch('/members/:memberId/group', (req: AuthRequest, res) => {
  try {
    const orgId = req.authUser!.orgId!;
    const memberId = sanitizeText(req.params.memberId, 80);
    const target = findUserById(memberId);

    // Prevent cross-tenant IDOR: treat users from other orgs as 404
    if (!target || target.orgId !== orgId) {
      res.status(404).json({ error: 'Member not found in your organization.' });
      return;
    }

    if (target.role !== 'member') {
      res.status(403).json({
        error: 'Cohort group assignment can only be modified for organization members.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const groupName = sanitizeText(body?.groupName, 60);
    const updated = updateManagedUser(target.id, { groupName });

    res.json({
      member: {
        id: updated!.id,
        name: updated!.name,
        email: updated!.email,
        groupName: updated!.groupName,
      },
    });
  } catch (error) {
    console.error('Org member group update failed:', error);
    res.status(500).json({ error: 'Unable to update member group.' });
  }
});

/**
 * POST /api/org/members/:memberId/reset-password
 * Resets password strictly for a `member` belonging to the caller's organization.
 * Immediately revokes all active sessions for that member and returns a one-time readable password.
 */
orgRouter.post('/members/:memberId/reset-password', (req: AuthRequest, res) => {
  try {
    const orgId = req.authUser!.orgId!;
    const memberId = sanitizeText(req.params.memberId, 80);
    const target = findUserById(memberId);

    // Strict cross-tenant check: never reveal existence across organizations
    if (!target || target.orgId !== orgId) {
      res.status(404).json({ error: 'Member not found in your organization.' });
      return;
    }

    // Strict hierarchy boundary: Org Admins can only reset org members, never peer admins or owner
    if (target.role !== 'member') {
      res.status(403).json({
        error: 'Organization administrators can only reset passwords for organization members.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const customPassword = typeof body?.password === 'string' ? body.password.trim() : '';
    if (customPassword && (customPassword.length < 8 || customPassword.length > 128)) {
      res.status(400).json({ error: 'Custom password must be between 8 and 128 characters.' });
      return;
    }

    const nextPassword = customPassword || generateReadablePassword();
    const passwordHash = hashPassword(nextPassword);
    updateUserPasswordHash(target.id, passwordHash);

    res.json({
      credential: {
        id: target.id,
        name: target.name,
        email: target.email,
        role: target.role,
        orgName: req.authUser!.orgName ?? null,
        groupName: target.groupName,
        password: nextPassword,
      },
    });
  } catch (error) {
    console.error('Org member password reset failed:', error);
    res.status(500).json({ error: 'Unable to reset member password.' });
  }
});

/**
 * GET /api/org/export?format=csv|json&scope=summary|runs&group=<optional>&memberId=<optional>
 * Streams a strictly tenant-scoped CSV (with formula neutralization) or JSON report.
 */
orgRouter.get('/export', (req: AuthRequest, res) => {
  try {
    const orgId = req.authUser!.orgId!;
    const format = req.query.format === 'json' ? 'json' : 'csv';
    const scope = req.query.scope === 'runs' ? 'runs' : 'summary';
    const groupFilter = sanitizeText(req.query.group, 60);
    const memberIdFilter = sanitizeText(req.query.memberId, 80);

    const overview = getOrganizationAdminOverview(orgId, 'all');
    if (!overview) {
      res.status(404).json({ error: 'Organization record not found.' });
      return;
    }

    // Verify memberId belongs strictly to this org if specified
    if (memberIdFilter) {
      const targetExists = overview.members.some((m) => m.id === memberIdFilter);
      if (!targetExists) {
        res.status(404).json({ error: 'Member not found in your organization.' });
        return;
      }
    }

    const filteredMembers = overview.members.filter((m) => {
      if (memberIdFilter && m.id !== memberIdFilter) return false;
      if (groupFilter) {
        const label = m.groupName || 'Unassigned';
        if (label !== groupFilter) return false;
      }
      return true;
    });

    const slug = safeFilenameSlug(overview.organization.name);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const scopeSuffix = memberIdFilter
      ? 'member'
      : groupFilter
      ? safeFilenameSlug(groupFilter)
      : 'all';

    if (scope === 'runs') {
      const runs = listOrgExportRuns(orgId, {
        groupName: groupFilter || undefined,
        memberId: memberIdFilter || undefined,
      });

      if (format === 'json') {
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${slug}-runs-${scopeSuffix}-${dateStamp}.json"`
        );
        res.json({
          exportedAt: new Date().toISOString(),
          organization: overview.organization,
          scope: 'runs',
          filters: {
            group: groupFilter || null,
            memberId: memberIdFilter || null,
          },
          totalRuns: runs.length,
          runs,
        });
        return;
      }

      const headers = [
        'Member Name',
        'Email',
        'Cohort Group',
        'Game',
        'Score (0-100)',
        'Milestone',
        'Primary Metric',
        'Secondary Metric',
        'Completed At',
      ];
      const csvRows = runs.map((r) => [
        safeCsvCell(r.memberName),
        safeCsvCell(r.memberEmail),
        safeCsvCell(r.groupName),
        safeCsvCell(r.gameId),
        safeCsvCell(r.score),
        safeCsvCell(r.milestone),
        safeCsvCell(`${r.primaryMetricLabel}: ${r.primaryMetricValue}`),
        safeCsvCell(`${r.secondaryMetricLabel}: ${r.secondaryMetricValue}`),
        safeCsvCell(r.completedAt),
      ]);

      const csvBody = [headers.join(','), ...csvRows.map((row) => row.join(','))].join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${slug}-runs-${scopeSuffix}-${dateStamp}.csv"`
      );
      res.send(csvBody);
      return;
    }

    // Default: Member Summary Export
    if (format === 'json') {
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${slug}-summary-${scopeSuffix}-${dateStamp}.json"`
      );
      res.json({
        exportedAt: new Date().toISOString(),
        organization: overview.organization,
        scope: 'summary',
        filters: {
          group: groupFilter || null,
          memberId: memberIdFilter || null,
        },
        memberCount: filteredMembers.length,
        members: filteredMembers,
      });
      return;
    }

    const headers = [
      'Name',
      'Email',
      'Role',
      'Cohort Group',
      'Status',
      'Total Runs',
      'Games Completed (/5)',
      'Overall Avg Score',
      'Overall Best Score',
      'Motion Best',
      'Deductive Best',
      'Inductive Best',
      'Switch Best',
      'Grid Best',
      'Last Activity',
    ];

    const csvRows = filteredMembers.map((m) => [
      safeCsvCell(m.name),
      safeCsvCell(m.email),
      safeCsvCell(m.role),
      safeCsvCell(m.groupName || 'Unassigned'),
      safeCsvCell(m.isActive ? 'Active' : 'Disabled'),
      safeCsvCell(m.runsPlayed),
      safeCsvCell(m.gamesCompleted),
      safeCsvCell(m.avgScore),
      safeCsvCell(m.bestScore),
      safeCsvCell(m.gameStats.motion.runsPlayed > 0 ? m.gameStats.motion.bestScore : ''),
      safeCsvCell(m.gameStats.deductive.runsPlayed > 0 ? m.gameStats.deductive.bestScore : ''),
      safeCsvCell(m.gameStats.inductive.runsPlayed > 0 ? m.gameStats.inductive.bestScore : ''),
      safeCsvCell(m.gameStats.switch.runsPlayed > 0 ? m.gameStats.switch.bestScore : ''),
      safeCsvCell(m.gameStats.grid.runsPlayed > 0 ? m.gameStats.grid.bestScore : ''),
      safeCsvCell(m.lastRunAt ?? ''),
    ]);

    const csvBody = [headers.join(','), ...csvRows.map((row) => row.join(','))].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${slug}-summary-${scopeSuffix}-${dateStamp}.csv"`
    );
    res.send(csvBody);
  } catch (error) {
    console.error('Org export failed:', error);
    res.status(500).json({ error: 'Unable to generate organization export.' });
  }
});
