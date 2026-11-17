import { CreatePaymentInput, PAYMENT_METHOD_LABELS, PaymentMethod } from '@seasonal-manager/shared-types';
import { dayInputToMs } from '@seasonal-manager/client-utils';

export interface PaymentFormState {
  customerId: string;
  seasonId: string;
  method: PaymentMethod;
  amount: string;
  paidAt: string;
  deferredCheck: boolean;
  dueDate: string;
}

export const todayIso = () => new Date().toLocaleDateString('en-CA');

export const emptyPaymentForm = (): PaymentFormState => ({ customerId: '', seasonId: '', method: PaymentMethod.Cash, amount: '', paidAt: todayIso(), deferredCheck: false, dueDate: '' });

export const PAYMENT_METHODS = Object.values(PaymentMethod).map((value) => ({ value, label: PAYMENT_METHOD_LABELS[value] }));

export function paymentFormToInput({ customerId, seasonId, method, amount, paidAt, deferredCheck, dueDate }: PaymentFormState): CreatePaymentInput {
  return {
    customerId: Number(customerId),
    seasonId: Number(seasonId),
    method,
    amount: amount.trim() === '' ? NaN : Number(amount),
    paidAt: dayInputToMs(paidAt),
    ...(method === PaymentMethod.Check && deferredCheck ? { dueDate: dayInputToMs(dueDate) } : {}),
  };
}
