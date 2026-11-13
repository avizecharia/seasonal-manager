import { useReloadable } from '@seasonal-manager/client-utils';
import { useSelectedReport } from '@seasonal-manager/client-utils';
import { useEntityForm, messageOf } from '@seasonal-manager/client-utils';

import { validateCustomerInput } from '@seasonal-manager/shared-types';

import { customerFormToInput, emptyCustomerForm } from '../Helpers/Customer.helpers';
import { createCustomer, fetchCustomers, fetchLastSeasonReport, fetchSeasonPurchases } from '../Service/Customer.servise';

export function useCustomers() {
  const { data, error, reload } = useReloadable(fetchCustomers, []);
  return { customers: data, error, reload };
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
