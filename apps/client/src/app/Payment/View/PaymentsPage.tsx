import { usePayments } from '../Control/Payment.controll';
import { PaymentForm } from './PaymentForm';
import { PaymentTable } from './PaymentTable';

export function PaymentsPage() {
  const { payments, error, reload, redeem } = usePayments();
  return (
    <section>
      <h2>תשלומים מלקוחות</h2>
      {error && <div className="status error">שגיאה בטעינת התשלומים</div>}
      {!error && payments === null && <div className="status">טוען...</div>}
      {payments && <PaymentTable payments={payments} onRedeem={redeem} />}
      <PaymentForm onCreated={reload} />
    </section>
  );
}
