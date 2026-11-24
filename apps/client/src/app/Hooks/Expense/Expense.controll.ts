import { useActionAsync as useAsync } from '../../Helpers/Shared/BusinessData.helpers';
import { useBusinessDataRefresh } from '../../Helpers/Shared/BusinessData.helpers';
import { useEntityForm, messageOf, dayInputToMs } from '@seasonal-manager/client-utils';
import { useRef, useState } from 'react';
import { ExpenseRow, validateExpenseInput, validateExpenseUpdate, validateGoodsCostUpdate } from '@seasonal-manager/shared-types';

import { useReloadable } from '@seasonal-manager/client-utils';
import { emptyExpenseForm, expenseFormToInput, expenseToForm, toggleSelection } from '../../Helpers/Expense/Expense.helpers';
import { approveCarryOver, createExpense, updateExpense, updateGoodsCost, fetchCarryOverProposal, fetchExpenseReminders, fetchExpenses } from '../../Services/Expense/Expense.servise';

export function useExpenses(seasonId: number) {
  const expenses = useReloadable(() => fetchExpenses(seasonId), [seasonId]);
  const proposal = useReloadable(() => fetchCarryOverProposal(seasonId), [seasonId]);
  const reload = () => { expenses.reload(); proposal.reload(); };
  useBusinessDataRefresh('action',reload,seasonId);
  return { expenses: expenses.data, proposal: proposal.data, error: expenses.error || proposal.error, refreshError: expenses.refreshError || proposal.refreshError, reload, update: expenses.update };
}

export function useExpenseForm(seasonId: number, onCreated: () => void) {
  const { values, errors, saving, setField, submit } = useEntityForm({
    initial: emptyExpenseForm,
    validate: (values) => validateExpenseInput(expenseFormToInput(seasonId, values)),
    save: createExpense,
    onSaved: onCreated,
  });

  return { values, errors, saving, setField, submit };
}

export function useExpenseEditForm(expense: ExpenseRow, onSaved: () => void) {
  return useEntityForm({
    initial: () => expenseToForm(expense),
    validate: (values) => validateExpenseUpdate({ description: values.description.trim(), amount: values.amount.trim() === '' ? NaN : Number(values.amount), spentAt: dayInputToMs(values.spentAt) }),
    save: (input) => updateExpense(expense.id, input),
    onSaved,
    reset: (current) => current,
  });
}

export function useGoodsCostForm(expense: ExpenseRow, onSaved: () => void) {
  const perBox = expense.boxPrice != null;
  return useEntityForm({
    initial: () => ({ unitCost: String((perBox ? expense.boxPrice : expense.unitCost) ?? '') }),
    validate: (values) => {
      const value = values.unitCost.trim() === '' ? NaN : Number(values.unitCost);
      return validateGoodsCostUpdate(perBox ? { boxPrice: value } : { unitCost: value });
    },
    save: (input) => updateGoodsCost(-expense.id, input),
    onSaved,
    reset: (current) => current,
  });
}

export function useCarryOver(seasonId: number, allIds: number[], onApproved: () => void) {
  const [selected, setSelected] = useState<number[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);

  async function approve() {
    if (inFlight.current) return;
    inFlight.current = true;
    setErrors([]);
    setSaving(true);
    try {
      await approveCarryOver({ seasonId, sourceIds: selected });
      setSelected([]);
      onApproved();
    } catch (err) {
      setErrors(messageOf(err));
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return { selected, errors, saving, toggle: (id: number) => setSelected((s) => toggleSelection(s, id)), selectAll: () => setSelected(allIds), approve };
}

export const useExpenseReminders = (seasonId: number) => useAsync(() => fetchExpenseReminders(seasonId), [seasonId]);
