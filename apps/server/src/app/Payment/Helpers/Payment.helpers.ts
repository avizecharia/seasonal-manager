import { DueCheck, PaymentDirection, PaymentRow } from '@seasonal-manager/shared-types';
import { PaymentEntity } from '../../entities/entities';

export { nowMs, todayIsraelAnchor } from '../../Shared/Helpers/BusinessDate.helpers';
import { DAY_MS } from '../../Shared/Helpers/BusinessDate.helpers';

export const isPendingCheck = (payment: Pick<PaymentEntity, 'dueDate' | 'redeemedAt'>) => !!payment.dueDate && !payment.redeemedAt;

export const toPaymentRow = (payment: PaymentEntity, todayAnchor: number): PaymentRow => ({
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
  dueReached: isPendingCheck(payment) && (payment.dueDate as number) <= todayAnchor,
  notes: payment.notes ?? null,
});

export const DUE_CHECK_ALERT_DAYS = 7;

const daysUntil = (todayAnchor: number, dueAnchor: number) => Math.round((dueAnchor - todayAnchor) / DAY_MS);

export const toDueChecks = (payments: PaymentEntity[], todayAnchor: number): DueCheck[] =>
  payments
    .filter((p) => isPendingCheck(p) && daysUntil(todayAnchor, p.dueDate as number) <= DUE_CHECK_ALERT_DAYS)
    .map((p) => ({ id: p.id, direction: p.direction, partyName: p.direction === PaymentDirection.ToSupplier ? p.supplier?.name ?? '' : p.customer?.name ?? '', customerName: p.customer?.name ?? '', amount: p.amount, dueDate: p.dueDate as number, daysLeft: daysUntil(todayAnchor, p.dueDate as number) }))
    .sort((a, b) => a.daysLeft - b.daysLeft);
