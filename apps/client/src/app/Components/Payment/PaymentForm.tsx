import { PaymentSeasonPicker } from './PaymentSeasonPicker';
import { ComboBox } from '@seasonal-manager/client-utils';
import { PaymentMethod } from '@seasonal-manager/shared-types';
import { PAYMENT_METHODS } from '../../Helpers/Payment/Payment.helpers';
import { usePaymentForm } from '../../Hooks/Payment/Payment.controll';
import { MissingPrereq } from '@seasonal-manager/client-utils';
import { CUSTOMERS_PATH } from '../../Shared/routes.config';

export function PaymentForm({ onCreated, customerId }: { onCreated: () => void; customerId?: number }) {
  const { customers, loadError, values, errors, saving, setField, submit } = usePaymentForm(onCreated, customerId);

  if (loadError) return <div className="status error">שגיאה בטעינת הלקוחות</div>;
  if (customers && customers.length === 0)
    return <MissingPrereq text="עוד אין לקוחות. כדי לרשום תשלום צריך קודם לקוח." linkTo={CUSTOMERS_PATH} linkText="הוסף לקוח ראשון" />;

  return (
    <form className="form" onSubmit={submit} noValidate>
      <ComboBox
        label="לקוח"
        placeholder="הקלד שם או בחר לקוח..."
        items={customers ?? []}
        selectedKey={values.customerId}
        getKey={(c) => c.id}
        getLabel={(c) => c.name}
        onSelect={(c) => setField('customerId', String(c.id))}
        onClear={() => setField('customerId', '')}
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
      <label>תאריך קבלה
        <input type="date" value={values.paidAt} onChange={(e) => setField('paidAt', e.target.value)} />
      </label>
      {values.method === PaymentMethod.Check && (
      <label className="inline">
        <input type="checkbox" checked={values.deferredCheck} onChange={(e) => setField('deferredCheck', e.target.checked)} /> צ'ק דחוי (עם תאריך פירעון עתידי)
      </label>
      )}
      {values.method === PaymentMethod.Check && values.deferredCheck && (
        <label>תאריך פירעון
          <input type="date" value={values.dueDate} onChange={(e) => setField('dueDate', e.target.value)} />
        </label>
      )}
      {errors.length > 0 && <ul className="errors" role="alert">{errors.map((message) => <li key={message}>{message}</li>)}</ul>}
      <button type="submit" className="primary" disabled={saving}>{saving ? 'שומר...' : 'שמור תשלום'}</button>
    </form>
  );
}
