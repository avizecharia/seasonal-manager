import { SupplierSettlement } from '@seasonal-manager/shared-types';
import { EntityCreateFlow } from '@seasonal-manager/client-utils';
import { SupplierPaymentForm } from './SupplierPaymentForm';

/** Shared "pay a supplier" entry point, used by both the Suppliers and Payments screens. */
export function SupplierPaymentFlow({ suppliers, onCreated }: { suppliers: SupplierSettlement[]; onCreated: () => void }) {
  return (
    <EntityCreateFlow
      heading="תשלום לספק"
      addLabel="+ תשלום לספק"
      modalTitle="תשלום לספק"
      savedNotice="התשלום נשמר בהצלחה והיתרה עודכנה"
      onCreated={onCreated}
      renderForm={(done) => <SupplierPaymentForm suppliers={suppliers.filter((s) => !s.archivedAt)} onCreated={done} />}
    />
  );
}
