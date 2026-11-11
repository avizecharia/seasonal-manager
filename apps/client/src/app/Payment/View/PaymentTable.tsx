import { PaymentRow } from '@seasonal-manager/shared-types';
import { Column, DataTable } from '../../Shared/Components/ui/data-table/DataTable';
import { formatDate } from '../../Shared/Helpers/Date.helpers';
import { formatMoney } from '../../Shared/Helpers/Money.helpers';

const paymentColumns: Column<PaymentRow>[] = [
  { key: 'customer', header: 'לקוח', primary: true, sortValue: (p) => p.customerName, render: (p) => p.customerName },
  { key: 'paidAt', header: 'תאריך', sortValue: (p) => p.paidAt, render: (p) => formatDate(p.paidAt) },
  { key: 'amount', header: 'סכום', sortValue: (p) => p.amount, render: (p) => formatMoney(p.amount) },
  {
    key: 'kind',
    header: 'אמצעי',
    badge: true,
    sortValue: (p) => p.dueDate ?? '',
    render: (p) =>
      p.dueDate ? <span className="badge">{p.pending ? `צ'ק דחוי - נפרע ב-${formatDate(p.dueDate)}` : `צ'ק נפרע ב-${formatDate(p.dueDate)}`}</span> : 'מזומן/העברה',
  },
];

export function PaymentTable({ payments }: { payments: PaymentRow[] }) {
  return <DataTable columns={paymentColumns} rows={payments} rowKey={(p) => p.id} emptyText="עדיין אין תשלומים" />;
}
