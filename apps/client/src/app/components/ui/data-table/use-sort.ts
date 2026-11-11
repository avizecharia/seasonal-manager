import { useMemo, useState } from 'react';
import { Column, SortState } from './types';

/** Hook: מצב המיון והשורות הממוינות. הטבלה עצמה לא יודעת איך ממיינים. */
export function useSort<T>(rows: T[], columns: Column<T>[]) {
  const [sort, setSort] = useState<SortState | null>(null);

  const sorted = useMemo(() => {
    const val = columns.find((c) => c.key === sort?.key)?.sortValue;
    if (!sort || !val) return rows;
    return [...rows].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
    });
  }, [rows, columns, sort]);

  const toggle = (key: string) =>
    setSort((s) => (s?.key === key ? (s.dir === 1 ? { key, dir: -1 } : null) : { key, dir: 1 }));

  return { sort, sorted, toggle };
}
