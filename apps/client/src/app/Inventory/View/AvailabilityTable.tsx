import { DataTable, Column } from '../../Shared/Components/ui/data-table/DataTable';
import { ProductAvailabilityRow } from '@seasonal-manager/shared-types';

const availabilityColumns: Column<ProductAvailabilityRow>[] = [
  { key: 'product', header: 'מוצר', primary: true, sortValue: (r) => r.productName, render: (r) => r.productName },
  { key: 'physical', header: 'מלאי פיזי', sortValue: (r) => r.physical, render: (r) => <span className="stock-physical">{r.physical}</span> },
  { key: 'reserved', header: 'מלאי תפוס (הזמנות)', sortValue: (r) => r.reserved, render: (r) => <span className="stock-reserved">{r.reserved}</span> },
  { key: 'available', header: 'מלאי זמין', sortValue: (r) => r.available, render: (r) => <span className="stock-available">{r.available}</span> },
];

export function AvailabilityView({ rows }: { rows: ProductAvailabilityRow[] }) {
  return <DataTable columns={availabilityColumns} rows={rows} rowKey={(r) => r.productName} emptyText="אין מלאי בעונה הזו" />;
}
