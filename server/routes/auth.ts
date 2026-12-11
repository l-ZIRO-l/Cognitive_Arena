import { Router } from 'express';
import {
  constantTimeStringEqual,
  generateSessionToken,
  hashPassword,
  normalizeEmail,
  verifyPassword,
} from '../crypto.ts';
import {
  createSession,
  createUser,
  deleteSessionByRawToken,
  findOrganizationById,
  findUserByEmail,
  getDb,
  pruneExpiredSessions,
} from '../db.ts';
import {
  getOwnerEmailConfig,
  getOwnerEnvPassword,
  isOwnerBootstrapRequired,
  requireAuth,
  type AuthRequest,
} from '../middleware/auth.ts';
import type { AuthenticatedUser } from '../types.ts';

export const authRouter = Router();

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function toAuthenticatedUser(
  user: ReturnType<typeof findUserByEmail> & object
): AuthenticatedUser {
  const org = user.orgId ? findOrganizationById(user.orgId) : null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    orgId: user.orgId,
    orgName: org ? org.name : null,
    groupName: user.groupName,
    expiresAt: user.expiresAt,
  };
}

/**
 * GET /api/auth/status
 * Reports whether first-run Owner password setup is required.
 */
authRouter.get('/status', (_req, res) => {
  try {
    const ownerBootstrapRequired = isOwnerBootstrapRequired();
    res.json({
      ownerBootstrapRequired,
      ownerEmail: ownerBootstrapRequired ? getOwnerEmailConfig() : undefined,
    });
  } catch (error) {
    console.error('Auth status check failed:', error);
    res.status(500).json({ error: 'Unable to check authentication status.' });
  }
});

/**
 * POST /api/auth/bootstrap-owner
 * One-time atomic first-run setup for the Owner account when OWNER_INITIAL_PASSWORD
 * is not configured in environment variables. Locks permanently once claimed.
 */
authRouter.post('/bootstrap-owner', (req, res) => {
  try {
    if (!isOwnerBootstrapRequired()) {
      res.status(409).json({ error: 'Owner account is already configured.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const rawEmail = typeof body?.email === 'string' ? body.email : '';
    const rawName = typeof body?.name === 'string' ? body.name.trim() : 'Platform Owner';
    const rawPassword = typeof body?.password === 'string' ? body.password : '';

    const expectedOwnerEmail = getOwnerEmailConfig();
    const submittedEmail = normalizeEmail(rawEmail);

    if (!EMAIL_PATTERN.test(submittedEmail) || submittedEmail !== expectedOwnerEmail) {
      res.status(400).json({ error: `Owner email must match ${expectedOwnerEmail}.` });
      return;
    }

    if (rawPassword.length < 8 || rawPassword.length > 128) {
      res.status(400).json({ error: 'Owner password must be between 8 and 128 characters.' });
      return;
    }

    const passwordHash = hashPassword(rawPassword);
    const db = getDb();

    // Atomic check-and-insert to eliminate concurrent bootstrap races
    db.exec('BEGIN IMMEDIATE');
    try {
      if (!isOwnerBootstrapRequired()) {
        db.exec('ROLLBACK');
        res.status(409).json({ error: 'Owner account is already configured.' });
        return;
      }

      const ownerUser = createUser({
        email: expectedOwnerEmail,
        name: rawName || 'Platform Owner',
        passwordHash,
        role: 'owner',
        orgId: null,
        groupName: '',
        expiresAt: null,
      });

      const { rawToken, tokenHash } = generateSessionToken();
      const expiresAt = createSession(ownerUser.id, tokenHash, 24);
      db.exec('COMMIT');

      res.status(201).json({
        token: rawToken,
        sessionExpiresAt: expiresAt,
        user: toAuthenticatedUser(ownerUser),
      });
    } catch (txError) {
      db.exec('ROLLBACK');
      throw txError;
    }
  } catch (error) {
    console.error('Owner bootstrap failed:', error);
    res.status(500).json({ error: 'Failed to initialize owner account.' });
  }
});

/**
 * POST /api/auth/login
 * Credential-only Email + Password authentication for Owner, Org Admins, Members, and Temp Demos.
 */
authRouter.post('/login', (req, res) => {
  try {
    pruneExpiredSessions();

    const body = req.body as Record<string, unknown>;
    const rawEmail = typeof body?.email === 'string' ? body.email : '';
    const rawPassword = typeof body?.password === 'string' ? body.password : '';

    const email = normalizeEmail(rawEmail);
    if (!EMAIL_PATTERN.test(email) || rawPassword.length === 0 || rawPassword.length > 128) {
      res.status(400).json({ error: 'Please enter a valid email address and password.' });
      return;
    }

    const ownerEmail = getOwnerEmailConfig();
    const envOwnerPassword = getOwnerEnvPassword();
    let user = findUserByEmail(email);

    // Configured OWNER_INITIAL_PASSWORD always takes precedence for the owner account
    if (email === ownerEmail && envOwnerPassword !== null) {
      if (!constantTimeStringEqual(rawPassword, envOwnerPassword)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      if (!user) {
        user = createUser({
          email: ownerEmail,
          name: 'Platform Owner',
          passwordHash: hashPassword(envOwnerPassword),
          role: 'owner',
          orgId: null,
        });
      }
    } else {
      if (!user || !verifyPassword(rawPassword, user.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
    }

    if (!user.isActive) {
      res.status(403).json({ error: 'This account has been deactivated. Contact your administrator.' });
      return;
    }

    if (user.expiresAt && user.expiresAt <= new Date().toISOString()) {
      res.status(403).json({
        error: 'This temporary demo account has expired. Request a new demo from the contact form.',
      });
      return;
    }

    if ((user.role === 'org_admin' || user.role === 'member') && user.orgId) {
      const org = findOrganizationById(user.orgId);
      if (org && org.status === 'paused') {
        res.status(403).json({
          error: 'Your organization access is currently paused. Contact the platform owner.',
        });
        return;
      }
    }

    const { rawToken, tokenHash } = generateSessionToken();
    const sessionExpiresAt = createSession(user.id, tokenHash, user.role === 'demo' ? 6 : 24);

    res.json({
      token: rawToken,
      sessionExpiresAt,
      user: toAuthenticatedUser(user),
    });
  } catch (error) {
    console.error('Login failed:', error);
    res.status(500).json({ error: 'Unable to sign in right now. Please try again.' });
  }
});

/**
 * GET /api/auth/me
 * Returns the currently authenticated user profile for the active Bearer session.
 */
authRouter.get('/me', requireAuth, (req: AuthRequest, res) => {
  res.json({ user: req.authUser });
});

/**
 * POST /api/auth/logout
 * Revokes the current session token immediately in SQLite.
 */
authRouter.post('/logout', requireAuth, (req: AuthRequest, res) => {
  try {
    if (req.rawToken) {
      deleteSessionByRawToken(req.rawToken);
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('Logout failed:', error);
    res.status(500).json({ error: 'Unable to sign out.' });
  }
});
