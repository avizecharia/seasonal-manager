import { useBusinessDataRefresh } from '../../Helpers/Shared/BusinessData.helpers';
import { useReloadable } from '@seasonal-manager/client-utils';
import { useEntityForm } from '@seasonal-manager/client-utils';

import { validatePaymentInput } from '@seasonal-manager/shared-types';
import { fetchCustomers } from '../../Services/Customer/Customer.servise';

import { useActionAsync as useAsync } from '../../Helpers/Shared/BusinessData.helpers';
import { ALERTS_CHANGED } from '../../Helpers/Shared/Alerts.helpers';
import { emptyPaymentForm, paymentFormToInput } from '../../Helpers/Payment/Payment.helpers';
import { createPayment, fetchPayments, redeemPayment } from '../../Services/Payment/Payment.servise';

export function usePayments() {
  const { data, error, reload: reloadData } = useReloadable(fetchPayments, []);
  useBusinessDataRefresh('action',reloadData);
  const reload = () => {
    reloadData();
    window.dispatchEvent(new Event(ALERTS_CHANGED));
  };
  const redeem = async (id: number) => {
    await redeemPayment(id);
    reload();
  };
  return { payments: data, error, reload, redeem };
}

export function usePaymentForm(onCreated: () => void, customerId?: number) {
  const customers = useAsync(fetchCustomers, []);
  const { values, errors, saving, setField, submit } = useEntityForm({
    initial: () => ({ ...emptyPaymentForm(), ...(customerId ? { customerId: String(customerId) } : {}) }),
    validate: (values) => validatePaymentInput(paymentFormToInput(values)),
    save: createPayment,
    onSaved: onCreated,
    reset: (current) => ({ ...emptyPaymentForm(), customerId: current.customerId, seasonId: current.seasonId }),
  });

  return { customers: customers.data, loadError: customers.error, values, errors, saving, setField, submit };
}
