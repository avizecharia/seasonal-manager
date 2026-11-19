import { useState } from 'react';
import { PAYMENT_METHOD_LABELS, PaymentDirection, PaymentMethod, PaymentRow } from '@seasonal-manager/shared-types';
import { Column, DataTable } from '@seasonal-manager/client-utils';
import { ActionButton } from '@seasonal-manager/client-utils';
import { EntityDetailsFlow } from '@seasonal-manager/client-utils';
import { formatDate } from '@seasonal-manager/client-utils';
import { formatMoney } from '@seasonal-manager/client-utils';
import { savePaymentNotes } from '../../Services/Payment/Payment.servise';

const kindLabel = (p: PaymentRow) => {
  if (p.method !== PaymentMethod.Check) return PAYMENT_METHOD_LABELS[p.method];
  if (!p.dueDate) return PAYMENT_METHOD_LABELS[PaymentMethod.Check];
  if (!p.pending) return `צ'ק נפרע (פירעון ${formatDate(p.dueDate)})`;
  return p.dueReached ? `צ'ק ממתין לפירעון מאז ${formatDate(p.dueDate)}` : `צ'ק דחוי - פירעון ${formatDate(p.dueDate)}`;
};

const isSupplier = (p: PaymentRow) => p.direction === PaymentDirection.ToSupplier;
const directionLabel = (p: PaymentRow) => (isSupplier(p) ? 'שולם לספק' : 'התקבל מלקוח');

const paymentColumns = (onRedeem: (id: number) => void): Column<PaymentRow>[] => [
  { key: 'party', header: 'לקוח / ספק', primary: true, sortValue: (p) => p.partyName, render: (p) => p.partyName },
  { key: 'direction', header: 'סוג', badge: true, sortValue: (p) => p.direction, render: (p) => <span className="badge">{directionLabel(p)}</span> },
  { key: 'season', header: 'עונה', render: (p) => p.seasonName ?? 'ללא שיוך לעונה' },
  { key: 'paidAt', header: 'תאריך', sortValue: (p) => p.paidAt, render: (p) => formatDate(p.paidAt) },
  { key: 'amount', header: 'סכום', sortValue: (p) => p.amount, render: (p) => formatMoney(p.amount) },
  { key: 'kind', header: 'אמצעי', badge: true, sortValue: (p) => p.dueDate ?? '', render: (p) => (p.dueDate ? <span className="badge">{kindLabel(p)}</span> : kindLabel(p)) },
  {
    key: 'redeem',
    header: 'פעולה',
    render: (p) => (p.pending ? <ActionButton className="secondary" stopPropagation action={() => onRedeem(p.id)} successMessage="הצ'ק סומן כנפרע">סמן כנפרע</ActionButton> : '-'),
  },
];

export function PaymentTable({ payments, onRedeem, onChanged }: { payments: PaymentRow[]; onRedeem: (id: number) => void; onChanged?: () => void }) {
  const [selected, setSelected] = useState<PaymentRow | null>(null);
  const close = () => setSelected(null);
  return (
    <>
      <DataTable columns={paymentColumns(onRedeem)} rows={payments} rowKey={(p) => p.id} emptyText="עדיין אין תשלומים" onRowClick={setSelected} />
      {selected && (
        <EntityDetailsFlow
          title={`${directionLabel(selected)} - ${selected.partyName} - ${formatMoney(selected.amount)}`}
          onClose={close}
          view={
            <div className="details">
              <div className="row"><span>עונה</span><span>{selected.seasonName ?? 'ללא שיוך לעונה'}</span></div>
              <div className="row"><span>סוג</span><span>{directionLabel(selected)}</span></div>
              <div className="row"><span>{isSupplier(selected) ? 'ספק' : 'לקוח'}</span><span>{selected.partyName}</span></div>
              <div className="row"><span>סכום</span><span>{formatMoney(selected.amount)}</span></div>
              <div className="row"><span>אמצעי</span><span>{kindLabel(selected)}</span></div>
              <div className="row"><span>תאריך תשלום</span><span>{formatDate(selected.paidAt)}</span></div>
              {selected.dueDate && <div className="row"><span>תאריך פירעון</span><span>{formatDate(selected.dueDate)}</span></div>}
              {selected.pending && selected.dueReached && <div className="row"><span>סטטוס</span><span>ממתין לפירעון</span></div>}
            </div>
          }
          notes={{ value: selected.notes, save: (notes) => savePaymentNotes(selected.id, notes), onSaved: onChanged }}
          actions={
            selected.pending ? <ActionButton className="secondary" action={async () => { await onRedeem(selected.id); close(); }} successMessage="הצ'ק סומן כנפרע">סמן כנפרע</ActionButton> : undefined
          }
        />
      )}
    </>
  );
}
