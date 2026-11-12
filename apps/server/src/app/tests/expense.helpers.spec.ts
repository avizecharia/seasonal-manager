import { ExpenseEntity } from '../entities/entities';
import { addOneYear, daysBetween, toReminders } from '../Expense/Helpers/Expense.helpers';

const expense = (id: number, spentAt: string) => ({ id, seasonId: 1, description: `הוצאה ${id}`, amount: 100, spentAt }) as ExpenseEntity;

describe('עזרי הוצאות', () => {
  it('מוסיף שנה, כולל 29 בפברואר', () => {
    expect(addOneYear('2025-09-20')).toBe('2026-09-20');
    expect(addOneYear('2024-02-29')).toBe('2025-02-28');
  });

  it('מחשב ימים בין תאריכים', () => {
    expect(daysBetween('2026-09-01', '2026-09-15')).toBe(14);
    expect(daysBetween('2026-09-15', '2026-09-01')).toBe(-14);
  });

  it('תזכורת רק להוצאה שחוזרת בתוך 14 הימים הקרובים, ממוינת לפי קרבה', () => {
    const previous = [expense(1, '2025-09-20'), expense(2, '2025-09-10'), expense(3, '2025-10-30'), expense(4, '2025-08-30'), expense(5, '2025-09-14')];
    const reminders = toReminders(previous, '2026-09-08');
    expect(reminders.map((r) => [r.sourceId, r.daysLeft])).toEqual([[2, 2], [5, 6], [1, 12]]);
  });
});
