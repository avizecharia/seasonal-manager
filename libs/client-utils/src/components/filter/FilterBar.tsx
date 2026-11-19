import { ReactNode, useId, useState } from 'react';
import { ComboBox } from '../ComboBox';
import { FilterField, FilterOption, FilterValues } from './types';

export function FilterBar<T>({ fields, values, onChange, onReset, active, shown, total, extra }: {
  fields: FilterField<T>[];
  values: FilterValues;
  onChange: (key: string, value: string) => void;
  onReset: () => void;
  active: boolean;
  shown: number;
  total: number;
  extra?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const activeCount = fields.reduce((n, f) => n + (f.kind === 'date' ? Number(!!values[`${f.key}From`] || !!values[`${f.key}To`]) : Number(!!values[f.key])), 0);
  return (
    <>
    <div className="filter-toggle-row">
      <button type="button" className={`filter-toggle${open ? ' open' : ''}${active ? ' has-filters' : ''}`} aria-label="הצגת אפשרויות סינון" title="סינון" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((o) => !o)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 4h18l-7 8.5V19l-4 2v-8.5L3 4z" /></svg>
        {active && <span className="filter-badge" aria-label={`${activeCount} מסננים פעילים`}>{activeCount}</span>}
      </button>
      {active && !open && (
        <span className="filter-summary-inline">
          <span role="status">מוצגים {shown} מתוך {total}</span>
          <button type="button" className="link" onClick={onReset}>נקה סינון</button>
        </span>
      )}
    </div>
    <div className="filter-bar" id={panelId} role="search" aria-label="סינון" hidden={!open}>
      {fields.map((field) => {
        if (field.kind === 'text') {
          return (
            <label key={field.key}>{field.label}
              <input type="search" placeholder={field.placeholder ?? 'חיפוש...'} value={values[field.key] ?? ''} onChange={(e) => onChange(field.key, e.target.value)} />
            </label>
          );
        }
        if (field.kind === 'select') {
          const items = [{ value: '', label: field.allLabel }, ...(field.options as FilterOption[])];
          return (
            <ComboBox
              key={field.key}
              label={field.label}
              placeholder={field.allLabel}
              items={items}
              selectedKey={values[field.key] ?? ''}
              getKey={(o) => o.value}
              getLabel={(o) => o.label}
              onSelect={(o) => onChange(field.key, o.value)}
            />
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
      {extra}
      {active && open && (
        <div className="filter-summary">
          <span role="status">מוצגים {shown} מתוך {total}</span>
          <button type="button" className="link" onClick={onReset}>נקה סינון</button>
        </div>
      )}
    </div>
    </>
  );
}
