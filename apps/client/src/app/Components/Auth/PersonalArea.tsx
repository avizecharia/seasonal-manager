import { AuthUser } from '@seasonal-manager/shared-types';
import { useProfileForm } from '../../Hooks/Auth/Profile.controll';
import { ChangePasswordForm } from './ChangePasswordForm';

export function PersonalArea({ user, onSaved, onPasswordChanged }: { user: AuthUser; onSaved: (user: AuthUser) => void; onPasswordChanged: () => void }) {
  const { name, setName, busy, uncertain, error, notice, setNotice, save, refresh } = useProfileForm(user, onSaved);
  return <div className="personal-area" dir="rtl">
    <section aria-label="פרטי המשתמש">
      <p>אימייל: <bdi className="profile-email">{user.email}</bdi></p>
      {user.role === 'admin' && <p className="profile-admin">מנהל מערכת</p>}
      <form className="form" onSubmit={save} noValidate>
        <label>שם<input name="name" autoComplete="name" value={name} maxLength={100} disabled={busy} onChange={e => { setName(e.target.value); setNotice(''); }} /></label>
        {!user.name && <p>עדיין לא הוזן שם</p>}
        <button type="submit" className="primary" disabled={busy || uncertain}>{busy ? 'שומר...' : 'שמור שם'}</button>
      </form>
      {uncertain && <button type="button" disabled={busy} onClick={() => void refresh()}>רענן פרטים לפני ניסיון נוסף</button>}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </section>
    <section aria-label="שינוי סיסמה"><h3>שינוי סיסמה</h3><ChangePasswordForm onChanged={onPasswordChanged} /></section>
  </div>;
}
