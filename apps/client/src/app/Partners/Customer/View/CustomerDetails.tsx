import { PartnerSeasonAccount } from '../../../Payment/View/PartnerSeasonAccount';
import { CUSTOMER_TYPE_LABELS, CustomerWithBalance, DeleteResult, Season } from '@seasonal-manager/shared-types';
import { ActionButton, EntityDetailsFlow, confirmGone } from '@seasonal-manager/client-utils';
import { fetchCustomerDeletePreview, removeCustomer, restoreArchivedCustomer, saveCustomerNotes } from '../Service/Customer.servise';
import { CustomerAccountPanel } from './CustomerAccountPanel';
import { CustomerEditForm } from './CustomerEditForm';

/**
 * Unified customer popup: all details, related actions (season purchases / last-season report),
 * edit inside the same popup, notes, and a separate confirmed delete-or-archive flow.
 */
export function CustomerDetails({ customer, season, onClose, onChanged, onDeleted, onEdited, onReport, onPurchases, onPay, onGone }: {
  customer: CustomerWithBalance;
  season: Season;
  onClose: () => void;
  onChanged: () => void;
  onDeleted: (result: DeleteResult) => void;
  onEdited?: () => void;
  onReport: (customerId: number) => void;
  onPurchases: (customerId: number) => void;
  onPay?: (customerId: number) => void;
  /** The record was confirmed deleted (e.g. from another tab) - close and refresh instead of showing dead panels. */
  onGone?: () => void;
}) {
  const archived = !!customer.archivedAt;
  // A panel 404 alone does not prove deletion (its endpoint can 404 on a related record) - probe the customer's own endpoint first.
  const handleGone = () => {
    const act = onGone ?? (() => { onChanged(); onClose(); });
    void confirmGone(() => fetchCustomerDeletePreview(customer.id)).then((yes) => { if (yes) act(); });
  };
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
          <PartnerSeasonAccount partyId={customer.id} onGone={handleGone} />
          <CustomerAccountPanel customerId={customer.id} season={season} onGone={handleGone} />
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
          {archived && <ActionButton className="secondary" action={restore} pendingLabel="משחזר..." successMessage="שוחזר מהארכיון">שחזר מהארכיון</ActionButton>}
        </>
      }
    />
  );
          }
