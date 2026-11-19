import { DataTable, Column, VirtualList } from '@seasonal-manager/client-utils';
import { GOODS_TYPE_LABELS, GoodsType } from '@seasonal-manager/shared-types';
import { InventoryDisplayRow } from '../../Helpers/Inventory/InventoryDisplay.helpers';

export function GoodsBadge({ type }: { type: GoodsType }) {
  return (
    <span className={`badge ${type === GoodsType.Consignment ? 'consignment' : ''}`}>
      {GOODS_TYPE_LABELS[type]}
    </span>
  );
}

const inventoryColumns: Column<InventoryDisplayRow>[] = [
  {
    key: 'product', header: 'מוצר', primary: true,
    sortValue: (r) => r.productName,
    render: (r) => <>{r.productName}{r.gradeLabel ? ` - ${r.gradeLabel}` : ''}{r.speciesLabel ? ` (${r.speciesLabel})` : ''}</>,
  },
  { key: 'supplier', header: 'ספק', sortValue: (r) => r.supplierName ?? '', render: (r) => r.supplierName ?? '-' },
  {
    key: 'cartons', header: 'קרטונים זמינים',
    render: (r) => r.availableCartons.length ? (
      <VirtualList rows={r.availableCartons} rowKey={(group) => group.key} className="inventory-carton-details" estimate={36}>
        {(group) => (
          <div className="inventory-carton-detail" key={group.key}>
            <span>{group.boxCount} קרטונים × {group.itemsPerBox} יח׳</span>
            <GoodsBadge type={group.goodsType} />
          </div>
        )}
      </VirtualList>
    ) : 'אין קרטונים זמינים',
  },
  { key: 'physical', header: 'מלאי פיזי', sortValue: (r) => r.physical, render: (r) => <span className="stock-physical">{r.physical}</span> },
  { key: 'reserved', header: 'תפוס (הזמנות)', sortValue: (r) => r.reserved, render: (r) => <span className="stock-reserved">{r.reserved}</span> },
  { key: 'available', header: 'זמין', sortValue: (r) => r.available, render: (r) => <span className="stock-available">{r.available}</span> },
];

export function InventoryView({ rows }: { rows: InventoryDisplayRow[] }) {
  return <DataTable columns={inventoryColumns} rows={rows} rowKey={(r) => r.key} emptyText="אין מלאי בעונה הזו" />;
}
