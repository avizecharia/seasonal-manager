import { useState } from 'react';
import { SALE_MODE_LABELS, SaleGroupRow } from '@seasonal-manager/shared-types';
import { Column, DataTable } from '../../Shared/Components/ui/data-table/DataTable';
import { Modal } from '../../Shared/Components/ui/Modal';
import { formatDate } from '../../Shared/Helpers/Date.helpers';
import { formatMoney } from '../../Shared/Helpers/Money.helpers';

const saleColumns: Column<SaleGroupRow>[] = [
  { key: 'date', header: 'תאריך', sortValue: (s) => s.createdAt, render: (s) => formatDate(s.createdAt) },
  { key: 'customer', header: 'לקוח', primary: true, sortValue: (s) => s.customerName, render: (s) => s.customerName },
  { key: 'quantity', header: 'יחידות', sortValue: (s) => s.quantity, render: (s) => s.quantity },
  { key: 'total', header: 'סה"כ', sortValue: (s) => s.total, render: (s) => formatMoney(s.total) },
  { key: 'mode', header: 'סוג', badge: true, render: (s) => <span className="badge">{SALE_MODE_LABELS[s.mode]}</span> },
];

export function SaleTable({ sales }: { sales: SaleGroupRow[] }) {
  const [selected, setSelected] = useState<SaleGroupRow | null>(null);
  return (
    <>
      <DataTable columns={saleColumns} rows={sales} rowKey={(s) => s.groupId} emptyText="עדיין אין מכירות בעונה הזו" onRowClick={setSelected} />
      {selected && (
        <Modal title={`עסקה - ${selected.customerName} - ${formatDate(selected.createdAt)}`} onClose={() => setSelected(null)}>
          <ul className="line-items">
            {selected.items.map((item) => (
              <li key={[item.productName, item.gradeLabel, item.unitPrice].join('|')}>
                {[item.productName, item.gradeLabel].filter(Boolean).join(' ')} — {item.quantity} יח' × {formatMoney(item.unitPrice)} = {formatMoney(item.lineTotal)}
              </li>
            ))}
          </ul>
          <p>סה"כ: <strong>{formatMoney(selected.total)}</strong></p>
        </Modal>
      )}
    </>
  );
}
