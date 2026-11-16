import { DueCheck, PaymentDirection, PaymentRow } from '@seasonal-manager/shared-types';
import { PaymentEntity } from '../../entities/entities';

export const todayInIsrael = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });

export const isPendingCheck = (payment: Pick<PaymentEntity, 'dueDate' | 'redeemedAt'>) => !!payment.dueDate && !payment.redeemedAt;

export const toPaymentRow = (payment: PaymentEntity, today: string): PaymentRow => ({
  id: payment.id,
  seasonId: payment.seasonId,
  seasonName: payment.season?.name,
  customerId: (payment.customerId ?? 0) as number,
  customerName: payment.customer?.name ?? '',
  direction: payment.direction,
  partyId: ((payment.direction === PaymentDirection.ToSupplier ? payment.supplierId : payment.customerId) ?? 0) as number,
  partyName: (payment.direction === PaymentDirection.ToSupplier ? payment.supplier?.name : payment.customer?.name) ?? '',
  method: payment.method,
  amount: payment.amount,
  paidAt: payment.paidAt,
  dueDate: payment.dueDate ?? undefined,
  pending: isPendingCheck(payment),
  dueReached: isPendingCheck(payment) && (payment.dueDate as string) <= today,
  notes: payment.notes ?? null,
});

export const DUE_CHECK_ALERT_DAYS = 7;

const daysUntil = (today: string, date: string) => Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);

export const toDueChecks = (payments: PaymentEntity[], today: string): DueCheck[] =>
  payments
    .filter((p) => isPendingCheck(p) && daysUntil(today, p.dueDate as string) <= DUE_CHECK_ALERT_DAYS)
    .map((p) => ({ id: p.id, direction: p.direction, partyName: p.direction === PaymentDirection.ToSupplier ? p.supplier?.name ?? '' : p.customer?.name ?? '', customerName: p.customer?.name ?? '', amount: p.amount, dueDate: p.dueDate as string, daysLeft: daysUntil(today, p.dueDate as string) }))
    .sort((a, b) => a.daysLeft - b.daysLeft);
