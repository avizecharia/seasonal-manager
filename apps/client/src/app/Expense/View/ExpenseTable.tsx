import { ExpenseRow } from '@seasonal-manager/shared-types';
import { Column, DataTable } from '../../Shared/Components/ui/data-table/DataTable';
import { formatDate } from '../../Shared/Helpers/Date.helpers';
import { formatMoney } from '../../Shared/Helpers/Money.helpers';

const expenseColumns: Column<ExpenseRow>[] = [
  { key: 'description', header: 'תיאור', primary: true, sortValue: (e) => e.description, render: (e) => e.description },
  { key: 'date', header: 'תאריך', sortValue: (e) => e.spentAt, render: (e) => formatDate(e.spentAt) },
  { key: 'amount', header: 'סכום', sortValue: (e) => e.amount, render: (e) => formatMoney(e.amount) },
  { key: 'carried', header: 'מקור', badge: true, render: (e) => (e.kind === 'goods' ? <span className="badge">סחורה</span> : e.carriedFromId ? <span className="badge">הועברה מהעונה הקודמת</span> : '-') },
];

export function ExpenseTable({ expenses }: { expenses: ExpenseRow[] }) {
  return <DataTable columns={expenseColumns} rows={expenses} rowKey={(e) => e.id} emptyText="עדיין אין הוצאות בעונה הזו" />;
}

