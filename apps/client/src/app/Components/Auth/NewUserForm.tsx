import { AuthUser } from '@seasonal-manager/shared-types';
import { useNewUserForm } from '../../Hooks/Auth/Auth.controll';

/**
 * Admin-only user creation. The admin picks a temporary password; the new user is forced to
 * replace it on first login. Role is server-assigned ('user') - the form cannot elevate.
 */
export function NewUserForm({ onCreated }: { onCreated: (user: AuthUser) => void }) {
  const { values, errors, busy, setField, onSubmit } = useNewUserForm(onCreated);
  return (
    <form className="form" onSubmit={onSubmit} noValidate>
      <label>אימייל
        <input type="email" autoComplete="off" value={values.email} onChange={(e) => setField('email', e.target.value)} />
      </label>
      <label>סיסמה זמנית
        <input type="password" autoComplete="new-password" value={values.password} onChange={(e) => setField('password', e.target.value)} />
      </label>
      {errors.length > 0 && <ul className="errors" role="alert">{errors.map((message) => <li key={message}>{message}</li>)}</ul>}
      <button type="submit" className="primary" disabled={busy}>{busy ? 'רגע...' : 'צור משתמש'}</button>
    </form>
  );
}
