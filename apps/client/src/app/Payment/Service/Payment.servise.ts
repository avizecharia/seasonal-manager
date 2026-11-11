import { CreatePaymentInput } from '@seasonal-manager/shared-types';
import { getPayments, postPayment } from '../Dal/Payment.dal';

export const fetchPayments = () => getPayments();

export const createPayment = (input: CreatePaymentInput) => postPayment(input);
