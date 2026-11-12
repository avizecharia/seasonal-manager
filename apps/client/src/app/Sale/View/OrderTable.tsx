import { useState } from 'react';
import { Link } from 'react-router-dom';
import { OrderStatus, SaleRow } from '@seasonal-manager/shared-types';
import { Column, DataTable } from '../../Shared/Components/ui/data-table/DataTable';
import { Modal } from '../../Shared/Components/ui/Modal';
import { formatDate } from '../../Shared/Helpers/Date.helpers';
import { formatMoney } from '../../Shared/Helpers/Money.helpers';

const orderColumns = (onPickedUp: (saleId: number) => void, onActivate: (saleId: number) => void, onCancel: (saleId: number) => void, docHref: (row: SaleRow) => string): Column<SaleRow>[] => [
  { key: 'customer', header: 'לקוח', primary: true, sortValue: (s) => s.customerName, render: (s) => s.customerName },
  { key: 'date', header: 'תאריך הזמנה', sortValue: (s) => s.createdAt, render: (s) => formatDate(s.createdAt) },
  { key: 'quantity', header: 'יחידות', sortValue: (s) => s.quantity, render: (s) => s.quantity },
  { key: 'total', header: 'סה"כ', sortValue: (s) => s.lineTotal, render: (s) => formatMoney(s.lineTotal) },
  {
    key: 'status',
    header: 'סטטוס',
    badge: true,
    sortValue: (s) => Number(s.pickedUp),
    render: (s) =>
      s.pickedUp ? (
        <>
          <span className="badge">נאסף</span>
          <Link className="secondary" to={docHref(s)} onClick={(e) => e.stopPropagation()}>הפק קבלה</Link>
        </>
      ) : s.status === OrderStatus.Draft ? (
        <>
          <span className="badge">טיוטה</span>
          <button type="button" className="secondary" onClick={(e) => { e.stopPropagation(); onActivate(s.id); }}>הפעל</button>
          <button type="button" className="link" onClick={(e) => { e.stopPropagation(); onCancel(s.id); }}>בטל</button>
        </>
      ) : (
        <>
          <button type="button" className="secondary" onClick={(e) => { e.stopPropagation(); onPickedUp(s.id); }}>סמן כנאסף</button>
          <button type="button" className="link" onClick={(e) => { e.stopPropagation(); onCancel(s.id); }}>בטל הזמנה</button>
        </>
      ),
  },
];

export function OrderTable({ orders, onPickedUp, onActivate, onCancel, docHref }: {
  orders: SaleRow[];
  onPickedUp: (saleId: number) => void;
  onActivate: (saleId: number) => void;
  onCancel: (saleId: number) => void;
  docHref: (row: SaleRow) => string;
}) {
  const [selected, setSelected] = useState<SaleRow | null>(null);
  return (
    <>
      <DataTable columns={orderColumns(onPickedUp, onActivate, onCancel, docHref)} rows={orders} rowKey={(s) => s.id} emptyText="אין הזמנות בעונה הזו" onRowClick={setSelected} />
      {selected && (
        <Modal title={`הזמנה - ${selected.customerName} - ${formatDate(selected.createdAt)}`} onClose={() => setSelected(null)}>
          <ul className="line-items">
            <li>
              {[selected.productName, selected.gradeLabel].filter(Boolean).join(' ')} — {selected.quantity} יח' × {formatMoney(selected.unitPrice)} = {formatMoney(selected.lineTotal)}
            </li>
          </ul>
        </Modal>
      )}
    </>
  );
}
