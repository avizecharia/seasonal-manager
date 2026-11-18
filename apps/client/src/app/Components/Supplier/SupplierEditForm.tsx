import { Supplier } from '@seasonal-manager/shared-types';
import { useSupplierEditForm } from '../../Hooks/Supplier/Supplier.controll';

export function SupplierEditForm({ supplier, onSaved }: { supplier: Supplier; onSaved: () => void }) {
  const { values, errors, saving, setField, submit } = useSupplierEditForm(supplier, onSaved);
  return (
    <form className="form" onSubmit={submit} noValidate>
      <label>שם
        <input value={values.name} onChange={(e) => setField('name', e.target.value)} />
      </label>
      <label>טלפון (לא חובה)
        <input inputMode="tel" value={values.phone} onChange={(e) => setField('phone', e.target.value)} />
      </label>
      <label>מייל (לא חובה)
        <input inputMode="email" value={values.email} onChange={(e) => setField('email', e.target.value)} />
      </label>
      {errors.length > 0 && <ul className="errors" role="alert">{errors.map((message) => <li key={message}>{message}</li>)}</ul>}
      <button type="submit" className="primary" disabled={saving}>{saving ? 'שומר...' : 'שמור שינויים'}</button>
    </form>
  );
}
