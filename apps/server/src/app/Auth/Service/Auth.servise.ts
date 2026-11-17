import { ConflictException, HttpException, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthUser, Credentials } from '@seasonal-manager/shared-types';
import { AuthDal } from '../Dal/Auth.dal';
import { LOCK_MINUTES, MAX_FAILED_ATTEMPTS, hashPassword, localAcceptanceAllowed, remoteAuthMode, signSession, verifyPassword } from '../Helpers/Auth.helpers';

const WRONG = 'אימייל או סיסמה שגויים';

@Injectable()
export class AuthService {
  constructor(private readonly dal: AuthDal) {}

  async signup(raw: Credentials): Promise<{ user: AuthUser; token: string }> {
    const input = { ...raw, email: raw.email.trim().toLowerCase() };
    return this.dal.withAuthWriteLock(async (users) => {
      if (await users.findOneBy({ email: input.email })) throw new ConflictException('כבר קיים משתמש עם האימייל הזה');
      const user = await users.save(users.create({ email: input.email, passwordHash: hashPassword(input.password) }));
      return { user: { id: user.id, email: user.email }, token: signSession(user.id) };
    });
  }

  async login(raw: Credentials): Promise<{ user: AuthUser; token: string }> {
    const input = { ...raw, email: raw.email.trim().toLowerCase() };
    // Failure bookkeeping must COMMIT before the error is thrown - throwing inside the
    // transaction would roll back the very failedAttempts/lock write it records.
    const result = await this.dal.withAuthWriteLock(async (users) => {
      const user = await users.findOneBy({ email: input.email });
      if (!user) return { kind: 'unknown' as const };
      if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) return { kind: 'locked' as const };
      if (!verifyPassword(input.password, user.passwordHash)) {
        const failed = user.failedAttempts + 1;
        const lock = failed >= MAX_FAILED_ATTEMPTS ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null;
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
    return { user: { id: result.user.id, email: result.user.email }, token: signSession(result.user.id) };
  }

  async me(id: number): Promise<AuthUser> {
    const user = await this.dal.findById(id);
    if (!user) throw new UnauthorizedException('נדרשת התחברות');
    return { id: user.id, email: user.email };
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
