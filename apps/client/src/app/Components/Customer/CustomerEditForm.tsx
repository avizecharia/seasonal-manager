import { Customer, CustomerType } from '@seasonal-manager/shared-types';
import { ComboBox } from '@seasonal-manager/client-utils';
import { CUSTOMER_TYPES } from '../../Helpers/Customer/Customer.helpers';
import { useCustomerEditForm } from '../../Hooks/Customer/Customer.controll';

export function CustomerEditForm({ customer, onSaved }: { customer: Customer; onSaved: () => void }) {
  const { values, errors, saving, setField, submit } = useCustomerEditForm(customer, onSaved);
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
      <ComboBox
        label="סוג לקוח (לא חובה)"
        placeholder="הקלד או בחר סוג..."
        items={CUSTOMER_TYPES}
        selectedKey={values.type}
        getKey={(t) => t.value}
        getLabel={(t) => t.label}
        onSelect={(t) => setField('type', t.value as CustomerType)}
        onClear={() => setField('type', '')}
      />
      {errors.length > 0 && <ul className="errors" role="alert">{errors.map((message) => <li key={message}>{message}</li>)}</ul>}
      <button type="submit" className="primary" disabled={saving}>{saving ? 'שומר...' : 'שמור שינויים'}</button>
    </form>
  );
}
