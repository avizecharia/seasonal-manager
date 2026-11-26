import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useResetPasswordForm } from '../../Hooks/Auth/Auth.controll';

/**
 * Landing page of the emailed recovery link. Opening the link never consumes the token (mail
 * scanners prefetch links): the token is spent only by an explicit new-password submit.
 */
export function ResetPasswordPage({ onDone }: { onDone?: () => void }) {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const [done, setDone] = useState(false);
  const { values, errors, busy, setField, onSubmit } = useResetPasswordForm(token, () => setDone(true));

  if (!token) {
    return (
      <main className="container">
        <div className="form">
          <h2>איפוס סיסמה</h2>
          <ul className="errors" role="alert"><li>קישור שחזור לא תקין. בקש קישור חדש ממסך הכניסה.</li></ul>
          <button type="button" className="link" onClick={() => { onDone?.(); navigate('/'); }}>חזרה לכניסה</button>
        </div>
      </main>
    );
  }
  if (done) {
    return (
      <main className="container">
        <div className="form">
          <h2>איפוס סיסמה</h2>
          <p>הסיסמה שונתה בהצלחה. עכשיו אפשר להתחבר עם הסיסמה החדשה.</p>
          <button type="button" className="primary" onClick={() => { onDone?.(); navigate('/'); }}>לכניסה</button>
        </div>
      </main>
    );
  }
  return (
    <main className="container">
      <form className="form" onSubmit={onSubmit} noValidate>
        <h2>איפוס סיסמה</h2>
        <label>סיסמה חדשה
          <input type="password" autoComplete="new-password" value={values.newPassword} onChange={(e) => setField('newPassword', e.target.value)} />
        </label>
        <label>אימות סיסמה חדשה
          <input type="password" autoComplete="new-password" value={values.confirmPassword} onChange={(e) => setField('confirmPassword', e.target.value)} />
        </label>
        {errors.length > 0 && <ul className="errors" role="alert">{errors.map((message) => <li key={message}>{message}</li>)}</ul>}
        <button type="submit" className="primary" disabled={busy}>{busy ? 'רגע...' : 'שמור סיסמה'}</button>
      </form>
    </main>
  );
}
