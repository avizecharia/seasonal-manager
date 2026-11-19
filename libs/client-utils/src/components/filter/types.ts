export interface FilterOption {
  value: string;
  label: string;
}

/** One filter on a list screen. A screen only declares its fields; the mechanism is shared. */
export type FilterField<T> =
  | { kind: 'text'; key: string; label: string; placeholder?: string; text: (row: T) => string }
  | { kind: 'select'; key: string; label: string; allLabel: string; options: FilterOption[] | ((rows: T[]) => FilterOption[]); value: (row: T) => string }
  | { kind: 'date'; key: string; label: string; date: (row: T) => number };

/** Raw control values by key. Date fields use `<key>From` and `<key>To` (YYYY-MM-DD). */
export type FilterValues = Record<string, string>;

/** Select options taken from the distinct values in the screen's own rows (e.g. the customers that appear in the list). */
export const optionsFromRows = <T,>(get: (row: T) => string) => (rows: T[]): FilterOption[] =>
  [...new Set(rows.map(get).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'he')).map((value) => ({ value, label: value }));
