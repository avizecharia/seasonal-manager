import { useState } from 'react';
import { SupplierSettlement } from '@seasonal-manager/shared-types';
import { EntityCreateFlow, Filterable, FilterField, optionsFromRows } from '@seasonal-manager/client-utils';
import { useSettlements } from '../Control/Supplier.controll';
import { SettlementTable } from './SettlementTable';
import { SupplierDetails } from './SupplierDetails';
import { SupplierForm } from './SupplierForm';

const supplierFilters: FilterField<SupplierSettlement>[] = [
  { kind: 'select', key: 'supplier', label: 'ספק', allLabel: 'כל הספקים', options: optionsFromRows<SupplierSettlement>((s) => s.supplierName), value: (s) => s.supplierName },
];

export function SuppliersPage() {
  const [showArchived, setShowArchived] = useState(false);
  const { settlements, error, reload } = useSettlements(showArchived);
  const [selected, setSelected] = useState<SupplierSettlement | null>(null);
  const [notice, setNotice] = useState('');
  return (
    <section className="stack">
      <EntityCreateFlow
        heading="ספקים"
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
      {settlements && (
        <Filterable rows={settlements} fields={supplierFilters}>
          {(rows) => <SettlementTable settlements={rows} onSelect={(s) => { setNotice(''); setSelected(s); }} />}
        </Filterable>
      )}
      {selected && (
        <SupplierDetails
          settlement={selected}
          onClose={() => setSelected(null)}
          onChanged={reload}
          onDeleted={(result) => setNotice(result.archived ? 'הספק הועבר לארכיון' : 'הספק נמחק')}
          onEdited={() => setNotice('הספק עודכן בהצלחה')}
        />
      )}
    </section>
  );
}
