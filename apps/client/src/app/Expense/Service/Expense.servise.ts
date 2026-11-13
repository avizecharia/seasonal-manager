import { ApproveCarryOverInput, CreateExpenseInput, UpdateExpenseInput, UpdateGoodsCostInput } from '@seasonal-manager/shared-types';
import {
  deleteExpense, getCarryOverProposal, getExpenseDeletePreview, getExpenseReminders, getExpenses, patchExpense, patchExpenseNotes, patchGoodsCost, patchGoodsNotes, postCarryOver, postExpense,
} from '../Dal/Expense.dal';

export const fetchExpenses = (seasonId: number) => getExpenses(seasonId);

export const fetchCarryOverProposal = (seasonId: number) => getCarryOverProposal(seasonId);

export const fetchExpenseReminders = (seasonId: number) => getExpenseReminders(seasonId);

export const createExpense = (input: CreateExpenseInput) => postExpense(input);

export const updateExpense = (id: number, input: UpdateExpenseInput) => patchExpense(id, input);

export const approveCarryOver = (input: ApproveCarryOverInput) => postCarryOver(input);

export const updateGoodsCost = (receiptId: number, input: UpdateGoodsCostInput) => patchGoodsCost(receiptId, input);

export const saveExpenseNotes = (id: number, notes: string | null) => patchExpenseNotes(id, notes);

export const saveGoodsExpenseNotes = (receiptId: number, notes: string | null) => patchGoodsNotes(receiptId, notes);

export const fetchExpenseDeletePreview = (id: number) => getExpenseDeletePreview(id);

export const removeExpense = (id: number) => deleteExpense(id);
