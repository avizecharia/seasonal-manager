import { AuthUser } from '@seasonal-manager/shared-types';
import { useAuthForm } from '../../Hooks/Auth/Auth.controll';

export function AuthPage({ onAuthenticated }: { onAuthenticated: (user: AuthUser) => void }) {
  const { mode, setMode, values, errors, busy, setField, submit } = useAuthForm(onAuthenticated);
  const signup = mode === 'signup';
  return (
    <main className="container">
      <form className="form" onSubmit={submit} noValidate>
        <h2>{signup ? 'יצירת חשבון' : 'כניסה'}</h2>
        <label>אימייל
          <input type="email" autoComplete="email" value={values.email} onChange={(e) => setField('email', e.target.value)} />
        </label>
        <label>סיסמה
          <input type="password" autoComplete={signup ? 'new-password' : 'current-password'} value={values.password} onChange={(e) => setField('password', e.target.value)} />
        </label>
        {errors.length > 0 && <ul className="errors" role="alert">{errors.map((message) => <li key={message}>{message}</li>)}</ul>}
        <button type="submit" className="primary" disabled={busy}>{busy ? 'רגע...' : signup ? 'צור חשבון' : 'כניסה'}</button>
        <button type="button" className="link" onClick={() => setMode(signup ? 'login' : 'signup')}>
          {signup ? 'כבר יש לי חשבון' : 'אין לי חשבון, צור חשבון חדש'}
        </button>
      </form>
    </main>
  );
}
