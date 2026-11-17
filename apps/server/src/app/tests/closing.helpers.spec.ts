import { nextSeasonDates } from '../Closing/Helpers/Closing.helpers';

const anchor = (isoDay: string) => Date.parse(`${isoDay}T00:00:00Z`);

describe('עזרי סגירת עונה', () => {
  it('תאריכי העונה הבאה: שנה קדימה, ו-29 בפברואר לא הופך לתאריך לא חוקי', () => {
    expect(nextSeasonDates({ startDate: anchor('2025-09-01'), endDate: anchor('2025-10-10') })).toEqual({ startDate: anchor('2026-09-01'), endDate: anchor('2026-10-10') });
    expect(nextSeasonDates({ startDate: anchor('2023-03-01'), endDate: anchor('2024-02-29') })).toEqual({ startDate: anchor('2024-03-01'), endDate: anchor('2025-02-28') });
    expect(nextSeasonDates({ startDate: anchor('2024-02-29'), endDate: anchor('2024-06-30') }).startDate).toBe(anchor('2025-02-28'));
  });
});
