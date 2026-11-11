import { ComboBox } from '../../Shared/Components/ui/combobox';
import { usePaymentForm } from '../Control/Payment.controll';

export function PaymentForm({ onCreated }: { onCreated: () => void }) {
  const { customers, loadError, values, errors, saving, setField, submit } = usePaymentForm(onCreated);

  if (loadError) return <div className="status error">שגיאה בטעינת הלקוחות</div>;

  return (
    <form className="form" onSubmit={submit} noValidate>
      <h3>תשלום חדש</h3>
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
      <label>סכום (₪)
        <input inputMode="decimal" value={values.amount} onChange={(e) => setField('amount', e.target.value)} />
      </label>
      <label>תאריך קבלה
        <input type="date" value={values.paidAt} onChange={(e) => setField('paidAt', e.target.value)} />
      </label>
      <label className="inline">
        <input type="checkbox" checked={values.deferredCheck} onChange={(e) => setField('deferredCheck', e.target.checked)} /> צ'ק דחוי (עם תאריך פירעון עתידי)
      </label>
      {values.deferredCheck && (
        <label>תאריך פירעון
          <input type="date" value={values.dueDate} onChange={(e) => setField('dueDate', e.target.value)} />
        </label>
      )}
      {errors.length > 0 && <ul className="errors" role="alert">{errors.map((message) => <li key={message}>{message}</li>)}</ul>}
      <button type="submit" className="primary" disabled={saving}>{saving ? 'שומר...' : 'שמור תשלום'}</button>
    </form>
  );
}
