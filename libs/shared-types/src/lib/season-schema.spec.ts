import { createSeasonSchema } from './schemas';

describe('createSeasonSchema date range', () => {
  const startDate = Date.parse('2026-12-02T00:00:00Z');
  const input = { categoryId: 1, year: 2026, startDate, endDate: startDate };

  it('rejects an end date before the start with a clear message', () => {
    const { error } = createSeasonSchema.validate({ ...input, endDate: startDate - 86400000 });
    expect(error?.details[0].message).toBe('תאריך ההתחלה לא יכול להיות מאוחר מתאריך הסיום');
  });

  it.each([0, 86400000])('accepts an equal or later end date (offset %s)', (offset) => {
    expect(createSeasonSchema.validate({ ...input, endDate: startDate + offset }).error).toBeUndefined();
  });
});
