import { PartnerSeasonAccount } from '../../../Payment/View/PartnerSeasonAccount';
import { DeleteResult, SupplierSettlement } from '@seasonal-manager/shared-types';
import { ActionButton, EntityDetailsFlow, formatMoney } from '@seasonal-manager/client-utils';
import { fetchSupplierDeletePreview, removeSupplier, restoreArchivedSupplier, saveSupplierNotes } from '../Service/Supplier.servise';
import { SupplierEditForm } from './SupplierEditForm';

/** Unified supplier popup: settlement details, edit in the same popup, notes, and a confirmed delete-or-archive flow. */
export function SupplierDetails({ settlement, onClose, onChanged, onDeleted, onEdited }: {
  settlement: SupplierSettlement;
  onClose: () => void;
  onChanged: () => void;
  onDeleted: (result: DeleteResult) => void;
  onEdited?: () => void;
}) {
  const archived = !!settlement.archivedAt;
  const supplier = { id: settlement.supplierId, name: settlement.supplierName, phone: settlement.phone ?? undefined, email: settlement.email ?? undefined };
  const restore = async () => {
    await restoreArchivedSupplier(settlement.supplierId);
    onChanged();
    onClose();
  };
  return (
    <EntityDetailsFlow
      title={`ספק - ${settlement.supplierName}`}
      onClose={onClose}
      view={
        <div className="details">
          {archived && <div className="row"><span>סטטוס</span><span className="badge">בארכיון</span></div>}
          <div className="row"><span>טלפון</span><span>{settlement.phone || '-'}</span></div>
          <div className="row"><span>מייל</span><span>{settlement.email || '-'}</span></div>
          <PartnerSeasonAccount partyId={settlement.supplierId} supplier />
          <div className="row"><span>נמכר בקונסיגנציה</span><span>{formatMoney(settlement.soldAmount)}</span></div>
          <div className="row"><span>רכישות שהגיעו</span><span>{formatMoney(settlement.regularPurchaseAmount ?? 0)}</span></div>
          <div className="row"><span>חוב קונסיגנציה</span><span>{formatMoney(settlement.consignmentOwedAmount ?? settlement.owedAmount)}</span></div>
          <div className="row"><span>שולם</span><span>{formatMoney(settlement.paidAmount)}</span></div>
          <div className="row"><span>{settlement.balance < 0 ? 'יתרת זכות אצל הספק' : 'יתרה לתשלום'}</span><span>{formatMoney(Math.abs(settlement.balance))}</span></div>
        </div>
      }
      edit={archived ? undefined : () => <SupplierEditForm supplier={supplier} onSaved={() => { onEdited?.(); onChanged(); onClose(); }} />}
      deleteFlow={
        archived
          ? undefined
          : {
              entityName: `הספק "${settlement.supplierName}"`,
              preview: () => fetchSupplierDeletePreview(settlement.supplierId),
              confirm: () => removeSupplier(settlement.supplierId),
              onDone: (result) => { onDeleted(result); onClose(); },
            }
      }
      notes={{ value: settlement.notes, save: (notes) => saveSupplierNotes(settlement.supplierId, notes), onSaved: onChanged }}
      actions={archived ? <ActionButton className="secondary" action={restore} pendingLabel="משחזר..." successMessage="שוחזר מהארכיון">שחזר מהארכיון</ActionButton> : undefined}
    />
  );
}
