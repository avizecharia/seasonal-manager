import { CreateExpenseInput, ExpenseRow } from '@seasonal-manager/shared-types';
import { todayIso } from '../../Payment/Helpers/Payment.helpers';

export interface ExpenseFormState {
  description: string;
  amount: string;
  spentAt: string;
}

export const emptyExpenseForm = (): ExpenseFormState => ({ description: '', amount: '', spentAt: todayIso() });

export const expenseToForm = (e: ExpenseRow): ExpenseFormState => ({ description: e.description, amount: String(e.amount), spentAt: e.spentAt });

export const expenseFormToInput = (seasonId: number, { description, amount, spentAt }: ExpenseFormState): CreateExpenseInput => ({
  seasonId,
  description: description.trim(),
  amount: amount.trim() === '' ? NaN : Number(amount),
  spentAt,
});

export const toggleSelection = (selected: number[], id: number) =>
  selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];

export const reminderText = (daysLeft: number) => (daysLeft === 0 ? 'היום' : daysLeft === 1 ? 'מחר' : `בעוד ${daysLeft} ימים`);

