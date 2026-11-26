import { useBusinessDataRefresh } from '../../Helpers/Shared/BusinessData.helpers';
import { useReloadable } from '@seasonal-manager/client-utils';
import { useEntityForm } from '@seasonal-manager/client-utils';

import { Supplier, validateSupplierInput, validateSupplierPaymentInput, validateSupplierUpdate } from '@seasonal-manager/shared-types';
import { createSupplierPayment } from '../../Services/Payment/Payment.servise';

import { emptySupplierForm, emptySupplierPaymentForm, supplierEditToInput, supplierFormToInput, supplierPaymentToInput } from '../../Helpers/Supplier/Supplier.helpers';
import { createSupplier, fetchSettlements, updateSupplier } from '../../Services/Supplier/Supplier.servise';

export function useSettlements(includeArchived = false) {
  const { data, error, refreshError, reload, update } = useReloadable(() => fetchSettlements(includeArchived), [includeArchived]);
  useBusinessDataRefresh('action',reload);
  return { settlements: data, error, refreshError, reload, update };
}

export function useSupplierEditForm(supplier: Supplier, onSaved: () => void) {
  return useEntityForm({
    initial: () => ({ name: supplier.name, phone: supplier.phone ?? '', email: supplier.email ?? '' }),
    validate: (values) => validateSupplierUpdate(supplierEditToInput(values)),
    save: (input) => updateSupplier(supplier.id, input),
    onSaved,
    reset: (current) => current,
  });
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

export function useSupplierPaymentForm(onCreated: () => void, supplierId?: number) {
  const { values, errors, saving, setField, submit } = useEntityForm({
    initial: () => ({ ...emptySupplierPaymentForm(), ...(supplierId ? { supplierId: String(supplierId) } : {}) }),
    validate: (values) => validateSupplierPaymentInput(supplierPaymentToInput(values)),
    save: createSupplierPayment,
    onSaved: onCreated,
    reset: (current) => ({ ...emptySupplierPaymentForm(), supplierId: current.supplierId, seasonId: current.seasonId }),
  });

  return { values, errors, saving, setField, submit };
}
