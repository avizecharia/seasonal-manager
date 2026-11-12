import { FormEvent, useState } from 'react';
import { validateSupplierInput, validateSupplierPaymentInput } from '@seasonal-manager/shared-types';
import { createSupplierPayment } from '../../Payment/Service/Payment.servise';
import { ApiError } from '@seasonal-manager/client-utils';
import { useAsync } from '@seasonal-manager/client-utils';
import { SupplierFormState, SupplierPaymentFormState, emptySupplierForm, emptySupplierPaymentForm, supplierFormToInput, supplierPaymentToInput } from '../Helpers/Supplier.helpers';
import { createSupplier, fetchSettlements } from '../Service/Supplier.servise';

export function useSettlements() {
  const [reloadKey, setReloadKey] = useState(0);
  const { data, error } = useAsync(fetchSettlements, [reloadKey]);
  return { settlements: data, error, reload: () => setReloadKey((k) => k + 1) };
}

export function useSupplierForm(onCreated: () => void) {
  const [values, setValues] = useState<SupplierFormState>(emptySupplierForm);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const setField = (field: keyof SupplierFormState, value: string) =>
    setValues((current) => ({ ...current, [field]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const checked = validateSupplierInput(supplierFormToInput(values));
    if ('errors' in checked) return setErrors(checked.errors);
    setErrors([]);
    setSaving(true);
    try {
      await createSupplier(checked.value);
      setValues(emptySupplierForm);
      onCreated();
    } catch (err) {
      setErrors(err instanceof ApiError && err.errors.length ? err.errors : [(err as Error).message || 'שגיאה בשמירה']);
    } finally {
      setSaving(false);
    }
  }

  return { values, errors, saving, setField, submit };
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

