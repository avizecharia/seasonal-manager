import { FormEvent, useState } from 'react';
import { validateSupplierPaymentInput } from '@seasonal-manager/shared-types';
import { createSupplierPayment } from '../../Payment/Service/Payment.servise';
import { ApiError } from '../../Shared/Dal/Http';
import { useAsync } from '../../Shared/Helpers/UseAsync';
import { SupplierPaymentFormState, emptySupplierPaymentForm, supplierPaymentToInput } from '../Helpers/Supplier.helpers';
import { fetchSettlements } from '../Service/Supplier.servise';

export function useSettlements() {
  const [reloadKey, setReloadKey] = useState(0);
  const { data, error } = useAsync(fetchSettlements, [reloadKey]);
  return { settlements: data, error, reload: () => setReloadKey((k) => k + 1) };
}

export function useSupplierPaymentForm(onCreated: () => void) {
  const [values, setValues] = useState<SupplierPaymentFormState>(emptySupplierPaymentForm);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const setField = (field: keyof SupplierPaymentFormState, value: string) =>
    setValues((current) => ({ ...current, [field]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const checked = validateSupplierPaymentInput(supplierPaymentToInput(values));
    if ('errors' in checked) return setErrors(checked.errors);
    setErrors([]);
    setSaving(true);
    try {
      await createSupplierPayment(checked.value);
      setValues((current) => ({ ...emptySupplierPaymentForm(), supplierId: current.supplierId }));
      onCreated();
    } catch (err) {
      setErrors(err instanceof ApiError && err.errors.length ? err.errors : [(err as Error).message || 'שגיאה בשמירה']);
    } finally {
      setSaving(false);
    }
  }

  return { values, errors, saving, setField, submit };
}
