import { useState } from 'react';
import { SALE_MODE_LABELS, SaleGroupRow } from '@seasonal-manager/shared-types';
import { Column, DataTable } from '@seasonal-manager/client-utils';
import { EntityDetailsFlow } from '@seasonal-manager/client-utils';
import { formatDate } from '@seasonal-manager/client-utils';
import { formatMoney } from '@seasonal-manager/client-utils';
import { saveSaleNotes } from '../../Services/Sale/Sale.servise';

const saleColumns: Column<SaleGroupRow>[] = [
  { key: 'date', header: 'תאריך', sortValue: (s) => s.createdAt, render: (s) => formatDate(s.createdAt) },
  { key: 'customer', header: 'לקוח', primary: true, sortValue: (s) => s.customerName, render: (s) => s.customerName },
  { key: 'quantity', header: 'יחידות', sortValue: (s) => s.quantity, render: (s) => s.quantity },
  { key: 'total', header: 'סה"כ', sortValue: (s) => s.total, render: (s) => formatMoney(s.total) },
  { key: 'mode', header: 'סוג', badge: true, render: (s) => <span className="badge">{SALE_MODE_LABELS[s.mode]}</span> },
];

export function SaleTable({ sales, onChanged }: { sales: SaleGroupRow[]; onChanged?: () => void }) {
  const [selected, setSelected] = useState<SaleGroupRow | null>(null);
  return (
    <>
      <DataTable columns={saleColumns} rows={sales} rowKey={(s) => s.groupId} emptyText="עדיין אין מכירות בעונה הזו" onRowClick={setSelected} />
      {selected && (
        <EntityDetailsFlow
          title={`עסקה - ${selected.customerName} - ${formatDate(selected.createdAt)}`}
          onClose={() => setSelected(null)}
          view={
            <>
              <div className="details">
                <div className="row"><span>לקוח</span><span>{selected.customerName}</span></div>
                <div className="row"><span>תאריך</span><span>{formatDate(selected.createdAt)}</span></div>
                <div className="row"><span>סוג</span><span>{SALE_MODE_LABELS[selected.mode]}</span></div>
                <div className="row"><span>סטטוס</span><span>{selected.pickedUp ? 'נאסף' : 'טרם נאסף'}</span></div>
              </div>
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
          notes={{ value: selected.notes, save: (notes) => saveSaleNotes(selected.id, notes), onSaved: onChanged }}
        />
      )}
    </>
  );
}
