import { DataTable, Column } from '../../Shared/Components/ui/data-table/DataTable';
import { GOODS_TYPE_LABELS, GoodsType, InventoryRow } from '@seasonal-manager/shared-types';

export function GoodsBadge({ type }: { type: GoodsType }) {
  return (
    <span className={`badge ${type === GoodsType.Consignment ? 'consignment' : ''}`}>
      {GOODS_TYPE_LABELS[type]}
    </span>
  );
}

const inventoryColumns: Column<InventoryRow>[] = [
  {
    key: 'product',
    header: 'מוצר',
    primary: true,
    sortValue: (r) => r.productName,
    render: (r) => r.productName,
  },
  { key: 'grade', header: 'דרגה', sortValue: (r) => r.gradeLabel ?? '', render: (r) => r.gradeLabel ?? '-' },
  { key: 'count', header: 'כמות בקרטון', sortValue: (r) => r.itemCount, render: (r) => r.itemCount },
  { key: 'type', header: 'סוג סחורה', badge: true, render: (r) => <GoodsBadge type={r.goodsType} /> },
  { key: 'supplier', header: 'ספק', sortValue: (r) => r.supplierName, render: (r) => r.supplierName },
];

export function InventoryView({ rows }: { rows: InventoryRow[] }) {
  return <DataTable columns={inventoryColumns} rows={rows} rowKey={(r) => r.boxId} emptyText="אין מלאי בעונה הזו" />;
}
