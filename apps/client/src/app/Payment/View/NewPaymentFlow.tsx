import { useState } from 'react';
import { SupplierSettlement } from '@seasonal-manager/shared-types';
import { EntityCreateFlow } from '@seasonal-manager/client-utils';
import { SupplierPaymentForm } from '../../Partners/Supplier/View/SupplierPaymentForm';
import { PaymentForm } from './PaymentForm';

type PaymentKind = 'customer' | 'supplier';

const KINDS: { value: PaymentKind; label: string }[] = [
  { value: 'customer', label: 'לקוח' },
  { value: 'supplier', label: 'ספק' },
];

function NewPaymentForm({ suppliers, onCreated }: { suppliers: SupplierSettlement[]; onCreated: () => void }) {
  const [kind, setKind] = useState<PaymentKind>('customer');
  return (
    <>
      <span className="field-label">תשלום מ / ל</span>
      <div className="type-picker" role="radiogroup" aria-label="סוג תשלום">
        {KINDS.map((k) => (
          <button key={k.value} type="button" role="radio" aria-checked={kind === k.value} className={kind === k.value ? 'active' : ''} onClick={() => setKind(k.value)}>{k.label}</button>
        ))}
      </div>
      {kind === 'customer'
        ? <PaymentForm onCreated={onCreated} />
        : <SupplierPaymentForm suppliers={suppliers.filter((s) => !s.archivedAt)} onCreated={onCreated} />}
    </>
  );
}

/** Single "new payment" entry point: the dialog first asks customer or supplier, then shows the matching form. */
export function NewPaymentFlow({ suppliers, onCreated }: { suppliers: SupplierSettlement[]; onCreated: () => void }) {
  return (
    <EntityCreateFlow
      heading="תשלומים"
      addLabel="+ תשלום חדש"
      modalTitle="תשלום חדש"
      savedNotice="התשלום נשמר בהצלחה והיתרה עודכנה"
      onCreated={onCreated}
      renderForm={(done) => <NewPaymentForm suppliers={suppliers} onCreated={done} />}
    />
  );
}
