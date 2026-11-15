import { EntityCreateFlow } from '@seasonal-manager/client-utils';
import { usePayments } from '../Control/Payment.controll';
import { useSettlements } from '../../Partners/Supplier/Control/Supplier.controll';
import { SupplierPaymentFlow } from '../../Partners/Supplier/View/SupplierPaymentFlow';
import { PaymentForm } from './PaymentForm';
import { PaymentTable } from './PaymentTable';

export function PaymentsPage() {
  const { payments, error, reload, redeem } = usePayments();
  const { settlements, reload: reloadSettlements } = useSettlements();
  return (
    <section className="stack">
      <EntityCreateFlow
        heading="תשלומים מלקוחות"
        addLabel="+ תשלום חדש"
        modalTitle="תשלום חדש"
        savedNotice="התשלום נשמר בהצלחה ומופיע ברשימה"
        onCreated={reload}
        renderForm={(onCreated) => <PaymentForm onCreated={onCreated} />}
      />
      {error && <div className="status error">שגיאה בטעינת התשלומים</div>}
      {!error && payments === null && <div className="status">טוען...</div>}
      {payments && <PaymentTable payments={payments} onRedeem={redeem} onChanged={reload} />}
      {settlements && <SupplierPaymentFlow suppliers={settlements} onCreated={reloadSettlements} />}
    </section>
  );
}
