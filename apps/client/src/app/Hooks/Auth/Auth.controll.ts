import { FormEvent, useEffect, useRef, useState } from 'react';
import { AuthUser, ChangePasswordInput, Credentials, ForgotPasswordInput, ResetPasswordInput, changePasswordSchema, credentialsSchema, forgotPasswordSchema, resetPasswordSchema, JOI_OPTIONS, toHebrewErrors } from '@seasonal-manager/shared-types';
import { ApiError, UNAUTHORIZED_EVENT } from '@seasonal-manager/client-utils';
import { changePassword, createUser, fetchMe, forgotPassword, login, logout, resetPassword } from '../../Services/Auth/Auth.servise';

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

/** One-shot credential form state shared by login and the admin's new-user form. */
function useCredentialsForm(submit: (credentials: Credentials) => Promise<void>) {
  const [values, setValues] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // Synchronous guard: two submits in the same tick (double Enter / double click) must not
  // both reach the server - React state updates too late to catch that.
  const busyRef = useRef(false);

  const setField = (field: 'email' | 'password', value: string) => setValues((current) => ({ ...current, [field]: value }));

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busyRef.current) return;
    const credentials = { email: values.email.trim().toLowerCase(), password: values.password };
    const { error } = credentialsSchema.validate(credentials, JOI_OPTIONS);
    if (error) return setErrors(toHebrewErrors(error));
    setErrors([]);
    busyRef.current = true;
    setBusy(true);
    try {
      await submit(credentials);
    } catch (err) {
      setErrors(err instanceof ApiError && err.errors.length ? err.errors : [(err as Error).message || 'שגיאה']);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return { values, errors, busy, setField, onSubmit };
}

export function useLoginForm(onAuthenticated: (user: AuthUser) => void) {
  return useCredentialsForm(async (credentials) => onAuthenticated(await login(credentials)));
}

export function useNewUserForm(onCreated: (user: AuthUser) => void) {
  return useCredentialsForm(async (credentials) => onCreated(await createUser(credentials)));
}

export function useChangePasswordForm(onChanged: () => void) {
  const [values, setValues] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const setField = (field: 'currentPassword' | 'newPassword' | 'confirmPassword', value: string) =>
    setValues((current) => ({ ...current, [field]: value }));

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busyRef.current) return;
    const input: ChangePasswordInput = { currentPassword: values.currentPassword, newPassword: values.newPassword };
    const { error } = changePasswordSchema.validate(input, JOI_OPTIONS);
    if (error) return setErrors(toHebrewErrors(error));
    if (values.newPassword !== values.confirmPassword) return setErrors(['הסיסמאות החדשות אינן זהות']);
    setErrors([]);
    busyRef.current = true;
    setBusy(true);
    try {
      await changePassword(input);
      onChanged();
    } catch (err) {
      setErrors(err instanceof ApiError && err.errors.length ? err.errors : [(err as Error).message || 'שגיאה']);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return { values, errors, busy, setField, onSubmit };
}

/** Anonymous reset-link request. The server answers identically for registered and unknown emails. */
export function useForgotPasswordForm(onSent: () => void) {
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busyRef.current) return;
    const input: ForgotPasswordInput = { email: email.trim().toLowerCase() };
    const { error } = forgotPasswordSchema.validate(input, JOI_OPTIONS);
    if (error) return setErrors(toHebrewErrors(error));
    setErrors([]);
    busyRef.current = true;
    setBusy(true);
    try {
      await forgotPassword(input);
      onSent();
    } catch (err) {
      setErrors(err instanceof ApiError && err.errors.length ? err.errors : [(err as Error).message || 'שגיאה']);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return { email, errors, busy, setEmail, onSubmit };
}

/** Redeems the emailed token with a new password; the token is spent only on this explicit submit. */
export function useResetPasswordForm(token: string, onChanged: () => void) {
  const [values, setValues] = useState({ newPassword: '', confirmPassword: '' });
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const setField = (field: 'newPassword' | 'confirmPassword', value: string) =>
    setValues((current) => ({ ...current, [field]: value }));

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busyRef.current) return;
    const input: ResetPasswordInput = { token, newPassword: values.newPassword };
    const { error } = resetPasswordSchema.validate(input, JOI_OPTIONS);
    if (error) return setErrors(toHebrewErrors(error));
    if (values.newPassword !== values.confirmPassword) return setErrors(['הסיסמאות החדשות אינן זהות']);
    setErrors([]);
    busyRef.current = true;
    setBusy(true);
    try {
      await resetPassword(input);
      onChanged();
    } catch (err) {
      setErrors(err instanceof ApiError && err.errors.length ? err.errors : [(err as Error).message || 'שגיאה']);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return { values, errors, busy, setField, onSubmit };
}
