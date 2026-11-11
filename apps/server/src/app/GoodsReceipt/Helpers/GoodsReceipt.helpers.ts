import { CreateGoodsReceiptInput, GoodsType } from '@seasonal-manager/shared-types';
import { BoxEntity, GoodsReceiptEntity } from '../../entities/entities';

const INSERT_CHUNK = 500;

export function toReceiptRecord(input: CreateGoodsReceiptInput): Partial<GoodsReceiptEntity> {
  return {
    seasonId: input.seasonId,
    supplierId: input.supplierId,
    type: input.type,
    consignmentPercent: input.type === GoodsType.Consignment ? input.consignmentPercent : null,
    unitCost: input.type === GoodsType.Regular ? input.unitCost ?? null : null,
    receivedAt: input.receivedAt,
  };
}

export function buildBoxes(input: CreateGoodsReceiptInput, goodsReceiptId: number): Partial<BoxEntity>[] {
  const boxes: Partial<BoxEntity>[] = [];
  for (const l of input.lines) {
    for (let i = 0; i < l.boxCount; i++) {
      boxes.push({ seasonId: input.seasonId, productId: l.productId, goodsReceiptId, itemCount: l.itemsPerBox });
    }
  }
  return boxes;
}

export function chunk<T>(items: T[], size = INSERT_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
