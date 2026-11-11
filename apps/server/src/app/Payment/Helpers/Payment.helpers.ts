import { PaymentRow } from '@seasonal-manager/shared-types';
import { PaymentEntity } from '../../entities/entities';

export const todayInIsrael = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });

export const isPendingCheck = (dueDate: string | null | undefined, today: string) => !!dueDate && dueDate > today;

export const toPaymentRow = (payment: PaymentEntity, today: string): PaymentRow => ({
  id: payment.id,
  customerId: payment.customerId as number,
  customerName: payment.customer?.name ?? '',
  amount: payment.amount,
  paidAt: payment.paidAt,
  dueDate: payment.dueDate ?? undefined,
  pending: isPendingCheck(payment.dueDate, today),
});
