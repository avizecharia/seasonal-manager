import { ReactNode, useMemo, useState } from 'react';
import { FilterBar } from './FilterBar';
import { filterRows, hasActiveFilters } from './filter.helpers';
import { FilterField, FilterValues } from './types';

/**
 * Shared filtering for any list screen: renders the filter bar for the fields the screen declares,
 * hands the filtered rows to the screen's own list, and shows a reset message when nothing matches.
 */
export function Filterable<T>({ rows, fields, panelExtra, children }: {
  rows: T[];
  fields: FilterField<T>[];
  panelExtra?: ReactNode;
  children: (filtered: T[]) => ReactNode;
}) {
  const [values, setValues] = useState<FilterValues>({});
  const active = hasActiveFilters(values);
  const resolved = useMemo(
    () => fields.map((f) => (f.kind === 'select' && typeof f.options === 'function' ? { ...f, options: f.options(rows) } : f)),
    [fields, rows],
  );
  const filtered = useMemo(() => filterRows(rows, fields, values), [rows, fields, values]);
  const reset = () => setValues({});
  return (
    <>
      {(rows.length > 0 || panelExtra) && (
        <FilterBar
          fields={resolved}
          values={values}
          onChange={(key, value) => setValues((v) => ({ ...v, [key]: value }))}
          onReset={reset}
          active={active}
          shown={filtered.length}
          total={rows.length}
          extra={panelExtra}
        />
      )}
      {active && rows.length > 0 && filtered.length === 0 ? (
        <div className="status" role="status">
          לא נמצאו תוצאות לסינון שבחרת. <button type="button" className="link" onClick={reset}>נקה סינון</button>
        </div>
      ) : children(filtered)}
    </>
  );
}
