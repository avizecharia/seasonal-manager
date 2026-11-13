import { useState } from 'react';
import { ExpenseRow, Season } from '@seasonal-manager/shared-types';
import { EntityCreateFlow, Modal } from '@seasonal-manager/client-utils';
import { useExpenses } from '../Control/Expense.controll';
import { CarryOverPanel } from './CarryOverPanel';
import { ExpenseEditForm } from './ExpenseEditForm';
import { ExpenseForm } from './ExpenseForm';
import { GoodsExpenseDetails } from './GoodsExpenseDetails';
import { ExpenseTable } from './ExpenseTable';

export function ExpensesPage({ season }: { season: Season }) {
  const { expenses, proposal, error, reload } = useExpenses(season.id);
  const [selected, setSelected] = useState<ExpenseRow | null>(null);
  const [saved, setSaved] = useState(false);
  return (
    <section>
      <EntityCreateFlow
        heading={`הוצאות - ${season.name}`}
        addLabel="+ הוצאה חדשה"
        modalTitle="הוצאה חדשה"
        savedNotice="ההוצאה נשמרה בהצלחה ומופיעה ברשימה"
        onCreated={() => { setSaved(false); reload(); }}
        renderForm={(onCreated) => <ExpenseForm seasonId={season.id} onCreated={onCreated} />}
      />
      {saved && <div className="notice" role="status">ההוצאה עודכנה בהצלחה</div>}
      {error && <div className="status error">שגיאה בטעינת ההוצאות</div>}
      {!error && expenses === null && <div className="status">טוען...</div>}
      {proposal && <CarryOverPanel key={proposal.items.length} seasonId={season.id} proposal={proposal} onApproved={reload} />}
      {expenses && <ExpenseTable expenses={expenses} onSelect={(e) => { setSaved(false); setSelected(e); }} />}
      {selected && (
        <Modal title={selected.kind === 'goods' ? 'עריכת הוצאת סחורה' : 'עריכת הוצאה'} onClose={() => setSelected(null)}>
          {selected.kind === 'goods'
            ? <GoodsExpenseDetails expense={selected} seasonId={season.id} onSaved={() => { setSelected(null); setSaved(true); reload(); }} />
            : <ExpenseEditForm expense={selected} onSaved={() => { setSelected(null); setSaved(true); reload(); }} />}
        </Modal>
      )}
    </section>
  );
}

