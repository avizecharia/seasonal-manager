import { ApproveCarryOverInput, CreateExpenseInput, DeletePreview, ExpenseCarryOverProposal, ExpenseReminder, ExpenseRow, UpdateExpenseInput, UpdateGoodsCostInput } from '@seasonal-manager/shared-types';
import { getJson, patchBody, patchJson, postJson, remove } from '@seasonal-manager/client-utils';

export const getExpenses = (seasonId: number) => getJson<ExpenseRow[]>(`/api/expenses?seasonId=${seasonId}`);

export const getCarryOverProposal = (seasonId: number) => getJson<ExpenseCarryOverProposal>(`/api/expenses/carry-over?seasonId=${seasonId}`);

export const getExpenseReminders = (seasonId: number) => getJson<ExpenseReminder[]>(`/api/expenses/reminders?seasonId=${seasonId}`);

export const postExpense = (input: CreateExpenseInput) => postJson<ExpenseRow>('/api/expenses', input);

export const patchExpense = (id: number, input: UpdateExpenseInput) => patchJson<ExpenseRow>(`/api/expenses/${id}`, input);

export const postCarryOver = (input: ApproveCarryOverInput) => postJson<ExpenseRow[]>('/api/expenses/carry-over', input);


export const patchGoodsCost = (receiptId: number, input: UpdateGoodsCostInput) => patchJson<ExpenseRow>(`/api/expenses/goods/${receiptId}`, input);

export const patchExpenseNotes = (id: number, notes: string | null) => patchBody(`/api/expenses/${id}/notes`, { notes });

export const patchGoodsNotes = (receiptId: number, notes: string | null) => patchBody(`/api/expenses/goods/${receiptId}/notes`, { notes });

export const getExpenseDeletePreview = (id: number) => getJson<DeletePreview>(`/api/expenses/${id}/delete-preview`);

export const deleteExpense = (id: number) => remove(`/api/expenses/${id}`);
