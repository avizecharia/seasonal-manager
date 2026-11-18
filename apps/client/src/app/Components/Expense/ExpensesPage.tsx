import { useState } from 'react';
import { ExpenseRow, Season } from '@seasonal-manager/shared-types';
import { EntityCreateFlow, EntityDetailsFlow, Filterable, FilterField, formatDate, formatMoney } from '@seasonal-manager/client-utils';
import { useExpenses } from '../../Hooks/Expense/Expense.controll';
import { fetchExpenseDeletePreview, removeExpense, saveExpenseNotes, saveGoodsExpenseNotes } from '../../Services/Expense/Expense.servise';
import { CarryOverPanel } from './CarryOverPanel';
import { ExpenseEditForm } from './ExpenseEditForm';
import { ExpenseForm } from './ExpenseForm';
import { GoodsExpenseDetails } from './GoodsExpenseDetails';
import { ExpenseTable } from './ExpenseTable';

const expenseFilters: FilterField<ExpenseRow>[] = [
  { kind: 'text', key: 'description', label: 'תיאור', placeholder: 'תיאור ההוצאה...', text: (e) => e.description },
  { kind: 'select', key: 'kind', label: 'סוג הוצאה', allLabel: 'הכל', options: [{ value: 'goods', label: 'סחורה' }, { value: 'running', label: 'שוטפת' }], value: (e) => (e.kind === 'goods' ? 'goods' : 'running') },
  { kind: 'date', key: 'spentAt', label: 'תאריך', date: (e) => e.spentAt },
];

export function ExpensesPage({ season }: { season: Season }) {
  const { expenses, proposal, error, refreshError, reload, update } = useExpenses(season.id);
  const [selected, setSelected] = useState<ExpenseRow | null>(null);
  const [notice, setNotice] = useState('');
  const saved = (message: string) => {
    setSelected(null);
    setNotice(message);
    reload();
  };
  return (
    <section>
      <EntityCreateFlow
        heading={`הוצאות - ${season.name}`}
        addLabel="+ הוצאה חדשה"
        modalTitle="הוצאה חדשה"
        savedNotice="ההוצאה נשמרה בהצלחה ומופיעה ברשימה"
        onCreated={() => { setNotice(''); reload(); }}
        renderForm={(onCreated) => <ExpenseForm seasonId={season.id} onCreated={onCreated} />}
      />
      {notice && <div className="notice" role="status">{notice}</div>}
      {error && !expenses && <div className="status error">שגיאה בטעינת ההוצאות <button type="button" className="secondary" onClick={reload}>נסה שוב</button></div>}
      {refreshError && expenses && <div className="notice" role="status">הרשימה לא התרעננה - מוצגים הנתונים האחרונים <button type="button" className="link" onClick={reload}>נסה שוב</button></div>}
      {!error && expenses === null && <div className="status">טוען...</div>}
      {proposal && <CarryOverPanel key={proposal.items.length} seasonId={season.id} proposal={proposal} onApproved={reload} />}
      {expenses && (
        <Filterable rows={expenses} fields={expenseFilters}>
          {(rows) => <ExpenseTable expenses={rows} onSelect={(e) => { setNotice(''); setSelected(e); }} />}
        </Filterable>
      )}
      {selected && (
        <EntityDetailsFlow
          title={selected.kind === 'goods' ? `הוצאת סחורה - ${selected.description}` : `הוצאה - ${selected.description}`}
          onClose={() => setSelected(null)}
          view={
            <div className="details">
              <div className="row"><span>תיאור</span><span>{selected.description}</span></div>
              <div className="row"><span>תאריך</span><span>{formatDate(selected.spentAt)}</span></div>
              <div className="row"><span>סכום</span><span>{formatMoney(selected.amount)}</span></div>
              {selected.kind === 'goods' && <div className="row"><span>יחידות שהגיעו</span><span>{selected.itemCount ?? 0}</span></div>}
              {selected.kind === 'goods' && <div className="row"><span>עלות ליחידה</span><span>{formatMoney(selected.unitCost ?? 0)}</span></div>}
              {!!selected.carriedFromId && <div className="row"><span>מקור</span><span>הועברה מהעונה הקודמת</span></div>}
            </div>
          }
          edit={() =>
            selected.kind === 'goods'
              ? <GoodsExpenseDetails expense={selected} seasonId={season.id} onSaved={() => saved('ההוצאה עודכנה בהצלחה')} />
              : <ExpenseEditForm expense={selected} onSaved={() => saved('ההוצאה עודכנה בהצלחה')} />
          }
          deleteFlow={
            selected.kind === 'goods'
              ? undefined
              : {
                  entityName: `ההוצאה "${selected.description}"`,
                  preview: () => fetchExpenseDeletePreview(selected.id),
                  confirm: async () => {
                    await removeExpense(selected.id);
                    return { archived: false };
                  },
                  onDone: () => {
                    // The server confirmed the delete - remove the row now, so it can't look active even if the reload fails.
                    update((list) => list?.filter((e) => e.id !== selected.id) ?? list);
                    saved('ההוצאה נמחקה');
                  },
                }
          }
          notes={{
            value: selected.notes,
            save: (notes) => (selected.kind === 'goods' ? saveGoodsExpenseNotes(-selected.id, notes) : saveExpenseNotes(selected.id, notes)),
            onSaved: reload,
          }}
        />
      )}
    </section>
  );
}
