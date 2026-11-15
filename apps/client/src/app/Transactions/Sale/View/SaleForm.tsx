import { CreatedSale, SaleMode, Season } from '@seasonal-manager/shared-types';
import { ComboBox } from '@seasonal-manager/client-utils';
import { formatMoney } from '@seasonal-manager/client-utils';
import { useSaleForm } from '../Control/Sale.controll';
import { lastCostOf, saleTotal, stockGroupLabel } from '../Helpers/Sale.helpers';
import { MissingPrereq } from '@seasonal-manager/client-utils';
import { CUSTOMERS_PATH } from '../../../Partners/Customer/Route/Customer.route';
import { PURCHASES_PATH } from '../../Purchase/Route/Purchase.route';

const ORDER_TYPE_OPTIONS = [
  { label: 'פעילה (תופסת מלאי, ממתינה לאיסוף)', mode: SaleMode.PreOrder, draft: false },
  { label: 'טיוטה (לא תופסת מלאי)', mode: SaleMode.PreOrder, draft: true },
  { label: 'בוצעה (נמסרה ללקוח, גם אם טרם שולם)', mode: SaleMode.OnSpot, draft: false },
];

export function SaleForm({ season, onSaved }: { season: Season; onSaved: (sale: CreatedSale) => void }) {
  const form = useSaleForm(season, onSaved);
  const { customers, groups, lines } = form;

  if (form.loadError) return <div className="status error">שגיאה בטעינת הנתונים</div>;
  if (!customers || !groups) return <div className="status">טוען...</div>;
  if (customers.length === 0)
    return <MissingPrereq text="עוד אין לקוחות. כדי למכור צריך קודם לקוח." linkTo={CUSTOMERS_PATH} linkText="הוסף לקוח ראשון" />;
  if (groups.length === 0)
    return <MissingPrereq text="אין מלאי זמין בעונה הזו. כדי למכור צריך קודם לסמן הגעת סחורה ברכישה." linkTo={PURCHASES_PATH(season.id)} linkText="עבור לרכישות" />;

  return (
    <form className="form" onSubmit={form.submit} noValidate>
      <ComboBox
        label="לקוח"
        placeholder="הקלד שם או בחר לקוח..."
        items={customers}
        selectedKey={form.customerId}
        getKey={(c) => c.id}
        getLabel={(c) => c.name}
        onSelect={(c) => form.setCustomerId(String(c.id))}
        onClear={() => form.setCustomerId('')}
      />
      <fieldset>
        <legend>סוג הזמנה</legend>
        {ORDER_TYPE_OPTIONS.map((option) => (
          <label className="inline" key={option.label}>
            <input
              type="radio"
              name="order-type"
              checked={form.mode === option.mode && form.draft === option.draft}
              onChange={() => { form.setMode(option.mode); form.setDraft(option.draft); }}
            /> {option.label}
          </label>
        ))}
      </fieldset>
      {lines.map((line, i) => (
        <div className="line" key={i}>
          <ComboBox
            key={line.resetTick ?? 0}
            ariaLabel={`פריט בשורה ${i + 1}`}
            placeholder="הקלד או בחר פריט..."
            items={groups}
            selectedKey={line.groupKey}
            getKey={(g) => g.key}
            getLabel={stockGroupLabel}
            onSelect={(g) => form.setLine(i, { groupKey: g.key })}
            onClear={() => form.setLine(i, { groupKey: '' })}
          />
          <input aria-label={`כמות קרטונים בשורה ${i + 1}`} inputMode="numeric" placeholder="קרטונים" value={line.quantity} onChange={(e) => form.setLine(i, { quantity: e.target.value })} />
          <input aria-label={`מחיר ליחידה בשורה ${i + 1}`} inputMode="decimal" placeholder="מחיר (אם שונה)" value={line.overridePrice} onChange={(e) => form.setLine(i, { overridePrice: e.target.value })} />
          {lastCostOf(line, groups) != null && <span className="line-help">עלות אחרונה: {formatMoney(lastCostOf(line, groups) as number)}</span>}
          {lines.length > 1 && <button type="button" className="link" onClick={() => form.removeLine(i)}>הסר</button>}
        </div>
      ))}
      <button type="button" className="secondary" onClick={form.addLine}>+ הוסף שורה</button>
      <p className="sale-total">סה"כ: <strong>{formatMoney(saleTotal(lines, groups))}</strong></p>
      {(form.errors.length > 0 || form.lineError) && (
        <ul className="errors" role="alert">
          {form.lineError && <li>{form.lineError}</li>}
          {form.errors.map((message) => <li key={message}>{message}</li>)}
        </ul>
      )}
      <button type="submit" className="primary" disabled={form.saving}>{form.saving ? 'שומר...' : form.draft ? 'שמור טיוטה' : 'שמור הזמנה'}</button>
    </form>
  );
}

