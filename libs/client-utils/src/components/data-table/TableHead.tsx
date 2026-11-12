import { Column, SortState } from './types';

export function TableHead<T>({ columns, sort, onSort }: { columns: Column<T>[]; sort: SortState | null; onSort: (key: string) => void }) {
  return (
    <thead data-testid="table-head">
      <tr>
        {columns.map((c) => (
          <th key={c.key} aria-sort={sort?.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
            {c.sortValue ? (
              <button className="th-sort" onClick={() => onSort(c.key)}>
                {c.header}
                {sort?.key === c.key ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}
              </button>
            ) : (
              c.header
            )}
          </th>
        ))}
      </tr>
    </thead>
  );
}
