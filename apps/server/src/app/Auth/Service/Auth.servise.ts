import { ConflictException, HttpException, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthUser, Credentials } from '@seasonal-manager/shared-types';
import { AuthDal } from '../Dal/Auth.dal';
import { LOCK_MINUTES, MAX_FAILED_ATTEMPTS, hashPassword, signSession, verifyPassword } from '../Helpers/Auth.helpers';

const WRONG = 'אימייל או סיסמה שגויים';

@Injectable()
export class AuthService {
  constructor(private readonly dal: AuthDal) {}

  async signup(raw: Credentials): Promise<{ user: AuthUser; token: string }> {
    const input = { ...raw, email: raw.email.trim().toLowerCase() };
    if (await this.dal.findByEmail(input.email)) throw new ConflictException('כבר קיים משתמש עם האימייל הזה');
    const user = await this.dal.create(input.email, hashPassword(input.password));
    return { user: { id: user.id, email: user.email }, token: signSession(user.id) };
  }

  async login(raw: Credentials): Promise<{ user: AuthUser; token: string }> {
    const input = { ...raw, email: raw.email.trim().toLowerCase() };
    const user = await this.dal.findByEmail(input.email);
    if (!user) {
      hashPassword(input.password);
      throw new UnauthorizedException(WRONG);
    }
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) throw new HttpException('יותר מדי ניסיונות. נסו שוב בעוד כמה דקות', 429);
    if (!verifyPassword(input.password, user.passwordHash)) {
      const failed = user.failedAttempts + 1;
      const lock = failed >= MAX_FAILED_ATTEMPTS ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null;
      await this.dal.recordFailure(user.id, lock ? 0 : failed, lock);
      throw new UnauthorizedException(WRONG);
    }
    await this.dal.clearFailures(user.id);
    return { user: { id: user.id, email: user.email }, token: signSession(user.id) };
  }

  async me(id: number): Promise<AuthUser> {
    const user = await this.dal.findById(id);
    if (!user) throw new UnauthorizedException('נדרשת התחברות');
    return { id: user.id, email: user.email };
  }
}
