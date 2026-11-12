import { DueCheck, PaymentRow } from '@seasonal-manager/shared-types';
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

export const DUE_CHECK_ALERT_DAYS = 7;

const daysUntil = (today: string, date: string) => Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);

export const toDueChecks = (payments: PaymentEntity[], today: string): DueCheck[] =>
  payments
    .filter((p) => p.dueDate && daysUntil(today, p.dueDate) >= 0 && daysUntil(today, p.dueDate) <= DUE_CHECK_ALERT_DAYS)
    .map((p) => ({ id: p.id, customerName: p.customer?.name ?? '', amount: p.amount, dueDate: p.dueDate as string, daysLeft: daysUntil(today, p.dueDate as string) }))
    .sort((a, b) => a.daysLeft - b.daysLeft);
