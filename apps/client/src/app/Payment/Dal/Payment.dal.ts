import { CreatePaymentInput, CreateSupplierPaymentInput, PaymentRow } from '@seasonal-manager/shared-types';
import { getJson, patch, postJson } from '../../Shared/Dal/Http';

export const getPayments = () => getJson<PaymentRow[]>('/api/payments');

export const postPayment = (input: CreatePaymentInput) => postJson<PaymentRow>('/api/payments', input);

export const postSupplierPayment = (input: CreateSupplierPaymentInput) => postJson<{ id: number }>('/api/payments/supplier', input);

export const patchRedeemPayment = (id: number) => patch(`/api/payments/${id}/redeem`);
