import { fetchDueChecks } from '../../Payment/Service/Payment.servise';
import { reminderText } from '../../Expense/Helpers/Expense.helpers';
import { useExpenseReminders } from '../../Expense/Control/Expense.controll';
import { formatDate } from '../Helpers/Date.helpers';
import { formatMoney } from '../Helpers/Money.helpers';
import { useAsync } from '../Helpers/UseAsync';

export function AlertsBanner({ seasonId }: { seasonId: number }) {
  const expenses = useExpenseReminders(seasonId).data ?? [];
  const checks = useAsync(fetchDueChecks, []).data ?? [];
  if (expenses.length + checks.length === 0) return null;
  return (
    <div className="alerts" role="region" aria-label="התראות">
      {checks.map((c) => (
        <div className="alert" key={`check-${c.id}`}>
          {`צ'ק של ${c.customerName} על ${formatMoney(c.amount)} ממתין לפירעון ${reminderText(c.daysLeft)} (${formatDate(c.dueDate)})`}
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
