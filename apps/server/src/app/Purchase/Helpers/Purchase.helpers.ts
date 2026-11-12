import { PurchaseRecord } from '@seasonal-manager/shared-types';
import { PurchaseEntity } from '../../entities/entities';

export function toPurchaseRecord(p: PurchaseEntity, receiptCount: number): PurchaseRecord {
  return {
    id: p.id,
    seasonId: p.seasonId,
    supplierId: p.supplierId,
    supplierName: p.supplier.name,
    type: p.type,
    status: p.status,
    unitCost: p.unitCost ?? null,
    consignmentPercent: p.consignmentPercent ?? null,
    createdAt: p.createdAt.toISOString(),
    activatedAt: p.activatedAt ? p.activatedAt.toISOString() : null,
    fulfilledAt: p.fulfilledAt ? p.fulfilledAt.toISOString() : null,
    receiptCount,
  };
}
