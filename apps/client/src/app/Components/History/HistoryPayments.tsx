import { PaymentDirection, PaymentMethod, PaymentRow, PAYMENT_METHOD_LABELS } from '@seasonal-manager/shared-types';
import { Filterable, FilterField } from '@seasonal-manager/client-utils';
import { usePayments } from '../../Hooks/Payment/Payment.controll';
import { PaymentTable } from '../Payment/PaymentTable';

const partyKey = (p: PaymentRow) => `${p.direction}:${p.partyId}`;

const historyPaymentFilters: FilterField<PaymentRow>[] = [
  { kind: 'select', key: 'direction', label: 'סוג תנועה', allLabel: 'הכל', options: [{ value: PaymentDirection.FromCustomer, label: 'התקבל מלקוח' }, { value: PaymentDirection.ToSupplier, label: 'שולם לספק' }], value: (p) => p.direction },
  { kind: 'select', key: 'method', label: 'סינון לפי אמצעי', allLabel: 'כל האמצעים', options: Object.values(PaymentMethod).map((value) => ({ value, label: PAYMENT_METHOD_LABELS[value] })), value: (p) => p.method },
  { kind: 'date', key: 'paidAt', label: 'תאריך', date: (p) => p.paidAt },
];

/** Payments of one past season: the server returns all payments, filtered here by the picked season. */
export function HistoryPayments({ seasonId }: { seasonId: number }) {
  const { payments, error, reload, redeem } = usePayments();
  const rows = (payments ?? []).filter((p) => p.seasonId === seasonId);
  return (
    <section className="stack">
      <div className="page-heading"><h2>תשלומי העונה</h2></div>
      {error && <div className="status error">שגיאה בטעינת התשלומים</div>}
      {!error && payments === null && <div className="status">טוען...</div>}
      {payments && rows.length === 0 && <div className="status">אין תשלומים משויכים לעונה זו</div>}
      {payments && rows.length > 0 && (
        <Filterable rows={rows} fields={historyPaymentFilters}>
          {(filtered) => <PaymentTable payments={filtered} onRedeem={redeem} onChanged={reload} />}
        </Filterable>
      )}
    </section>
  );
}
