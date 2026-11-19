import { SeasonSummary } from '@seasonal-manager/shared-types';

export interface SummaryTotals {
  unassignedPayments?: { receivedCount: number; receivedAmount: number; deliveredCount: number; deliveredAmount: number };
  paymentsReceived?: number;
  paymentsDelivered?: number;
  revenue: number;
  goodsCost: number;
  consignmentOwed: number;
  expenses: number;
  spoilageLoss: number;
}

export const roundToAgorot = (amount: number) => Math.round(amount * 100) / 100;

export const toSeasonSummary = (seasonId: number, t: SummaryTotals): SeasonSummary => ({
  seasonId,
  unassignedPayments: t.unassignedPayments,
  paymentsReceived: roundToAgorot(t.paymentsReceived ?? 0),
  paymentsDelivered: roundToAgorot(t.paymentsDelivered ?? 0),
  revenue: roundToAgorot(t.revenue),
  goodsCost: roundToAgorot(t.goodsCost),
  consignmentOwed: roundToAgorot(t.consignmentOwed),
  expenses: roundToAgorot(t.expenses),
  profit: roundToAgorot(t.revenue - t.goodsCost - t.consignmentOwed - t.expenses),
  spoilageLoss: roundToAgorot(t.spoilageLoss),
});
