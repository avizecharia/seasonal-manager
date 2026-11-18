import { ProductRow, gradeLabel } from '@seasonal-manager/shared-types';
import { Column, DataTable, PencilIcon } from '@seasonal-manager/client-utils';
import { formatMoney } from '@seasonal-manager/client-utils';

const carryOverHelp = 'מסמן אם מלאי שנשאר מהמוצר הזה עובר לעונה הבא בסגירת עונה. מוצר שלא מסומן נגרס בסגירה.';

const productColumns = (onSelect: (product: ProductRow) => void): Column<ProductRow>[] => [
  {
    key: 'name',
    header: 'מוצר',
    primary: true,
    sortValue: (p) => p.name,
    render: (p) => (
      <>
        {p.name}
        {p.archivedAt && <> <span className="badge">בארכיון</span></>}
      </>
    ),
  },
  { key: 'grade', header: 'דרגה', sortValue: (p) => p.grade ?? '', render: (p) => (p.grade ? gradeLabel(p.grade) : '-') },
  {
    key: 'carryOver',
    header: 'עובר לעונה הבא?',
    sortValue: (p) => Number(p.carryOver),
    render: (p) => (
      <>
        <span className="badge">{p.carryOver ? 'כן' : 'לא'}</span>{' '}
        <span className="help" title={carryOverHelp}>?</span>
      </>
    ),
  },
  {
    key: 'details',
    header: 'פרטים',
    render: (p) => (
      <button type="button" className="secondary icon-action" aria-label="פרטים ועריכה" title="פרטים ועריכה" aria-haspopup="dialog" onClick={(e) => { e.stopPropagation(); onSelect(p); }}><PencilIcon /></button>
    ),
  },
  { key: 'supplier', header: 'ספק', sortValue: (p) => p.supplierName, render: (p) => p.supplierName },
  { key: 'cost', header: 'מחיר קנייה', sortValue: (p) => p.purchaseCost ?? -1, render: (p) => (p.purchaseCost == null ? '-' : formatMoney(p.purchaseCost)) },
  { key: 'price', header: 'מחיר מכירה', sortValue: (p) => p.basePrice ?? -1, render: (p) => (p.basePrice == null ? '-' : formatMoney(p.basePrice)) },
];

export function ProductTable({ products, onSelect }: { products: ProductRow[]; onSelect: (product: ProductRow) => void }) {
  return <DataTable columns={productColumns(onSelect)} rows={products} rowKey={(p) => p.id} emptyText="עדיין אין מוצרים בעונה הזו" onRowClick={onSelect} />;
}
