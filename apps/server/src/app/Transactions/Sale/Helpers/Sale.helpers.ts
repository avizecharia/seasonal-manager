import { randomUUID } from 'crypto';
import { CreateSaleInput, CreatedSale, GoodsType, gradeLabel, lineAmount, OrderStatus, SaleRow } from '@seasonal-manager/shared-types';
import { BoxEntity, SaleEntity } from '../../../entities/entities';

export const unitPriceOf = (box: BoxEntity, overridePrice?: number) => overridePrice ?? box.product.basePrice;

export const roundToAgorot = (amount: number) => Math.round(amount * 100) / 100;

export const hasDuplicateBoxes = (input: CreateSaleInput) =>
  new Set(input.lines.map((line) => line.boxId)).size !== input.lines.length;

export function hasConflictingProductPrices(input: CreateSaleInput, boxesById: Map<number, BoxEntity>): boolean {
  const priceByProduct = new Map<number, number>();
  for (const line of input.lines) {
    const box = boxesById.get(line.boxId);
    if (!box) continue;
    const price = unitPriceOf(box, line.overridePrice);
    const existing = priceByProduct.get(box.productId);
    if (existing !== undefined && existing !== price) return true;
    priceByProduct.set(box.productId, price);
  }
  return false;
}

/** Consignment debt is a percent of the actual sale price, so a negative price is allowed only on regular goods; a negative consignment price would make the supplier owe us. Fails closed: anything not confirmed regular (consignment or an unloaded receipt) rejects a negative price. Returns the offending product name, or null. */
export function negativeConsignmentProduct(input: CreateSaleInput, boxesById: Map<number, BoxEntity>): string | null {
  for (const line of input.lines) {
    const box = boxesById.get(line.boxId);
    if (!box) continue;
    if (lineAmount({ quantity: box.itemCount, basePrice: box.product.basePrice, overridePrice: line.overridePrice, overrideBoxPrice: line.overrideBoxPrice }) < 0 && box.goodsReceipt?.type !== GoodsType.Regular) return box.product.name;
  }
  return null;
}

export function toSaleRecords(input: CreateSaleInput, boxesById: Map<number, BoxEntity>, now: number): Partial<SaleEntity>[] {
  const transactionId = randomUUID();
  return input.lines.map((line) => ({
    transactionId,
    seasonId: input.seasonId,
    customerId: input.customerId,
    mode: input.mode,
    boxId: line.boxId,
    quantity: (boxesById.get(line.boxId) as BoxEntity).itemCount,
    overridePrice: line.overridePrice ?? null,
    overrideBoxPrice: line.overrideBoxPrice ?? null,
    status: input.status ?? OrderStatus.Active,
    createdAt: now,
  }));
}

export function toCreatedSale(input: CreateSaleInput, boxesById: Map<number, BoxEntity>): CreatedSale {
  const total = input.lines.reduce((sum, line) => {
    const box = boxesById.get(line.boxId) as BoxEntity;
    return sum + lineAmount({ quantity: box.itemCount, basePrice: box.product.basePrice, overridePrice: line.overridePrice, overrideBoxPrice: line.overrideBoxPrice });
  }, 0);
  return { linesSaved: input.lines.length, total: roundToAgorot(total) };
}

export function toSaleRow(sale: SaleEntity): SaleRow {
  const unitPrice = unitPriceOf(sale.box, sale.overridePrice ?? undefined);
  return {
    id: sale.id,
    groupId: sale.transactionId ?? `${sale.customerId}:${sale.mode}:${sale.createdAt}`,
    revision: sale.revision,
    createdAt: sale.createdAt,
    customerName: sale.customer.name,
    productName: sale.box.product.name,
    gradeLabel: sale.box.product.grade ? gradeLabel(sale.box.product.grade) : undefined,
    mode: sale.mode,
    status: (sale.status as OrderStatus) ?? OrderStatus.Active,
    pickedUp: sale.pickedUp,
    quantity: sale.quantity,
    unitPrice,
    overrideBoxPrice: sale.overrideBoxPrice ?? null,
    lineTotal: roundToAgorot(lineAmount({ quantity: sale.quantity, basePrice: sale.box.product.basePrice, overridePrice: sale.overridePrice, overrideBoxPrice: sale.overrideBoxPrice })),
    notes: sale.notes ?? null,
  };
}
