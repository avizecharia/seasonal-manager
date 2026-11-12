import { DataTable, Column } from '../../Shared/Components/ui/data-table/DataTable';
import { GOODS_TYPE_LABELS, GoodsType, InventoryRow } from '@seasonal-manager/shared-types';
import { GroupedInventoryRow, groupInventoryRows } from '../Helpers/Inventory.helpers';

export function GoodsBadge({ type }: { type: GoodsType }) {
  return (
    <span className={`badge ${type === GoodsType.Consignment ? 'consignment' : ''}`}>
      {GOODS_TYPE_LABELS[type]}
    </span>
  );
}

const inventoryColumns: Column<GroupedInventoryRow>[] = [
  {
    key: 'product',
    header: 'מוצר',
    primary: true,
    sortValue: (r) => r.productName,
    render: (r) => r.productName,
  },
  { key: 'grade', header: 'דרגה', sortValue: (r) => r.gradeLabel ?? '', render: (r) => r.gradeLabel ?? '-' },
  { key: 'itemsPerBox', header: 'יחידות בקרטון', sortValue: (r) => r.itemsPerBox, render: (r) => r.itemsPerBox },
  { key: 'boxCount', header: 'קרטונים', sortValue: (r) => r.boxCount, render: (r) => r.boxCount },
  { key: 'units', header: 'יחידות', sortValue: (r) => r.units, render: (r) => r.units },
  { key: 'type', header: 'סוג סחורה', badge: true, render: (r) => <GoodsBadge type={r.goodsType} /> },
  { key: 'supplier', header: 'ספק', sortValue: (r) => r.supplierName, render: (r) => r.supplierName },
];

export function InventoryView({ rows }: { rows: InventoryRow[] }) {
  const groups = groupInventoryRows(rows);
  return <DataTable columns={inventoryColumns} rows={groups} rowKey={(r) => r.key} emptyText="אין מלאי בעונה הזו" />;
}
