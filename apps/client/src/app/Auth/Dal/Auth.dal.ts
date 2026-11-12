import { AuthUser, Credentials } from '@seasonal-manager/shared-types';
import { postJson } from '@seasonal-manager/client-utils';
import { AUTH_API } from '../Route/Auth.route';

export async function getMe(): Promise<AuthUser | null> {
  const res = await fetch(`${AUTH_API}/me`);
  return res.ok ? res.json() : null;
}

export const postAuth = (mode: 'login' | 'signup', credentials: Credentials) => postJson<AuthUser>(`${AUTH_API}/${mode}`, credentials);

export const postLogout = () => fetch(`${AUTH_API}/logout`, { method: 'POST' });

