import { NotFoundException } from '@nestjs/common';

export function ensureOwned<T>(value: T | null | undefined | false, message: string): T {
  if (!value) throw new NotFoundException(message);
  return value;
}
