import { ConflictException, HttpException, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthUser, ChangePasswordInput, Credentials } from '@seasonal-manager/shared-types';
import { AuthDal } from '../Dal/Auth.dal';
import { LOCK_MINUTES, MAX_FAILED_ATTEMPTS, hashPassword, localAcceptanceAllowed, remoteAuthMode, signSession, verifyPassword } from '../Helpers/Auth.helpers';
import { UserEntity } from '../../entities/entities';

const WRONG = 'אימייל או סיסמה שגויים';

const toAuthUser = (user: UserEntity): AuthUser => ({
  id: user.id,
  email: user.email,
  name: user.name ?? null,
  role: user.role ?? 'user',
  mustChangePassword: user.mustChangePassword ?? false,
});

@Injectable()
export class AuthService {
  constructor(private readonly dal: AuthDal) {}

  /**
   * Admin-only user creation (the controller checks the caller's role). The new user gets the
   * admin-chosen temporary password, is forced to replace it on first login, and gets no session
   * here: the admin stays signed in as themselves.
   */
  async signup(raw: Credentials): Promise<{ user: AuthUser }> {
    const input = { ...raw, email: raw.email.trim().toLowerCase() };
    return this.dal.withAuthWriteLock(async (users) => {
      if (await users.findOneBy({ email: input.email })) throw new ConflictException('כבר קיים משתמש עם האימייל הזה');
      const user = await users.save(users.create({ email: input.email, passwordHash: hashPassword(input.password), mustChangePassword: true }));
      return { user: toAuthUser(user) };
    });
  }

  async login(raw: Credentials): Promise<{ user: AuthUser; token: string }> {
    const input = { ...raw, email: raw.email.trim().toLowerCase() };
    // Failure bookkeeping must COMMIT before the error is thrown - throwing inside the
    // transaction would roll back the very failedAttempts/lock write it records.
    const result = await this.dal.withAuthWriteLock(async (users) => {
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
    return { user: toAuthUser(result.user), token: signSession(result.user.id) };
  }

  async me(id: number): Promise<AuthUser> {
    const user = await this.dal.findById(id);
    if (!user) throw new UnauthorizedException('נדרשת התחברות');
    return toAuthUser(user);
  }

  async updateProfile(id: number, name: string): Promise<AuthUser> {
    return this.dal.withAuthWriteLock(async (users) => {
      const user = await users.findOneBy({ id });
      if (!user) throw new UnauthorizedException('נדרשת התחברות');
      if (user.mustChangePassword) throw new HttpException('יש לשנות סיסמה תחילה', 403);
      await users.update({ id }, { name });
      return toAuthUser({ ...user, name });
    });
  }

  async isAdmin(id: number): Promise<boolean> {
    const user = await this.dal.findById(id);
    return user?.role === 'admin';
  }

  /**
   * Authenticated password change in local mode. Local sessions are stateless HMAC tokens, so old
   * sessions cannot be revoked here; they expire on their own. Dev runs remote mode, where the
   * security service revokes the user's other sessions on change.
   */
  async changePassword(userId: number, raw: ChangePasswordInput): Promise<void> {
    const user = await this.dal.findById(userId);
    if (!user) throw new UnauthorizedException('נדרשת התחברות');
    if (!verifyPassword(raw.currentPassword, user.passwordHash)) {
      throw new UnauthorizedException('הסיסמה הנוכחית שגויה');
    }
    await this.dal.withAuthWriteLock(async (users) => {
      await users.update({ id: user.id }, { passwordHash: hashPassword(raw.newPassword), mustChangePassword: false, failedAttempts: 0, lockedUntil: null });
    });
  }

  /** DB-driven mode: warm instances converge within the helpers' TTL cache. */
  isRemoteMode(): Promise<boolean> {
    return remoteAuthMode(this.dal.dataSource);
  }

  /** Uncached control-row read for fail-closed local acceptance gates. */
  localAcceptanceAllowed(): Promise<boolean> {
    return localAcceptanceAllowed(this.dal.dataSource);
  }
}
