import { SupplierSettlement } from '@seasonal-manager/shared-types';
import { Column, DataTable } from '@seasonal-manager/client-utils';
import { formatMoney } from '@seasonal-manager/client-utils';

const settlementColumns: Column<SupplierSettlement>[] = [
  {
    key: 'supplier',
    header: 'ספק',
    primary: true,
    sortValue: (s) => s.supplierName,
    render: (s) => (
      <>
        {s.supplierName}
        {s.archivedAt && <> <span className="badge">בארכיון</span></>}
      </>
    ),
  },
  { key: 'sold', header: 'נמכר בקונסיגנציה', sortValue: (s) => s.soldAmount, render: (s) => formatMoney(s.soldAmount) },
  { key: 'regular', header: 'רכישות שהגיעו', sortValue: (s) => s.regularPurchaseAmount ?? 0, render: (s) => formatMoney(s.regularPurchaseAmount ?? 0) },
  { key: 'consignment', header: 'חוב קונסיגנציה', sortValue: (s) => s.consignmentOwedAmount ?? s.owedAmount, render: (s) => formatMoney(s.consignmentOwedAmount ?? s.owedAmount) },
  { key: 'owed', header: 'סה״כ חיוב', sortValue: (s) => s.owedAmount, render: (s) => formatMoney(s.owedAmount) },
  { key: 'paid', header: 'שולם', sortValue: (s) => s.paidAmount, render: (s) => formatMoney(s.paidAmount) },
  { key: 'balance', header: 'יתרה לתשלום', sortValue: (s) => s.balance, render: (s) => formatMoney(s.balance) },
  { key: 'profit', header: 'רווח קונסיגנציה', sortValue: (s) => s.profit, render: (s) => formatMoney(s.profit) },
];

export function SettlementTable({ settlements, onSelect }: { settlements: SupplierSettlement[]; onSelect: (settlement: SupplierSettlement) => void }) {
  return <DataTable columns={settlementColumns} rows={settlements} rowKey={(s) => s.supplierId} emptyText="עדיין אין ספקים" onRowClick={onSelect} />;
}
