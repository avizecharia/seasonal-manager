import { useReloadable } from '@seasonal-manager/client-utils';
import { useEntityForm } from '@seasonal-manager/client-utils';

import { validatePaymentInput } from '@seasonal-manager/shared-types';
import { fetchCustomers } from '../../Partners/Customer/Service/Customer.servise';

import { useAsync } from '@seasonal-manager/client-utils';
import { ALERTS_CHANGED } from '../../Shared/Helpers/Alerts.helpers';
import { emptyPaymentForm, paymentFormToInput } from '../Helpers/Payment.helpers';
import { createPayment, fetchPayments, redeemPayment } from '../Service/Payment.servise';

export function usePayments() {
  const { data, error, reload: reloadData } = useReloadable(fetchPayments, []);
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
