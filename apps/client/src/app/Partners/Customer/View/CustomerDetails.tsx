import { CUSTOMER_TYPE_LABELS, CustomerWithBalance, DeleteResult } from '@seasonal-manager/shared-types';
import { EntityDetailsFlow, formatMoney } from '@seasonal-manager/client-utils';
import { fetchCustomerDeletePreview, removeCustomer, restoreArchivedCustomer, saveCustomerNotes } from '../Service/Customer.servise';
import { formatCustomerBalance } from '../Helpers/Customer.helpers';
import { CustomerEditForm } from './CustomerEditForm';

/**
 * Unified customer popup: all details, related actions (season purchases / last-season report),
 * edit inside the same popup, notes, and a separate confirmed delete-or-archive flow.
 */
export function CustomerDetails({ customer, onClose, onChanged, onDeleted, onEdited, onReport, onPurchases, onPay }: {
  customer: CustomerWithBalance;
  onClose: () => void;
  onChanged: () => void;
  onDeleted: (result: DeleteResult) => void;
  onEdited?: () => void;
  onReport: (customerId: number) => void;
  onPurchases: (customerId: number) => void;
  onPay?: (customerId: number) => void;
}) {
  const archived = !!customer.archivedAt;
  const restore = async () => {
    await restoreArchivedCustomer(customer.id);
    onChanged();
    onClose();
  };
  return (
    <EntityDetailsFlow
      title={`לקוח - ${customer.name}`}
      onClose={onClose}
      view={
        <div className="details">
          {archived && <div className="row"><span>סטטוס</span><span className="badge">בארכיון</span></div>}
          <div className="row"><span>שם</span><span>{customer.name}</span></div>
          <div className="row"><span>טלפון</span><span>{customer.phone || '-'}</span></div>
          <div className="row"><span>מייל</span><span>{customer.email || '-'}</span></div>
          <div className="row"><span>סוג</span><span>{customer.type ? CUSTOMER_TYPE_LABELS[customer.type] : '-'}</span></div>
          <div className="row"><span>יתרה</span><span>{formatCustomerBalance(customer.balance)}</span></div>
          {customer.pendingChecks > 0 && <div className="row"><span>צ'קים שטרם נפרעו</span><span>{formatMoney(customer.pendingChecks)}</span></div>}
        </div>
      }
      edit={archived ? undefined : () => <CustomerEditForm customer={customer} onSaved={() => { onEdited?.(); onChanged(); onClose(); }} />}
      deleteFlow={
        archived
          ? undefined
          : {
              entityName: `הלקוח "${customer.name}"`,
              preview: () => fetchCustomerDeletePreview(customer.id),
              confirm: () => removeCustomer(customer.id),
              onDone: (result) => { onDeleted(result); onClose(); },
            }
      }
      notes={{ value: customer.notes, save: (notes) => saveCustomerNotes(customer.id, notes), onSaved: onChanged }}
      actions={
        <>
          {onPay && !archived && <button type="button" className="secondary" onClick={() => { onClose(); onPay(customer.id); }}>קבלת תשלום</button>}
          <button type="button" className="secondary" onClick={() => { onClose(); onPurchases(customer.id); }}>רכישות העונה</button>
          <button type="button" className="secondary" onClick={() => { onClose(); onReport(customer.id); }}>דו״ח עונה קודמת</button>
          {archived && <button type="button" className="secondary" onClick={restore}>שחזר מהארכיון</button>}
        </>
      }
    />
  );
}
