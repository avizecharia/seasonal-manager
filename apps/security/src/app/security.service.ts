import { BadRequestException, ConflictException, HttpException, Inject, Injectable, Optional, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, IsNull, Not, Repository } from 'typeorm';
import { AuthUser, ChangePasswordInput, Credentials } from '@seasonal-manager/shared-types';
import { AuthControlEntity, AuthSessionEntity, LegacyExchangeEntity, PasswordResetEntity, PasswordResetRequestEntity, SecurityUserEntity } from './entities/entities';
import { MAILER, MailSendError, MailerHealth, PasswordResetMailer } from './mailer';
import { AUTH_WRITE_LOCK_ID, LOCK_MINUTES, MAX_FAILED_ATTEMPTS, MAX_TOKEN_LENGTH, SESSION_SECONDS, hashPassword, hashToken, newResetToken, newSessionToken, verifyPassword } from './auth.helpers';

const WRONG = 'אימייל או סיסמה שגויים';
const RESET_TOKEN_MINUTES = 30;
/** A rejected provider (dead credential) is retried no sooner than this, so repeated cold-start invocations cannot hammer it. */
const REJECTED_RETRY_MS = 5 * 60_000;
/** Durable pause after the provider answers a send with an auth/permission error: one probe per window. */
const SEND_BLOCK_MS = 15 * 60_000;
/** Fixed wall time of the inline drain window; the app server allows this call 25 s (cold start + window). */
const DEFAULT_INLINE_WINDOW_MS = 6_000;
/** Recovery requests per minute (all clients together) beyond which the inline drain is skipped. */
const INLINE_DRAIN_PER_MINUTE = 60;
const RESET_COOLDOWN_MS = 60_000;
/** A drain claim older than this is treated as crashed and reclaimed by the next drain. */
const CLAIM_TIMEOUT_MS = 120_000;
/** Tokens minted (delivery rounds) per recovery request before the request is dropped. */
const MAX_REQUEST_ATTEMPTS = 3;
/** Wait before retry round n+1 (indexed by spent attempts): a failed round never retries inside the same drain. */
const RETRY_BACKOFF_MS = [60_000, 300_000, 300_000];
/** A queued request older than this is purged (linked token retired), never delivered late. */
const REQUEST_TTL_MS = 30 * 60_000;
/** Membership-independent admission bounds: the queue stays finite no matter what is typed. */
const QUEUE_GLOBAL_CAP = 1000;
const QUEUE_PER_EMAIL_CAP = 3;
/** Bounded cleanup work per drain invocation. */
const PURGE_BATCH = 50;
/** Spent/expired token rows are kept this long for the delivery audit, then purged in bounded batches. */
const TOKEN_AUDIT_RETENTION_MS = 7 * 24 * 60 * 60_000;
/** Minimum remaining drain budget needed before a provider wait starts. */
const SEND_HEADROOM_MS = 2_000;
/** Minimum remaining drain budget needed to start another DB phase. */
const MIN_PHASE_MS = 250;
/** Advisory lock serializing queue admission, so the global/per-email cap checks cannot race. Distinct from AUTH_WRITE_LOCK_ID; the two are never held together. */
const RESET_ADMISSION_LOCK_ID = 872345902;
const INVALID_RESET = 'הקישור אינו תקף או שפג תוקפו. בקש קישור חדש';

/**
 * Reset links are built only from the operator-set APP_BASE_URL, never from the request's Host
 * header: a forged request cannot poison the emailed link. Plain http is accepted only for
 * local development.
 */
const appBaseUrl = (): string | null => {
  const raw = process.env['APP_BASE_URL'];
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  // Credentials, query, fragment or a sub-path are never honored in a base that builds security links.
  if (u.username || u.password || u.search || u.hash || (u.pathname !== '/' && u.pathname !== '')) return null;
  const localHttp = u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
  if (u.protocol !== 'https:' && !localHttp) return null;
  return `${u.protocol}//${u.host}`;
};
const FROZEN = 'תחזוקה זמנית, נסו שוב בעוד דקה';

/** Internal marker: the guarded ownership transition found the queue row gone/reclaimed - roll back quietly. */
class RollbackOwnershipLost extends Error {}
/** Marker: the aggregate drain deadline was reached mid-phase; roll the phase back quietly. */
class DeadlineExceeded extends Error {}

export interface IssuedSession {
  token: string;
  expiresAt: number;
}

const toAuthUser = (user: SecurityUserEntity): AuthUser => ({
  id: user.id,
  email: user.email,
  name: user.name ?? null,
  role: user.role,
  mustChangePassword: user.mustChangePassword,
});

@Injectable()
export class SecurityService {
  constructor(
    @InjectRepository(SecurityUserEntity) private readonly users: Repository<SecurityUserEntity>,
    @InjectRepository(AuthSessionEntity) private readonly sessions: Repository<AuthSessionEntity>,
    @InjectRepository(AuthControlEntity) private readonly control: Repository<AuthControlEntity>,
    @InjectRepository(PasswordResetEntity) private readonly resets: Repository<PasswordResetEntity>,
    @InjectRepository(PasswordResetRequestEntity) private readonly resetRequests: Repository<PasswordResetRequestEntity>,
    @Optional() @Inject(MAILER) private readonly mailer?: PasswordResetMailer,
  ) {}

  /**
   * Every auth write (signup/login here, cutover scripts externally) runs inside this advisory
   * transaction lock. The freeze check happens after the lock is taken, so a cutover freeze
   * first waits for in-flight writers to commit, then atomically turns later writers away.
   */
  private async withAuthWriteLock<T>(work: (m: EntityManager) => Promise<T>): Promise<T> {
    return this.users.manager.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1)', [AUTH_WRITE_LOCK_ID]);
      const row = await m.getRepository(AuthControlEntity).findOneBy({ key: 'freeze' });
      if (row?.value === 'true') throw new HttpException(FROZEN, 503);
      return work(m);
    });
  }

  /**
   * Admin-only user creation. The new user gets the admin-chosen temporary password and is
   * forced to replace it on first login; no session is issued here, so the admin's own
   * session is untouched. Any role field in the body is ignored (stripped by the pipe).
   */
  async createUser(raw: Credentials): Promise<{ user: AuthUser }> {
    const input = { ...raw, email: raw.email.trim().toLowerCase() };
    return this.withAuthWriteLock(async (m) => {
      const users = m.getRepository(SecurityUserEntity);
      if (await users.findOneBy({ email: input.email })) throw new ConflictException('כבר קיים משתמש עם האימייל הזה');
      const user = await users.save(users.create({ email: input.email, passwordHash: hashPassword(input.password), mustChangePassword: true }));
      return { user: toAuthUser(user) };
    });
  }

  async login(raw: Credentials): Promise<{ user: AuthUser } & IssuedSession> {
    const input = { ...raw, email: raw.email.trim().toLowerCase() };
    // Failure bookkeeping must COMMIT before the error is thrown - throwing inside the
    // transaction would roll back the very failedAttempts/lock write it records.
    const result = await this.withAuthWriteLock(async (m) => {
      const users = m.getRepository(SecurityUserEntity);
      const user = await users.findOneBy({ email: input.email });
      if (!user) return { kind: 'unknown' as const };
      if (user.lockedUntil && user.lockedUntil > Date.now()) return { kind: 'locked' as const };
      if (!verifyPassword(input.password, user.passwordHash)) {
        const failed = user.failedAttempts + 1;
        const lock = failed >= MAX_FAILED_ATTEMPTS ? Date.now() + LOCK_MINUTES * 60_000 : null;
        await users.update({ id: user.id }, { failedAttempts: lock ? 0 : failed, lockedUntil: lock });
        return { kind: 'wrong' as const };
      }
      await users.update({ id: user.id }, { failedAttempts: 0, lockedUntil: null });
      // The session is issued under the same lock as the password check: a password reset or
      // change can never slip between verification and issuance and leave a fresh session behind.
      const session = await this.issueSession(user.id, m);
      return { kind: 'ok' as const, user, session };
    });
    if (result.kind === 'unknown') {
      hashPassword(input.password); // equalize timing with a real verification
      throw new UnauthorizedException(WRONG);
    }
    if (result.kind === 'locked') throw new HttpException('יותר מדי ניסיונות. נסו שוב בעוד כמה דקות', 429);
    if (result.kind === 'wrong') throw new UnauthorizedException(WRONG);
    return { user: toAuthUser(result.user), ...result.session };
  }

  /**
   * Authenticated password change. The user row is re-read and the current password verified
   * INSIDE the auth write lock, so a password reset can never slip between validation and the
   * update and be overwritten by the old password. Clears the forced-change flag and any lockout,
   * spends every outstanding reset token, fences legacy sessions, and revokes every OTHER session
   * of this user: a session hijacked before the change dies with the old password, while the
   * changing session stays valid.
   */
  async changePassword(keepToken: string | undefined, raw: ChangePasswordInput): Promise<void> {
    await this.users.manager.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1)', [AUTH_WRITE_LOCK_ID]);
      // The changing session is re-validated INSIDE the lock - unrevoked, unexpired and owned -
      // so a concurrent logout or reset cannot let an already-revoked request slip its overwrite in.
      if (!keepToken || keepToken.length > MAX_TOKEN_LENGTH) throw new UnauthorizedException('נדרשת התחברות');
      const sessions = m.getRepository(AuthSessionEntity);
      const session = await sessions.findOneBy({ tokenHash: hashToken(keepToken) });
      if (!session || session.revokedAt || session.expiresAt <= Date.now()) throw new UnauthorizedException('נדרשת התחברות');
      const users = m.getRepository(SecurityUserEntity);
      // Lock the account row for the whole validation+update (lock order: user -> sessions ->
      // tokens -> queue), so a delivery drain for this account completes or waits - never interleaves.
      const freshRows = (await m.query(`SELECT "id", "email", "passwordHash" FROM "app_user" WHERE "id" = $1 FOR UPDATE`, [session.userId])) as {
        id: number;
        email: string;
        passwordHash: string;
      }[];
      const fresh = freshRows[0];
      if (!fresh || !verifyPassword(raw.currentPassword, fresh.passwordHash)) {
        throw new UnauthorizedException('הסיסמה הנוכחית שגויה');
      }
      // A no-op "change" to the same password is refused: it must not fence sessions and reset
      // tokens or stamp the legacy fence time for nothing.
      if (verifyPassword(raw.newPassword, fresh.passwordHash)) throw new BadRequestException('הסיסמה החדשה חייבת להיות שונה מהנוכחית');
      const now = Date.now();
      await users.update({ id: fresh.id }, { passwordHash: hashPassword(raw.newPassword), mustChangePassword: false, failedAttempts: 0, lockedUntil: null, passwordChangedAt: now });
      await sessions.update({ userId: fresh.id, revokedAt: IsNull(), tokenHash: Not(hashToken(keepToken)) }, { revokedAt: now });
      await m.getRepository(PasswordResetEntity).update({ userId: fresh.id, usedAt: IsNull() }, { usedAt: now });
      // Cancel any still-queued recovery request for this account: it was asked for before the
      // change, so its email must not arrive after it. A drain already mid-flight on such a row
      // loses its claim fence here and moves nothing further.
      await m.query(`DELETE FROM "password_reset_request" WHERE "email" = $1`, [fresh.email]);
    });
  }

  async updateProfile(token: string | undefined, name: string): Promise<AuthUser> {
    return this.withAuthWriteLock(async (m) => {
      // Revalidate the session under the same auth lock used by logout/password changes.
      if (!token || token.length > MAX_TOKEN_LENGTH) throw new UnauthorizedException('נדרשת התחברות');
      const session = await m.getRepository(AuthSessionEntity).findOneBy({ tokenHash: hashToken(token) });
      if (!session || session.revokedAt || session.expiresAt <= Date.now()) throw new UnauthorizedException('נדרשת התחברות');
      const users = m.getRepository(SecurityUserEntity);
      const user = await users.findOneBy({ id: session.userId });
      if (!user) throw new UnauthorizedException('נדרשת התחברות');
      if (user.mustChangePassword) throw new HttpException('יש לשנות סיסמה תחילה', 403);
      await users.update({ id: user.id }, { name });
      return toAuthUser({ ...user, name });
    });
  }

  private async issueSession(userId: number, m?: EntityManager): Promise<IssuedSession> {
    const repo = m ? m.getRepository(AuthSessionEntity) : this.sessions;
    const token = newSessionToken();
    const expiresAt = Date.now() + SESSION_SECONDS * 1000;
    await repo.save(repo.create({ tokenHash: hashToken(token), userId, expiresAt }));
    return { token, expiresAt };
  }

  /**
   * Anonymous recovery request. The path is uniform BY CONSTRUCTION for every email: a global
   * configuration check, then one bounded admission insert, then 204. No account lookup, no token
   * minting, no randomness and no provider contact happen here, so nothing - not status, not
   * latency, not side effects observable through any later probe - can depend on whether the
   * typed email is registered. Admission is membership-independent and bounded: the insert is
   * skipped once the global or per-email queue cap is reached, so anonymous PII stays finite.
   * The actual work runs in drainResetDeliveries, invoked through the internal endpoint by a
   * scheduled job at deploy: a terminated instance can at worst delay an email (requests carry
   * a TTL; an outage that outlasts it means those requests expire unsent), and the anonymous
   * path never waits on a provider.
   */
  async requestPasswordReset(rawEmail: string): Promise<void> {
    const baseUrl = appBaseUrl();
    if (!this.mailer || !baseUrl) {
      throw new ServiceUnavailableException('שירות שחזור הסיסמה אינו זמין כרגע');
    }
    const email = rawEmail.trim().toLowerCase();
    const now = Date.now();
    // One atomic admission under a dedicated advisory lock: the cap checks and the insert are
    // serialized, so concurrent requests can never overshoot either cap (max queue: 1000 rows,
    // max per email: 3 - the exact bounds of anonymous PII even if no drain ever runs).
    await this.resetRequests.manager.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1)', [RESET_ADMISSION_LOCK_ID]);
      await m.query(
        `INSERT INTO "password_reset_request" ("email", "expiresAt", "nextAttemptAt")
         SELECT $1::varchar, $2, $3
         WHERE NOT EXISTS (SELECT 1 FROM "password_reset_request" OFFSET $4 LIMIT 1)
           AND (SELECT COUNT(*) FROM (SELECT 1 FROM "password_reset_request" WHERE "email" = $1::varchar LIMIT $5) per) < $5`,
        [email, now + REQUEST_TTL_MS, now, QUEUE_GLOBAL_CAP - 1, QUEUE_PER_EMAIL_CAP],
      );
    });
  }

  /**
   * Recovery request that also drives delivery before answering, so there is no second browser
   * call to lose. Every request does the SAME thing in the SAME wall time: admit-and-enqueue, then
   * a small bounded drain, then wait out a fixed window (RESET_INLINE_WINDOW_MS, default 6 s;
   * 0 disables the inline drain). The window is measured from the handler start, so what a drain
   * did (nothing due, one send, a provider error) is not visible in the response time.
   * Global bound, DB-backed (the in-memory per-IP limiter is per instance on serverless): once more than 60
   * requests (admitted or not, any email) reached this point within the current minute, further requests skip the inline drain and
   * its fixed wait and answer at once, identically for every email; the queue and the scheduled
   * fallback still deliver. A failed or timed-out inline drain never changes the answer.
   */
  async requestPasswordResetAndDeliver(rawEmail: string): Promise<void> {
    const started = Date.now();
    await this.requestPasswordReset(rawEmail);
    const windowMs = Number(process.env['RESET_INLINE_WINDOW_MS'] ?? DEFAULT_INLINE_WINDOW_MS);
    if (!(windowMs >= 3000)) return; // below 3 s the drain budget cannot cover a send plus headroom: treated as off
    try {
      // Counts every request that reaches this point (admitted or not, any email), in one atomic
      // fixed one-minute bucket shared by all instances, so a repeated address cannot hold the
      // inline window open without being counted.
      const bucket = String(Math.floor(Date.now() / 60_000));
      const counted = (await this.resetRequests.query(
        `INSERT INTO "auth_control" ("key", "value") VALUES ('inline_drain_rate', $1 || ':1')
         ON CONFLICT ("key") DO UPDATE SET "value" = CASE WHEN split_part("auth_control"."value", ':', 1) = $1 THEN $1 || ':' || (split_part("auth_control"."value", ':', 2)::int + 1) ELSE $1 || ':1' END
         RETURNING split_part("value", ':', 2)::int AS n`,
        [bucket],
      )) as { n: number }[];
      if ((counted[0]?.n ?? 1) > INLINE_DRAIN_PER_MINUTE) return;
      await this.drainResetDeliveries(3, Math.max(1000, windowMs - 1000), 'after');
    } catch {
      /* the answer never depends on delivery; the drain endpoint and the scheduler report failures */
    }
    const rest = windowMs - (Date.now() - started);
    if (rest > 0) await new Promise((r) => setTimeout(r, rest));
  }

  /** Non-secret fingerprint of the sender credential in use, so a pause never outlives a credential change. */
  private credentialId(): string | null {
    const m = this.mailer as (PasswordResetMailer & { credentialId?: () => string }) | undefined;
    return m?.credentialId ? m.credentialId() : null;
  }

  /** Durable provider pause (survives cold starts). Read-failures never block delivery. */
  private async mailerBlockedUntil(): Promise<number> {
    try {
      const row = await this.control.findOneBy({ key: 'mailer_block' });
      if (!row) return 0;
      const j = JSON.parse(row.value) as { until?: number; fp?: string | null };
      return (j.fp ?? null) === this.credentialId() ? Number(j.until ?? 0) : 0;
    } catch {
      return 0;
    }
  }

  /** Persists the pause window and the owner-visible health record. Best effort: a failed write must not hide the send outcome. */
  private async recordMailerBlock(e: MailSendError, durableBlock: boolean): Promise<void> {
    const now = Date.now();
    const until = now + (e.kind === 'rate_limited' ? (e.pauseMs ?? REJECTED_RETRY_MS) : durableBlock ? SEND_BLOCK_MS : REJECTED_RETRY_MS);
    try {
      // Only a failure AFTER a send request was issued needs the provider-wide pause: a refresh
      // rejection already pushes its own row out and burns nothing. The pause is tied to the
      // credential in use, so deploying a new credential lifts it immediately.
      if (durableBlock) await this.control.save({ key: 'mailer_block', value: JSON.stringify({ until, kind: e.kind, fp: this.credentialId() }) });
      await this.control.save({ key: 'mailer_health', value: JSON.stringify({ state: e.kind, since: now, updatedAt: now, lastOkAt: await this.lastOkAt(), pausedUntil: until }) });
    } catch {
      /* best effort */
    }
  }

  private async lastOkAt(): Promise<number | null> {
    try {
      const row = await this.control.findOneBy({ key: 'mailer_health' });
      return row ? ((JSON.parse(row.value) as { lastOkAt?: number | null }).lastOkAt ?? null) : null;
    } catch {
      return null;
    }
  }

  /** Records a delivered send: clears the pause and marks the provider healthy. */
  private async recordMailerOk(): Promise<void> {
    const now = Date.now();
    try {
      const cur = await this.control.findOneBy({ key: 'mailer_health' });
      if (cur) {
        const j = JSON.parse(cur.value) as { state?: string; lastOkAt?: number | null };
        if (j.state === 'ok' && (j.lastOkAt ?? 0) > now - 60 * 60_000) return;
      }
      await this.control.delete({ key: 'mailer_block' });
      await this.control.save({ key: 'mailer_health', value: JSON.stringify({ state: 'ok', since: now, updatedAt: now, lastOkAt: now, pausedUntil: null }) });
    } catch {
      /* best effort */
    }
  }

  /** Owner-facing status: durable record, no user data. */
  async mailerStatus(): Promise<{ state: string; since: number | null; lastOkAt: number | null; pausedUntil: number | null; configured: boolean }> {
    const configured = !!this.mailer;
    try {
      const row = await this.control.findOneBy({ key: 'mailer_health' });
      if (!row) return { state: configured ? 'unknown' : 'not_configured', since: null, lastOkAt: null, pausedUntil: null, configured };
      const j = JSON.parse(row.value) as { state: string; since: number; lastOkAt: number | null; pausedUntil: number | null };
      return { state: configured ? j.state : 'not_configured', since: j.since ?? null, lastOkAt: j.lastOkAt ?? null, pausedUntil: j.pausedUntil ?? null, configured };
    } catch {
      return { state: 'unknown', since: null, lastOkAt: null, pausedUntil: null, configured };
    }
  }

  /** Provider health for the owner alert (null when the mailer does not report any). Never reaches an anonymous response. */
  mailerHealth(): MailerHealth | null {
    const m = this.mailer as (PasswordResetMailer & { health?: () => MailerHealth }) | undefined;
    return m?.health ? m.health() : null;
  }

  /**
   * Durable delivery worker: processes queued recovery requests and delivers emails. Runs OUTSIDE
   * the anonymous request path (internal endpoint, scheduled at deploy). Bounds: at most maxBatch
   * items, and no new item starts without SEND_HEADROOM_MS of budget left; the provider wait
   * itself is capped by the remaining budget, and every DB phase runs in a transaction whose
   * statement/lock timeouts are the remaining budget, so the aggregate window is real. While
   * the circuit breaker is open the drain stops before claiming and leaves every row queued
   * for the next run: an outage pauses delivery (rows that outlive their TTL expire unsent).
   * Expired requests and old audit rows are purged in bounded batches before the breaker
   * check, so cleanup never depends on provider health.
   */
  async drainResetDeliveries(maxBatch = 10, budgetMs = 20_000, retention: 'before' | 'after' = 'before'): Promise<{ sent: number; processed: number }> {
    const mailer = this.mailer;
    const baseUrl = appBaseUrl();
    if (!mailer || !baseUrl) return { sent: 0, processed: 0 };
    const deadline = Date.now() + budgetMs;
    // Retention runs independently of provider status: a prolonged outage must not let expired
    // requests or old audit rows pile up. (If no scheduler ever invokes the drain, the queue
    // caps are the only bound - 999-row offset probe / 3 per email - and nothing is ever sent.)
    // The scheduled/internal drain purges first (unchanged). The inline request path purges AFTER
    // its delivery attempt instead, inside the same deadline: on a cross-region database the
    // purges cost many round trips that would otherwise come out of the send budget.
    const runRetention = async (): Promise<boolean> => {
      try {
        await this.purgeExpiredRequests(deadline);
        await this.purgeOldTokenAudit(deadline);
        return true;
      } catch {
        // The database itself is unreachable or saturated (e.g. pool acquisition timed out):
        // no claim would succeed either. Every purge step is idempotent, so the next invocation
        // simply retries the full retention pass.
        return false;
      }
    };
    if (retention === 'before' && !(await runRetention())) return { sent: 0, processed: 0 };
    const result = await this.deliverClaimed(maxBatch, deadline, mailer, baseUrl);
    if (retention === 'after') await runRetention();
    return result;
  }

  private async deliverClaimed(maxBatch: number, deadline: number, mailer: PasswordResetMailer, baseUrl: string): Promise<{ sent: number; processed: number }> {
    if (await this.mailerBlockedUntil() > Date.now()) return { sent: 0, processed: 0 };
    if (mailer.unavailable()) return { sent: 0, processed: 0 };
    let sent = 0;
    let processed = 0;
    while (processed < maxBatch && deadline - Date.now() > SEND_HEADROOM_MS) {
      // A sustained outage pauses the whole drain before any further row is claimed.
      if (mailer.unavailable()) break;
      const claimId = newSessionToken();
      const claimPhase = await this.txBounded(deadline, async (m) => {
        const claimResult = (await m.query(
          `UPDATE "password_reset_request" SET "claimedAt" = $1, "claimId" = $2
           WHERE "id" = (
             SELECT "id" FROM "password_reset_request"
             WHERE ("claimedAt" IS NULL OR "claimedAt" < $3) AND "nextAttemptAt" <= $1 AND "expiresAt" > $1 AND "sendState" IS DISTINCT FROM 'purged'
             ORDER BY "nextAttemptAt", "createdAt" LIMIT 1 FOR UPDATE SKIP LOCKED)
           RETURNING "id", "email", "attempts", "activeTokenId", "sendState"`,
          [Date.now(), claimId, Date.now() - CLAIM_TIMEOUT_MS],
        )) as [{ id: number; email: string; attempts: number; activeTokenId: number | null; sendState: string | null }[], number];
        // TypeORM wraps UPDATE...RETURNING as [rows, affected].
        return claimResult[0][0] ?? null;
      }).catch(() => 'expired' as const); // a timed-out claim is retried by the next invocation
      if (claimPhase === 'expired') break;
      const claimed = claimPhase.ok;
      if (!claimed) break;
      processed += 1;
      try {
        if (await this.processResetRequest(claimed, claimId, mailer, baseUrl, deadline)) sent += 1;
      } catch {
        // A DB error mid-item (including a phase timeout) leaves the row claimed; it is
        // reclaimed after the claim timeout. Stop this invocation rather than pile up queries
        // against a struggling database.
        break;
      }
    }
    return { sent, processed };
  }

  /**
   * Handles one claimed request row. All queue transitions are fenced on the caller's claimId:
   * a stale worker whose claim was reclaimed (timeout) moves nothing. Lock order everywhere in
   * this service is user -> sessions -> tokens -> queue, so concurrent paths cannot deadlock.
   * Returns true only when an email was handed to the provider by THIS worker.
   */
  private async processResetRequest(
    claimed: { id: number; email: string; attempts: number; activeTokenId: number | null; sendState: string | null },
    claimId: string,
    mailer: PasswordResetMailer,
    baseUrl: string,
    deadline: number,
  ): Promise<boolean> {
    const { id } = claimed;
    const t0 = Date.now();
    // Phase 1, one short transaction: per-account serialization (the user row lock also
    // serializes against password change/reset, which update the same row), then every
    // decision, including retiring the exact previous attempt's token before minting its
    // replacement. The provider wait NEVER happens inside this transaction.
    const phase1 = await this.withDeadlockRetry(() =>
      this.txBounded(deadline, async (m) => {
        // No separate pre-check round trip: every branch below is fenced on claimId itself, and
        // ownership is proven by the guarded transition AFTER the user lock.
        if (claimed.sendState === 'accepted') {
          // Crash between provider acceptance and bookkeeping: finish bookkeeping only (tokens
          // before queue). Work from the CURRENT state, not the claim snapshot: retention may
          // have consumed the row meanwhile. The emailed token stays live - it was delivered,
          // so it must keep working.
          const cur = (await m.query(`SELECT "activeTokenId" FROM "password_reset_request" WHERE "id" = $1 AND "claimId" = $2 AND "sendState" = 'accepted'`, [id, claimId])) as { activeTokenId: number | null }[];
          if (!cur[0]) return null; // already consumed by retention, or reclaimed
          if (cur[0].activeTokenId != null) await m.query(`UPDATE "password_reset" SET "sentAt" = COALESCE("sentAt", $1) WHERE "id" = $2`, [Date.now(), cur[0].activeTokenId]);
          await m.query(`DELETE FROM "password_reset_request" WHERE "id" = $1 AND "claimId" = $2 AND "sendState" = 'accepted'`, [id, claimId]);
          return null;
        }
        const users = (await m.query(`SELECT "id", "email" FROM "app_user" WHERE "email" = $1 FOR UPDATE`, [claimed.email])) as { id: number; email: string }[];
        const user = users[0];
        if (!user) {
          await m.query(`DELETE FROM "password_reset_request" WHERE "id" = $1 AND "claimId" = $2`, [id, claimId]);
          return null;
        }
        // Fresh time AFTER the lock wait: expiry/cooldown decisions use real time, not the
        // pre-wait snapshot.
        const now = Date.now();
        // Retire the exact previous attempt's token (a reclaimed 'prepared'/'uncertain' row: the
        // provider outcome is unknown - possibly accepted - so the old link may be in someone's
        // inbox; it must die before any replacement exists, keeping at most one live token per
        // request). Done BEFORE any queue-row lock (lock order: tokens before queue), and
        // idempotent, so a stale worker repeating it is harmless.
        if (claimed.activeTokenId != null) await m.query(`UPDATE "password_reset" SET "usedAt" = $1 WHERE "id" = $2 AND "usedAt" IS NULL`, [now, claimed.activeTokenId]);
        // Authoritative ownership/cancellation check AFTER the user lock: a password change or
        // reset that committed while this worker waited deleted this row - the guarded
        // transition then moves 0 rows, the transaction rolls back, and NOTHING is minted or sent.
        const ownedResult = (await m.query(
          `UPDATE "password_reset_request" SET "claimedAt" = $1 WHERE "id" = $2 AND "claimId" = $3 AND "expiresAt" > $1 RETURNING "id"`,
          [now, id, claimId],
        )) as [{ id: number }[], number];
        if (!ownedResult[0][0]) throw new RollbackOwnershipLost();
        // Cooldown: another live token (not this request's crashed attempt) minted in the last
        // minute - emailed or in flight - means no further email goes out now.
        const cooling = (await m.query(
          `SELECT "id" FROM "password_reset" WHERE "userId" = $1 AND "usedAt" IS NULL AND "id" <> $2 AND "createdAt" > $3 LIMIT 1`,
          [user.id, claimed.activeTokenId ?? -1, now - RESET_COOLDOWN_MS],
        )) as { id: number }[];
        if (cooling[0]) {
          await m.query(`DELETE FROM "password_reset_request" WHERE "id" = $1 AND "claimId" = $2`, [id, claimId]);
          return null;
        }
        if (claimed.attempts >= MAX_REQUEST_ATTEMPTS) {
          // Budget spent (a reclaim of a row whose last failure could not be recorded): the
          // linked token is already retired above, so no orphaned live hash survives; drop it.
          await m.query(`DELETE FROM "password_reset_request" WHERE "id" = $1 AND "claimId" = $2`, [id, claimId]);
          return null;
        }
        const attempts = claimed.attempts + 1;
        const token = newResetToken();
        const backoff = RETRY_BACKOFF_MS[Math.min(attempts - 1, RETRY_BACKOFF_MS.length - 1)]!;
        // Token INSERT and the queue transition in ONE statement (one round trip, same order:
        // token row first, then the fenced queue UPDATE; the transaction was already holding the
        // user and queue-row locks).
        const linked = (await m.query(
          `WITH ins AS (
             INSERT INTO "password_reset" ("userId", "tokenHash", "expiresAt", "deliveryAttempts", "requestId") VALUES ($1, $2, $3, $4, $5) RETURNING "id"
           ), upd AS (
             UPDATE "password_reset_request" SET "activeTokenId" = (SELECT "id" FROM ins), "sendState" = 'prepared', "attempts" = $4, "nextAttemptAt" = $6 WHERE "id" = $5 AND "claimId" = $7 RETURNING "id"
           )
           SELECT "id" FROM ins`,
          [user.id, hashToken(token), now + RESET_TOKEN_MINUTES * 60_000, attempts, id, now + backoff, claimId],
        )) as { id: number }[];
        return { email: user.email, token, tokenId: linked[0]!.id };
      }),
    ).catch((e) => (e instanceof RollbackOwnershipLost ? ('expired' as const) : Promise.reject(e)));
    if (phase1 === 'expired') return false; // no budget, or ownership lost/cancelled
    const prepared = phase1.ok;
    if (!prepared) return false;
    const resetUrl = new URL('/reset-password', `${baseUrl}/`);
    resetUrl.searchParams.set('token', prepared.token);
    // Pre-send validity re-check (also renews the claim for the provider wait): narrows the
    // stale-sender window after a cancellation/reclaim/expiry, but CANNOT close it - a worker
    // already inside the provider call may still deliver. Emails are therefore at-least-once
    // per request; the token in any superseded email is dead, so only one emailed link ever works.
    const still = await this.txBounded(deadline, async (m) => {
      const r = (await m.query(
        `UPDATE "password_reset_request" SET "claimedAt" = $1 WHERE "id" = $2 AND "claimId" = $3 AND "sendState" = 'prepared' AND "expiresAt" > $1 RETURNING "id"`,
        [Date.now(), id, claimId],
      )) as [{ id: number }[], number];
      return r[0][0] ?? null;
    });
    if (still === 'expired' || !still.ok) return false;
    // Phase 2: the provider wait, bounded by the remaining drain budget.
    const remaining = deadline - Date.now();
    if (remaining <= SEND_HEADROOM_MS) {
      // Structured, non-secret (no address, no token): tells an operator why nothing was sent.
      console.warn(JSON.stringify({ evt: 'reset_send_skipped_budget', remainingMs: remaining, headroomMs: SEND_HEADROOM_MS, elapsedInItemMs: Date.now() - t0, requestId: id }));
      // No budget left to await the provider: release the claim for the next drain unchanged.
      await this.txBounded(deadline, async (m) => {
        await m.query(`UPDATE "password_reset_request" SET "claimedAt" = NULL WHERE "id" = $1 AND "claimId" = $2 AND "sendState" = 'prepared'`, [id, claimId]);
      });
      return false;
    }
    try {
      const sendStart = Date.now();
      await mailer.sendPasswordReset(prepared.email, resetUrl.toString(), Math.min(remaining - SEND_HEADROOM_MS / 2, 10_000));
      console.log(JSON.stringify({ evt: 'reset_send_accepted', remainingBeforeSendMs: remaining, sendMs: Date.now() - sendStart, elapsedInItemMs: Date.now() - t0, requestId: id }));
      await this.recordMailerOk();
    } catch (sendError) {
      console.warn(JSON.stringify({ evt: 'reset_send_failed', kind: sendError instanceof MailSendError ? sendError.kind : 'other', remainingBeforeSendMs: remaining, elapsedInItemMs: Date.now() - t0, requestId: id }));
      if (sendError instanceof MailSendError && sendError.kind !== 'transient' && sendError.sendIssued) {
        // A send request left this process and the provider answered 401/403/429: documented as
        // an error, but not a proof of non-delivery. Fail closed: the row takes the UNCERTAIN path
        // below (attempt counted, token kept), and the provider is paused DURABLY so cold
        // instances do not burn every remaining attempt on a disabled sender.
        await this.recordMailerBlock(sendError, true);
      }
      if (sendError instanceof MailSendError && sendError.certainlyNotSent) {
        // The OAuth refresh was rejected BEFORE any send request existed: the email was certainly
        // not sent. Do not burn the attempt budget or leave an 'uncertain'
        // row: retire the unsent token, give the attempt back, and push the row out durably
        // (a fresh serverless instance has no memory of the dead state, the row does).
        await this.recordMailerBlock(sendError, false);
        const pause = sendError.kind === 'rate_limited' ? (sendError.pauseMs ?? REJECTED_RETRY_MS) : REJECTED_RETRY_MS;
        await this.txBounded(deadline, async (m) => {
          // Lock order: tokens before queue. Retiring is idempotent and safe even if the claim was
          // lost: only this worker ever held this unsent token.
          if (prepared.tokenId != null) await m.query(`UPDATE "password_reset" SET "usedAt" = $1 WHERE "id" = $2 AND "usedAt" IS NULL`, [Date.now(), prepared.tokenId]);
          await m.query(
            `UPDATE "password_reset_request" SET "sendState" = NULL, "attempts" = GREATEST("attempts" - 1, 0), "activeTokenId" = NULL, "claimedAt" = NULL, "nextAttemptAt" = $1
             WHERE "id" = $2 AND "claimId" = $3 AND "sendState" = 'prepared'`,
            [Date.now() + pause, id, claimId],
          );
        });
        return false;
      }
      // UNCERTAIN: a timeout or failure never proves the email was not sent. Keep the linked
      // token stored (retired atomically by the next attempt), release the claim with its
      // backoff, and drop the request once the attempt budget is spent (lock order: tokens
      // before queue in the drop transaction).
      const failPhase = await this.txBounded(deadline, async (m) => {
        const r = (await m.query(
          `UPDATE "password_reset_request" SET "sendState" = 'uncertain', "claimedAt" = NULL WHERE "id" = $1 AND "claimId" = $2 AND "sendState" = 'prepared' RETURNING "attempts", "activeTokenId"`,
          [id, claimId],
        )) as [{ attempts: number; activeTokenId: number | null }[], number];
        return r[0][0] ?? null;
      });
      if (failPhase === 'expired') return false; // row stays claimed; reclaimed after the timeout
      const failed = failPhase.ok;
      if (failed && failed.attempts >= MAX_REQUEST_ATTEMPTS) {
        await this.txBounded(deadline, async (m) => {
          if (failed.activeTokenId != null) await m.query(`UPDATE "password_reset" SET "usedAt" = $1 WHERE "id" = $2 AND "usedAt" IS NULL`, [Date.now(), failed.activeTokenId]);
          await m.query(`DELETE FROM "password_reset_request" WHERE "id" = $1 AND "claimId" = $2`, [id, claimId]);
        });
      }
      return false;
    }
    // Phase 3a: record provider ACCEPTANCE durably, fenced, separate from bookkeeping. If this
    // write cannot complete, the row stays 'prepared' and a reclaim retries as uncertain - the
    // safe direction, since acceptance could not be recorded. (The provider may by then HAVE
    // accepted: a later reclaim can therefore send a duplicate whose old token is dead. That is
    // the documented at-least-once gap, never an exactly-once claim.)
    const acceptPhase = await this.txBounded(deadline, async (m) => {
      const r = (await m.query(
        `UPDATE "password_reset_request" SET "sendState" = 'accepted' WHERE "id" = $1 AND "claimId" = $2 AND "sendState" = 'prepared' RETURNING "activeTokenId"`,
        [id, claimId],
      )) as [{ activeTokenId: number | null }[], number];
      // TypeORM wraps UPDATE...RETURNING as [rows, affected].
      return r[0][0] ?? null;
    });
    if (acceptPhase === 'expired') return false; // row stays claimed 'prepared'; reclaim retries as uncertain
    const accepted = acceptPhase.ok;
    if (!accepted) return false; // reclaimed or cancelled while the provider call ran
    // Phase 3b: bookkeeping (sentAt + row removal, tokens before queue). A failure here is
    // recoverable: the row is durably 'accepted', so a reclaim finishes exactly these writes
    // without re-sending.
    await this.txBounded(deadline, async (m) => {
      if (accepted.activeTokenId != null) await m.query(`UPDATE "password_reset" SET "sentAt" = COALESCE("sentAt", $1) WHERE "id" = $2`, [Date.now(), accepted.activeTokenId]);
      // Guarded on the CURRENT accepted state: retention may have consumed the row meanwhile.
      await m.query(`DELETE FROM "password_reset_request" WHERE "id" = $1 AND "claimId" = $2 AND "sendState" = 'accepted'`, [id, claimId]);
    });
    return true;
  }

  /** Marker: the guarded ownership transition found the row gone/reclaimed; roll back quietly. */
  /**
   * One DB phase bounded by the drain's AGGREGATE deadline. PostgreSQL restarts
   * statement_timeout for EVERY statement (verified live: two 300ms sleeps both pass under a
   * single 400ms arming), so arming once at BEGIN cannot enforce a deadline across multi-query
   * work. Instead every statement in the phase goes through a wrapper that, before issuing it:
   * (1) recomputes the remaining budget and aborts the phase when it is below MIN_PHASE_MS, and
   * (2) re-arms statement_timeout AND lock_timeout to the remaining budget (SET LOCAL), so each
   * individual statement - and each lock wait - is capped by what is actually left, never by a
   * stale per-session default. A statement killed this way raises 57014 (or 55P03 for a lock
   * wait), the transaction rolls back, and the phase reports 'expired'; the claimed row is then
   * reclaimed after CLAIM_TIMEOUT_MS by a later drain. Pool acquisition is bounded by the
   * pool's static connectionTimeoutMillis (5s); the first wrapper call runs immediately after
   * acquisition/BEGIN and re-reads the clock, so an acquisition that ate the budget aborts the
   * phase before any work statement runs. COMMIT is a single fast statement under the last
   * arming. Returns 'expired' instead of throwing for every budget-related abort.
   */
  private async txBounded<T>(deadline: number, work: (m: EntityManager) => Promise<T>): Promise<{ ok: T } | 'expired'> {
    if (deadline - Date.now() <= MIN_PHASE_MS) return 'expired';
    // BEGIN and the first timeout arming travel in ONE round trip (simple-query protocol, the
    // value is an integer this process computed, never user input). Later statements re-arm
    // only when the remaining budget has shrunk past the armed slack (see below), so the
    // aggregate deadline is never overrun: every arming is at most the true remaining budget.
    const qr = this.users.manager.connection.createQueryRunner();
    let began = false;
    let broken: Error | undefined;
    try {
      await qr.connect();
      const first = Math.floor(deadline - Date.now());
      if (first <= MIN_PHASE_MS) return 'expired';
      // Armed value leaves MIN_PHASE_MS of slack when there is room, so a later statement that
      // reuses it still ends before the deadline; with little budget left it is armed exactly.
      let armedFor = first > 2 * MIN_PHASE_MS ? first - MIN_PHASE_MS : first;
      began = true;
      await qr.query(`BEGIN; SELECT set_config('statement_timeout', '${armedFor}', true), set_config('lock_timeout', '${armedFor}', true)`);
      const bounded = new Proxy(qr.manager, {
        get(target, prop, receiver) {
          if (prop === 'query') {
            return async (sql: string, params?: unknown[]) => {
              const remaining = deadline - Date.now();
              if (remaining <= MIN_PHASE_MS) throw new DeadlineExceeded();
              // statement_timeout counts from each statement's start, so the armed value is safe
              // exactly while it does not exceed the remaining budget; otherwise re-arm.
              if (armedFor > remaining) {
                const v = Math.floor(remaining > 2 * MIN_PHASE_MS ? remaining - MIN_PHASE_MS : remaining);
                await target.query(`SELECT set_config('statement_timeout', $1, true), set_config('lock_timeout', $1, true)`, [String(v)]);
                armedFor = v;
              }
              return target.query(sql, params);
            };
          }
          // Hard boundary: ONLY raw query() goes through the deadline wrapper. Repository or
          // query-builder access would issue unarmed statements, so it fails loudly here
          // instead of silently bypassing the aggregate deadline in some future change.
          if (typeof prop === 'string' && prop !== 'query' && ['getRepository', 'createQueryBuilder', 'save', 'insert', 'update', 'delete', 'remove', 'softDelete', 'restore', 'upsert', 'find', 'findOne', 'findOneBy', 'count', 'exists', 'increment', 'decrement', 'queryRunner'].includes(prop)) {
            throw new Error(`txBounded: EntityManager.${prop} bypasses the deadline wrapper; use raw query()`);
          }
          const v = Reflect.get(target, prop, receiver);
          return typeof v === 'function' ? v.bind(target) : v;
        },
      });
      const out = await work(bounded as EntityManager);
      await qr.query('COMMIT');
      began = false;
      return { ok: out };
    } catch (e) {
      // A failed ROLLBACK leaves the session in an unknown transaction state (possibly with open
      // locks): the connection is destroyed instead of being returned to the pool.
      if (began) await qr.query('ROLLBACK').catch((re: unknown) => { broken = re instanceof Error ? re : new Error('rollback failed'); });
      if (e instanceof DeadlineExceeded) return 'expired';
      const code = (e as { code?: string })?.code;
      if (code === '57014' || code === '55P03') return 'expired'; // statement/lock timeout fired mid-phase
      throw e;
    } finally {
      await (broken ? (qr as unknown as { releasePostgresConnection: (e: Error) => Promise<void> }).releasePostgresConnection(broken) : qr.release()).catch(() => undefined);
    }
  }

  private async withDeadlockRetry<T>(work: () => Promise<T>, attempts = 3): Promise<T> {
    for (let i = 0; ; i++) {
      try {
        return await work();
      } catch (e) {
        if ((e as { code?: string })?.code === '40P01' && i + 1 < attempts) continue; // deadlock: retry the whole transaction
        throw e;
      }
    }
  }

  /**
   * Bounded purge of TTL-expired requests as a durable TOMBSTONE protocol - they are not
   * delivered late, and no crash can strand a live token. Three idempotent steps, each its own
   * bounded transaction, safe to re-run after any interruption:
   *   A. Tombstone: UPDATE ... RETURNING marks expired rows sendState='purged' and commits the
   *      CURRENT linkage with that mark (Postgres re-evaluates each row after waiting for
   *      concurrent locks, so a linkage swap that committed during the wait is what gets
   *      recorded). Queue table only. Rows with durable provider acceptance ('accepted') are
   *      NEVER tombstoned: a separate atomic step stamps sentAt and consumes them, keeping
   *      their emailed token live.
   *   B. Retire: kill every live token still linked from ANY tombstoned row - including rows
   *      tombstoned by a previous run that crashed before this step. Tokens table only.
   *   C. Consume: delete tombstoned rows whose linked token is dead or gone. Queue table only.
   * Durability: the linkage is committed in step A before anything is retired, so a crash or
   * phase expiry anywhere leaves a state the next drain's B/C finish - a token can never stay
   * live while its request row is gone. No transaction ever holds row locks on both tables, so
   * the global lock order (user > sessions > tokens > queue) is untouched. Tombstoned rows are
   * inert for workers: every claim/transition fence requires expiresAt > now. Residual, by
   * design: a token minted shortly before its request expired stays redeemable until its own
   * expiresAt (same 30-minute scale) - expiry of the request is not a token-revocation channel.
   */
  private async purgeExpiredRequests(deadline: number): Promise<void> {
    const now = Date.now();
    await this.txBounded(deadline, async (m) => {
      // Rows whose provider acceptance is DURABLE are never tombstoned: their emailed token
      // must stay live. Finish their bookkeeping atomically instead (tokens before queue):
      // stamp sentAt, then consume. A worker racing the same row does the identical guarded
      // writes, so the outcome is the same whoever commits first.
      await m.query(
        `UPDATE "password_reset" SET "sentAt" = COALESCE("sentAt", $1)
         WHERE "id" IN (SELECT "activeTokenId" FROM "password_reset_request" WHERE "sendState" = 'accepted' AND "expiresAt" <= $1 AND "activeTokenId" IS NOT NULL LIMIT $2)`,
        [now, PURGE_BATCH],
      );
      await m.query(
        `DELETE FROM "password_reset_request" WHERE "sendState" = 'accepted' AND "expiresAt" <= $1 AND "id" IN (
           SELECT "id" FROM "password_reset_request" WHERE "sendState" = 'accepted' AND "expiresAt" <= $1 LIMIT $2)`,
        [now, PURGE_BATCH],
      );
    });
    await this.txBounded(deadline, async (m) => {
      // The expiry/state predicates sit on the OUTER UPDATE as well as the subquery: after
      // waiting on a concurrent row lock, Postgres re-evaluates the outer WHERE against the
      // post-wait version (EvalPlanQual), so a row that became 'accepted' while this statement
      // waited is skipped instead of being overwritten from the stale snapshot.
      await m.query(
        `UPDATE "password_reset_request" SET "sendState" = 'purged'
         WHERE "expiresAt" <= $1 AND "sendState" IS DISTINCT FROM 'purged' AND "sendState" IS DISTINCT FROM 'accepted'
           AND "id" IN (SELECT "id" FROM "password_reset_request" WHERE "expiresAt" <= $1 AND "sendState" IS DISTINCT FROM 'purged' AND "sendState" IS DISTINCT FROM 'accepted' LIMIT $2)`,
        [now, PURGE_BATCH],
      );
    });
    await this.txBounded(deadline, async (m) => {
      await m.query(
        `UPDATE "password_reset" SET "usedAt" = $1
         WHERE "usedAt" IS NULL AND "id" IN (
           SELECT "activeTokenId" FROM "password_reset_request" WHERE "sendState" = 'purged' AND "activeTokenId" IS NOT NULL ORDER BY "id" LIMIT $2)`,
        [now, PURGE_BATCH],
      );
    });
    await this.txBounded(deadline, async (m) => {
      await m.query(
        `DELETE FROM "password_reset_request" WHERE "sendState" = 'purged' AND "id" IN (
           SELECT r."id" FROM "password_reset_request" r
           LEFT JOIN "password_reset" t ON t."id" = r."activeTokenId" AND t."usedAt" IS NULL
           WHERE r."sendState" = 'purged' AND t."id" IS NULL
           ORDER BY r."id" LIMIT $1)`,
        [PURGE_BATCH],
      );
    });
  }

  /** Bounded purge of spent/expired token rows past the audit retention window. */
  private async purgeOldTokenAudit(deadline: number): Promise<void> {
    await this.txBounded(deadline, async (m) => {
      await m.query(`DELETE FROM "password_reset" WHERE "id" IN (SELECT "id" FROM "password_reset" WHERE "expiresAt" < $1 LIMIT $2)`, [
        Date.now() - TOKEN_AUDIT_RETENTION_MS,
        PURGE_BATCH * 2,
      ]);
    });
  }

  /**
   * Token redemption: single-use, expiry-checked, and under the auth write lock. A successful
   * reset sets the new password, clears the forced-change flag and any lockout, spends every
   * outstanding reset token of the user, and revokes ALL sessions (unlike an authenticated
   * change, there is no "current" session worth keeping).
   */
  async resetPassword(token: string, newPassword: string): Promise<void> {
    if (!token || token.length > MAX_TOKEN_LENGTH) throw new BadRequestException(INVALID_RESET);
    const passwordHash = hashPassword(newPassword);
    const ok = await this.withAuthWriteLock(async (m) => {
      // Unlocked read only to locate the account; validity is decided under the locks below.
      const row = await m.getRepository(PasswordResetEntity).findOneBy({ tokenHash: hashToken(token) });
      if (!row) return false;
      // Lock the account first (lock order: user -> sessions -> tokens -> queue), so a drain
      // mid-delivery for this account completes or waits - never interleaves.
      const users = (await m.query(`SELECT "id", "email" FROM "app_user" WHERE "id" = $1 FOR UPDATE`, [row.userId])) as { id: number; email: string }[];
      const user = users[0];
      if (!user) return false;
      // Re-read and lock the token row AFTER the user lock: a drain that retired it while this
      // transaction waited is now visible and final - a retired/expired token is rejected here,
      // not honored from the stale pre-lock read.
      const fresh = (await m.query(`SELECT "usedAt", "expiresAt" FROM "password_reset" WHERE "id" = $1 FOR UPDATE`, [row.id])) as { usedAt: string | number | null; expiresAt: string | number }[];
      const now = Date.now();
      if (!fresh[0] || fresh[0].usedAt != null || Number(fresh[0].expiresAt) <= now) return false;
      await m.getRepository(SecurityUserEntity).update({ id: row.userId }, { passwordHash, mustChangePassword: false, failedAttempts: 0, lockedUntil: null, passwordChangedAt: now });
      await m.getRepository(PasswordResetEntity).update({ userId: row.userId, usedAt: IsNull() }, { usedAt: now });
      await m.getRepository(AuthSessionEntity).update({ userId: row.userId, revokedAt: IsNull() }, { revokedAt: now });
      // The reset answers every recovery request queued before it; none may deliver afterwards.
      await m.query(`DELETE FROM "password_reset_request" WHERE "email" = $1`, [user.email]);
      return true;
    });
    if (!ok) throw new BadRequestException(INVALID_RESET);
  }

  /** Per-request introspection: valid, unexpired, unrevoked session -> owning user. Oversized tokens are rejected before hashing. */
  async validateToken(token: string | undefined): Promise<SecurityUserEntity | null> {
    if (!token || token.length > MAX_TOKEN_LENGTH) return null;
    const session = await this.sessions.findOneBy({ tokenHash: hashToken(token) });
    if (!session || session.revokedAt || session.expiresAt <= Date.now()) return null;
    return this.users.findOneBy({ id: session.userId });
  }

  /** Revokes the session AND closes the legacy token that minted it (if any): after logout,
      replaying the original legacy token can never mint a fresh session. */
  async logout(token: string | undefined): Promise<void> {
    if (!token || token.length > MAX_TOKEN_LENGTH) return;
    const tokenHash = hashToken(token);
    await this.sessions.manager.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1)', [AUTH_WRITE_LOCK_ID]);
      await m.getRepository(AuthSessionEntity).update({ tokenHash, revokedAt: IsNull() }, { revokedAt: Date.now() });
      await m.getRepository(LegacyExchangeEntity).update({ sessionTokenHash: tokenHash, closedAt: IsNull() }, { closedAt: Date.now() });
    });
  }

  /**
   * Trusted legacy-session exchange: the app already verified the old HMAC token and asserts
   * this userId. The legacy token's hash is recorded first, so each legacy session can be
   * exchanged exactly once: after a logout, replaying the original legacy token is rejected
   * instead of silently minting a fresh session.
   */
  /**
   * One row per legacy token, under the auth write lock, so the outcome is deterministic:
   * - no row yet  -> mint a session and record WHICH token it minted
   * - closed row  -> 'closed' (a logout revoked the minted session: replay is dead forever)
   * - revoked/expired minted session -> 'replayed' (that session is dead; never auto-mint another)
   * - live minted session -> 'reused' with its user (concurrent same-cookie requests do not 401;
   *   the app instance replaces its cookie from the introspect proof it already holds)
   */
  async exchange(userId: number, legacyTokenHash: string, legacyIat?: number | null): Promise<(({ user: AuthUser } & IssuedSession) | 'unknown-user' | 'closed' | 'replayed' | { reused: AuthUser })> {
    return this.users.manager.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1)', [AUTH_WRITE_LOCK_ID]);
      const users = m.getRepository(SecurityUserEntity);
      const user = await users.findOneBy({ id: userId });
      if (!user) return 'unknown-user';
      // Credential fence, evaluated BEFORE the recorded-row lookup: after a password change every
      // legacy token minted at or before it is dead, recorded or not - a replayed 'reused' answer
      // would re-prove an identity the change was meant to cut off. The boundary is strict:
      // issuance at exactly the fence millisecond cannot be proven to come after it, so equality
      // dies too. iat-less tokens predate the fence: exchangeable only while no change is recorded.
      if (user.passwordChangedAt && (legacyIat == null || legacyIat <= user.passwordChangedAt)) return 'replayed';
      const legacyRows = m.getRepository(LegacyExchangeEntity);
      const existing = await legacyRows.findOneBy({ legacyTokenHash });
      if (existing) {
        if (existing.closedAt) return 'closed';
        const session = await m.getRepository(AuthSessionEntity).findOneBy({ tokenHash: existing.sessionTokenHash });
        if (!session || session.revokedAt || session.expiresAt <= Date.now()) return 'replayed';
        return { reused: toAuthUser(user) };
      }
      const issued = await this.issueSession(userId, m);
      await legacyRows.save(legacyRows.create({ legacyTokenHash, userId, sessionTokenHash: hashToken(issued.token) }));
      return { user: toAuthUser(user), ...issued };
    });
  }
}
