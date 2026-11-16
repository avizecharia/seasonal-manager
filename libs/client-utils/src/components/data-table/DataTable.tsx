import { CardList, TableBody } from './TableBody';
import { TableHead } from './TableHead';
import { Column } from './types';
import { useMobileLayout } from '../../hooks/UseVirtualRows';
import { useSort } from './use-sort';

export type { Column } from './types';

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  emptyText: string;
  onRowClick?: (row: T) => void;
}

export function DataTable<T>({ columns, rows, rowKey, emptyText, onRowClick }: DataTableProps<T>) {
  const { sort, sorted, toggle } = useSort(rows, columns);
  const mobile = useMobileLayout();
  if (rows.length === 0) return <div className="status">{emptyText}</div>;
  return (
    <div data-testid="data-table">
      {!mobile ? <table>
        <TableHead columns={columns} sort={sort} onSort={toggle} />
        <TableBody columns={columns} rows={sorted} rowKey={rowKey} onRowClick={onRowClick} />
      </table> : <CardList columns={columns} rows={sorted} rowKey={rowKey} onRowClick={onRowClick} />}
    </div>
  );
}
