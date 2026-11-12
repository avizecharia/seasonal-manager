import { CreateSupplierPaymentInput } from '@seasonal-manager/shared-types';
import { todayIso } from '../../Payment/Helpers/Payment.helpers';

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
