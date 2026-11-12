import { OrderStatus, SaleRow } from '@seasonal-manager/shared-types';
import { Column, DataTable } from '../../Shared/Components/ui/data-table/DataTable';
import { formatDate } from '../../Shared/Helpers/Date.helpers';
import { formatMoney } from '../../Shared/Helpers/Money.helpers';

const orderColumns = (onPickedUp: (saleId: number) => void, onActivate: (saleId: number) => void, onCancel: (saleId: number) => void): Column<SaleRow>[] => [
  { key: 'customer', header: 'לקוח', primary: true, sortValue: (s) => s.customerName, render: (s) => s.customerName },
  { key: 'date', header: 'תאריך הזמנה', sortValue: (s) => s.createdAt, render: (s) => formatDate(s.createdAt) },
  { key: 'product', header: 'מוצר', sortValue: (s) => s.productName, render: (s) => [s.productName, s.gradeLabel].filter(Boolean).join(' ') },
  { key: 'quantity', header: 'יחידות', sortValue: (s) => s.quantity, render: (s) => s.quantity },
  { key: 'total', header: 'סה"כ', sortValue: (s) => s.lineTotal, render: (s) => formatMoney(s.lineTotal) },
  {
    key: 'status',
    header: 'סטטוס',
    badge: true,
    sortValue: (s) => Number(s.pickedUp),
    render: (s) =>
      s.pickedUp ? (
        <span className="badge">נאסף</span>
      ) : s.status === OrderStatus.Draft ? (
        <>
          <span className="badge">טיוטה</span>
          <button type="button" className="secondary" onClick={() => onActivate(s.id)}>הפעל</button>
          <button type="button" className="link" onClick={() => onCancel(s.id)}>בטל</button>
        </>
      ) : (
        <>
          <button type="button" className="secondary" onClick={() => onPickedUp(s.id)}>סמן כנאסף</button>
          <button type="button" className="link" onClick={() => onCancel(s.id)}>בטל הזמנה</button>
        </>
      ),
  },
];

export function OrderTable({ orders, onPickedUp, onActivate, onCancel }: {
  orders: SaleRow[];
  onPickedUp: (saleId: number) => void;
  onActivate: (saleId: number) => void;
  onCancel: (saleId: number) => void;
}) {
  return <DataTable columns={orderColumns(onPickedUp, onActivate, onCancel)} rows={orders} rowKey={(s) => s.id} emptyText="אין הזמנות בעונה הזו" />;
}

