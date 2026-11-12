import { ApproveCarryOverInput, CreateExpenseInput, ExpenseCarryOverProposal, ExpenseReminder, ExpenseRow } from '@seasonal-manager/shared-types';
import { getJson, postJson } from '@seasonal-manager/client-utils';

export const getExpenses = (seasonId: number) => getJson<ExpenseRow[]>(`/api/expenses?seasonId=${seasonId}`);

export const getCarryOverProposal = (seasonId: number) => getJson<ExpenseCarryOverProposal>(`/api/expenses/carry-over?seasonId=${seasonId}`);

export const getExpenseReminders = (seasonId: number) => getJson<ExpenseReminder[]>(`/api/expenses/reminders?seasonId=${seasonId}`);

export const postExpense = (input: CreateExpenseInput) => postJson<ExpenseRow>('/api/expenses', input);

export const postCarryOver = (input: ApproveCarryOverInput) => postJson<ExpenseRow[]>('/api/expenses/carry-over', input);

