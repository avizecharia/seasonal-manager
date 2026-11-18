import { useChangePasswordForm } from '../../Hooks/Auth/Auth.controll';

/**
 * Non-skippable forced password replacement for admin-created users: the server blocks every
 * other API path with 403 while mustChangePassword is set, so this screen is the whole app
 * until the password is replaced. Logout stays reachable.
 */
export function ForcedChangePassword({ onChanged, onSignOut }: { onChanged: () => void; onSignOut: () => void }) {
  const { values, errors, busy, setField, onSubmit } = useChangePasswordForm(onChanged);
  return (
    <main className="container">
      <form className="form" onSubmit={onSubmit} noValidate>
        <h2>החלפת סיסמה</h2>
        <p>קיבלת סיסמה זמנית מהמנהל. כדי להמשיך, יש לבחור סיסמה חדשה.</p>
        <label>סיסמה נוכחית
          <input type="password" autoComplete="current-password" value={values.currentPassword} onChange={(e) => setField('currentPassword', e.target.value)} />
        </label>
        <label>סיסמה חדשה
          <input type="password" autoComplete="new-password" value={values.newPassword} onChange={(e) => setField('newPassword', e.target.value)} />
        </label>
        <label>אימות סיסמה חדשה
          <input type="password" autoComplete="new-password" value={values.confirmPassword} onChange={(e) => setField('confirmPassword', e.target.value)} />
        </label>
        {errors.length > 0 && <ul className="errors" role="alert">{errors.map((message) => <li key={message}>{message}</li>)}</ul>}
        <button type="submit" className="primary" disabled={busy}>{busy ? 'רגע...' : 'שמור סיסמה'}</button>
        <button type="button" className="link" onClick={onSignOut}>התנתק</button>
      </form>
    </main>
  );
}
