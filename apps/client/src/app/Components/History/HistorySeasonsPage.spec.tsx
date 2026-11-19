import { Season } from '@seasonal-manager/shared-types';
import { previousSeasons } from './HistorySeasonsPage';

const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const season = (id: number, start: string, end: string): Season =>
  ({ id, name: `עונה ${id}`, categoryId: 1, category: { id: 1, name: 'קטגוריה' }, year: 2025, startDate: day(start), endDate: day(end), active: false }) as Season;

describe('עונות קודמות להיסטוריה', () => {
  const current = season(3, '2025-09-01', '2026-06-30');
  const past = season(1, '2024-09-01', '2025-06-30');
  const overlapping = season(2, '2025-05-01', '2026-05-01');
  const future = season(4, '2026-09-01', '2027-06-30');

  it('עונה קודמת היא רק עונה שהסתיימה לפני תחילת העונה הנוכחית', () => {
    expect(previousSeasons([current, past, overlapping, future], current).map((s) => s.id)).toEqual([1]);
  });

  it('ממוין מהאחרונה אחורה', () => {
    const older = season(0, '2023-09-01', '2024-06-30');
    expect(previousSeasons([older, past, current], current).map((s) => s.id)).toEqual([1, 0]);
  });
});
