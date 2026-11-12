import { PAYMENT_METHOD_LABELS, PaymentMethod, PaymentRow } from '@seasonal-manager/shared-types';
import { Column, DataTable } from '../../Shared/Components/ui/data-table/DataTable';
import { formatDate } from '../../Shared/Helpers/Date.helpers';
import { formatMoney } from '../../Shared/Helpers/Money.helpers';

const kindLabel = (p: PaymentRow) => {
  if (p.method !== PaymentMethod.Check) return PAYMENT_METHOD_LABELS[p.method];
  if (!p.dueDate) return PAYMENT_METHOD_LABELS[PaymentMethod.Check];
  if (!p.pending) return `צ'ק נפרע (פירעון ${formatDate(p.dueDate)})`;
  return p.dueReached ? `צ'ק ממתין לפירעון מאז ${formatDate(p.dueDate)}` : `צ'ק דחוי - פירעון ${formatDate(p.dueDate)}`;
};

const paymentColumns = (onRedeem: (id: number) => void): Column<PaymentRow>[] => [
  { key: 'customer', header: 'לקוח', primary: true, sortValue: (p) => p.customerName, render: (p) => p.customerName },
  { key: 'paidAt', header: 'תאריך', sortValue: (p) => p.paidAt, render: (p) => formatDate(p.paidAt) },
  { key: 'amount', header: 'סכום', sortValue: (p) => p.amount, render: (p) => formatMoney(p.amount) },
  { key: 'kind', header: 'אמצעי', badge: true, sortValue: (p) => p.dueDate ?? '', render: (p) => (p.dueDate ? <span className="badge">{kindLabel(p)}</span> : kindLabel(p)) },
  {
    key: 'redeem',
    header: 'פעולה',
    render: (p) => (p.pending ? <button type="button" className="secondary" onClick={() => onRedeem(p.id)}>סמן כנפרע</button> : '-'),
  },
];

export function PaymentTable({ payments, onRedeem }: { payments: PaymentRow[]; onRedeem: (id: number) => void }) {
  return <DataTable columns={paymentColumns(onRedeem)} rows={payments} rowKey={(p) => p.id} emptyText="עדיין אין תשלומים" />;
}
