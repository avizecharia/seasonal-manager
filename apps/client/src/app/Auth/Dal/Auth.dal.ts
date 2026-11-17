import { AuthUser, Credentials } from '@seasonal-manager/shared-types';
import { ApiError, postJson } from '@seasonal-manager/client-utils';
import { AUTH_API } from '../Route/Auth.route';

export async function getMe(): Promise<AuthUser | null> {
  const res = await fetch(`${AUTH_API}/me`);
  return res.ok ? res.json() : null;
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
