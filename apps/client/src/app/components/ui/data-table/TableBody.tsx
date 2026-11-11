import { ReactNode } from 'react';
import { Column } from './types';

/** חיתוך טקסט ארוך עם שלוש נקודות (הטקסט המלא נשאר ב-title). */
export function cell<T>(c: Column<T>, row: T): ReactNode {
  const v = c.render(row);
  if (c.truncate && typeof v === 'string' && v.length > c.truncate) {
    return <span title={v}>{v.slice(0, c.truncate)}…</span>;
  }
  return v;
}

interface BodyProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  onRowClick?: (row: T) => void;
}

export function TableBody<T>({ columns, rows, rowKey, onRowClick }: BodyProps<T>) {
  return (
    <tbody>
      {rows.map((r) => (
        <tr key={rowKey(r)} onClick={onRowClick && (() => onRowClick(r))} className={onRowClick ? 'clickable' : undefined}>
          {columns.map((c) => (
            <td key={c.key}>{cell(c, r)}</td>
          ))}
        </tr>
      ))}
    </tbody>
  );
}

/** תצוגת כרטיסים למובייל. */
export function CardList<T>({ columns, rows, rowKey, onRowClick }: BodyProps<T>) {
  const primary = columns.find((c) => c.primary) ?? columns[0];
  const badge = columns.find((c) => c.badge);
  const rest = columns.filter((c) => c !== primary && c !== badge);
  return (
    <div className="cards" data-testid="card-list">
      {rows.map((r) => (
        <div className="card" key={rowKey(r)} onClick={onRowClick && (() => onRowClick(r))}>
          <div className="top">
            <span>{cell(primary, r)}</span>
            {badge && badge.render(r)}
          </div>
          {rest.map((c) => (
            <div className="row" key={c.key}>
              <span>{c.header}</span>
              <span>{cell(c, r)}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
