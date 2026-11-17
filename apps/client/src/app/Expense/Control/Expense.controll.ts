import { useEntityForm, messageOf } from '@seasonal-manager/client-utils';
import { useRef, useState } from 'react';
import { ExpenseRow, validateExpenseInput, validateExpenseUpdate, validateGoodsCostUpdate } from '@seasonal-manager/shared-types';

import { useAsync } from '@seasonal-manager/client-utils';
import { emptyExpenseForm, expenseFormToInput, expenseToForm, toggleSelection } from '../Helpers/Expense.helpers';
import { approveCarryOver, createExpense, updateExpense, updateGoodsCost, fetchCarryOverProposal, fetchExpenseReminders, fetchExpenses } from '../Service/Expense.servise';

export function useExpenses(seasonId: number) {
  const [reloadKey, setReloadKey] = useState(0);
  const expenses = useAsync(() => fetchExpenses(seasonId), [seasonId, reloadKey]);
  const proposal = useAsync(() => fetchCarryOverProposal(seasonId), [seasonId, reloadKey]);
  return { expenses: expenses.data, proposal: proposal.data, error: expenses.error || proposal.error, reload: () => setReloadKey((k) => k + 1) };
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
    validate: (values) => validateExpenseUpdate({ description: values.description.trim(), amount: values.amount.trim() === '' ? NaN : Number(values.amount), spentAt: values.spentAt }),
    save: (input) => updateExpense(expense.id, input),
    onSaved,
    reset: (current) => current,
  });
}

export function useGoodsCostForm(expense: ExpenseRow, onSaved: () => void) {
  return useEntityForm({
    initial: () => ({ unitCost: String(expense.unitCost ?? '') }),
    validate: (values) => validateGoodsCostUpdate({ unitCost: values.unitCost.trim() === '' ? NaN : Number(values.unitCost) }),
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
