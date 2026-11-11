import { CustomerWithBalance } from '@seasonal-manager/shared-types';
import { Column, DataTable } from '../../Shared/Components/ui/data-table/DataTable';
import { formatMoney } from '../../Shared/Helpers/Money.helpers';

const customerColumns: Column<CustomerWithBalance>[] = [
  { key: 'name', header: 'שם', primary: true, sortValue: (c) => c.name, render: (c) => c.name },
  { key: 'phone', header: 'טלפון', render: (c) => c.phone ?? '-' },
  { key: 'balance', header: 'יתרה', sortValue: (c) => c.balance, render: (c) => formatMoney(c.balance) },
  { key: 'pending', header: "צ'קים שטרם נפרעו", sortValue: (c) => c.pendingChecks, render: (c) => (c.pendingChecks > 0 ? formatMoney(c.pendingChecks) : '-') },
];

export function CustomerTable({ customers }: { customers: CustomerWithBalance[] }) {
  return <DataTable columns={customerColumns} rows={customers} rowKey={(c) => c.id} emptyText="עדיין אין לקוחות" />;
}
