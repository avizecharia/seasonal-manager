import { PurchaseLineRecord, PurchaseLineStatus, PurchaseRecord, gradeLabel } from '@seasonal-manager/shared-types';
import { BoxEntity, PurchaseEntity, PurchaseLineEntity } from '../../../entities/entities';

const INSERT_CHUNK = 500;

export function chunk<T>(items: T[], size = INSERT_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export const allLinesResolved = (lines: PurchaseLineEntity[]) =>
  lines.length > 0 && lines.every((l) => l.status !== PurchaseLineStatus.Pending);

export function buildArrivalBoxes(seasonId: number, line: PurchaseLineEntity, goodsReceiptId: number, boxCount: number): Partial<BoxEntity>[] {
  return Array.from({ length: boxCount }, () => ({ seasonId, productId: line.productId, goodsReceiptId, itemCount: line.itemsPerBox }));
}

export function toPurchaseLineRecord(l: PurchaseLineEntity): PurchaseLineRecord {
  return {
    id: l.id,
    productId: l.productId,
    productName: l.product.name,
    gradeLabel: l.product.grade ? gradeLabel(l.product.grade) : undefined,
    boxCount: l.boxCount,
    itemsPerBox: l.itemsPerBox,
    unitCost: l.unitCost ?? null,
    arrivedBoxCount: l.arrivedBoxCount,
    status: l.status,
    arrivedAt: l.arrivedAt ?? null,
    remainderClosedAt: l.remainderClosedAt ?? null,
  };
}

export function toPurchaseRecord(p: PurchaseEntity): PurchaseRecord {
  return {
    id: p.id,
    revision: p.revision,
    seasonId: p.seasonId,
    supplierId: p.supplierId,
    supplierName: p.supplier.name,
    type: p.type,
    status: p.status,
    consignmentPercent: p.consignmentPercent ?? null,
    createdAt: p.createdAt.toISOString(),
    activatedAt: p.activatedAt ? p.activatedAt.toISOString() : null,
    fulfilledAt: p.fulfilledAt ? p.fulfilledAt.toISOString() : null,
    lines: (p.lines ?? []).map(toPurchaseLineRecord),
    notes: p.notes ?? null,
  };
}
