import { useChangePasswordForm } from '../../Hooks/Auth/Auth.controll';

/** Voluntary password change, available to every signed-in user from the header popup. */
export function ChangePasswordForm({ onChanged }: { onChanged: () => void }) {
  const { values, errors, busy, setField, onSubmit } = useChangePasswordForm(onChanged);
  return (
    <form className="form" onSubmit={onSubmit} noValidate>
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
    </form>
  );
}
