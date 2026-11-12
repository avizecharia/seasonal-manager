import { SupplierSettlement } from '@seasonal-manager/shared-types';
import { Column, DataTable } from '../../Shared/Components/ui/data-table/DataTable';
import { formatMoney } from '../../Shared/Helpers/Money.helpers';

const settlementColumns: Column<SupplierSettlement>[] = [
  { key: 'supplier', header: 'ספק', primary: true, sortValue: (s) => s.supplierName, render: (s) => s.supplierName },
  { key: 'sold', header: 'נמכר בקונסיגנציה', sortValue: (s) => s.soldAmount, render: (s) => formatMoney(s.soldAmount) },
  { key: 'owed', header: 'חוב לספק', sortValue: (s) => s.owedAmount, render: (s) => formatMoney(s.owedAmount) },
  { key: 'paid', header: 'שולם', sortValue: (s) => s.paidAmount, render: (s) => formatMoney(s.paidAmount) },
  { key: 'balance', header: 'יתרה לתשלום', sortValue: (s) => s.balance, render: (s) => formatMoney(s.balance) },
  { key: 'profit', header: 'הרווח שלי', sortValue: (s) => s.profit, render: (s) => formatMoney(s.profit) },
];

export function SettlementTable({ settlements }: { settlements: SupplierSettlement[] }) {
  return <DataTable columns={settlementColumns} rows={settlements} rowKey={(s) => s.supplierId} emptyText="עדיין אין ספקים" />;
}
