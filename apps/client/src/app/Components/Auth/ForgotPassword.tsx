import { useState } from 'react';
import { useForgotPasswordForm } from '../../Hooks/Auth/Auth.controll';

/** Anonymous reset-link request. The confirmation is deliberately identical whether or not the email is registered. */
export function ForgotPassword({ onBack }: { onBack: () => void }) {
  const [sent, setSent] = useState(false);
  const { email, errors, busy, setEmail, onSubmit } = useForgotPasswordForm(() => setSent(true));
  if (sent) {
    return (
      <main className="container">
        <div className="form">
          <h2>שחזור סיסמה</h2>
          <p>אם האימייל רשום במערכת, נשלח אליו קישור לאיפוס הסיסמה. הקישור תקף ל-30 דקות.</p>
          <button type="button" className="link" onClick={onBack}>חזרה לכניסה</button>
        </div>
      </main>
    );
  }
  return (
    <main className="container">
      <form className="form" onSubmit={onSubmit} noValidate>
        <h2>שחזור סיסמה</h2>
        <p>אם האימייל רשום במערכת, נשלח אליו קישור לאיפוס הסיסמה.</p>
        <label>אימייל
          <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {errors.length > 0 && <ul className="errors" role="alert">{errors.map((message) => <li key={message}>{message}</li>)}</ul>}
        <button type="submit" className="primary" disabled={busy}>{busy ? 'רגע...' : 'שלח קישור'}</button>
        <button type="button" className="link" onClick={onBack}>חזרה לכניסה</button>
      </form>
    </main>
  );
}
