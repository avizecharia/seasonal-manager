import { createHash } from 'crypto';
/**
 * Password-reset mailer over Brevo's transactional API (free tier: 300 emails/day, no credit
 * card - https://www.brevo.com/pricing/). The sender address is a mailbox the owner verifies in
 * the Brevo account, so no owned domain is required.
 *
 * The circuit breaker tracks provider outages as a GLOBAL signal for background delivery only:
 * after repeated consecutive send failures, delivery attempts pause (protecting provider quota)
 * until the reset window passes. It never influences an HTTP answer, so its state cannot act as
 * an oracle for whether a typed email is a registered account.
 */
export const MAILER = 'PASSWORD_RESET_MAILER';

export interface PasswordResetMailer {
  /** timeoutMs lets the caller bound the wait (e.g. to the drain's remaining budget); defaults to MAIL_TIMEOUT_MS. */
  sendPasswordReset(to: string, resetUrl: string, timeoutMs?: number): Promise<void>;
  /** True while a sustained provider outage is likely; background delivery pauses, answers never change. */
  unavailable(): boolean;
}

const BREAKER_THRESHOLD = 3;
const BREAKER_RESET_MS = 60_000;
const MAIL_TIMEOUT_MS = 8000;

export const RESET_SUBJECT = 'איפוס סיסמה - ניהול עסק';

export const resetTextBody = (resetUrl: string): string =>
  `שלום,\nהתקבלה בקשה לאיפוס הסיסמה בחשבונך.\nלאיפוס הסיסמה פתח את הקישור הבא, שתקף ל־30 דקות מרגע יצירתו ולשימוש חד־פעמי:\n${resetUrl}\nאם ביקשת כמה פעמים, השתמש בהודעה האחרונה.\nאם לא ביקשת איפוס, אפשר להתעלם מהמייל. הסיסמה לא תשתנה.`;

export const resetHtmlBody = (resetUrl: string): string =>
  `<div dir="rtl" lang="he"><p>שלום,<br>התקבלה בקשה לאיפוס הסיסמה בחשבונך.<br>לאיפוס הסיסמה פתח את הקישור הבא, שתקף ל־30 דקות מרגע יצירתו ולשימוש חד־פעמי:<br><a href="${resetUrl}">${resetUrl}</a><br>אם ביקשת כמה פעמים, השתמש בהודעה האחרונה.<br>אם לא ביקשת איפוס, אפשר להתעלם מהמייל. הסיסמה לא תשתנה.</p></div>`;

/** Returns null when mail is not configured; the auth controller then answers a global 503. */
export function createBrevoMailer(env: NodeJS.ProcessEnv = process.env): PasswordResetMailer | null {
  const key = env['MAIL_API_KEY'];
  const from = env['MAIL_FROM'];
  if (!key || !from) return null;
  let consecutiveFailures = 0;
  let lastFailureAt = 0;
  const call = async (input: RequestInfo, init: RequestInit, timeoutMs = MAIL_TIMEOUT_MS): Promise<void> => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(input, { ...init, signal: ctrl.signal });
      if (!res.ok) throw new Error(`brevo status ${res.status}`);
      consecutiveFailures = 0;
    } catch (e) {
      consecutiveFailures += 1;
      lastFailureAt = Date.now();
      throw e;
    } finally {
      clearTimeout(timer);
    }
  };
  const headers = { 'content-type': 'application/json', accept: 'application/json', 'api-key': key };
  return {
    unavailable: () => consecutiveFailures >= BREAKER_THRESHOLD && Date.now() - lastFailureAt < BREAKER_RESET_MS,
    sendPasswordReset: (to: string, resetUrl: string, timeoutMs?: number) =>
      call('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          sender: { email: from, name: 'ניהול עסק' },
          to: [{ email: to }],
          subject: RESET_SUBJECT,
          textContent: resetTextBody(resetUrl),
          htmlContent: resetHtmlBody(resetUrl),
        }),
      }, timeoutMs),
  };
}

// ---------------------------------------------------------------------------------------------
// Gmail API sender (gmail.send over HTTPS). Free for a single consumer account: the owner creates
// the OAuth client once and stores a refresh token. No SMTP (serverless hosts restrict it) and
// no new dependency: plain fetch. Failure handling is explicit so a dead credential is visible
// instead of silently queueing mail forever:
//   - token_dead: refresh token revoked/expired (invalid_grant), client invalid, or a permanent
//     403 (scope/API not enabled). Sending stops (unavailable() is true) until the process
//     restarts with a new token; the state is reported by health() for the owner alert.
//   - rate_limited: 429, or a 403 daily/user rate limit (consumer Gmail ~500 sends/day). Sending
//     pauses until the Retry-After/next hour; queued requests keep their TTL and are never lost
//     before it.
//   - degraded: transient 5xx/network failures, handled by the same circuit breaker as above.
// ---------------------------------------------------------------------------------------------

export type MailerState = 'ok' | 'degraded' | 'rate_limited' | 'token_dead';
export interface MailerHealth {
  provider: string;
  state: MailerState;
  /** Epoch ms at which a paused state ends; null while token_dead (needs a human) or ok. */
  pausedUntil: number | null;
  /** Total failures since this process started, by kind. Process-local; the durable record is the failed outbox row. */
  failures: Record<string, number>;
  lastError: string | null;
}

/**
 * `sendIssued` is false only when the failure happened BEFORE any send request left this process
 * (the OAuth refresh step failed): then, and only then, the email was certainly not sent.
 * Once a send request was issued, every failure - a 401/403/429 answer included - is treated as
 * possibly accepted: Google documents these as error answers but does not promise non-delivery,
 * so no caller may refund an attempt or retire a token on that evidence. `kind` still tells the
 * caller how to pause: 'token_dead' / 'rate_limited' pause the provider, 'transient' only feeds the breaker.
 */
export class MailSendError extends Error {
  constructor(readonly kind: 'token_dead' | 'rate_limited' | 'transient', message: string, readonly pauseMs?: number, readonly sendIssued: boolean = false) {
    super(message);
  }
  /** True only for a failure proven to precede any send request. */
  get certainlyNotSent(): boolean {
    return !this.sendIssued && this.kind !== 'transient';
  }
}

const GMAIL_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GMAIL_SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const RATE_LIMIT_DEFAULT_PAUSE_MS = 60 * 60_000;
const RATE_LIMIT_MAX_PAUSE_MS = 6 * 60 * 60_000;
const DEAD_TOKEN_REASONS = new Set(['invalid_grant', 'invalid_client', 'unauthorized_client', 'invalid_scope']);
const RATE_REASONS = new Set(['ratelimitexceeded', 'userratelimitexceeded', 'dailylimitexceeded', 'quotaexceeded']);

const b64 = (s: string): string => Buffer.from(s, 'utf8').toString('base64');
const b64url = (s: string): string => Buffer.from(s, 'utf8').toString('base64url');
const wrap76 = (s: string): string => s.replace(/(.{76})/g, '$1\r\n');
const encodedWord = (s: string): string => `=?UTF-8?B?${b64(s)}?=`;
const noCrlf = (s: string): boolean => !/[\r\n]/.test(s);

/** Builds the RFC 5322 message (multipart/alternative, UTF-8, base64 parts). Throws on header injection. */
export function buildResetMime(from: string, fromName: string, to: string, resetUrl: string): string {
  if (!noCrlf(from) || !noCrlf(to) || !noCrlf(fromName)) throw new Error('mail header contains a line break');
  const boundary = `b_${b64url(`${Date.now()}-${Math.random()}`).slice(0, 24)}`;
  const lines = [
    `From: ${encodedWord(fromName)} <${from}>`,
    `To: <${to}>`,
    `Subject: ${encodedWord(RESET_SUBJECT)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrap76(b64(resetTextBody(resetUrl))),
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrap76(b64(resetHtmlBody(resetUrl))),
    `--${boundary}--`,
    '',
  ];
  return lines.join('\r\n');
}

/** Returns null when Gmail is not configured. Env: GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, MAIL_FROM. */
export function createGmailMailer(
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch,
  now: () => number = Date.now,
  onAlert: (h: MailerHealth) => void = (h) => console.error(`[mailer] ALERT provider=${h.provider} state=${h.state} lastError=${h.lastError ?? ''}`),
): (PasswordResetMailer & { health(): MailerHealth; credentialId(): string }) | null {
  const clientId = env['GMAIL_CLIENT_ID'];
  const clientSecret = env['GMAIL_CLIENT_SECRET'];
  const refreshToken = env['GMAIL_REFRESH_TOKEN'];
  const from = env['MAIL_FROM'];
  if (!clientId || !clientSecret || !refreshToken || !from) return null;
  const fromName = env['MAIL_FROM_NAME'] || 'ניהול עסק';
  let state: MailerState = 'ok';
  let pausedUntil: number | null = null;
  let lastError: string | null = null;
  let consecutiveTransient = 0;
  let lastTransientAt = 0;
  let access: { token: string; expiresAt: number } | null = null;
  const failures: Record<string, number> = {};
  let sendIssued = false; // set the moment a send request is about to leave; cleared per send

  const fail = (kind: MailSendError['kind'], msg: string, pauseMs?: number): never => {
    failures[kind] = (failures[kind] ?? 0) + 1;
    lastError = msg;
    const before = state;
    if (kind === 'token_dead') {
      state = 'token_dead';
      pausedUntil = null;
    } else if (kind === 'rate_limited') {
      state = 'rate_limited';
      pausedUntil = now() + Math.min(pauseMs ?? RATE_LIMIT_DEFAULT_PAUSE_MS, RATE_LIMIT_MAX_PAUSE_MS);
    } else {
      consecutiveTransient += 1;
      lastTransientAt = now();
      if (consecutiveTransient >= BREAKER_THRESHOLD) state = 'degraded';
    }
    if (state !== before && state !== 'degraded') onAlert(health());
    throw new MailSendError(kind, msg, kind === 'rate_limited' ? Math.min(pauseMs ?? RATE_LIMIT_DEFAULT_PAUSE_MS, RATE_LIMIT_MAX_PAUSE_MS) : undefined, sendIssued);
  };

  const health = (): MailerHealth => ({ provider: 'gmail', state, pausedUntil, failures: { ...failures }, lastError });

  const timed = async (url: string, init: RequestInit, timeoutMs: number): Promise<Response> => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      return await fetchImpl(url, { ...init, signal: ctrl.signal });
    } catch {
      return fail('transient', 'gmail network error or timeout');
    } finally {
      clearTimeout(timer);
    }
  };

  const errorReason = async (res: Response): Promise<string> => {
    try {
      const j = (await res.json()) as { error?: string | { errors?: { reason?: string }[]; status?: string }; };
      if (typeof j.error === 'string') return j.error;
      return String(j.error?.errors?.[0]?.reason ?? j.error?.status ?? '');
    } catch {
      return '';
    }
  };

  const getAccessToken = async (timeoutMs: number, force = false): Promise<string> => {
    if (!force && access && access.expiresAt - 30_000 > now()) return access.token;
    const res = await timed(
      GMAIL_TOKEN_URL,
      {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: 'refresh_token' }).toString(),
      },
      timeoutMs,
    );
    if (!res.ok) {
      const reason = (await errorReason(res)).toLowerCase();
      if (DEAD_TOKEN_REASONS.has(reason) || res.status === 401) return fail('token_dead', `gmail token refresh rejected: ${reason || res.status}`);
      if (res.status === 429) return fail('rate_limited', 'gmail token endpoint rate limited');
      return fail('transient', `gmail token endpoint status ${res.status}`);
    }
    const j = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
    if (!j?.access_token) return fail('transient', 'gmail token response had no access_token');
    access = { token: j.access_token, expiresAt: now() + (Number(j.expires_in) || 3000) * 1000 };
    return access.token;
  };

  const unavailable = (): boolean => {
    if (state === 'token_dead') return true;
    if (state === 'rate_limited') {
      if (pausedUntil != null && now() < pausedUntil) return true;
      state = 'ok';
      pausedUntil = null;
      return false;
    }
    if (state === 'degraded') {
      if (now() - lastTransientAt < BREAKER_RESET_MS) return true;
      state = 'ok';
      consecutiveTransient = 0;
    }
    return false;
  };

  return {
    unavailable,
    health,
    credentialId: () => createHash('sha256').update(`${clientId}\n${refreshToken}`).digest('hex').slice(0, 12),
    sendPasswordReset: async (to: string, resetUrl: string, timeoutMs: number = MAIL_TIMEOUT_MS): Promise<void> => {
      const deadline = now() + timeoutMs;
      const raw = b64url(buildResetMime(from, fromName, to, resetUrl));
      sendIssued = false;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const token = await getAccessToken(Math.max(1, deadline - now()), attempt > 0);
        sendIssued = true;
        const res = await timed(
          GMAIL_SEND_URL,
          { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ raw }) },
          Math.max(1, deadline - now()),
        );
        if (res.ok) {
          consecutiveTransient = 0;
          if (state === 'degraded') state = 'ok';
          return;
        }
        if (res.status === 401 && attempt === 0) {
          access = null; // expired/revoked access token: refresh once, then retry the send once
          continue;
        }
        const reason = (await errorReason(res)).toLowerCase();
        if (res.status === 401) return fail('token_dead', 'gmail send unauthorized after token refresh');
        if (res.status === 429 || (res.status === 403 && RATE_REASONS.has(reason))) {
          const ra = Number(res.headers.get('retry-after'));
          return fail('rate_limited', `gmail send limited: ${res.status} ${reason}`, Number.isFinite(ra) && ra > 0 ? ra * 1000 : undefined);
        }
        if (res.status === 403) return fail('token_dead', `gmail send forbidden: ${reason || 403}`);
        return fail('transient', `gmail send status ${res.status}`);
      }
      return fail('transient', 'gmail send did not complete');
    },
  };
}

/** Provider selection: Gmail when its credentials are configured, else Brevo, else null (global 503 on the request endpoint). */
export function createMailer(env: NodeJS.ProcessEnv = process.env): PasswordResetMailer | null {
  return createGmailMailer(env) ?? createBrevoMailer(env);
}
