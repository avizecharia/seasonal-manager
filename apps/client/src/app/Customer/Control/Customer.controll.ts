import { FormEvent, useState } from 'react';
import { validateCustomerInput } from '@seasonal-manager/shared-types';
import { ApiError } from '@seasonal-manager/client-utils';
import { useAsync } from '@seasonal-manager/client-utils';
import { CustomerFormState, customerFormToInput, emptyCustomerForm } from '../Helpers/Customer.helpers';
import { createCustomer, fetchCustomers, fetchLastSeasonReport, fetchSeasonPurchases } from '../Service/Customer.servise';

export function useCustomers() {
  const [reloadKey, setReloadKey] = useState(0);
  const { data, error } = useAsync(fetchCustomers, [reloadKey]);
  return { customers: data, error, reload: () => setReloadKey((k) => k + 1) };
}

export function useCustomerForm(onCreated: () => void) {
  const [values, setValues] = useState<CustomerFormState>(emptyCustomerForm);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const setField = (field: keyof CustomerFormState, value: string) =>
    setValues((current) => ({ ...current, [field]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const checked = validateCustomerInput(customerFormToInput(values));
    if ('errors' in checked) return setErrors(checked.errors);
    setErrors([]);
    setSaving(true);
    try {
      await createCustomer(checked.value);
      setValues(emptyCustomerForm);
      onCreated();
    } catch (err) {
      setErrors(err instanceof ApiError && err.errors.length ? err.errors : ['שגיאה בשמירה']);
    } finally {
      setSaving(false);
    }
  }

  return { values, errors, saving, setField, submit };
}

export function useCustomerReport(seasonId: number) {
  const [customerId, setCustomerId] = useState<number | null>(null);
  const { data, error } = useAsync(
    () => (customerId ? fetchLastSeasonReport(customerId, seasonId) : Promise.resolve(null)),
    [customerId, seasonId],
  );
  return { report: data, error, open: setCustomerId, close: () => setCustomerId(null), isOpen: customerId !== null };
}

export function useCustomerPurchases(seasonId: number) {
  const [customerId, setCustomerId] = useState<number | null>(null);
  const { data, error } = useAsync(
    () => (customerId ? fetchSeasonPurchases(customerId, seasonId) : Promise.resolve(null)),
    [customerId, seasonId],
  );
  return { report: data, error, open: setCustomerId, close: () => setCustomerId(null), isOpen: customerId !== null };
}

