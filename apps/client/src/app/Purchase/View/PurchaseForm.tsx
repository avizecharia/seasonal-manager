import { GoodsType, PurchaseStatus, Season } from '@seasonal-manager/shared-types';
import { ComboBox } from '../../Shared/Components/ui/combobox';
import { MissingPrereq } from '../../Shared/Components/MissingPrereq';
import { SUPPLIERS_PATH } from '../../Supplier/Route/Supplier.route';
import { usePurchaseForm } from '../Control/Purchase.controll';

export function PurchaseForm({ season, onCreated }: { season: Season; onCreated: () => void }) {
  const { suppliers, loadError, values, errors, saving, setField, submit } = usePurchaseForm(season, onCreated);

  if (loadError) return <div className="status error">שגיאה בטעינת הספקים</div>;
  if (suppliers && suppliers.length === 0)
    return <MissingPrereq text="עוד אין ספקים. כדי לפתוח רכישה צריך קודם ספק." linkTo={SUPPLIERS_PATH} linkText="הוסף ספק ראשון" />;

  return (
    <form className="form" onSubmit={submit} noValidate>
      <h3>רכישה חדשה</h3>
      <p className="season-fixed">קבלת סחורה אחת סוגרת את הרכישה אוטומטית. סבב אספקה נוסף דורש רכישה חדשה.</p>
      <ComboBox
        label="ספק"
        placeholder="הקלד שם או בחר ספק..."
        items={suppliers ?? []}
        selectedKey={values.supplierId}
        getKey={(s) => s.id}
        getLabel={(s) => s.name}
        onSelect={(s) => setField('supplierId', String(s.id))}
        onClear={() => setField('supplierId', '')}
      />
      <fieldset>
        <legend>סוג סחורה</legend>
        <label className="inline"><input type="radio" name="purchase-type" checked={values.type === GoodsType.Regular} onChange={() => setField('type', GoodsType.Regular)} /> קנייה רגילה</label>
        <label className="inline"><input type="radio" name="purchase-type" checked={values.type === GoodsType.Consignment} onChange={() => setField('type', GoodsType.Consignment)} /> קונסיגנציה</label>
      </fieldset>
      {values.type === GoodsType.Consignment ? (
        <label>אחוז לספק (%)
          <input inputMode="decimal" value={values.percent} onChange={(e) => setField('percent', e.target.value)} placeholder="למשל 25" />
        </label>
      ) : (
        <label>מחיר קנייה ליחידה (₪)
          <input inputMode="decimal" value={values.unitCost} onChange={(e) => setField('unitCost', e.target.value)} />
        </label>
      )}
      <fieldset>
        <legend>סטטוס הרכישה</legend>
        <label className="inline"><input type="radio" name="purchase-status" checked={values.status === PurchaseStatus.Active} onChange={() => setField('status', PurchaseStatus.Active)} /> פעילה (אפשר לקלוט סחורה מיד)</label>
        <label className="inline"><input type="radio" name="purchase-status" checked={values.status === PurchaseStatus.Draft} onChange={() => setField('status', PurchaseStatus.Draft)} /> טיוטה (תוכנית בלבד, אי אפשר לקלוט נגדה)</label>
      </fieldset>
      {errors.length > 0 && <ul className="errors" role="alert">{errors.map((message) => <li key={message}>{message}</li>)}</ul>}
      <button type="submit" className="primary" disabled={saving}>{saving ? 'שומר...' : 'פתח רכישה'}</button>
    </form>
  );
}
