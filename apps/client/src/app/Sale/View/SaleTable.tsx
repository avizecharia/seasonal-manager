import { SALE_MODE_LABELS, SaleRow } from '@seasonal-manager/shared-types';
import { Column, DataTable } from '../../Shared/Components/ui/data-table/DataTable';
import { formatDate } from '../../Shared/Helpers/Date.helpers';
import { formatMoney } from '../../Shared/Helpers/Money.helpers';

const saleColumns: Column<SaleRow>[] = [
  { key: 'date', header: 'תאריך', sortValue: (s) => s.createdAt, render: (s) => formatDate(s.createdAt) },
  { key: 'customer', header: 'לקוח', primary: true, sortValue: (s) => s.customerName, render: (s) => s.customerName },
  { key: 'product', header: 'מוצר', sortValue: (s) => s.productName, render: (s) => [s.productName, s.gradeLabel].filter(Boolean).join(' ') },
  { key: 'quantity', header: 'יחידות', sortValue: (s) => s.quantity, render: (s) => s.quantity },
  { key: 'price', header: 'מחיר ליחידה', sortValue: (s) => s.unitPrice, render: (s) => formatMoney(s.unitPrice) },
  { key: 'total', header: 'סה"כ', sortValue: (s) => s.lineTotal, render: (s) => formatMoney(s.lineTotal) },
  { key: 'mode', header: 'סוג', badge: true, render: (s) => <span className="badge">{SALE_MODE_LABELS[s.mode]}</span> },
];

export function SaleTable({ sales }: { sales: SaleRow[] }) {
  return <DataTable columns={saleColumns} rows={sales} rowKey={(s) => s.id} emptyText="עדיין אין מכירות בעונה הזו" />;
}
