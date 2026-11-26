import { useEffect, useState } from 'react';
import { fetchMailStatus } from '../../Services/Auth/Auth.servise';
import type { MailStatus } from '../../Services/Auth/Auth.dal';

const clock = (ms: number) => new Date(ms).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });

/** The one-line message for an unhealthy sender; null when healthy, unknown or not configured. */
export function mailerAlertText(s: MailStatus | null): string | null {
  if (!s || !s.configured) return null;
  if (s.state === 'token_dead') return 'שליחת מיילי שחזור סיסמה מושבתת: הרשאת השליחה נדחתה. משתמשים לא יקבלו קישור שחזור עד לתיקון.';
  if (s.state === 'rate_limited') return `שליחת מיילי שחזור סיסמה מושהית זמנית${s.pausedUntil ? ` עד ${clock(s.pausedUntil)}` : ''}.`;
  return null;
}

/** Admin-only alert strip under the header. Renders nothing unless the sender is blocked or paused. */
export function MailerAlert({ enabled }: { enabled: boolean }) {
  const [status, setStatus] = useState<MailStatus | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    fetchMailStatus().then((s) => { if (live) setStatus(s); });
    return () => { live = false; };
  }, [enabled]);
  const text = enabled ? mailerAlertText(status) : null;
  return text ? <div className="notice warn" role="alert">{text}</div> : null;
}
