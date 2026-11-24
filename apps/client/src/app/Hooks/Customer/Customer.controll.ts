import { useReloadable } from '@seasonal-manager/client-utils';
import { useSelectedReport } from '@seasonal-manager/client-utils';
import { useEntityForm, messageOf } from '@seasonal-manager/client-utils';

import { Customer, validateCustomerInput, validateCustomerUpdate } from '@seasonal-manager/shared-types';

import { customerEditToInput, customerFormToInput, emptyCustomerForm } from '../../Helpers/Customer/Customer.helpers';
import { createCustomer, fetchCustomerAccount, fetchCustomers, fetchLastSeasonReport, fetchSeasonPurchases, updateCustomer } from '../../Services/Customer/Customer.servise';
import { useBusinessDataRefresh } from '../../Helpers/Shared/BusinessData.helpers';

export function useCustomers(includeArchived = false) {
  const { data, error, refreshError, reload, update } = useReloadable(() => fetchCustomers(includeArchived), [includeArchived]);
  // The list shows each customer's balance, which aggregates ALL seasons, so any order save invalidates it.
  useBusinessDataRefresh(['customer', 'order'], reload);
  return { customers: data, error, refreshError, reload, update };
}

export function useCustomerEditForm(customer: Customer, onSaved: () => void) {
  return useEntityForm({
    initial: () => ({ name: customer.name, phone: customer.phone ?? '', email: customer.email ?? '', type: customer.type ?? '' as const }),
    validate: (values) => validateCustomerUpdate(customerEditToInput(values)),
    save: (input) => updateCustomer(customer.id, input),
    onSaved,
    reset: (current) => current,
    errorsOf: (error) => messageOf(error, 'שגיאה בשמירה', false),
  });
}

export function useCustomerForm(onCreated: () => void) {
  const { values, errors, saving, setField, submit } = useEntityForm({
    initial: emptyCustomerForm,
    validate: (values) => validateCustomerInput(customerFormToInput(values)),
    save: createCustomer,
    onSaved: onCreated,
    errorsOf: (error) => messageOf(error, 'שגיאה בשמירה', false),
  });

  return { values, errors, saving, setField, submit };
}

export const useCustomerReport = (seasonId: number) => useSelectedReport(fetchLastSeasonReport, seasonId);

export const useCustomerPurchases = (seasonId: number) => useSelectedReport(fetchSeasonPurchases, seasonId);

export function useCustomerAccount(customerId: number, seasonId: number) {
  const state = useReloadable(() => fetchCustomerAccount(customerId, seasonId), [customerId, seasonId]);
  // The account's ordersTotal/paid/balance aggregate ALL seasons (see CustomerAccount), so any
  // order save invalidates them regardless of the season being viewed; a customer save can rename the party shown.
  useBusinessDataRefresh(['customer', 'order'], state.reload);
  return state;
}

