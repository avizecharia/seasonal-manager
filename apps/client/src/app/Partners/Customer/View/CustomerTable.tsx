import { CUSTOMER_TYPE_LABELS, CustomerWithBalance } from '@seasonal-manager/shared-types';
import { formatCustomerBalance } from '../Helpers/Customer.helpers';
import { Column, DataTable, PencilIcon } from '@seasonal-manager/client-utils';
import { formatMoney } from '@seasonal-manager/client-utils';

const customerColumns = (onSelect: (customer: CustomerWithBalance) => void): Column<CustomerWithBalance>[] => [
  {
    key: 'name',
    header: 'שם',
    primary: true,
    sortValue: (c) => c.name,
    render: (c) => (
      <>
        {c.name}
        {c.archivedAt && <> <span className="badge">בארכיון</span></>}
      </>
    ),
  },
  { key: 'phone', header: 'טלפון', render: (c) => c.phone ?? '-' },
  { key: 'email', header: 'מייל', render: (c) => c.email ?? '-' },
  { key: 'type', header: 'סוג', sortValue: (c) => c.type ?? '', render: (c) => (c.type ? CUSTOMER_TYPE_LABELS[c.type] : '-') },
  { key: 'balance', header: 'יתרה', sortValue: (c) => c.balance, render: (c) => formatCustomerBalance(c.balance) },
  { key: 'pending', header: "צ'קים שטרם נפרעו", sortValue: (c) => c.pendingChecks, render: (c) => (c.pendingChecks > 0 ? formatMoney(c.pendingChecks) : '-') },
  {
    key: 'details',
    header: 'פרטים',
    badge: true,
    render: (c) => (
      <button type="button" className="secondary icon-action" aria-label="פרטים ועריכה" title="פרטים ועריכה" aria-haspopup="dialog" onClick={(e) => { e.stopPropagation(); onSelect(c); }}><PencilIcon /></button>
    ),
  },
];

export function CustomerTable({ customers, onSelect }: { customers: CustomerWithBalance[]; onSelect: (customer: CustomerWithBalance) => void }) {
  return <DataTable columns={customerColumns(onSelect)} rows={customers} rowKey={(c) => c.id} emptyText="עדיין אין לקוחות" onRowClick={onSelect} />;
}
