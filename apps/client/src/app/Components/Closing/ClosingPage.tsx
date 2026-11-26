import { Season } from '@seasonal-manager/shared-types';
import { formatMoney } from '@seasonal-manager/client-utils';
import { useClosing } from '../../Hooks/Closing/Closing.controll';
import { ACTION_LABELS, itemText, resultText } from '../../Helpers/Closing/Closing.helpers';

export function ClosingPage({ season }: { season: Season }) {
  const { proposal, error, selected, errors, saving, result, approve, toggle, selectAll } = useClosing(season.id);
  return (
    <section>
      <h2>סגירת עונה - {season.name}</h2>
      {error && <div className="status error">שגיאה בטעינת המלאי לסגירה</div>}
      {!error && proposal === null && <div className="status">טוען...</div>}
      {result && <div className="notice" role="status">{resultText(result)}</div>}
      {proposal && proposal.items.length === 0 && <div className="status">אין מלאי פתוח לסגירה בעונה הזו</div>}
      {proposal && proposal.items.length > 0 && (
        <div className="form" role="region" aria-label="סגירת עונה">
          <p>כל מה שלא נמכר נשאר כאן. מוצר שמסומן 'עובר לעונה הבא' נשמר ל{proposal.nextSeasonName}{proposal.nextSeasonExists ? '' : ' (העונה תיווצר באישור)'}, מוצר שלא מסומן נרשם כהפסד ויוצא מהמלאי, קונסיגנציה נזרקת. הסגירה של כל קרטון שסומן סופית ולא ניתן לבטל אותה. שום דבר לא קורה בלי סימון ואישור.</p>
          {proposal.items.map((item) => (
            <label className="inline" key={item.boxId}>
              <input type="checkbox" checked={selected.includes(item.boxId)} onChange={() => toggle(item.boxId)} />
              {` ${itemText(item)} - ${ACTION_LABELS[item.action]}${item.lossAmount > 0 ? ` (${formatMoney(item.lossAmount)})` : ''}`}
            </label>
          ))}
          {errors.length > 0 && <ul className="errors" role="alert">{errors.map((message) => <li key={message}>{message}</li>)}</ul>}
          <button type="button" className="link" onClick={selectAll}>בחר הכל</button>
          <button type="button" className="primary" disabled={saving || selected.length === 0} onClick={approve}>
            {saving ? 'סוגר...' : `אשר סגירה (${selected.length})`}
          </button>
        </div>
      )}
    </section>
  );
}
