import { useSupplierForm } from '../Control/Supplier.controll';

export function SupplierForm({ onCreated }: { onCreated: () => void }) {
  const { values, errors, saving, setField, submit } = useSupplierForm(onCreated);
  return (
    <form className="form" onSubmit={submit} noValidate>
      <h3>ספק חדש</h3>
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
      <button type="submit" className="primary" disabled={saving}>{saving ? 'שומר...' : 'הוסף ספק'}</button>
    </form>
  );
}
