import { CreatePaymentInput, PaymentRow } from '@seasonal-manager/shared-types';
import { getJson, postJson } from '../../Shared/Dal/Http';

export const getPayments = () => getJson<PaymentRow[]>('/api/payments');

export const postPayment = (input: CreatePaymentInput) => postJson<PaymentRow>('/api/payments', input);
