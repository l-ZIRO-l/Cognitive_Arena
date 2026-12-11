import type { NextFunction, Request, Response } from 'express';
import { normalizeEmail } from '../crypto.ts';
import { hasOwnerAccount, resolveAuthenticatedUser } from '../db.ts';
import type { AuthenticatedUser, UserRole } from '../types.ts';

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
  rawToken?: string;
}

export function getOwnerEmailConfig(): string {
  const configured = process.env.OWNER_EMAIL?.trim();
  return normalizeEmail(configured && configured.length > 0 ? configured : 'sriram.thedev@gmail.com');
}

export function getOwnerEnvPassword(): string | null {
  const val = process.env.OWNER_INITIAL_PASSWORD?.trim();
  return val && val.length > 0 ? val : null;
}

/**
 * True only when no server-side OWNER_INITIAL_PASSWORD is set AND no owner account
 * has been claimed in the database yet.
 */
export function isOwnerBootstrapRequired(): boolean {
  if (getOwnerEnvPassword() !== null) return false;
  return !hasOwnerAccount();
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

/**
 * Verifies the Bearer session token against SQLite and attaches `req.authUser`.
 */
export function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const rawToken = extractBearerToken(req);
  if (!rawToken) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  try {
    const user = resolveAuthenticatedUser(rawToken);
    if (!user) {
      res.status(401).json({ error: 'Session is invalid or expired. Please sign in again.' });
      return;
    }
    req.authUser = user;
    req.rawToken = rawToken;
    next();
  } catch (error) {
    console.error('Authentication check failed:', error);
    res.status(500).json({ error: 'Authentication service unavailable.' });
  }
}

/**
 * Restricts a route strictly to the allowed roles (server-side RBAC).
 */
export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({ error: 'You do not have permission to access this resource.' });
      return;
    }
    next();
  };
}

/**
 * Ensures an Organization Admin caller has a valid bound organization ID.
 */
export function requireOrgScope(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.authUser.role !== 'org_admin' || !req.authUser.orgId) {
    res.status(403).json({ error: 'Organization administrator access required.' });
    return;
  }
  next();
}
