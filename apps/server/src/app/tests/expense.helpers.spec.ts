import { ExpenseEntity } from '../entities/entities';
import { addOneYearMs, daysBetween, toReminders } from '../Expense/Helpers/Expense.helpers';

const anchor = (isoDay: string) => Date.parse(`${isoDay}T00:00:00Z`);
const expense = (id: number, spentAt: number) => ({ id, seasonId: 1, description: `הוצאה ${id}`, amount: 100, spentAt }) as ExpenseEntity;

describe('עזרי הוצאות', () => {
  it('מוסיף שנה, כולל 29 בפברואר', () => {
    expect(addOneYearMs(anchor('2025-09-20'))).toBe(anchor('2026-09-20'));
    expect(addOneYearMs(anchor('2024-02-29'))).toBe(anchor('2025-02-28'));
  });

  it('מחשב ימים בין תאריכים', () => {
    expect(daysBetween(anchor('2026-09-01'), anchor('2026-09-15'))).toBe(14);
    expect(daysBetween(anchor('2026-09-15'), anchor('2026-09-01'))).toBe(-14);
  });

  it('תזכורת רק להוצאה שחוזרת בתוך 14 הימים הקרובים, ממוינת לפי קרבה', () => {
    const previous = [expense(1, anchor('2025-09-20')), expense(2, anchor('2025-09-10')), expense(3, anchor('2025-10-30')), expense(4, anchor('2025-08-30')), expense(5, anchor('2025-09-14'))];
    const reminders = toReminders(previous, anchor('2026-09-08'));
    expect(reminders.map((r) => [r.sourceId, r.daysLeft])).toEqual([[2, 2], [5, 6], [1, 12]]);
  });

  it('מעגן הוצאה שנשמרה כרגע מדויק ליום ישראל לפני חישוב השנה', () => {
    // 2025-09-20 01:30 Asia/Jerusalem = 2025-09-19T22:30:00Z; the recurring day must follow the Israel day (20th).
    const instant = Date.parse('2025-09-19T22:30:00Z');
    const reminders = toReminders([expense(1, instant)], anchor('2026-09-19'));
    expect(reminders).toHaveLength(1);
    expect(reminders[0].expectedDate).toBe(anchor('2026-09-20'));
    expect(reminders[0].daysLeft).toBe(1);
  });
});
