import { usePayments } from '../Control/Payment.controll';
import { useSettlements } from '../../Partners/Supplier/Control/Supplier.controll';
import { NewPaymentFlow } from './NewPaymentFlow';
import { PaymentTable } from './PaymentTable';

export function PaymentsPage() {
  const { payments, error, reload, redeem } = usePayments();
  const { settlements, reload: reloadSettlements } = useSettlements();
  return (
    <section className="stack">
      <NewPaymentFlow suppliers={settlements ?? []} onCreated={() => { reload(); reloadSettlements(); }} />
      {error && <div className="status error">שגיאה בטעינת התשלומים</div>}
      {!error && payments === null && <div className="status">טוען...</div>}
      {payments && <PaymentTable payments={payments} onRedeem={redeem} onChanged={reload} />}
    </section>
  );
}
