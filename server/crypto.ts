import crypto from 'node:crypto';

const SCRYPT_KEYLEN = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 } as const;

/**
 * Hashes a plaintext password using scrypt with a fresh 16-byte random salt.
 * Format: `scrypt:<saltHex>:<keyHex>`
 */
export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

/**
 * Verifies a plaintext password against a stored scrypt hash using constant-time comparison.
 */
export function verifyPassword(plain: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, keyHex] = parts;
  if (!salt || !keyHex) return false;

  const expectedBuf = Buffer.from(keyHex, 'hex');
  const actualBuf = crypto.scryptSync(plain, salt, expectedBuf.length, SCRYPT_PARAMS);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

/**
 * Constant-time string comparison for server-side environment passcodes.
 */
export function constantTimeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Generates a cryptographically strong opaque session token (returned to client once)
 * and its SHA-256 digest (stored in SQLite so raw tokens are never persisted).
 */
export function generateSessionToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  return { rawToken, tokenHash: hashSessionToken(rawToken) };
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

/**
 * Generates a readable, high-entropy credential password for Owner/Org Admin credential sheets.
 * Example: `CA-7K4M-9P2X` (~41 bits of unambiguous alphanumeric entropy).
 */
export function generateReadablePassword(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pick = (count: number) => {
    const bytes = crypto.randomBytes(count);
    let out = '';
    for (let i = 0; i < count; i++) {
      out += alphabet[bytes[i] % alphabet.length];
    }
    return out;
  };
  return `CA-${pick(4)}-${pick(4)}`;
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}
