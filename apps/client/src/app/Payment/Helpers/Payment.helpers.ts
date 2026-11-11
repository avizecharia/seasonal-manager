import { CreatePaymentInput } from '@seasonal-manager/shared-types';

export interface PaymentFormState {
  customerId: string;
  amount: string;
  paidAt: string;
  deferredCheck: boolean;
  dueDate: string;
}

export const todayIso = () => new Date().toLocaleDateString('en-CA');

export const emptyPaymentForm = (): PaymentFormState => ({ customerId: '', amount: '', paidAt: todayIso(), deferredCheck: false, dueDate: '' });

export function paymentFormToInput({ customerId, amount, paidAt, deferredCheck, dueDate }: PaymentFormState): CreatePaymentInput {
  return {
    customerId: Number(customerId),
    amount: amount.trim() === '' ? NaN : Number(amount),
    paidAt,
    ...(deferredCheck ? { dueDate } : {}),
  };
}
