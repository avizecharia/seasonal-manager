import { SupplierSettlement } from '@seasonal-manager/shared-types';
import { ComboBox } from '../../Shared/Components/ui/combobox';
import { useSupplierPaymentForm } from '../Control/Supplier.controll';

export function SupplierPaymentForm({ suppliers, onCreated }: { suppliers: SupplierSettlement[]; onCreated: () => void }) {
  const { values, errors, saving, setField, submit } = useSupplierPaymentForm(onCreated);

  return (
    <form className="form" onSubmit={submit} noValidate>
      <h3>תשלום לספק</h3>
      <ComboBox
        label="ספק"
        placeholder="הקלד שם או בחר ספק..."
        items={suppliers}
        selectedKey={values.supplierId}
        getKey={(s) => s.supplierId}
        getLabel={(s) => s.supplierName}
        onSelect={(s) => setField('supplierId', String(s.supplierId))}
        onClear={() => setField('supplierId', '')}
      />
      <label>סכום (₪)
        <input inputMode="decimal" value={values.amount} onChange={(e) => setField('amount', e.target.value)} />
      </label>
      <label>תאריך תשלום
        <input type="date" value={values.paidAt} onChange={(e) => setField('paidAt', e.target.value)} />
      </label>
      {errors.length > 0 && <ul className="errors" role="alert">{errors.map((message) => <li key={message}>{message}</li>)}</ul>}
      <button type="submit" className="primary" disabled={saving}>{saving ? 'שומר...' : 'שמור תשלום לספק'}</button>
    </form>
  );
}
