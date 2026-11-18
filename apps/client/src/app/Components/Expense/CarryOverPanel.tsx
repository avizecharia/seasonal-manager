import { ExpenseCarryOverProposal } from '@seasonal-manager/shared-types';
import { formatDate } from '@seasonal-manager/client-utils';
import { formatMoney } from '@seasonal-manager/client-utils';
import { useCarryOver } from '../../Hooks/Expense/Expense.controll';

export function CarryOverPanel({ seasonId, proposal, onApproved }: { seasonId: number; proposal: ExpenseCarryOverProposal; onApproved: () => void }) {
  const { selected, errors, saving, toggle, selectAll, approve } = useCarryOver(seasonId, proposal.items.map((i) => i.sourceId), onApproved);
  if (proposal.items.length === 0) return null;
  return (
    <div className="form" role="region" aria-label="העברת הוצאות מהעונה הקודמת">
      <h3>הוצאות מ{proposal.fromSeasonName}: להעביר לעונה הזו?</h3>
      <p>סמן את ההוצאות שרוצים להעביר. שום דבר לא יועבר בלי אישור. התאריך המוצע הוא שנה קדימה.</p>
      {proposal.items.map((item) => (
        <label className="inline" key={item.sourceId}>
          <input type="checkbox" checked={selected.includes(item.sourceId)} onChange={() => toggle(item.sourceId)} />
          {` ${item.description} - ${formatMoney(item.amount)} - ${formatDate(item.spentAt)} ← ${formatDate(item.proposedDate)}`}
        </label>
      ))}
      {errors.length > 0 && <ul className="errors" role="alert">{errors.map((message) => <li key={message}>{message}</li>)}</ul>}
      <button type="button" className="link" onClick={selectAll}>בחר הכל</button>
      <button type="button" className="primary" disabled={saving || selected.length === 0} onClick={approve}>
        {saving ? 'מעביר...' : `אשר והעבר (${selected.length})`}
      </button>
    </div>
  );
}

