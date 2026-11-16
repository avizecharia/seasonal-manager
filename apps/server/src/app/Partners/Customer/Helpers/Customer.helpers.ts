import { CustomerAccount, CustomerSeasonReport, CustomerWithBalance, SaleRow } from '@seasonal-manager/shared-types';
import { CustomerEntity } from '../../../entities/entities';

export interface CustomerTotals {
  customerId: number;
  total: number;
}

const roundToAgorot = (amount: number) => Math.round(amount * 100) / 100;

export function toCustomerWithBalance(
  customer: CustomerEntity,
  salesTotals: CustomerTotals[],
  paymentsTotals: CustomerTotals[],
  pendingChecksTotals: CustomerTotals[] = [],
): CustomerWithBalance {
  const totalOf = (totals: CustomerTotals[]) => totals.find((t) => t.customerId === customer.id)?.total ?? 0;
  return {
    id: customer.id,
    name: customer.name,
    phone: customer.phone ?? undefined,
    email: customer.email ?? undefined,
    type: customer.type ?? undefined,
    notes: customer.notes ?? null,
    archivedAt: customer.archivedAt ? customer.archivedAt.toISOString() : null,
    balance: roundToAgorot(totalOf(salesTotals) - totalOf(paymentsTotals)),
    pendingChecks: roundToAgorot(totalOf(pendingChecksTotals)),
  };
}

export const toCustomerReport = (customer: CustomerWithBalance, seasonName: string | undefined, sales: SaleRow[]): CustomerSeasonReport => ({
  customerId: customer.id,
  customerName: customer.name,
  seasonName,
  sales,
  totalAmount: roundToAgorot(sales.reduce((sum, sale) => sum + sale.lineTotal, 0)),
  currentBalance: customer.balance,
});

export function toCustomerAccount(
  customerId: number,
  salesTotals: CustomerTotals[],
  paymentsTotals: CustomerTotals[],
  pendingChecksTotals: CustomerTotals[],
  season: { delivered: number; waiting: number },
): CustomerAccount {
  const totalOf = (totals: CustomerTotals[]) => totals.find((t) => t.customerId === customerId)?.total ?? 0;
  const ordersTotal = roundToAgorot(totalOf(salesTotals));
  const paid = roundToAgorot(totalOf(paymentsTotals));
  return {
    customerId,
    ordersTotal,
    paid,
    balance: roundToAgorot(ordersTotal - paid),
    pendingChecks: roundToAgorot(totalOf(pendingChecksTotals)),
    season: {
      waitingDeliveryTotal: roundToAgorot(season.waiting),
      deliveredTotal: roundToAgorot(season.delivered),
      total: roundToAgorot(season.waiting + season.delivered),
    },
  };
}
