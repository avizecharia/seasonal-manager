import { usePayments } from '../Control/Payment.controll';
import { useSettlements } from '../../Partners/Supplier/Control/Supplier.controll';
import { Filterable, FilterField } from '@seasonal-manager/client-utils';
import { PaymentDirection, PaymentMethod, PaymentRow, PAYMENT_METHOD_LABELS } from '@seasonal-manager/shared-types';
import { NewPaymentFlow } from './NewPaymentFlow';
import { PaymentTable } from './PaymentTable';

const partyKey = (p: PaymentRow) => `${p.direction}:${p.partyId}`;

const paymentFilters: FilterField<PaymentRow>[] = [
  {
    kind: 'select', key: 'party', label: 'לקוח או ספק', allLabel: 'כולם',
    options: (rows) => {
      const byKey = new Map(rows.map((p) => [partyKey(p), p]));
      return [...byKey].map(([value, p]) => ({ value, label: `${p.partyName} (${p.direction === PaymentDirection.ToSupplier ? 'ספק' : 'לקוח'})` }))
        .sort((a, b) => a.label.localeCompare(b.label, 'he'));
    },
    value: partyKey,
  },
  { kind: 'select', key: 'direction', label: 'סוג תנועה', allLabel: 'הכל', options: [{ value: PaymentDirection.FromCustomer, label: 'התקבל מלקוח' }, { value: PaymentDirection.ToSupplier, label: 'שולם לספק' }], value: (p) => p.direction },
  { kind: 'select', key: 'method', label: 'סינון לפי אמצעי', allLabel: 'כל האמצעים', options: Object.values(PaymentMethod).map((value) => ({ value, label: PAYMENT_METHOD_LABELS[value] })), value: (p) => p.method },
  { kind: 'date', key: 'paidAt', label: 'תאריך', date: (p) => p.paidAt },
];

export function PaymentsPage() {
  const { payments, error, reload, redeem } = usePayments();
  const { settlements, reload: reloadSettlements } = useSettlements();
  return (
    <section className="stack">
      <NewPaymentFlow suppliers={settlements ?? []} onCreated={() => { reload(); reloadSettlements(); }} />
      {error && <div className="status error">שגיאה בטעינת התשלומים</div>}
      {!error && payments === null && <div className="status">טוען...</div>}
      {payments && (
        <Filterable rows={payments} fields={paymentFilters}>
          {(rows) => <PaymentTable payments={rows} onRedeem={redeem} onChanged={reload} />}
        </Filterable>
      )}
    </section>
  );
}
