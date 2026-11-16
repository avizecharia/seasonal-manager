import { nextSeasonDates } from '../Closing/Helpers/Closing.helpers';

describe('עזרי סגירת עונה', () => {
  it('תאריכי העונה הבאה: שנה קדימה, ו-29 בפברואר לא הופך לתאריך לא חוקי', () => {
    expect(nextSeasonDates({ startDate: '2025-09-01', endDate: '2025-10-10' })).toEqual({ startDate: '2026-09-01', endDate: '2026-10-10' });
    expect(nextSeasonDates({ startDate: '2023-03-01', endDate: '2024-02-29' })).toEqual({ startDate: '2024-03-01', endDate: '2025-02-28' });
    expect(nextSeasonDates({ startDate: '2024-02-29', endDate: '2024-06-30' }).startDate).toBe('2025-02-28');
  });
});
