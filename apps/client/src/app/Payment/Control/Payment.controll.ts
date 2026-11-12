import { FormEvent, useState } from 'react';
import { validatePaymentInput } from '@seasonal-manager/shared-types';
import { fetchCustomers } from '../../Customer/Service/Customer.servise';
import { ApiError } from '@seasonal-manager/client-utils';
import { useAsync } from '@seasonal-manager/client-utils';
import { ALERTS_CHANGED } from '../../Shared/Helpers/Alerts.helpers';
import { PaymentFormState, emptyPaymentForm, paymentFormToInput } from '../Helpers/Payment.helpers';
import { createPayment, fetchPayments, redeemPayment } from '../Service/Payment.servise';

export function usePayments() {
  const [reloadKey, setReloadKey] = useState(0);
  const { data, error } = useAsync(fetchPayments, [reloadKey]);
  const reload = () => {
    setReloadKey((k) => k + 1);
    window.dispatchEvent(new Event(ALERTS_CHANGED));
  };
  const redeem = async (id: number) => {
    await redeemPayment(id);
    reload();
  };
  return { payments: data, error, reload, redeem };
}

export function usePaymentForm(onCreated: () => void) {
  const customers = useAsync(fetchCustomers, []);
  const [values, setValues] = useState<PaymentFormState>(emptyPaymentForm);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const setField = <K extends keyof PaymentFormState>(field: K, value: PaymentFormState[K]) =>
    setValues((current) => ({ ...current, [field]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const checked = validatePaymentInput(paymentFormToInput(values));
    if ('errors' in checked) return setErrors(checked.errors);
    setErrors([]);
    setSaving(true);
    try {
      await createPayment(checked.value);
      setValues((current) => ({ ...emptyPaymentForm(), customerId: current.customerId }));
      onCreated();
    } catch (err) {
      setErrors(err instanceof ApiError && err.errors.length ? err.errors : [(err as Error).message || 'שגיאה בשמירה']);
    } finally {
      setSaving(false);
    }
  }

  return { customers: customers.data, loadError: customers.error, values, errors, saving, setField, submit };
}

