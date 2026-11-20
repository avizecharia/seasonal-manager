import { Product } from '@seasonal-manager/shared-types';
import { useProductEditForm } from '../../Hooks/Product/Product.controll';

export function ProductEditForm({ product, onSaved }: { product: Product & { supplierName?: string }; onSaved: () => void }) {
  const { values, errors, saving, setField, submit } = useProductEditForm(product, onSaved);
  return (
    <form className="form" onSubmit={submit} noValidate>
      {product.supplierName && <div className="field-label">ספק: {product.supplierName}</div>}
      <label>שם המוצר
        <input value={values.name} onChange={(e) => setField('name', e.target.value)} />
      </label>
      <label>קטגוריה (לא חובה)
        <input value={values.species} onChange={(e) => setField('species', e.target.value)} />
      </label>
      <label>דרגה (לא חובה)
        <input value={values.grade} onChange={(e) => setField('grade', e.target.value)} />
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
      <p className="help-text">שינוי המחירים משפיע על מכירות ורכישות חדשות בלבד. עסקאות קיימות לא משתנות.</p>
      {errors.length > 0 && <ul className="errors" role="alert">{errors.map((message) => <li key={message}>{message}</li>)}</ul>}
      <button type="submit" className="primary" disabled={saving}>{saving ? 'שומר...' : 'שמור שינויים'}</button>
    </form>
  );
}
