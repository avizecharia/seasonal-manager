import { FormEvent, useEffect, useRef, useState } from 'react';
import { AuthUser, credentialsSchema, JOI_OPTIONS, toHebrewErrors } from '@seasonal-manager/shared-types';
import { ApiError, UNAUTHORIZED_EVENT } from '@seasonal-manager/client-utils';
import { authenticate, fetchMe, logout } from '../../Services/Auth/Auth.servise';

export function useAuth() {
  const [user, setUser] = useState<AuthUser | null | undefined>(undefined);

  useEffect(() => {
    fetchMe().then(setUser, () => setUser(null));
    const expired = () => setUser(null);
    window.addEventListener(UNAUTHORIZED_EVENT, expired);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, expired);
  }, []);

  const signOut = async () => {
    try {
      await logout();
      setUser(null);
    } catch {
      // The server session was not revoked - say so visibly instead of failing silently.
      window.alert('ההתנתקות נכשלה. נסו שוב בעוד רגע');
    }
  };

  return { user, setUser, signOut };
}

export function useAuthForm(onAuthenticated: (user: AuthUser) => void) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [values, setValues] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // Synchronous guard: two submits in the same tick (double Enter / double click) must not
  // both reach authenticate - React state updates too late to catch that.
  const busyRef = useRef(false);

  const setField = (field: 'email' | 'password', value: string) => setValues((current) => ({ ...current, [field]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busyRef.current) return;
    const { error } = credentialsSchema.validate({ email: values.email.trim().toLowerCase(), password: values.password }, JOI_OPTIONS);
    if (error) return setErrors(toHebrewErrors(error));
    setErrors([]);
    busyRef.current = true;
    setBusy(true);
    try {
      onAuthenticated(await authenticate(mode, { email: values.email.trim().toLowerCase(), password: values.password }));
    } catch (err) {
      setErrors(err instanceof ApiError && err.errors.length ? err.errors : [(err as Error).message || 'שגיאה']);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return { mode, setMode, values, errors, busy, setField, submit };
}
