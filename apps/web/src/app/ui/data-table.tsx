import { ReactNode, useMemo, useState } from 'react';

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  /** אם מוגדר, אפשר למיין לפי העמודה (לחיצה על הכותרת). */
  sortValue?: (row: T) => string | number;
  /** בכרטיס במובייל: העמודה הראשית מוצגת ככותרת הכרטיס, השאר כשורות. */
  primary?: boolean;
  /** בכרטיס במובייל: עמודה שמוצגת בפינת הכותרת (למשל תג). */
  badge?: boolean;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  emptyText: string;
}

/** טבלה גנרית: טבלה בדסקטופ, כרטיסים במובייל, מיון אופציונלי. אותו רכיב לכל המסכים (מלאי, לקוחות ועוד). */
export function DataTable<T>({ columns, rows, rowKey, emptyText }: DataTableProps<T>) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);

  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sort?.key);
    if (!sort || !col?.sortValue) return rows;
    const val = col.sortValue;
    return [...rows].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
    });
  }, [rows, columns, sort]);

  if (rows.length === 0) return <div className="status">{emptyText}</div>;

  const toggle = (key: string) =>
    setSort((s) => (s?.key === key ? (s.dir === 1 ? { key, dir: -1 } : null) : { key, dir: 1 }));

  const primary = columns.find((c) => c.primary) ?? columns[0];
  const badge = columns.find((c) => c.badge);
  const rest = columns.filter((c) => c !== primary && c !== badge);

  return (
    <>
      <table>
        <thead>
          <tr>
            {columns.map((c) => (
              <th
                key={c.key}
                aria-sort={sort?.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}
              >
                {c.sortValue ? (
                  <button className="th-sort" onClick={() => toggle(c.key)}>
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
        <tbody>
          {sorted.map((r) => (
            <tr key={rowKey(r)}>
              {columns.map((c) => (
                <td key={c.key}>{c.render(r)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="cards">
        {sorted.map((r) => (
          <div className="card" key={rowKey(r)}>
            <div className="top">
              <span>{primary.render(r)}</span>
              {badge && badge.render(r)}
            </div>
            {rest.map((c) => (
              <div className="row" key={c.key}>
                <span>{c.header}</span>
                <span>{c.render(r)}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
