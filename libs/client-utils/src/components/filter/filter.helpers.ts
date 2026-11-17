import { FilterField, FilterValues } from './types';

const norm = (s: string) => s.trim().toLowerCase();

function matches<T>(row: T, field: FilterField<T>, values: FilterValues): boolean {
  if (field.kind === 'text') {
    const query = norm(values[field.key] ?? '');
    return !query || norm(field.text(row)).includes(query);
  }
  if (field.kind === 'select') {
    const wanted = values[field.key] ?? '';
    return !wanted || field.value(row) === wanted;
  }
  const from = values[`${field.key}From`] ?? '';
  const to = values[`${field.key}To`] ?? '';
  if (!from && !to) return true;
  // UTC-day bucket of the stored epoch ms; matches the previous ISO-string slice behavior.
  const day = new Date(field.date(row)).toISOString().slice(0, 10);
  return (!from || day >= from) && (!to || day <= to);
}

export function filterRows<T>(rows: T[], fields: FilterField<T>[], values: FilterValues): T[] {
  return rows.filter((row) => fields.every((field) => matches(row, field, values)));
}

export const hasActiveFilters = (values: FilterValues) => Object.values(values).some((v) => v.trim() !== '');
