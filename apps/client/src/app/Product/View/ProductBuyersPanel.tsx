import { ProductBuyers } from '@seasonal-manager/shared-types';
import { Column, DataTable } from '../../Shared/Components/ui/data-table/DataTable';
import { formatMoney } from '../../Shared/Helpers/Money.helpers';

type Buyer = ProductBuyers['buyers'][number];

const buyerColumns: Column<Buyer>[] = [
  { key: 'name', header: 'לקוח', primary: true, sortValue: (b) => b.customerName, render: (b) => b.customerName },
  { key: 'boxes', header: 'קרטונים', sortValue: (b) => b.boxes, render: (b) => b.boxes },
  { key: 'quantity', header: 'יחידות', sortValue: (b) => b.quantity, render: (b) => b.quantity },
  { key: 'amount', header: 'סכום', sortValue: (b) => b.amount, render: (b) => formatMoney(b.amount) },
];

export function ProductBuyersPanel({ data, onClose }: { data: ProductBuyers; onClose: () => void }) {
  return (
    <div className="form" role="region" aria-label="קונים של מוצר">
      <h3>{data.productName} - {data.seasonName}</h3>
      <DataTable columns={buyerColumns} rows={data.buyers} rowKey={(b) => b.customerId} emptyText="עדיין לא נמכר בעונה הזו" />
      <p>סה"כ: <strong>{data.totalQuantity} יחידות, {formatMoney(data.totalAmount)}</strong></p>
      <button type="button" className="secondary" onClick={onClose}>סגור</button>
    </div>
  );
}
