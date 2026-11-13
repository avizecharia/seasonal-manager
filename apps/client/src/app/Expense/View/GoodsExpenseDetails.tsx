import { Link } from 'react-router-dom';
import { ExpenseRow } from '@seasonal-manager/shared-types';
import { formatDate, formatMoney } from '@seasonal-manager/client-utils';
import { PURCHASES_PATH } from '../../Transactions/Purchase/Route/Purchase.route';

export function GoodsExpenseDetails({ expense, seasonId }: { expense: ExpenseRow; seasonId: number }) {
  return (
    <div className="purchase-details">
      <div className="row"><span>תיאור</span><span>{expense.description}</span></div>
      <div className="row"><span>תאריך קבלה</span><span>{formatDate(expense.spentAt)}</span></div>
      <div className="row"><span>סכום</span><span>{formatMoney(expense.amount)}</span></div>
      <p className="help-text">הוצאת סחורה נוצרת אוטומטית מהרכישה (יחידות שהגיעו x עלות ליחידה), ולכן אי אפשר לערוך אותה כאן. כך הסכום בהוצאות, בסיכום ובחוב לספק נשאר זהה.</p>
      <Link to={PURCHASES_PATH(seasonId)} className="primary-link">לרכישות</Link>
    </div>
  );
}
