import { AuthUser, ChangePasswordInput, Credentials, ForgotPasswordInput, ResetPasswordInput } from '@seasonal-manager/shared-types';
import { ApiError, postJson } from '@seasonal-manager/client-utils';
import { AUTH_API } from './Auth.route';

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

export const postLogin = (credentials: Credentials) => postJson<AuthUser>(`${AUTH_API}/login`, credentials);

/** Admin-only user creation; the new user must replace this temporary password on first login. */
export const postCreateUser = (credentials: Credentials) => postJson<AuthUser>(`${AUTH_API}/signup`, credentials);

/** The server verifies the current password and revokes the user's other sessions; this session stays valid. */
export const postChangePassword = async (input: ChangePasswordInput): Promise<void> => {
  const res = await fetch(`${AUTH_API}/change-password`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    throw new ApiError(data.message ?? 'שינוי הסיסמה נכשל');
  }
};

export interface MailStatus { state: string; since: number | null; lastOkAt: number | null; pausedUntil: number | null; configured: boolean }

/** Admin-only; any failure reads as "no alert" so a flaky status call never blocks the app. */
export const getMailStatus = async (): Promise<MailStatus | null> => {
  try {
    const res = await fetch(`${AUTH_API}/mail-status`);
    return res.ok ? ((await res.json()) as MailStatus) : null;
  } catch {
    return null;
  }
};

/** Anonymous recovery request; the server answers 204 whether or not the email is registered. */
export const postForgotPassword = async (input: ForgotPasswordInput): Promise<void> => {
  const res = await fetch(`${AUTH_API}/forgot-password`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    throw new ApiError(data.message ?? 'שליחת הקישור נכשלה, נסו שוב בעוד רגע');
  }
};

/** Redeems the emailed token with the chosen new password. */
export const postResetPassword = async (input: ResetPasswordInput): Promise<void> => {
  const res = await fetch(`${AUTH_API}/reset-password`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    throw new ApiError(data.message ?? 'איפוס הסיסמה נכשל');
  }
};

/** Throws unless the server actually confirmed the logout - a silent 2xx-less failure must not read as signed out. */
export const postLogout = async (): Promise<void> => {
  const res = await fetch(`${AUTH_API}/logout`, { method: 'POST' });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    throw new ApiError(data.message ?? 'ההתנתקות נכשלה');
  }
};

export const postProfile = async (name: string): Promise<AuthUser> => {
  const res = await fetch(`${AUTH_API}/profile`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-profile-request': '1' }, body: JSON.stringify({ name }) });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data.message ?? 'לא ניתן לאשר את השמירה. רעננו את הפרטים לפני ניסיון נוסף');
  }
  return res.json();
};
