import { FormEvent, useEffect, useState } from 'react';
import { AuthUser, credentialsSchema, JOI_OPTIONS, toHebrewErrors } from '@seasonal-manager/shared-types';
import { ApiError, UNAUTHORIZED_EVENT } from '@seasonal-manager/client-utils';
import { authenticate, fetchMe, logout } from '../Service/Auth.servise';

export function useAuth() {
  const [user, setUser] = useState<AuthUser | null | undefined>(undefined);

  useEffect(() => {
    fetchMe().then(setUser, () => setUser(null));
    const expired = () => setUser(null);
    window.addEventListener(UNAUTHORIZED_EVENT, expired);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, expired);
  }, []);

  const signOut = async () => {
    await logout();
    setUser(null);
  };

  return { user, setUser, signOut };
}

export function useAuthForm(onAuthenticated: (user: AuthUser) => void) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [values, setValues] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const setField = (field: 'email' | 'password', value: string) => setValues((current) => ({ ...current, [field]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const { error } = credentialsSchema.validate({ email: values.email.trim().toLowerCase(), password: values.password }, JOI_OPTIONS);
    if (error) return setErrors(toHebrewErrors(error));
    setErrors([]);
    setBusy(true);
    try {
      onAuthenticated(await authenticate(mode, { email: values.email.trim().toLowerCase(), password: values.password }));
    } catch (err) {
      setErrors(err instanceof ApiError && err.errors.length ? err.errors : [(err as Error).message || 'שגיאה']);
    } finally {
      setBusy(false);
    }
  }

  return { mode, setMode, values, errors, busy, setField, submit };
}

