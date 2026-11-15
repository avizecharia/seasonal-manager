import { FilterField, FilterValues } from './types';

export function FilterBar<T>({ fields, values, onChange, onReset, active, shown, total }: {
  fields: FilterField<T>[];
  values: FilterValues;
  onChange: (key: string, value: string) => void;
  onReset: () => void;
  active: boolean;
  shown: number;
  total: number;
}) {
  return (
    <div className="filter-bar" role="search" aria-label="סינון">
      {fields.map((field) => {
        if (field.kind === 'text') {
          return (
            <label key={field.key}>{field.label}
              <input type="search" placeholder={field.placeholder ?? 'חיפוש...'} value={values[field.key] ?? ''} onChange={(e) => onChange(field.key, e.target.value)} />
            </label>
          );
        }
        if (field.kind === 'select') {
          return (
            <label key={field.key}>{field.label}
              <select value={values[field.key] ?? ''} onChange={(e) => onChange(field.key, e.target.value)}>
                <option value="">{field.allLabel}</option>
                {field.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
          );
        }
        return (
          <div className="filter-dates" key={field.key}>
            <label>{field.label} - מתאריך
              <input type="date" value={values[`${field.key}From`] ?? ''} onChange={(e) => onChange(`${field.key}From`, e.target.value)} />
            </label>
            <label>עד תאריך
              <input type="date" value={values[`${field.key}To`] ?? ''} onChange={(e) => onChange(`${field.key}To`, e.target.value)} />
            </label>
          </div>
        );
      })}
      {active && (
        <div className="filter-summary">
          <span role="status">מוצגים {shown} מתוך {total}</span>
          <button type="button" className="link" onClick={onReset}>נקה סינון</button>
        </div>
      )}
    </div>
  );
}
