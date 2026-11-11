import { CustomerWithBalance } from '@seasonal-manager/shared-types';
import { CustomerEntity } from '../../entities/entities';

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
    balance: roundToAgorot(totalOf(salesTotals) - totalOf(paymentsTotals)),
    pendingChecks: roundToAgorot(totalOf(pendingChecksTotals)),
  };
}
