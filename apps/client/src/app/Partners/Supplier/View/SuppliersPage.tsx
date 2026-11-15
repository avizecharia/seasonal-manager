import { useState } from 'react';
import { SupplierSettlement } from '@seasonal-manager/shared-types';
import { EntityCreateFlow, Modal } from '@seasonal-manager/client-utils';
import { useSettlements } from '../Control/Supplier.controll';
import { SettlementTable } from './SettlementTable';
import { SupplierDetails } from './SupplierDetails';
import { SupplierForm } from './SupplierForm';
import { SupplierPaymentFlow } from './SupplierPaymentFlow';
import { SupplierPaymentForm } from './SupplierPaymentForm';

export function SuppliersPage() {
  const [showArchived, setShowArchived] = useState(false);
  const { settlements, error, reload } = useSettlements(showArchived);
  const [selected, setSelected] = useState<SupplierSettlement | null>(null);
  const [notice, setNotice] = useState('');
  const [payFor, setPayFor] = useState<number | null>(null);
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
      <label className="archive-toggle">
        <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
        הצג גם ספקים בארכיון
      </label>
      {notice && <div className="notice" role="status">{notice}</div>}
      {error && <div className="status error">שגיאה בטעינת הספקים</div>}
      {!error && settlements === null && <div className="status">טוען...</div>}
      {settlements && <SettlementTable settlements={settlements} onSelect={(s) => { setNotice(''); setSelected(s); }} />}
      {selected && (
        <SupplierDetails
          settlement={selected}
          onClose={() => setSelected(null)}
          onChanged={reload}
          onDeleted={(result) => setNotice(result.archived ? 'הספק הועבר לארכיון' : 'הספק נמחק')}
          onEdited={() => setNotice('הספק עודכן בהצלחה')}
          onPay={(id) => { setNotice(''); setPayFor(id); }}
        />
      )}
      {payFor !== null && settlements && (
        <Modal title="תשלום לספק" onClose={() => setPayFor(null)}>
          <SupplierPaymentForm
            suppliers={settlements.filter((s) => !s.archivedAt)}
            supplierId={payFor}
            onCreated={() => { setPayFor(null); setNotice('התשלום נשמר בהצלחה והיתרה עודכנה'); reload(); }}
          />
        </Modal>
      )}
      {settlements && <SupplierPaymentFlow suppliers={settlements} onCreated={reload} />}
    </section>
  );
}
