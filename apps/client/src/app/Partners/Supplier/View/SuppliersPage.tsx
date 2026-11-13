import { EntityCreateFlow } from '@seasonal-manager/client-utils';
import { useSettlements } from '../Control/Supplier.controll';
import { SettlementTable } from './SettlementTable';
import { SupplierForm } from './SupplierForm';
import { SupplierPaymentForm } from './SupplierPaymentForm';

export function SuppliersPage() {
  const { settlements, error, reload } = useSettlements();
  return (
    <section className="stack">
      <EntityCreateFlow
        heading="ספקים והתחשבנות"
        addLabel="+ ספק חדש"
        modalTitle="ספק חדש"
        savedNotice="הספק נשמר בהצלחה ומופיע ברשימה"
        onCreated={reload}
        renderForm={(onCreated) => <SupplierForm onCreated={onCreated} />}
      />
      <p>היתרה כוללת רכישות רגילות שהגיעו בפועל וחוב קונסיגנציה, בניכוי תשלומים לספק.</p>
      {error && <div className="status error">שגיאה בטעינת הספקים</div>}
      {!error && settlements === null && <div className="status">טוען...</div>}
      {settlements && <SettlementTable settlements={settlements} />}
      {settlements && (
        <EntityCreateFlow
          heading="תשלום לספק"
          addLabel="+ תשלום לספק"
          modalTitle="תשלום לספק"
          savedNotice="התשלום נשמר בהצלחה והיתרה עודכנה"
          onCreated={reload}
          renderForm={(onCreated) => <SupplierPaymentForm suppliers={settlements} onCreated={onCreated} />}
        />
      )}
    </section>
  );
}
