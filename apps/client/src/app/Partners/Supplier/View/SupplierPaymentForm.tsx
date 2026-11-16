import { PaymentMethod, SupplierSettlement } from '@seasonal-manager/shared-types';
import { PaymentSeasonPicker } from '../../../Payment/View/PaymentSeasonPicker';
import { ComboBox } from '@seasonal-manager/client-utils';
import { PAYMENT_METHODS } from '../../../Payment/Helpers/Payment.helpers';
import { useSupplierPaymentForm } from '../Control/Supplier.controll';

export function SupplierPaymentForm({ suppliers, onCreated, supplierId }: { suppliers: SupplierSettlement[]; onCreated: () => void; supplierId?: number }) {
  const { values, errors, saving, setField, submit } = useSupplierPaymentForm(onCreated, supplierId);

  return (
    <form className="form" onSubmit={submit} noValidate>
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
      <ComboBox
        label="אמצעי תשלום"
        placeholder="הקלד או בחר אמצעי תשלום..."
        items={PAYMENT_METHODS}
        selectedKey={values.method}
        getKey={(m) => m.value}
        getLabel={(m) => m.label}
        onSelect={(m) => setField('method', m.value)}
      />
      <PaymentSeasonPicker value={values.seasonId} onChange={(v) => setField('seasonId', v)} />
      <label>סכום (₪)
        <input inputMode="decimal" value={values.amount} onChange={(e) => setField('amount', e.target.value)} />
      </label>
      <label>תאריך תשלום
        <input type="date" value={values.paidAt} onChange={(e) => setField('paidAt', e.target.value)} />
      </label>
      {values.method === PaymentMethod.Check && <label className="inline">
        <input type="checkbox" checked={values.deferredCheck} onChange={(e) => setField('deferredCheck', e.target.checked)} /> צ'ק דחוי (עם תאריך פירעון עתידי)
      </label>}
      {values.method === PaymentMethod.Check && values.deferredCheck && <label>תאריך פירעון
        <input type="date" value={values.dueDate} onChange={(e) => setField('dueDate', e.target.value)} />
      </label>}
      {errors.length > 0 && <ul className="errors" role="alert">{errors.map((message) => <li key={message}>{message}</li>)}</ul>}
      <button type="submit" className="primary" disabled={saving}>{saving ? 'שומר...' : 'שמור תשלום לספק'}</button>
    </form>
  );
}
