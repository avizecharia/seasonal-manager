import { ExpenseRow } from '@seasonal-manager/shared-types';
import { useExpenseEditForm } from '../../Hooks/Expense/Expense.controll';

export function ExpenseEditForm({ expense, onSaved }: { expense: ExpenseRow; onSaved: () => void }) {
  const { values, errors, saving, setField, submit } = useExpenseEditForm(expense, onSaved);
  return (
    <form className="form" onSubmit={submit} noValidate>
      <label>תיאור
        <input value={values.description} onChange={(e) => setField('description', e.target.value)} />
      </label>
      <label>סכום (₪)
        <input inputMode="decimal" value={values.amount} onChange={(e) => setField('amount', e.target.value)} />
      </label>
      <label>תאריך
        <input type="date" value={values.spentAt} onChange={(e) => setField('spentAt', e.target.value)} />
      </label>
      {errors.length > 0 && <ul className="errors" role="alert">{errors.map((message) => <li key={message}>{message}</li>)}</ul>}
      <button type="submit" className="primary" disabled={saving}>{saving ? 'שומר...' : 'שמור שינויים'}</button>
    </form>
  );
}
