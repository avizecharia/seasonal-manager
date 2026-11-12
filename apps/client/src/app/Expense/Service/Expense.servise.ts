import { ApproveCarryOverInput, CreateExpenseInput } from '@seasonal-manager/shared-types';
import { getCarryOverProposal, getExpenseReminders, getExpenses, postCarryOver, postExpense } from '../Dal/Expense.dal';

export const fetchExpenses = (seasonId: number) => getExpenses(seasonId);

export const fetchCarryOverProposal = (seasonId: number) => getCarryOverProposal(seasonId);

export const fetchExpenseReminders = (seasonId: number) => getExpenseReminders(seasonId);

export const createExpense = (input: CreateExpenseInput) => postExpense(input);

export const approveCarryOver = (input: ApproveCarryOverInput) => postCarryOver(input);
