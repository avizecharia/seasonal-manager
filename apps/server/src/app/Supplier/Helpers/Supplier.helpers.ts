import { SupplierSettlement } from '@seasonal-manager/shared-types';

export interface SupplierTotals {
  supplierId: number;
  total: number;
}

export interface ConsignmentTotals {
  supplierId: number;
  sold: number;
  owed: number;
}

const roundToAgorot = (amount: number) => Math.round(amount * 100) / 100;

export function toSupplierSettlement(
  supplier: { id: number; name: string },
  consignment: ConsignmentTotals[],
  payments: SupplierTotals[],
  regular: SupplierTotals[] = [],
): SupplierSettlement {
  const mine = consignment.find((c) => c.supplierId === supplier.id);
  const sold = mine?.sold ?? 0;
  const owed = mine?.owed ?? 0;
  const purchases = regular.find((r) => r.supplierId === supplier.id)?.total ?? 0;
  const totalOwed = owed + purchases;
  const paid = payments.find((p) => p.supplierId === supplier.id)?.total ?? 0;
  return {
    supplierId: supplier.id,
    supplierName: supplier.name,
    soldAmount: roundToAgorot(sold),
    owedAmount: roundToAgorot(totalOwed),
    regularPurchaseAmount: roundToAgorot(purchases),
    consignmentOwedAmount: roundToAgorot(owed),
    paidAmount: roundToAgorot(paid),
    balance: roundToAgorot(totalOwed - paid),
    profit: roundToAgorot(sold - owed),
  };
}

export const owedToSupplierSql = (lineAmountSql: string) => `${lineAmountSql} * receipt.consignmentPercent / 100`;
