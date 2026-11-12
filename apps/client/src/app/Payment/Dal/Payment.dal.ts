import { CreatePaymentInput, CreateSupplierPaymentInput, PaymentRow } from '@seasonal-manager/shared-types';
import { getJson, patch, postJson } from '@seasonal-manager/client-utils';

export const getPayments = () => getJson<PaymentRow[]>('/api/payments');

export const postPayment = (input: CreatePaymentInput) => postJson<PaymentRow>('/api/payments', input);

export const postSupplierPayment = (input: CreateSupplierPaymentInput) => postJson<{ id: number }>('/api/payments/supplier', input);

export const patchRedeemPayment = (id: number) => patch(`/api/payments/${id}/redeem`);

