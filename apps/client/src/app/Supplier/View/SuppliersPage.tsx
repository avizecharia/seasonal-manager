import { useSettlements } from '../Control/Supplier.controll';
import { SettlementTable } from './SettlementTable';
import { SupplierForm } from './SupplierForm';
import { SupplierPaymentForm } from './SupplierPaymentForm';

export function SuppliersPage() {
  const { settlements, error, reload } = useSettlements();
  return (
    <section>
      <h2>ספקים והתחשבנות קונסיגנציה</h2>
      {error && <div className="status error">שגיאה בטעינת הספקים</div>}
      {!error && settlements === null && <div className="status">טוען...</div>}
      {settlements && <SettlementTable settlements={settlements} />}
      {settlements && <SupplierForm onCreated={reload} />}
      {settlements && <SupplierPaymentForm suppliers={settlements} onCreated={reload} />}
    </section>
  );
}

