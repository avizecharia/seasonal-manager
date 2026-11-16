import { TransactionSeasonField } from '../../../Season/View/TransactionSeasonField';
import { OrderEditData, CreatedSale, SaleMode, Season } from '@seasonal-manager/shared-types';
import { ComboBox, TrashIcon } from '@seasonal-manager/client-utils';
import { formatMoney } from '@seasonal-manager/client-utils';
import { useSaleForm } from '../Control/Sale.controll';
import { lastCostOf, saleTotal, stockGroupLabel } from '../Helpers/Sale.helpers';
import { MissingPrereq } from '@seasonal-manager/client-utils';
import { CUSTOMERS_PATH } from '../../../Partners/Customer/Route/Customer.route';
import { PURCHASES_PATH } from '../../Purchase/Route/Purchase.route';

const ORDER_TYPE_HELP: Record<string, string> = {
  active: 'תופסת מלאי וממתינה לאיסוף.',
  draft: 'לא תופסת מלאי עד שתופעל.',
  done: 'הסחורה נמסרה ללקוח, גם אם טרם שולם. התשלום נרשם בנפרד.',
};

const ORDER_TYPE_OPTIONS = [
  { key: 'active', label: 'פעילה', mode: SaleMode.PreOrder, draft: false },
  { key: 'draft', label: 'טיוטה', mode: SaleMode.PreOrder, draft: true },
  { key: 'done', label: 'בוצעה', mode: SaleMode.OnSpot, draft: false },
];

export function SaleForm({ season, onSaved, edit }: { season: Season; onSaved: (sale: CreatedSale) => void; edit?: { id: number; data: OrderEditData } }) {
  const form = useSaleForm(season, onSaved, edit);
  const { customers, groups, lines } = form;

  if (form.loadError) return <div className="status error">שגיאה בטעינת הנתונים</div>;
  if (!customers || !groups) return <div className="status">טוען...</div>;
  if (customers.length === 0)
    return <MissingPrereq text="עוד אין לקוחות. כדי למכור צריך קודם לקוח." linkTo={CUSTOMERS_PATH} linkText="הוסף לקוח ראשון" />;
  if (groups.length === 0 && !edit)
    return <MissingPrereq text="אין מלאי זמין בעונה הזו. כדי למכור צריך קודם לסמן הגעת סחורה ברכישה." linkTo={PURCHASES_PATH(season.id)} linkText="עבור לרכישות" />;

  return (
    <form className="form" onSubmit={form.submit} noValidate>
      {edit && <TransactionSeasonField value={form.selectedSeasonId} onChange={form.setSeasonId} />}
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
      <ComboBox
        label="סוג הזמנה"
        placeholder="בחר סוג הזמנה"
        items={edit ? ORDER_TYPE_OPTIONS.filter((o) => o.key !== 'done') : ORDER_TYPE_OPTIONS}
        selectedKey={form.mode === SaleMode.OnSpot ? 'done' : form.draft ? 'draft' : 'active'}
        getKey={(o) => o.key}
        getLabel={(o) => o.label}
        onSelect={(o) => { form.setMode(o.mode); form.setDraft(o.draft); }}
      />
      <p className="line-help">{ORDER_TYPE_HELP[form.mode === SaleMode.OnSpot ? 'done' : form.draft ? 'draft' : 'active']}</p>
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
          <label className="cost-field"><span className="cost-label">מספר קרטונים</span>
          <input aria-label={`כמות קרטונים בשורה ${i + 1}`} inputMode="numeric" placeholder="קרטונים" value={line.quantity} onChange={(e) => form.setLine(i, { quantity: e.target.value })} /></label>
          <label className="cost-field"><span className="cost-label">מחיר ליחידה (₪)</span>
          <input aria-label={`מחיר ליחידה בשורה ${i + 1}`} inputMode="decimal" placeholder="מחיר (אם שונה)" value={line.overridePrice} onChange={(e) => form.setLine(i, { overridePrice: e.target.value })} /></label>
          {lastCostOf(line, groups) != null && <span className="line-help">עלות אחרונה: {formatMoney(lastCostOf(line, groups) as number)}</span>}
          {lines.length > 1 && <button type="button" className="link icon-action" aria-label="הסר" title="הסר" onClick={() => form.removeLine(i)}><TrashIcon /></button>}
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
