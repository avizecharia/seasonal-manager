import { AsyncLocalStorage } from 'async_hooks';
import { UnauthorizedException } from '@nestjs/common';

const store = new AsyncLocalStorage<{ userId: number }>();

export const runAsUser = <T>(userId: number, work: () => T): T => store.run({ userId }, work);

export const currentUserId = (): number => {
  const ctx = store.getStore();
  if (!ctx) throw new UnauthorizedException('נדרשת התחברות');
  return ctx.userId;
};
