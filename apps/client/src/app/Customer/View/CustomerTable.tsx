import { CUSTOMER_TYPE_LABELS, CustomerWithBalance } from '@seasonal-manager/shared-types';
import { Column, DataTable } from '../../Shared/Components/ui/data-table/DataTable';
import { formatMoney } from '../../Shared/Helpers/Money.helpers';

const customerColumns = (onReport: (customerId: number) => void, onPurchases: (customerId: number) => void): Column<CustomerWithBalance>[] => [
  { key: 'name', header: 'שם', primary: true, sortValue: (c) => c.name, render: (c) => c.name },
  { key: 'phone', header: 'טלפון', render: (c) => c.phone ?? '-' },
  { key: 'email', header: 'מייל', render: (c) => c.email ?? '-' },
  { key: 'type', header: 'סוג', sortValue: (c) => c.type ?? '', render: (c) => (c.type ? CUSTOMER_TYPE_LABELS[c.type] : '-') },
  { key: 'balance', header: 'יתרה', sortValue: (c) => c.balance, render: (c) => (c.balance < 0 ? `יתרת זכאי: ${formatMoney(-c.balance)}` : formatMoney(c.balance)) },
  { key: 'pending', header: "צ'קים שטרם נפרעו", sortValue: (c) => c.pendingChecks, render: (c) => (c.pendingChecks > 0 ? formatMoney(c.pendingChecks) : '-') },
  {
    key: 'purchases',
    header: 'מה קנה',
    badge: true,
    render: (c) => <button type="button" className="secondary" onClick={() => onPurchases(c.id)}>רכישות העונה</button>,
  },
  {
    key: 'report',
    header: 'דו"ח',
    badge: true,
    render: (c) => <button type="button" className="secondary" onClick={() => onReport(c.id)}>דו"ח עונה קודמת</button>,
  },
];

export function CustomerTable({ customers, onReport, onPurchases }: { customers: CustomerWithBalance[]; onReport: (customerId: number) => void; onPurchases: (customerId: number) => void }) {
  return <DataTable columns={customerColumns(onReport, onPurchases)} rows={customers} rowKey={(c) => c.id} emptyText="עדיין אין לקוחות" />;
}

