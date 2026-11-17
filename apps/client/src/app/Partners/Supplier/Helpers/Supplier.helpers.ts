import { CreateSupplierInput, CreateSupplierPaymentInput, PaymentMethod, UpdateSupplierInput } from '@seasonal-manager/shared-types';
import { dayInputToMs } from '@seasonal-manager/client-utils';
import { todayIso } from '../../../Payment/Helpers/Payment.helpers';

export interface SupplierPaymentFormState {
  supplierId: string;
  seasonId: string;
  method: PaymentMethod;
  amount: string;
  paidAt: string;
  deferredCheck: boolean;
  dueDate: string;
}

export const emptySupplierPaymentForm = (): SupplierPaymentFormState => ({ supplierId: '', seasonId: '', method: PaymentMethod.Cash, amount: '', paidAt: todayIso(), deferredCheck: false, dueDate: '' });

export const supplierPaymentToInput = ({ supplierId, seasonId, method, amount, paidAt, deferredCheck, dueDate }: SupplierPaymentFormState): CreateSupplierPaymentInput => ({
  supplierId: Number(supplierId),
  seasonId: Number(seasonId),
  method,
  amount: amount.trim() === '' ? NaN : Number(amount),
  paidAt: dayInputToMs(paidAt),
  ...(method === PaymentMethod.Check && deferredCheck ? { dueDate: dayInputToMs(dueDate) } : {}),
});

export interface SupplierFormState {
  name: string;
  phone: string;
  email: string;
}

export const emptySupplierForm: SupplierFormState = { name: '', phone: '', email: '' };

/** Edit form sends explicit nulls so cleared fields are actually cleared server-side. */
export function supplierEditToInput({ name, phone, email }: SupplierFormState): UpdateSupplierInput {
  const trimmedPhone = phone.trim();
  const trimmedEmail = email.trim();
  return { name: name.trim(), phone: trimmedPhone ? trimmedPhone : null, email: trimmedEmail ? trimmedEmail : null };
}

export function supplierFormToInput({ name, phone, email }: SupplierFormState): CreateSupplierInput {
  const trimmedPhone = phone.trim();
  const trimmedEmail = email.trim();
  return { name: name.trim(), ...(trimmedPhone ? { phone: trimmedPhone } : {}), ...(trimmedEmail ? { email: trimmedEmail } : {}) };
}
