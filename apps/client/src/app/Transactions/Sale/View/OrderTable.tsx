import { useState } from 'react';
import { Link } from 'react-router-dom';
import { OrderStatus, SaleRow } from '@seasonal-manager/shared-types';
import { Column, DataTable } from '@seasonal-manager/client-utils';
import { EntityDetailsFlow } from '@seasonal-manager/client-utils';
import { formatDate } from '@seasonal-manager/client-utils';
import { formatMoney } from '@seasonal-manager/client-utils';
import { saveSaleNotes } from '../Service/Sale.servise';

const orderStatusLabel = (s: SaleRow) => (s.pickedUp ? 'נאסף' : s.status === OrderStatus.Draft ? 'טיוטה' : 'פעילה');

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

export function OrderTable({ orders, onPickedUp, onActivate, onCancel, docHref, onChanged }: {
  orders: SaleRow[];
  onPickedUp: (saleId: number) => void;
  onActivate: (saleId: number) => void;
  onCancel: (saleId: number) => void;
  docHref: (row: SaleRow) => string;
  onChanged?: () => void;
}) {
  const [selected, setSelected] = useState<SaleRow | null>(null);
  const close = () => setSelected(null);
  return (
    <>
      <DataTable columns={orderColumns(onPickedUp, onActivate, onCancel, docHref)} rows={orders} rowKey={(s) => s.id} emptyText="אין הזמנות בעונה הזו" onRowClick={setSelected} />
      {selected && (
        <EntityDetailsFlow
          title={`הזמנה - ${selected.customerName} - ${formatDate(selected.createdAt)}`}
          onClose={close}
          view={
            <>
              <div className="details">
                <div className="row"><span>לקוח</span><span>{selected.customerName}</span></div>
                <div className="row"><span>תאריך הזמנה</span><span>{formatDate(selected.createdAt)}</span></div>
                <div className="row"><span>סטטוס</span><span>{orderStatusLabel(selected)}</span></div>
              </div>
              <ul className="line-items">
                <li>
                  {[selected.productName, selected.gradeLabel].filter(Boolean).join(' ')} — {selected.quantity} יח' × {formatMoney(selected.unitPrice)} = {formatMoney(selected.lineTotal)}
                </li>
              </ul>
            </>
          }
          notes={{ value: selected.notes, save: (notes) => saveSaleNotes(selected.id, notes), onSaved: onChanged }}
          actions={
            <>
              {!selected.pickedUp && selected.status === OrderStatus.Draft && (
                <button type="button" className="secondary" onClick={() => { onActivate(selected.id); close(); }}>הפעל</button>
              )}
              {!selected.pickedUp && selected.status !== OrderStatus.Draft && (
                <button type="button" className="secondary" onClick={() => { onPickedUp(selected.id); close(); }}>סמן כנאסף</button>
              )}
              {!selected.pickedUp && (
                <button type="button" className="link" onClick={() => { onCancel(selected.id); close(); }}>בטל הזמנה</button>
              )}
              {selected.pickedUp && <Link className="secondary" to={docHref(selected)} onClick={close}>הפק קבלה</Link>}
            </>
          }
        />
      )}
    </>
  );
    }
