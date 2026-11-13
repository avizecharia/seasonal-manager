import { Season } from '@seasonal-manager/shared-types';
import { EntityCreateFlow } from '@seasonal-manager/client-utils';
import { useExpenses } from '../Control/Expense.controll';
import { CarryOverPanel } from './CarryOverPanel';
import { ExpenseForm } from './ExpenseForm';
import { ExpenseTable } from './ExpenseTable';

export function ExpensesPage({ season }: { season: Season }) {
  const { expenses, proposal, error, reload } = useExpenses(season.id);
  return (
    <section>
      <EntityCreateFlow
        heading={`הוצאות - ${season.name}`}
        addLabel="+ הוצאה חדשה"
        modalTitle="הוצאה חדשה"
        savedNotice="ההוצאה נשמרה בהצלחה ומופיעה ברשימה"
        onCreated={reload}
        renderForm={(onCreated) => <ExpenseForm seasonId={season.id} onCreated={onCreated} />}
      />
      {error && <div className="status error">שגיאה בטעינת ההוצאות</div>}
      {!error && expenses === null && <div className="status">טוען...</div>}
      {proposal && <CarryOverPanel key={proposal.items.length} seasonId={season.id} proposal={proposal} onApproved={reload} />}
      {expenses && <ExpenseTable expenses={expenses} />}
    </section>
  );
}
