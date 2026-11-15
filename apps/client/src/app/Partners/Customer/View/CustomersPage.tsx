import { useState } from 'react';
import { CustomerWithBalance, Season } from '@seasonal-manager/shared-types';
import { EntityCreateFlow, Filterable, FilterField, Modal } from '@seasonal-manager/client-utils';
import { useCustomerPurchases, useCustomerReport, useCustomers } from '../Control/Customer.controll';
import { CUSTOMER_TYPES } from '../Helpers/Customer.helpers';
import { CustomerDetails } from './CustomerDetails';
import { CustomerForm } from './CustomerForm';
import { CustomerReportPanel } from './CustomerReportPanel';
import { CustomerTable } from './CustomerTable';
import { PaymentForm } from '../../../Payment/View/PaymentForm';
import { ALERTS_CHANGED } from '../../../Shared/Helpers/Alerts.helpers';

const customerFilters: FilterField<CustomerWithBalance>[] = [
  { kind: 'text', key: 'name', label: 'חיפוש לפי שם', placeholder: 'שם, טלפון או מייל...', text: (c) => [c.name, c.phone, c.email].filter(Boolean).join(' ') },
  { kind: 'select', key: 'type', label: 'סוג לקוח', allLabel: 'כל הסוגים', options: CUSTOMER_TYPES, value: (c) => c.type ?? '' },
];

export function CustomersPage({ season }: { season: Season }) {
  const [showArchived, setShowArchived] = useState(false);
  const { customers, error, reload } = useCustomers(showArchived);
  const customerReport = useCustomerReport(season.id);
  const purchases = useCustomerPurchases(season.id);
  const [selected, setSelected] = useState<CustomerWithBalance | null>(null);
  const [notice, setNotice] = useState('');
  const [payFor, setPayFor] = useState<number | null>(null);
  const open = (customer: CustomerWithBalance) => {
    setNotice('');
    setSelected(customer);
  };
  return (
    <section>
      <EntityCreateFlow
        heading="לקוחות"
        addLabel="+ לקוח חדש"
        modalTitle="לקוח חדש"
        savedNotice="הלקוח נשמר בהצלחה ומופיע ברשימה"
        onCreated={reload}
        renderForm={(onCreated) => <CustomerForm onCreated={onCreated} />}
      />
      <label className="archive-toggle">
        <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
        הצג גם לקוחות בארכיון
      </label>
      {notice && <div className="notice" role="status">{notice}</div>}
      {error && <div className="status error">שגיאה בטעינת הלקוחות</div>}
      {!error && customers === null && <div className="status">טוען...</div>}
      {customers && (
        <Filterable rows={customers} fields={customerFilters}>
          {(rows) => <CustomerTable customers={rows} onSelect={open} />}
        </Filterable>
      )}
      {selected && (
        <CustomerDetails
          customer={selected}
          onClose={() => setSelected(null)}
          onChanged={reload}
          onDeleted={(result) => setNotice(result.archived ? 'הלקוח הועבר לארכיון' : 'הלקוח נמחק')}
          onEdited={() => setNotice('הלקוח עודכן בהצלחה')}
          onReport={customerReport.open}
          onPurchases={purchases.open}
          onPay={(id) => { setNotice(''); setPayFor(id); }}
        />
      )}
      {payFor !== null && (
        <Modal title="תשלום חדש" onClose={() => setPayFor(null)}>
          <PaymentForm
            customerId={payFor}
            onCreated={() => { setPayFor(null); setNotice('התשלום נשמר בהצלחה והיתרה עודכנה'); reload(); window.dispatchEvent(new Event(ALERTS_CHANGED)); }}
          />
        </Modal>
      )}
      {purchases.isOpen && purchases.error && <div className="status error">שגיאה בטעינת הרכישות</div>}
      {purchases.report && (
        <Modal title="רכישות העונה" onClose={purchases.close}>
          <CustomerReportPanel report={purchases.report} onClose={purchases.close} />
        </Modal>
      )}
      {customerReport.isOpen && customerReport.error && <div className="status error">שגיאה בטעינת הדו"ח</div>}
      {customerReport.report && (
        <Modal title="דו״ח עונה קודמת" onClose={customerReport.close}>
          <CustomerReportPanel report={customerReport.report} onClose={customerReport.close} />
        </Modal>
      )}
    </section>
  );
}
