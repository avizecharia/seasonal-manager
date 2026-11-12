import { CreateGoodsReceiptInput, GoodsType, gradeLabel, PurchaseItemRow, PurchaseRow } from '@seasonal-manager/shared-types';
import { PurchaseEntity } from '../../entities/entities';
import { BoxEntity, GoodsReceiptEntity } from '../../entities/entities';

const INSERT_CHUNK = 500;

export function toReceiptRecord(input: CreateGoodsReceiptInput, purchase: PurchaseEntity): Partial<GoodsReceiptEntity> {
  return {
    seasonId: input.seasonId,
    supplierId: purchase.supplierId,
    type: purchase.type,
    consignmentPercent: purchase.type === GoodsType.Consignment ? purchase.consignmentPercent ?? null : null,
    unitCost: purchase.type === GoodsType.Regular ? purchase.unitCost ?? null : null,
    receivedAt: input.receivedAt,
    purchaseId: purchase.id,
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

function receiptCost(receipt: GoodsReceiptEntity, own: BoxEntity[]): number | null {
  if (receipt.type === GoodsType.Regular) {
    return receipt.unitCost == null ? null : receipt.unitCost * own.reduce((sum, box) => sum + box.itemCount, 0);
  }
  const expectedSale = own.reduce((sum, box) => sum + box.itemCount * Number(box.product.basePrice), 0);
  return (Number(receipt.consignmentPercent) / 100) * expectedSale;
}

export function toPurchaseRows(receipts: GoodsReceiptEntity[], boxes: BoxEntity[]): PurchaseRow[] {
  return receipts.map((receipt) => {
    const own = boxes.filter((box) => box.goodsReceiptId === receipt.id);
    return {
      id: receipt.id,
      purchaseId: receipt.purchaseId ?? null,
      receivedAt: receipt.receivedAt,
      supplierName: receipt.supplier.name,
      type: receipt.type,
      boxCount: own.length,
      itemCount: own.reduce((sum, box) => sum + box.itemCount, 0),
      cost: receiptCost(receipt, own),
      items: toPurchaseItems(own),
    };
  });
}

function toPurchaseItems(boxes: BoxEntity[]): PurchaseItemRow[] {
  const items = new Map<string, PurchaseItemRow>();
  for (const box of boxes) {
    const key = `${box.product.name}|${box.product.grade ?? ''}`;
    const item = items.get(key) ?? {
      productName: box.product.name,
      gradeLabel: box.product.grade ? gradeLabel(box.product.grade) : undefined,
      boxCount: 0,
      itemCount: 0,
    };
    item.boxCount += 1;
    item.itemCount += box.itemCount;
    items.set(key, item);
  }
  return [...items.values()];
}

