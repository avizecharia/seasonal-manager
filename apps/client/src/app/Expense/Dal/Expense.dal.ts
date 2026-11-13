import { ApproveCarryOverInput, CreateExpenseInput, ExpenseCarryOverProposal, ExpenseReminder, ExpenseRow, UpdateExpenseInput, UpdateGoodsCostInput } from '@seasonal-manager/shared-types';
import { getJson, patchJson, postJson } from '@seasonal-manager/client-utils';

export const getExpenses = (seasonId: number) => getJson<ExpenseRow[]>(`/api/expenses?seasonId=${seasonId}`);

export const getCarryOverProposal = (seasonId: number) => getJson<ExpenseCarryOverProposal>(`/api/expenses/carry-over?seasonId=${seasonId}`);

export const getExpenseReminders = (seasonId: number) => getJson<ExpenseReminder[]>(`/api/expenses/reminders?seasonId=${seasonId}`);

export const postExpense = (input: CreateExpenseInput) => postJson<ExpenseRow>('/api/expenses', input);

export const patchExpense = (id: number, input: UpdateExpenseInput) => patchJson<ExpenseRow>(`/api/expenses/${id}`, input);

export const postCarryOver = (input: ApproveCarryOverInput) => postJson<ExpenseRow[]>('/api/expenses/carry-over', input);


export const patchGoodsCost = (receiptId: number, input: UpdateGoodsCostInput) => patchJson<ExpenseRow>(`/api/expenses/goods/${receiptId}`, input);
