import { ExpenseReminder, ExpenseRow } from '@seasonal-manager/shared-types';
import { ExpenseEntity } from '../../entities/entities';

export const REMINDER_DAYS = 14;
const DAY_MS = 86_400_000;

export const todayInIsrael = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });

export function addOneYear(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const lastDayOfMonth = new Date(Date.UTC(year + 1, month, 0)).getUTCDate();
  return new Date(Date.UTC(year + 1, month - 1, Math.min(day, lastDayOfMonth))).toISOString().slice(0, 10);
}

export const daysBetween = (fromIso: string, toIso: string) =>
  Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / DAY_MS);

export const toExpenseRow = (expense: ExpenseEntity): ExpenseRow => ({
  id: expense.id,
  seasonId: expense.seasonId,
  description: expense.description,
  amount: expense.amount,
  spentAt: expense.spentAt,
  carriedFromId: expense.carriedFromId ?? undefined,
  notes: expense.notes ?? null,
});

export function toReminders(previous: ExpenseEntity[], today: string): ExpenseReminder[] {
  return previous
    .map((expense) => {
      const expectedDate = addOneYear(expense.spentAt);
      return { sourceId: expense.id, description: expense.description, amount: expense.amount, expectedDate, daysLeft: daysBetween(today, expectedDate) };
    })
    .filter((reminder) => reminder.daysLeft >= 0 && reminder.daysLeft <= REMINDER_DAYS)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}
