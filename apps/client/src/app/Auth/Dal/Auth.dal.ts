import { AuthUser, Credentials } from '@seasonal-manager/shared-types';
import { ApiError, postJson } from '@seasonal-manager/client-utils';
import { AUTH_API } from '../Route/Auth.route';

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Session resume is read-only, so one bounded retry is safe: a cold security service can 503
    the first /me while it boots, and a live session must not read as signed-out for that.
    401 still means signed out. Login/signup/logout are NOT auto-retried (a timed-out request
    may have committed server-side); the user retries those manually after the honest message.
    While retrying, `user` stays undefined (the existing loading state). */
export async function getMe(): Promise<AuthUser | null> {
  for (const first of [true, false]) {
    try {
      const res = await fetch(`${AUTH_API}/me`);
      if (first && res.status === 503) {
        await sleep(3000);
        continue;
      }
      return res.ok ? res.json() : null;
    } catch {
      if (!first) return null;
      await sleep(3000);
    }
  }
  return null;
}

export const postAuth = (mode: 'login' | 'signup', credentials: Credentials) => postJson<AuthUser>(`${AUTH_API}/${mode}`, credentials);

/** Throws unless the server actually confirmed the logout - a silent 2xx-less failure must not read as signed out. */
export const postLogout = async (): Promise<void> => {
  const res = await fetch(`${AUTH_API}/logout`, { method: 'POST' });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    throw new ApiError(data.message ?? 'ההתנתקות נכשלה');
  }
};

