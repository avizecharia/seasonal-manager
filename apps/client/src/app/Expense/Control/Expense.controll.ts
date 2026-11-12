import { FormEvent, useState } from 'react';
import { validateExpenseInput } from '@seasonal-manager/shared-types';
import { ApiError } from '@seasonal-manager/client-utils';
import { useAsync } from '@seasonal-manager/client-utils';
import { ExpenseFormState, emptyExpenseForm, expenseFormToInput, toggleSelection } from '../Helpers/Expense.helpers';
import { approveCarryOver, createExpense, fetchCarryOverProposal, fetchExpenseReminders, fetchExpenses } from '../Service/Expense.servise';

const messageOf = (err: unknown) => (err instanceof ApiError && err.errors.length ? err.errors : [(err as Error).message || 'שגיאה בשמירה']);

export function useExpenses(seasonId: number) {
  const [reloadKey, setReloadKey] = useState(0);
  const expenses = useAsync(() => fetchExpenses(seasonId), [seasonId, reloadKey]);
  const proposal = useAsync(() => fetchCarryOverProposal(seasonId), [seasonId, reloadKey]);
  return { expenses: expenses.data, proposal: proposal.data, error: expenses.error || proposal.error, reload: () => setReloadKey((k) => k + 1) };
}

export function useExpenseForm(seasonId: number, onCreated: () => void) {
  const [values, setValues] = useState<ExpenseFormState>(emptyExpenseForm);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const setField = (field: keyof ExpenseFormState, value: string) => setValues((current) => ({ ...current, [field]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const checked = validateExpenseInput(expenseFormToInput(seasonId, values));
    if ('errors' in checked) return setErrors(checked.errors);
    setErrors([]);
    setSaving(true);
    try {
      await createExpense(checked.value);
      setValues(emptyExpenseForm());
      onCreated();
    } catch (err) {
      setErrors(messageOf(err));
    } finally {
      setSaving(false);
    }
  }

  return { values, errors, saving, setField, submit };
}

export function useCarryOver(seasonId: number, allIds: number[], onApproved: () => void) {
  const [selected, setSelected] = useState<number[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  async function approve() {
    setErrors([]);
    setSaving(true);
    try {
      await approveCarryOver({ seasonId, sourceIds: selected });
      setSelected([]);
      onApproved();
    } catch (err) {
      setErrors(messageOf(err));
    } finally {
      setSaving(false);
    }
  }

  return { selected, errors, saving, toggle: (id: number) => setSelected((s) => toggleSelection(s, id)), selectAll: () => setSelected(allIds), approve };
}

export const useExpenseReminders = (seasonId: number) => useAsync(() => fetchExpenseReminders(seasonId), [seasonId]);

