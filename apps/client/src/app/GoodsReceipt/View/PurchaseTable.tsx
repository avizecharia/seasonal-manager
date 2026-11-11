import { PurchaseRow } from '@seasonal-manager/shared-types';
import { Column, DataTable } from '../../Shared/Components/ui/data-table/DataTable';
import { formatDate } from '../../Shared/Helpers/Date.helpers';
import { GoodsBadge } from '../../Inventory/View/InventoryTable';

const purchaseColumns: Column<PurchaseRow>[] = [
  { key: 'date', header: 'תאריך קבלה', primary: true, sortValue: (p) => p.receivedAt, render: (p) => formatDate(p.receivedAt) },
  { key: 'supplier', header: 'ספק', sortValue: (p) => p.supplierName, render: (p) => p.supplierName },
  { key: 'type', header: 'סוג סחורה', badge: true, render: (p) => <GoodsBadge type={p.type} /> },
  { key: 'boxes', header: 'קרטונים', sortValue: (p) => p.boxCount, render: (p) => p.boxCount },
  { key: 'items', header: 'סה"כ יחידות', sortValue: (p) => p.itemCount, render: (p) => p.itemCount },
];

export function PurchaseTable({ purchases }: { purchases: PurchaseRow[] }) {
  return <DataTable columns={purchaseColumns} rows={purchases} rowKey={(p) => p.id} emptyText="עדיין אין רכישות בעונה הזו" />;
}
