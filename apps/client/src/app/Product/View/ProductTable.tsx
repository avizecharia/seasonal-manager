import { ProductRow, gradeLabel } from '@seasonal-manager/shared-types';
import { Column, DataTable } from '@seasonal-manager/client-utils';
import { formatMoney } from '@seasonal-manager/client-utils';

const carryOverHelp = 'מסמן אם מלאי שנשאר מהמוצר הזה עובר לעונה הבא בסגירת עונה. מוצר שלא מסומן נגרס בסגירה.';

const productColumns = (onChange: (id: number, carryOver: boolean) => void, onBuyers: (id: number) => void): Column<ProductRow>[] => [
  { key: 'name', header: 'מוצר', primary: true, sortValue: (p) => p.name, render: (p) => p.name },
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
    key: 'carryOverEdit',
    header: 'שינוי',
    render: (p) => (
      <button type="button" className="secondary" onClick={() => onChange(p.id, !p.carryOver)}>
        {p.carryOver ? 'סמן שלא עובר' : 'סמן שעובר'}
      </button>
    ),
  },
  {
    key: 'buyers',
    header: 'קונים',
    badge: true,
    render: (p) => <button type="button" className="secondary" onClick={() => onBuyers(p.id)}>מי קנה</button>,
  },
  { key: 'supplier', header: 'ספק', sortValue: (p) => p.supplierName, render: (p) => p.supplierName },
  { key: 'cost', header: 'מחיר קנייה', sortValue: (p) => p.purchaseCost ?? -1, render: (p) => (p.purchaseCost == null ? '-' : formatMoney(p.purchaseCost)) },
  { key: 'price', header: 'מחיר מכירה', sortValue: (p) => p.basePrice ?? -1, render: (p) => (p.basePrice == null ? '-' : formatMoney(p.basePrice)) },
];

export function ProductTable({ products, onChangeCarryOver, onBuyers }: { products: ProductRow[]; onChangeCarryOver: (id: number, carryOver: boolean) => void; onBuyers: (id: number) => void }) {
  return <DataTable columns={productColumns(onChangeCarryOver, onBuyers)} rows={products} rowKey={(p) => p.id} emptyText="עדיין אין מוצרים בעונה הזו" />;
}
