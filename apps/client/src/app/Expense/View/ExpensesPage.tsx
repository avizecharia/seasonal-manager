import { Season } from '@seasonal-manager/shared-types';
import { useExpenses } from '../Control/Expense.controll';
import { CarryOverPanel } from './CarryOverPanel';
import { ExpenseForm } from './ExpenseForm';
import { ExpenseTable } from './ExpenseTable';

export function ExpensesPage({ season }: { season: Season }) {
  const { expenses, proposal, error, reload } = useExpenses(season.id);
  return (
    <section>
      <h2>הוצאות - {season.name}</h2>
      {error && <div className="status error">שגיאה בטעינת ההוצאות</div>}
      {!error && expenses === null && <div className="status">טוען...</div>}
      {proposal && <CarryOverPanel key={proposal.items.length} seasonId={season.id} proposal={proposal} onApproved={reload} />}
      {expenses && <ExpenseTable expenses={expenses} />}
      <ExpenseForm seasonId={season.id} onCreated={reload} />
    </section>
  );
}
