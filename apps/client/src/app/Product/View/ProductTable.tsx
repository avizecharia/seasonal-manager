import { GRADE_LABELS, MOISTURE_LABELS, Moisture, ProductRow } from '@seasonal-manager/shared-types';
import { Column, DataTable } from '../../Shared/Components/ui/data-table/DataTable';
import { formatMoney } from '../../Shared/Helpers/Money.helpers';

const productColumns = (onChange: (id: number, moisture: Moisture) => void): Column<ProductRow>[] => [
  { key: 'name', header: 'מוצר', primary: true, sortValue: (p) => p.name, render: (p) => p.name },
  { key: 'grade', header: 'דרגה', sortValue: (p) => p.grade ?? '', render: (p) => (p.grade ? GRADE_LABELS[p.grade] : '-') },
  { key: 'moisture', header: 'יבש / רטוב', sortValue: (p) => p.moisture, render: (p) => MOISTURE_LABELS[p.moisture] },
  {
    key: 'moistureEdit',
    header: 'שינוי',
    render: (p) => {
      const next = p.moisture === Moisture.Dry ? Moisture.Wet : Moisture.Dry;
      return <button type="button" className="secondary" onClick={() => onChange(p.id, next)}>{`סמן כ${MOISTURE_LABELS[next]}`}</button>;
    },
  },
  { key: 'supplier', header: 'ספק', sortValue: (p) => p.supplierName, render: (p) => p.supplierName },
  { key: 'price', header: 'מחיר ליחידה', sortValue: (p) => p.basePrice, render: (p) => formatMoney(p.basePrice) },
];

export function ProductTable({ products, onChangeMoisture }: { products: ProductRow[]; onChangeMoisture: (id: number, moisture: Moisture) => void }) {
  return <DataTable columns={productColumns(onChangeMoisture)} rows={products} rowKey={(p) => p.id} emptyText="עדיין אין מוצרים בעונה הזו" />;
}
