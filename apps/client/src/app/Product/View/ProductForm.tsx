import { Season } from '@seasonal-manager/shared-types';
import { ComboBox } from '../../Shared/Components/ui/combobox';
import { useProductForm } from '../Control/Product.controll';
import { MissingPrereq } from '../../Shared/Components/MissingPrereq';
import { SUPPLIERS_PATH } from '../../Supplier/Route/Supplier.route';
import { GRADE_OPTIONS, MOISTURE_OPTIONS, SPECIES_OPTIONS } from '../Helpers/Product.helpers';

export function ProductForm({ season, onCreated }: { season: Season; onCreated: () => void }) {
  const { suppliers, loadError, values, errors, saving, setField, submit } = useProductForm(season, onCreated);

  if (loadError) return <div className="status error">שגיאה בטעינת הספקים</div>;
  if (suppliers && suppliers.length === 0)
    return <MissingPrereq text="עוד אין ספקים. כדי להוסיף מוצר צריך קודם ספק." linkTo={SUPPLIERS_PATH} linkText="הוסף ספק ראשון" />;

  return (
    <form className="form" onSubmit={submit} noValidate>
      <h3>מוצר חדש</h3>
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
      <ComboBox
        label="מין (לא חובה)"
        placeholder="הקלד או בחר מין..."
        items={SPECIES_OPTIONS}
        selectedKey={values.species}
        getKey={(o) => o.value}
        getLabel={(o) => o.label}
        onSelect={(o) => setField('species', o.value)}
        onClear={() => setField('species', '')}
      />
      <ComboBox
        label="דרגה (לא חובה)"
        placeholder="הקלד או בחר דרגה..."
        items={GRADE_OPTIONS}
        selectedKey={values.grade}
        getKey={(o) => o.value}
        getLabel={(o) => o.label}
        onSelect={(o) => setField('grade', o.value)}
        onClear={() => setField('grade', '')}
      />
      <ComboBox
        label="יבש / רטוב"
        placeholder="הקלד או בחר..."
        items={MOISTURE_OPTIONS}
        selectedKey={values.moisture}
        getKey={(o) => o.value}
        getLabel={(o) => o.label}
        onSelect={(o) => setField('moisture', o.value)}
        onClear={() => setField('moisture', '')}
      />
      <label>מחיר ליחידה (₪)
        <input inputMode="decimal" value={values.basePrice} onChange={(e) => setField('basePrice', e.target.value)} />
      </label>
      {errors.length > 0 && <ul className="errors" role="alert">{errors.map((message) => <li key={message}>{message}</li>)}</ul>}
      <button type="submit" className="primary" disabled={saving}>{saving ? 'שומר...' : 'הוסף מוצר'}</button>
    </form>
  );
}

