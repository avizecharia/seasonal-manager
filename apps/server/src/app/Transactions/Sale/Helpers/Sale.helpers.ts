import { randomUUID } from 'crypto';
import { CreateSaleInput, CreatedSale, gradeLabel, OrderStatus, SaleRow } from '@seasonal-manager/shared-types';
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

export function toSaleRecords(input: CreateSaleInput, boxesById: Map<number, BoxEntity>, now: Date): Partial<SaleEntity>[] {
  const transactionId = randomUUID();
  return input.lines.map((line) => ({
    transactionId,
    seasonId: input.seasonId,
    customerId: input.customerId,
    mode: input.mode,
    boxId: line.boxId,
    quantity: (boxesById.get(line.boxId) as BoxEntity).itemCount,
    overridePrice: line.overridePrice ?? null,
    status: input.status ?? OrderStatus.Active,
    createdAt: now,
  }));
}

export function toCreatedSale(input: CreateSaleInput, boxesById: Map<number, BoxEntity>): CreatedSale {
  const total = input.lines.reduce((sum, line) => {
    const box = boxesById.get(line.boxId) as BoxEntity;
    return sum + box.itemCount * unitPriceOf(box, line.overridePrice);
  }, 0);
  return { linesSaved: input.lines.length, total: roundToAgorot(total) };
}

export function toSaleRow(sale: SaleEntity): SaleRow {
  const unitPrice = unitPriceOf(sale.box, sale.overridePrice ?? undefined);
  return {
    id: sale.id,
    groupId: sale.transactionId ?? `${sale.customerId}:${sale.mode}:${sale.createdAt.toISOString()}`,
    revision: sale.revision,
    createdAt: sale.createdAt.toISOString(),
    customerName: sale.customer.name,
    productName: sale.box.product.name,
    gradeLabel: sale.box.product.grade ? gradeLabel(sale.box.product.grade) : undefined,
    mode: sale.mode,
    status: (sale.status as OrderStatus) ?? OrderStatus.Active,
    pickedUp: sale.pickedUp,
    quantity: sale.quantity,
    unitPrice,
    lineTotal: roundToAgorot(sale.quantity * unitPrice),
    notes: sale.notes ?? null,
  };
}
