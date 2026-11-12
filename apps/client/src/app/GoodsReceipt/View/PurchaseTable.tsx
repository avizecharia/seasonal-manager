import { useState } from 'react';
import { GoodsType, PurchaseRow } from '@seasonal-manager/shared-types';
import { Column, DataTable } from '../../Shared/Components/ui/data-table/DataTable';
import { formatDate } from '../../Shared/Helpers/Date.helpers';
import { formatMoney } from '../../Shared/Helpers/Money.helpers';
import { GoodsBadge } from '../../Inventory/View/InventoryTable';
import { Modal } from '../../Shared/Components/ui/Modal';

const purchaseColumns: Column<PurchaseRow>[] = [
  { key: 'date', header: 'תאריך קבלה', primary: true, sortValue: (p) => p.receivedAt, render: (p) => formatDate(p.receivedAt) },
  { key: 'supplier', header: 'ספק', sortValue: (p) => p.supplierName, render: (p) => p.supplierName },
  { key: 'type', header: 'סוג סחורה', badge: true, render: (p) => <GoodsBadge type={p.type} /> },
  { key: 'boxes', header: 'קרטונים', sortValue: (p) => p.boxCount, render: (p) => p.boxCount },
  { key: 'items', header: 'סה"כ יחידות', sortValue: (p) => p.itemCount, render: (p) => p.itemCount },
  { key: 'cost', header: 'עלות', sortValue: (p) => p.cost ?? -1, render: (p) => (p.cost == null ? '—' : formatMoney(p.cost)) },
];

export function PurchaseTable({ purchases }: { purchases: PurchaseRow[] }) {
  const regularTotal = purchases.filter((p) => p.type === GoodsType.Regular).reduce((sum, p) => sum + (p.cost ?? 0), 0);
  const consignmentTotal = purchases.filter((p) => p.type === GoodsType.Consignment).reduce((sum, p) => sum + (p.cost ?? 0), 0);
  const [selected, setSelected] = useState<PurchaseRow | null>(null);
  return (
    <>
      <DataTable columns={purchaseColumns} rows={purchases} rowKey={(p) => p.id} emptyText="עדיין אין רכישות בעונה הזו" onRowClick={setSelected} />
      {selected && (
        <Modal title={`קבלה - ${selected.supplierName} - ${formatDate(selected.receivedAt)}`} onClose={() => setSelected(null)}>
          <ul className="line-items">
            {selected.items.map((item) => (
              <li key={[item.productName, item.gradeLabel].join('|')}>
                {[item.productName, item.gradeLabel].filter(Boolean).join(' ')} — {item.boxCount} קרטונים, {item.itemCount} יח'
              </li>
            ))}
          </ul>
        </Modal>
      )}
      {purchases.length > 0 && (
        <div className="status">
          סה"כ עלות רכישות רגילות: {formatMoney(regularTotal)}
          {consignmentTotal > 0 && <> &nbsp;|&nbsp; חוב קונסיגנציה צפוי: {formatMoney(consignmentTotal)}</>}
        </div>
      )}
    </>
  );
}
