import { ExpenseReminder, ExpenseRow, boxCost, roundToAgorot } from '@seasonal-manager/shared-types';
import { ExpenseEntity } from '../../entities/entities';
import { DAY_MS, israelDayAnchor, todayIsraelAnchor } from '../../Shared/Helpers/BusinessDate.helpers';

export const REMINDER_DAYS = 14;
export { todayIsraelAnchor };

/** Same UTC-anchored day one year later; 29 Feb becomes 28 Feb in a non-leap year. Input must be a day anchor. */
export function addOneYearMs(anchorMs: number): number {
  const d = new Date(anchorMs);
  const year = d.getUTCFullYear(), month = d.getUTCMonth(), day = d.getUTCDate();
  const lastDayOfMonth = new Date(Date.UTC(year + 1, month + 1, 0)).getUTCDate();
  return Date.UTC(year + 1, month, Math.min(day, lastDayOfMonth));
}

export const daysBetween = (fromAnchor: number, toAnchor: number) => Math.round((toAnchor - fromAnchor) / DAY_MS);

export const toExpenseRow = (expense: ExpenseEntity): ExpenseRow => ({
  id: expense.id,
  seasonId: expense.seasonId,
  description: expense.description,
  amount: expense.amount,
  spentAt: expense.spentAt,
  carriedFromId: expense.carriedFromId ?? undefined,
  notes: expense.notes ?? null,
});

export function toReminders(previous: ExpenseEntity[], todayAnchor: number): ExpenseReminder[] {
  return previous
    .map((expense) => {
      const expectedDate = addOneYearMs(israelDayAnchor(expense.spentAt));
      return { sourceId: expense.id, description: expense.description, amount: expense.amount, expectedDate, daysLeft: daysBetween(todayAnchor, expectedDate) };
    })
    .filter((reminder) => reminder.daysLeft >= 0 && reminder.daysLeft <= REMINDER_DAYS)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

/**
 * Cost of the arrived goods of one receipt: the canonical per-box cost summed over each arrived box,
 * so a per-box price multiplies by the box count. Same rule as the summary (BOX_COST_SQL per box).
 */
export const goodsReceiptCost = (boxItemCounts: number[], receipt: { unitCost?: number | null; boxPrice?: number | null }): number =>
  roundToAgorot(boxItemCounts.reduce((sum, itemCount) => sum + boxCost({ itemCount, unitCost: receipt.unitCost, boxPrice: receipt.boxPrice }), 0));
