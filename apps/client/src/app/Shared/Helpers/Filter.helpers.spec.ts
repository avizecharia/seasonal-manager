import { FilterField, filterRows, hasActiveFilters } from '@seasonal-manager/client-utils';

interface Row { name: string; kind: string; day: number }
const rows: Row[] = [
  { name: 'מטעי הגליל', kind: 'a', day: Date.parse('2026-11-01T10:00:00Z') },
  { name: 'שדה דוד', kind: 'b', day: Date.parse('2026-11-10T10:00:00Z') },
  { name: 'הגליל התחתון', kind: 'b', day: Date.parse('2026-11-20T10:00:00Z') },
];
const fields: FilterField<Row>[] = [
  { kind: 'text', key: 'name', label: 'שם', text: (r) => r.name },
  { kind: 'select', key: 'kind', label: 'סוג', allLabel: 'הכל', options: [], value: (r) => r.kind },
  { kind: 'date', key: 'day', label: 'תאריך', date: (r) => r.day },
];

describe('filterRows', () => {
  it('בלי ערכים מחזיר הכל', () => {
    expect(filterRows(rows, fields, {})).toHaveLength(3);
    expect(hasActiveFilters({ name: ' ' })).toBe(false);
  });
  it('טקסט חופשי לא רגיש לרווחים ולאותיות', () => {
    expect(filterRows(rows, fields, { name: ' גליל ' }).map((r) => r.name)).toEqual(['מטעי הגליל', 'הגליל התחתון']);
  });
  it('בחירה מדויקת ושילוב עם טקסט', () => {
    expect(filterRows(rows, fields, { kind: 'b' })).toHaveLength(2);
    expect(filterRows(rows, fields, { kind: 'b', name: 'גליל' })).toHaveLength(1);
  });
  it('טווח תאריכים כולל את הקצוות', () => {
    expect(filterRows(rows, fields, { dayFrom: '2026-11-10', dayTo: '2026-11-20' })).toHaveLength(2);
    expect(filterRows(rows, fields, { dayTo: '2026-11-01' })).toHaveLength(1);
  });
});
