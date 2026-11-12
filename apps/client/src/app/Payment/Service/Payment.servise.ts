import { CreatePaymentInput, CreateSupplierPaymentInput } from '@seasonal-manager/shared-types';
import { getDueChecks } from '../Dal/DueChecks.dal';
import { getPayments, postPayment, patchRedeemPayment, postSupplierPayment } from '../Dal/Payment.dal';

export const fetchPayments = () => getPayments();

export const createPayment = (input: CreatePaymentInput) => postPayment(input);

export const fetchDueChecks = () => getDueChecks();

export const createSupplierPayment = (input: CreateSupplierPaymentInput) => postSupplierPayment(input);

export const redeemPayment = (id: number) => patchRedeemPayment(id);
