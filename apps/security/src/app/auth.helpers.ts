import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'crypto';

export const SESSION_SECONDS = 60 * 60 * 24 * 14;
/** Advisory xact lock shared by every auth writer and the cutover scripts (same id as the app server uses on its own DB). */
export const AUTH_WRITE_LOCK_ID = 872345901;
/** Anything longer is rejected before hashing or lookup. */
export const MAX_TOKEN_LENGTH = 512;
export const MAX_FAILED_ATTEMPTS = 8;
export const LOCK_MINUTES = 15;

/** Same scrypt format as the app's Auth.helpers (`saltHex:hashHex`) so migrated hashes keep verifying. */
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${scryptSync(password, salt, 64).toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = scryptSync(password, Buffer.from(salt, 'hex'), expected.length);
  return timingSafeEqual(actual, expected);
}

export const newSessionToken = (): string => randomBytes(32).toString('base64url');

/** 256-bit recovery token for the emailed reset link; only its sha256 is stored. */
export const newResetToken = (): string => randomBytes(32).toString('base64url');

/** Only this digest is stored; the raw token never touches the DB or logs. */
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

export function safeEqual(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export function createIpLimiter(limit: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (key: string, now = Date.now()): boolean => {
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 5000) hits.clear();
    return recent.length <= limit;
  };
}
