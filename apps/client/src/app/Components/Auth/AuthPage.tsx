import { useState } from 'react';
import { AuthUser } from '@seasonal-manager/shared-types';
import { useLoginForm } from '../../Hooks/Auth/Auth.controll';
import { ForgotPassword } from './ForgotPassword';

/** Login only: new users are created by an admin from inside the app. */
export function AuthPage({ onAuthenticated }: { onAuthenticated: (user: AuthUser) => void }) {
  const { values, errors, busy, setField, onSubmit } = useLoginForm(onAuthenticated);
  const [recovering, setRecovering] = useState(false);
  if (recovering) return <ForgotPassword onBack={() => setRecovering(false)} />;
  return (
    <main className="container">
      <form className="form" onSubmit={onSubmit} noValidate>
        <h2>כניסה</h2>
        <label>אימייל
          <input type="email" autoComplete="email" value={values.email} onChange={(e) => setField('email', e.target.value)} />
        </label>
        <label>סיסמה
          <input type="password" autoComplete="current-password" value={values.password} onChange={(e) => setField('password', e.target.value)} />
        </label>
        {errors.length > 0 && <ul className="errors" role="alert">{errors.map((message) => <li key={message}>{message}</li>)}</ul>}
        <button type="submit" className="primary" disabled={busy}>{busy ? 'רגע...' : 'כניסה'}</button>
        <button type="button" className="link" onClick={() => setRecovering(true)}>שכחתי סיסמה</button>
      </form>
    </main>
  );
}
