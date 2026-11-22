import { Link } from 'react-router-dom';
import { ExpenseRow } from '@seasonal-manager/shared-types';
import { formatDate, formatMoney } from '@seasonal-manager/client-utils';
import { PURCHASES_PATH } from '../../Shared/routes.config';
import { useGoodsCostForm } from '../../Hooks/Expense/Expense.controll';

export function GoodsExpenseDetails({ expense, seasonId, onSaved }: { expense: ExpenseRow; seasonId: number; onSaved: () => void }) {
  const { values, errors, saving, setField, submit } = useGoodsCostForm(expense, onSaved);
  const items = expense.itemCount ?? 0;
  const perBox = expense.boxPrice != null;
  const price = Number(values.unitCost);
  const boxes = expense.boxCount ?? 0;
  const preview = Number.isFinite(price) ? Math.round(price * (perBox ? boxes : items) * 100) / 100 : expense.amount;
  return (
    <form className="form purchase-details" onSubmit={submit} noValidate>
      <div className="row"><span>תיאור</span><span>{expense.description}</span></div>
      <div className="row"><span>תאריך קבלה</span><span>{formatDate(expense.spentAt)}</span></div>
      <div className="row"><span>יחידות שהגיעו</span><span>{items}</span></div>
      <label>{perBox ? 'מחיר לארגז (₪)' : 'עלות ליחידה (₪)'}
        <input inputMode="decimal" value={values.unitCost} onChange={(e) => setField('unitCost', e.target.value)} />
      </label>
      <div className="row"><span>סכום ההוצאה</span><span>{formatMoney(preview)}</span></div>
      <p className="help-text">הוצאת סחורה נוצרת מהרכישה ({perBox ? 'ארגזים שהגיעו x מחיר לארגז' : 'יחידות שהגיעו x עלות ליחידה'}). עדכון העלות מתעדכן ברכישה ובחוב לספק ובסיכום. מחירי המכירה לא משתנים.</p>
      {errors.length > 0 && <ul className="errors" role="alert">{errors.map((message) => <li key={message}>{message}</li>)}</ul>}
      <button type="submit" className="primary" disabled={saving}>{saving ? 'שומר...' : 'שמור שינויים'}</button>
      <Link to={PURCHASES_PATH(seasonId)} className="primary-link">לרכישות</Link>
    </form>
  );
}
