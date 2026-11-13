import { useReloadable } from '@seasonal-manager/client-utils';
import { useEntityForm } from '@seasonal-manager/client-utils';

import { validateSupplierInput, validateSupplierPaymentInput } from '@seasonal-manager/shared-types';
import { createSupplierPayment } from '../../../Payment/Service/Payment.servise';

import { emptySupplierForm, emptySupplierPaymentForm, supplierFormToInput, supplierPaymentToInput } from '../Helpers/Supplier.helpers';
import { createSupplier, fetchSettlements } from '../Service/Supplier.servise';

export function useSettlements() {
  const { data, error, reload } = useReloadable(fetchSettlements, []);
  return { settlements: data, error, reload };
}

export function useSupplierForm(onCreated: () => void) {
  const { values, errors, saving, setField, submit } = useEntityForm({
    initial: emptySupplierForm,
    validate: (values) => validateSupplierInput(supplierFormToInput(values)),
    save: createSupplier,
    onSaved: onCreated,
  });

  return { values, errors, saving, setField, submit };
}

export function useSupplierPaymentForm(onCreated: () => void) {
  const { values, errors, saving, setField, submit } = useEntityForm({
    initial: emptySupplierPaymentForm,
    validate: (values) => validateSupplierPaymentInput(supplierPaymentToInput(values)),
    save: createSupplierPayment,
    onSaved: onCreated,
    reset: (current) => ({ ...emptySupplierPaymentForm(), supplierId: current.supplierId }),
  });

  return { values, errors, saving, setField, submit };
}

