import { consignmentOwedSql } from '../../../Shared/Helpers/SaleSql.helpers';
import { Supplier, SupplierSettlement } from '@seasonal-manager/shared-types';
import { SupplierEntity } from '../../../entities/entities';

export const toSupplier = (s: SupplierEntity): Supplier => ({
  id: s.id,
  name: s.name,
  phone: s.phone ?? undefined,
  email: s.email ?? undefined,
  notes: s.notes ?? null,
  archivedAt: s.archivedAt ?? null,
});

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
  supplier: { id: number; name: string; phone?: string | null; email?: string | null; notes?: string | null; archivedAt?: number | null },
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
    phone: supplier.phone ?? null,
    email: supplier.email ?? null,
    notes: supplier.notes ?? null,
    archivedAt: supplier.archivedAt ?? null,
    soldAmount: roundToAgorot(sold),
    owedAmount: roundToAgorot(totalOwed),
    regularPurchaseAmount: roundToAgorot(purchases),
    consignmentOwedAmount: roundToAgorot(owed),
    paidAmount: roundToAgorot(paid),
    balance: roundToAgorot(totalOwed - paid),
    profit: roundToAgorot(sold - owed),
  };
}

/** Canonical consignment debt per line (rounds to agorot, half away from zero). Alias kept for existing call sites. */
export const owedToSupplierSql = consignmentOwedSql;
