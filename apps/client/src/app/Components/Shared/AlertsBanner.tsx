import { fetchDueChecks } from '../../Services/Payment/Payment.servise';
import { useEffect, useState } from 'react';
import { reminderText } from '../../Helpers/Expense/Expense.helpers';
import { useExpenseReminders } from '../../Hooks/Expense/Expense.controll';
import { formatDate } from '@seasonal-manager/client-utils';
import { formatMoney } from '@seasonal-manager/client-utils';
import { useAsync } from '@seasonal-manager/client-utils';
import { ALERTS_CHANGED, checkAlertText } from '../../Helpers/Shared/Alerts.helpers';

export function AlertsBanner({ seasonId }: { seasonId: number }) {
  const expenses = useExpenseReminders(seasonId).data ?? [];
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    const onChange = () => setReloadKey((k) => k + 1);
    window.addEventListener(ALERTS_CHANGED, onChange);
    let day = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
    const onFocus = () => onChange();
    const timer = window.setInterval(() => {
      const current = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
      if (current !== day) { day = current; onChange(); }
    }, 60000);
    window.addEventListener('focus', onFocus);
    return () => { window.removeEventListener(ALERTS_CHANGED, onChange); window.removeEventListener('focus', onFocus); window.clearInterval(timer); };
  }, []);
  const checks = useAsync(fetchDueChecks, [reloadKey]).data ?? [];
  if (expenses.length + checks.length === 0) return null;
  return (
    <div className="alerts" role="region" aria-label="התראות">
      {checks.map((c) => (
        <div className="alert" key={`check-${c.id}`}>
          {c.direction === 'to_supplier'
            ? checkAlertText(`לספק ${c.partyName ?? ''}`, formatMoney(c.amount), c.daysLeft, formatDate(c.dueDate)).replace("צ'ק של לספק", "צ'ק שנמסר לספק")
            : checkAlertText(c.partyName ?? c.customerName, formatMoney(c.amount), c.daysLeft, formatDate(c.dueDate))}
        </div>
      ))}
      {expenses.map((e) => (
        <div className="alert" key={`expense-${e.sourceId}`}>
          {`הוצאה חוזרת צפויה ${reminderText(e.daysLeft)}: ${e.description}, כ-${formatMoney(e.amount)} (${formatDate(e.expectedDate)})`}
        </div>
      ))}
    </div>
  );
}
