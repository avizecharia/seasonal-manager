import { OrderEditForm } from './OrderEditForm';
import { Season } from '@seasonal-manager/shared-types';
import { ReactNode, useState } from 'react';
import { Link } from 'react-router-dom';
import { SALE_MODE_LABELS, SaleGroupRow, SaleMode } from '@seasonal-manager/shared-types';
import { ActionButton, Column, DataTable, EntityDetailsFlow, formatDate, formatMoney, useReadOnly } from '@seasonal-manager/client-utils';
import { ORDER_STATUS_LABELS, orderGroupStatus } from '../../Helpers/Sale/Sale.helpers';
import { saveSaleNotes } from '../../Services/Sale/Sale.servise';

interface OrderActions {
  onPickedUp: (saleId: number) => unknown;
  onActivate: (saleId: number) => unknown;
  /** Asks for confirmation first; the page runs the actual cancel. */
  onCancelRequest: (order: SaleGroupRow) => void;
  docHref?: (order: SaleGroupRow) => string;
}

/** The buttons an order can have in its current state; shared by the row and the details popup. */
function OrderButtons({ order, actions, afterAction, stop }: { order: SaleGroupRow; actions: OrderActions; afterAction?: () => void; stop?: boolean }) {
  const status = orderGroupStatus(order);
  const readOnly = useReadOnly();
  if (status === 'cancelled') return null;
  const run = (fn: (id: number) => unknown) => async () => { await fn(order.id); afterAction?.(); };
  const buttons: ReactNode[] = [];
  if (status === 'draft') buttons.push(<ActionButton key="activate" className="secondary" stopPropagation={stop} action={run(actions.onActivate)} successMessage="ההזמנה הופעלה">הפעל</ActionButton>);
  if (status === 'active') buttons.push(<ActionButton key="pickup" className="secondary" stopPropagation={stop} action={run(actions.onPickedUp)} successMessage="ההזמנה סומנה כנאספה">סמן כנאסף</ActionButton>);
  if (!readOnly && (status !== 'completed' || order.mode !== SaleMode.PreOrder)) buttons.push(<button key="cancel" type="button" className="link" onClick={(e) => { if (stop) e.stopPropagation(); actions.onCancelRequest(order); }}>{status === 'draft' ? 'בטל' : status === 'completed' ? 'בטל מכירה' : 'בטל הזמנה'}</button>);
  if (order.pickedUp && actions.docHref) buttons.push(<Link key="doc" className="secondary" to={actions.docHref(order)} onClick={(e) => { if (stop) e.stopPropagation(); }}>הפק קבלה</Link>);
  return <>{buttons}</>;
}

const orderColumns = (actions: OrderActions): Column<SaleGroupRow>[] => [
  { key: 'date', header: 'תאריך', sortValue: (s) => s.createdAt, render: (s) => formatDate(s.createdAt) },
  { key: 'customer', header: 'לקוח', primary: true, sortValue: (s) => s.customerName, render: (s) => s.customerName },
  { key: 'quantity', header: 'יחידות', sortValue: (s) => s.quantity, render: (s) => s.quantity },
  { key: 'total', header: 'סה"כ', sortValue: (s) => s.total, render: (s) => formatMoney(s.total) },
  { key: 'mode', header: 'סוג', badge: true, render: (s) => <span className="badge">{SALE_MODE_LABELS[s.mode]}</span> },
  {
    key: 'status',
    header: 'סטטוס',
    badge: true,
    sortValue: (s) => orderGroupStatus(s),
    render: (s) => (
      <>
        <span className="badge">{ORDER_STATUS_LABELS[orderGroupStatus(s)]}</span>
        <OrderButtons order={s} actions={actions} stop />
      </>
    ),
  },
];

export function OrderTable({ orders, onChanged, season, ...actions }: { orders: SaleGroupRow[]; onChanged?: () => void; season?: Season } & OrderActions) {
  const [selected, setSelected] = useState<SaleGroupRow | null>(null);
  const close = () => setSelected(null);
  return (
    <>
      <DataTable columns={orderColumns(actions)} rows={orders} rowKey={(s) => s.groupId} emptyText="אין הזמנות בעונה הזו" onRowClick={setSelected} />
      {selected && (
        <EntityDetailsFlow
          title={`${SALE_MODE_LABELS[selected.mode]} - ${selected.customerName} - ${formatDate(selected.createdAt)}`}
          onClose={close}
          view={
            <>
              <div className="details">
                <div className="row"><span>לקוח</span><span>{selected.customerName}</span></div>
                <div className="row"><span>תאריך</span><span>{formatDate(selected.createdAt)}</span></div>
                <div className="row"><span>סוג</span><span>{SALE_MODE_LABELS[selected.mode]}</span></div>
                <div className="row"><span>סטטוס</span><span>{ORDER_STATUS_LABELS[orderGroupStatus(selected)]}</span></div>
              </div>
              {selected.cancelledAt && <p>בוטלה בתאריך {formatDate(selected.cancelledAt)}. הסכומים נשמרים להיסטוריה ואינם כלולים בחוב.</p>}
              {selected.cancelledAt && selected.notes && <p>הערות: {selected.notes}</p>}
              <ul className="line-items">
                {selected.items.map((item) => (
                  <li key={[item.productName, item.gradeLabel, item.unitPrice].join('|')}>
                    {[item.productName, item.gradeLabel].filter(Boolean).join(' ')} — {item.quantity} יח' × {formatMoney(item.unitPrice)} = {formatMoney(item.lineTotal)}
                  </li>
                ))}
              </ul>
              <p>סה"כ: <strong>{formatMoney(selected.total)}</strong></p>
            </>
          }
          edit={season && ['active', 'draft'].includes(orderGroupStatus(selected)) ? () => <OrderEditForm id={selected.id} season={season} onSaved={() => { onChanged?.(); close(); }} /> : undefined}
          notes={orderGroupStatus(selected) === 'cancelled' ? undefined : { value: selected.notes, save: (notes) => saveSaleNotes(selected.id, notes), onSaved: onChanged }}
          actions={<OrderButtons order={selected} actions={{ ...actions, onCancelRequest: (o) => { close(); actions.onCancelRequest(o); } }} afterAction={close} />}
        />
      )}
    </>
  );
}
