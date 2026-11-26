import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'crypto';
import type { Request } from 'express';
import type { DataSource } from 'typeorm';
import { UserRole } from '@seasonal-manager/shared-types';

const SESSION_SECONDS = 60 * 60 * 24 * 14;
export const MAX_FAILED_ATTEMPTS = 8;
export const LOCK_MINUTES = 15;

export const SESSION_COOKIE = 'sid';
export const PUBLIC_AUTH_PATHS = ['/auth/login', '/auth/logout', '/auth/forgot-password', '/auth/reset-password'];
/** While mustChangePassword is set, only these paths are reachable; everything else answers 403. */
export const PASSWORD_CHANGE_PATHS = ['/auth/change-password', '/auth/logout', '/auth/me', '/auth/forgot-password', '/auth/reset-password'];

export const authSecret = (): string => {
  const secret = process.env['AUTH_SECRET'];
  if (!secret || secret.length < 32) throw new Error('חסר AUTH_SECRET באורך 32 תווים לפחות');
  return secret;
};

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

const sign = (payload: string) => createHmac('sha256', authSecret()).update(payload).digest('base64url');

export function signSession(userId: number, now = Date.now()): string {
  // iat lets the security service fence tokens minted before the user's last password change.
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp: Math.floor(now / 1000) + SESSION_SECONDS, iat: now })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function readSession(token: string | undefined, now = Date.now()): { userId: number; iat: number | null } | null {
  if (!token) return null;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const { uid, exp, iat } = JSON.parse(Buffer.from(payload, 'base64url').toString());
    // Strict expiry: a signed payload with a missing or non-finite exp is rejected outright.
    if (!Number.isInteger(uid) || !Number.isFinite(exp) || exp <= now / 1000) return null;
    return { userId: uid, iat: Number.isInteger(iat) ? iat : null };
  } catch {
    return null;
  }
}

/**
 * Client IP for rate limiting. A client-sent header is trusted ONLY when the operator names it in
 * TRUSTED_CLIENT_IP_HEADER, which asserts the hosting edge in front of this app both sets that
 * header itself and strips any client-sent copy (on Netlify: x-nf-client-connection-ip, set by
 * their edge and documented under their request headers; on Vercel: x-real-ip). With no
 * configured trusted ingress - including local development and any unverified host - the socket
 * address is used and every client-sent header is ignored. A raw x-forwarded-for is never trusted.
 */
export const trustedClientIp = (req: Request): string => {
  const header = process.env['TRUSTED_CLIENT_IP_HEADER']?.trim().toLowerCase();
  const fromEdge = header ? req.headers[header] : undefined;
  const value = Array.isArray(fromEdge) ? fromEdge[0] : fromEdge;
  return String(value ?? req.socket?.remoteAddress ?? req.ip ?? 'unknown').split(',')[0].trim();
};

export function readCookie(header: string | undefined, name: string): string | undefined {
  return header?.split(';').map((c) => c.trim().split('=')).find(([k]) => k === name)?.[1];
}

export const sessionCookie = (token: string, secure: boolean) =>
  `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_SECONDS}${secure ? '; Secure' : ''}`;

export const clearedCookie = (secure: boolean) => `sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure ? '; Secure' : ''}`;

export const isSecure = (req: Request) => req.secure || req.headers['x-forwarded-proto'] === 'https';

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

/* ---- Remote security service (active when auth_control.mode = remote) ----
   The dedicated security service owns users, passwords and sessions. Every app request validates
   its token server-to-server (introspect); legacy HMAC sessions are exchanged once, transparently. */

export class SecurityUnavailableError extends Error {}

/** Advisory xact lock shared by every auth writer (signup/login) and the cutover scripts, per database. */
export const AUTH_WRITE_LOCK_ID = 872345901;

/* Mode is a DB flag (auth_control.mode), not env: every instance converges within MODE_TTL_MS,
   regardless of env propagation to warm serverless instances. */
const MODE_TTL_MS = 30_000;
let modeCache: { remote: boolean; until: number } | undefined;

export async function remoteAuthMode(dataSource?: DataSource): Promise<boolean> {
  if (!dataSource) return false; // unit tests without a database run local mode
  const now = Date.now();
  if (modeCache && modeCache.until > now) return modeCache.remote;
  let rows: { value: string }[];
  try {
    rows = await dataSource.query(`SELECT "value" FROM "auth_control" WHERE "key" = 'mode'`);
  } catch {
    throw new SecurityUnavailableError('auth mode unreadable');
  }
  const remote = rows[0]?.value === 'remote';
  modeCache = { remote, until: now + MODE_TTL_MS };
  return remote;
}

/** Test/ops hook: drop the cached mode (cutover scripts change it out-of-band). */
export const resetAuthModeCache = (): void => { modeCache = undefined; };

/** Reads the DB control rows directly (no TTL cache): safe to consult on the local-mode gate. */
export async function localAcceptanceAllowed(dataSource: DataSource): Promise<boolean> {
  try {
    const rows = (await dataSource.query(`SELECT "key", "value" FROM "auth_control" WHERE "key" IN ('freeze', 'mode')`)) as { key: string; value: string }[];
    const flags = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    return flags['freeze'] !== 'true' && flags['mode'] !== 'remote';
  } catch {
    return true; // pre-cutover DB without the control table: today's behavior
  }
}

const securityEnv = (): { url: string; key: string } => {
  const url = process.env['SECURITY_API_URL']?.replace(/\/+$/, '');
  const key = process.env['SECURITY_INTERNAL_KEY'] ?? '';
  if (!url || !key) throw new SecurityUnavailableError('security service is not configured');
  return { url, key };
};

/* Cold-start recovery: the security function can take several seconds to boot after idle
   (measured ~5s, ~10s worst observed) while the warm p99 is <1s. One bounded retry rides out
   a cold boot; the worst case stays ~17s, inside the platform's observed execution ceiling. */
const SECURITY_TIMEOUT_MS = 8000;
const SECURITY_RETRY_DELAY_MS = 1000;
export const FORGOT_PASSWORD_TIMEOUT_MS = 25_000;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** `retryOnTimeout` is allowed only where a repeated call after an unknown-outcome attempt is
    provably safe: introspect is a read, and exchange converges through the auth write lock +
    recorded legacy row (a completed-but-unseen first attempt replays as 'reused'). Browser
    passthrough calls (signup/login/logout) never retry server-side: a 503 there can follow a
    committed write, and the client surfaces the honest unavailable message instead. */
async function securityFetch(path: string, init: { method?: 'GET' | 'POST'; body?: unknown; token?: string; internal?: boolean; clientIp?: string; retryOnTimeout?: boolean; timeoutMs?: number }): Promise<Response> {
  const { url, key } = securityEnv();
  const attempts = init.retryOnTimeout ? 2 : 1;
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    if (i > 0) await sleep(SECURITY_RETRY_DELAY_MS);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), init.timeoutMs ?? SECURITY_TIMEOUT_MS);
    try {
      return await fetch(`${url}${path}`, {
        method: init.method ?? 'POST',
        headers: {
          'content-type': 'application/json',
          ...(init.internal ? { 'x-internal-key': key } : {}),
          ...(init.token ? { 'x-session-token': init.token } : {}),
          ...(init.clientIp ? { 'x-client-ip': init.clientIp } : {}),
        },
        ...((init.method ?? 'POST') === 'POST' ? { body: init.body === undefined ? '{}' : JSON.stringify(init.body) } : {}),
        signal: ctrl.signal,
      });
    } catch (e) {
      // fetch rejects only when no HTTP response arrived (abort/network): the only retryable case.
      lastError = e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new SecurityUnavailableError(lastError instanceof Error ? lastError.name : 'security request failed');
}

/** Returns the verified identity, or null when the token is unknown/revoked/expired. Throws SecurityUnavailableError when the answer is unknown. */
export const MAX_TOKEN_LENGTH = 512;

export async function introspectRemote(token: string): Promise<{ userId: number; email: string; role: UserRole; mustChangePassword: boolean } | null> {
  if (token.length > MAX_TOKEN_LENGTH) return null;
  const res = await securityFetch('/api/internal/introspect', { body: { token }, internal: true, retryOnTimeout: true });
  if (res.status === 401) return null;
  if (!res.ok) throw new SecurityUnavailableError(`introspect status ${res.status}`);
  const data = (await res.json()) as { userId?: number; email?: string; role?: UserRole; mustChangePassword?: boolean };
  return typeof data.userId === 'number' && typeof data.email === 'string'
    ? { userId: data.userId, email: data.email, role: data.role === 'admin' ? 'admin' : 'user', mustChangePassword: data.mustChangePassword === true }
    : null;
}

/** One-time transparent swap of a still-valid legacy HMAC session for a revocable opaque one.
    The security service records the legacy token's hash: each legacy session can be exchanged
    exactly once, so logging out cannot be bypassed by replaying the old token. */
export type ExchangeResult =
  | { kind: 'minted'; token: string; email: string; role: UserRole; mustChangePassword: boolean }
  | { kind: 'reused'; email: string; role: UserRole; mustChangePassword: boolean }
  | { kind: 'dead' };

export async function exchangeLegacySession(userId: number, legacyToken: string, legacyIat: number | null = null): Promise<ExchangeResult> {
  const legacyTokenHash = createHash('sha256').update(legacyToken).digest('hex');
  const res = await securityFetch('/api/internal/exchange', { body: { userId, legacyTokenHash, legacyIat }, internal: true, retryOnTimeout: true });
  if (res.status === 404 || res.status === 401) return { kind: 'dead' }; // unknown user / closed or replayed legacy token
  if (!res.ok) throw new SecurityUnavailableError(`exchange status ${res.status}`);
  const data = (await res.json()) as { token?: string; reused?: boolean; user?: { email?: string; role?: UserRole; mustChangePassword?: boolean } };
  const role: UserRole = data.user?.role === 'admin' ? 'admin' : 'user';
  const mustChangePassword = data.user?.mustChangePassword === true;
  if (data.reused === true && typeof data.user?.email === 'string') {
    // A racing request already exchanged this cookie: same identity, no new cookie to set.
    return { kind: 'reused', email: data.user.email, role, mustChangePassword };
  }
  return typeof data.token === 'string' && typeof data.user?.email === 'string'
    ? { kind: 'minted', token: data.token, email: data.user.email, role, mustChangePassword }
    : { kind: 'dead' };
}

/** Proxy for browser-facing auth calls to the security service. Every call carries the internal
    key (the security site rejects anonymous direct calls) and the platform-verified client IP. */
export async function proxyAuthCall(
  path: 'signup' | 'login' | 'logout' | 'me' | 'change-password' | 'profile' | 'forgot-password' | 'reset-password',
  opts: { body?: unknown; token?: string; clientIp?: string } = {},
): Promise<{ status: number; body: Record<string, unknown> }> {
  // forgot-password drives a bounded delivery drain plus a fixed wait inside the security service (cold start + about 6 s): it needs more than the 8 s default. Never retried.
  const timeoutMs = path === 'forgot-password' ? FORGOT_PASSWORD_TIMEOUT_MS : undefined;
  const res = await securityFetch(`/api/auth/${path}`, { ...opts, internal: true, method: path === 'me' ? 'GET' : 'POST', ...(timeoutMs ? { timeoutMs } : {}) });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, body };
}

/** Owner-facing state of the recovery-mail sender (durable record held by the security service; no user data). Caller must have verified the admin role. */
export interface MailerStatus { state: string; since: number | null; lastOkAt: number | null; pausedUntil: number | null; configured: boolean }
export async function mailerStatusRemote(): Promise<MailerStatus> {
  const res = await securityFetch('/api/internal/mailer-status', { internal: true, retryOnTimeout: true });
  if (!res.ok) throw new SecurityUnavailableError(`mailer-status status ${res.status}`);
  const j = (await res.json()) as Partial<MailerStatus>;
  return { state: String(j.state ?? 'unknown'), since: j.since ?? null, lastOkAt: j.lastOkAt ?? null, pausedUntil: j.pausedUntil ?? null, configured: !!j.configured };
}

/** The app DB keeps app_user as its tenant-identity registry (FK + ON DELETE CASCADE): every tenant row's userId must exist here. */
export async function ensureLocalUserRow(dataSource: DataSource, userId: number, email: string): Promise<void> {
  const rows = (await dataSource.query('SELECT "email" FROM "app_user" WHERE "id" = $1', [userId])) as { email: string }[];
  if (rows.length > 0) {
    if (rows[0]!.email !== email) throw new SecurityUnavailableError(`identity mismatch for user id ${userId}`);
    return;
  }
  try {
    // Placeholder hash: never a real credential; reverse-sync restores real hashes before local auth is re-enabled.
    await dataSource.query('INSERT INTO "app_user" ("id", "email", "passwordHash") VALUES ($1, $2, $3) ON CONFLICT ("id") DO NOTHING', [userId, email, '!']);
  } catch (e) {
    const again = (await dataSource.query('SELECT "email" FROM "app_user" WHERE "id" = $1', [userId])) as { email: string }[];
    if (again.length === 0 || again[0]!.email !== email) {
      throw e instanceof Error ? new SecurityUnavailableError(e.message) : new SecurityUnavailableError('registry sync failed');
    }
  }
       }


