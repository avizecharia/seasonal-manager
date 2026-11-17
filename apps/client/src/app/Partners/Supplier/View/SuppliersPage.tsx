import { useState } from 'react';
import { SupplierSettlement } from '@seasonal-manager/shared-types';
import { EntityCreateFlow, Filterable, FilterField } from '@seasonal-manager/client-utils';
import { useSettlements } from '../Control/Supplier.controll';
import { SettlementTable } from './SettlementTable';
import { SupplierDetails } from './SupplierDetails';
import { SupplierForm } from './SupplierForm';

const supplierFilters: FilterField<SupplierSettlement>[] = [
  { kind: 'text', key: 'name', label: 'שם ספק', placeholder: 'שם ספק...', text: (s) => s.supplierName },
];

export function SuppliersPage() {
  const [showArchived, setShowArchived] = useState(false);
  const { settlements, error, refreshError, reload, update } = useSettlements(showArchived);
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
      {error && !settlements && <div className="status error">שגיאה בטעינת הספקים <button type="button" className="secondary" onClick={reload}>נסה שוב</button></div>}
      {refreshError && settlements && <div className="notice" role="status">הרשימה לא התרעננה - מוצגים הנתונים האחרונים <button type="button" className="link" onClick={reload}>נסה שוב</button></div>}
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
          onDeleted={(result) => {
            // The server confirmed the delete - remove the row now, so it can't look active even if the reload fails.
            const id = selected.supplierId;
            update((list) => list?.flatMap((s) => (s.supplierId !== id ? [s] : result.archived && showArchived ? [{ ...s, archivedAt: new Date().toISOString() }] : [])) ?? list);
            reload();
            setNotice(result.archived ? 'הספק הועבר לארכיון' : 'הספק נמחק');
          }}
          onGone={() => { reload(); setSelected(null); setNotice('הספק כבר נמחק - הרשימה עודכנה'); }}
          onEdited={() => setNotice('הספק עודכן בהצלחה')}
        />
      )}
    </section>
  );
          }
