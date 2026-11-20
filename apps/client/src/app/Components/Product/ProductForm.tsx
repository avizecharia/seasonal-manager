import { Season } from '@seasonal-manager/shared-types';
import { ComboBox } from '@seasonal-manager/client-utils';
import { useProductForm } from '../../Hooks/Product/Product.controll';
import { MissingPrereq } from '@seasonal-manager/client-utils';
import { SUPPLIERS_PATH } from '../../Shared/routes.config';
import { speciesOptions } from '../../Helpers/Product/Product.helpers';

export function ProductForm({ season, onCreated }: { season: Season; onCreated: () => void }) {
  const { suppliers, products, loadError, values, errors, saving, setField, submit } = useProductForm(season, onCreated);

  if (loadError) return <div className="status error">שגיאה בטעינת הספקים</div>;
  if (suppliers && suppliers.length === 0)
    return <MissingPrereq text="עוד אין ספקים. כדי להוסיף מוצר צריך קודם ספק." linkTo={SUPPLIERS_PATH} linkText="הוסף ספק ראשון" />;

  return (
    <form className="form" onSubmit={submit} noValidate>
      <ComboBox
        label="ספק (המוצר שייך לספק אחד בלבד)"
        placeholder="הקלד שם או בחר ספק..."
        items={suppliers ?? []}
        selectedKey={values.supplierId}
        getKey={(s) => s.id}
        getLabel={(s) => s.name}
        onSelect={(s) => setField('supplierId', String(s.id))}
        onClear={() => setField('supplierId', '')}
      />
      <label>שם המוצר
        <input value={values.name} onChange={(e) => setField('name', e.target.value)} />
      </label>
      <label>קטגוריה (לא חובה)
        <input list="species-suggestions" value={values.species} placeholder="טקסט חופשי, למשל: זן" onChange={(e) => setField('species', e.target.value)} />
        <datalist id="species-suggestions">
          {speciesOptions(products ?? []).map((o) => <option key={o.value} value={o.value} />)}
        </datalist>
      </label>
      <label>דרגה (לא חובה)
        <input value={values.grade} placeholder="טקסט חופשי, למשל: פרימיום" onChange={(e) => setField('grade', e.target.value)} />
      </label>
      <label className="inline">עובר לעונה הבא?
        <input type="checkbox" checked={values.carryOver} onChange={(e) => setField('carryOver', e.target.checked)} />
        <span className="help" title="מסמן אם מלאי שנשאר מהמוצר הזה עובר לעונה הבא בסגירת עונה. מוצר שלא מסומן נגרס בסגירה.">?</span>
      </label>
      <label>עלות קנייה (₪) (לא חובה)
        <input inputMode="decimal" value={values.purchaseCost} onChange={(e) => setField('purchaseCost', e.target.value)} />
      </label>
      <label>מחיר מכירה (₪)
        <input inputMode="decimal" value={values.basePrice} onChange={(e) => setField('basePrice', e.target.value)} />
      </label>
      <label>סף התראת מלאי (קרטונים, לא חובה)
        <input inputMode="numeric" placeholder="0" value={values.alertThreshold} onChange={(e) => setField('alertThreshold', e.target.value)} />
      </label>
      {errors.length > 0 && <ul className="errors" role="alert">{errors.map((message) => <li key={message}>{message}</li>)}</ul>}
      <button type="submit" className="primary" disabled={saving}>{saving ? 'שומר...' : 'הוסף מוצר'}</button>
    </form>
  );
}
