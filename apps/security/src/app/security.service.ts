import { ConflictException, HttpException, Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, IsNull, Not, Repository } from 'typeorm';
import { AuthUser, ChangePasswordInput, Credentials } from '@seasonal-manager/shared-types';
import { AuthControlEntity, AuthSessionEntity, LegacyExchangeEntity, SecurityUserEntity } from './entities/entities';
import { AUTH_WRITE_LOCK_ID, LOCK_MINUTES, MAX_FAILED_ATTEMPTS, MAX_TOKEN_LENGTH, SESSION_SECONDS, hashPassword, hashToken, newSessionToken, verifyPassword } from './auth.helpers';

const WRONG = 'אימייל או סיסמה שגויים';
const FROZEN = 'תחזוקה זמנית, נסו שוב בעוד דקה';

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
      return { kind: 'ok' as const, user };
    });
    if (result.kind === 'unknown') {
      hashPassword(input.password); // equalize timing with a real verification
      throw new UnauthorizedException(WRONG);
    }
    if (result.kind === 'locked') throw new HttpException('יותר מדי ניסיונות. נסו שוב בעוד כמה דקות', 429);
    if (result.kind === 'wrong') throw new UnauthorizedException(WRONG);
    return { user: toAuthUser(result.user), ...(await this.issueSession(result.user.id)) };
  }

  /**
   * Authenticated password change. Verifies the current password, clears the forced-change
   * flag and any lockout, and revokes every OTHER session of this user: a session hijacked
   * before the change dies with the old password, while the changing session stays valid.
   */
  async changePassword(user: SecurityUserEntity, keepToken: string | undefined, raw: ChangePasswordInput): Promise<void> {
    if (!verifyPassword(raw.currentPassword, user.passwordHash)) {
      throw new UnauthorizedException('הסיסמה הנוכחית שגויה');
    }
    const passwordHash = hashPassword(raw.newPassword);
    await this.users.manager.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1)', [AUTH_WRITE_LOCK_ID]);
      await m.getRepository(SecurityUserEntity).update({ id: user.id }, { passwordHash, mustChangePassword: false, failedAttempts: 0, lockedUntil: null });
      await m.getRepository(AuthSessionEntity).update(
        { userId: user.id, revokedAt: IsNull(), ...(keepToken ? { tokenHash: Not(hashToken(keepToken)) } : {}) },
        { revokedAt: Date.now() },
      );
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
  async exchange(userId: number, legacyTokenHash: string): Promise<(({ user: AuthUser } & IssuedSession) | 'unknown-user' | 'closed' | 'replayed' | { reused: AuthUser })> {
    return this.users.manager.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1)', [AUTH_WRITE_LOCK_ID]);
      const users = m.getRepository(SecurityUserEntity);
      const user = await users.findOneBy({ id: userId });
      if (!user) return 'unknown-user';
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
