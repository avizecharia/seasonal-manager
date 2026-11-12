import { ApiError } from '../http/Http';

export function messageOf(error: unknown, fallback = 'שגיאה בשמירה', includeMessage = true): string[] {
  if (error instanceof ApiError && error.errors.length) return error.errors;
  return [includeMessage && error instanceof Error && error.message ? error.message : fallback];
}
