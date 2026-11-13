import { CreateSupplierInput, CreateSupplierPaymentInput } from '@seasonal-manager/shared-types';
import { todayIso } from '../../../Payment/Helpers/Payment.helpers';

export interface SupplierPaymentFormState {
  supplierId: string;
  amount: string;
  paidAt: string;
}

export const emptySupplierPaymentForm = (): SupplierPaymentFormState => ({ supplierId: '', amount: '', paidAt: todayIso() });

export const supplierPaymentToInput = ({ supplierId, amount, paidAt }: SupplierPaymentFormState): CreateSupplierPaymentInput => ({
  supplierId: Number(supplierId),
  amount: amount.trim() === '' ? NaN : Number(amount),
  paidAt,
});

export interface SupplierFormState {
  name: string;
  phone: string;
  email: string;
}

export const emptySupplierForm: SupplierFormState = { name: '', phone: '', email: '' };

export function supplierFormToInput({ name, phone, email }: SupplierFormState): CreateSupplierInput {
  const trimmedPhone = phone.trim();
  const trimmedEmail = email.trim();
  return { name: name.trim(), ...(trimmedPhone ? { phone: trimmedPhone } : {}), ...(trimmedEmail ? { email: trimmedEmail } : {}) };
}
