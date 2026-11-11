import { CreateSaleInput, CreatedSale, GRADE_LABELS, SaleRow } from '@seasonal-manager/shared-types';
import { BoxEntity, SaleEntity } from '../../entities/entities';

export const remainingOf = (box: BoxEntity, sold: number) => box.itemCount - sold;

export const unitPriceOf = (box: BoxEntity, overridePrice?: number) => overridePrice ?? box.product.basePrice;

export const roundToAgorot = (amount: number) => Math.round(amount * 100) / 100;

export function toSaleRecords(input: CreateSaleInput, now: Date): Partial<SaleEntity>[] {
  return input.lines.map((line) => ({
    seasonId: input.seasonId,
    customerId: input.customerId,
    mode: input.mode,
    boxId: line.boxId,
    quantity: line.quantity,
    overridePrice: line.overridePrice ?? null,
    createdAt: now,
  }));
}

export function toCreatedSale(input: CreateSaleInput, boxesById: Map<number, BoxEntity>): CreatedSale {
  const total = input.lines.reduce(
    (sum, line) => sum + line.quantity * unitPriceOf(boxesById.get(line.boxId) as BoxEntity, line.overridePrice),
    0,
  );
  return { linesSaved: input.lines.length, total: roundToAgorot(total) };
}

export function mergeQuantitiesByBox(input: CreateSaleInput): Map<number, number> {
  const quantities = new Map<number, number>();
  for (const line of input.lines) quantities.set(line.boxId, (quantities.get(line.boxId) ?? 0) + line.quantity);
  return quantities;
}

export function toSaleRow(sale: SaleEntity): SaleRow {
  const unitPrice = unitPriceOf(sale.box, sale.overridePrice ?? undefined);
  return {
    id: sale.id,
    createdAt: sale.createdAt.toISOString(),
    customerName: sale.customer.name,
    productName: sale.box.product.name,
    gradeLabel: sale.box.product.grade ? GRADE_LABELS[sale.box.product.grade] : undefined,
    mode: sale.mode,
    pickedUp: sale.pickedUp,
    quantity: sale.quantity,
    unitPrice,
    lineTotal: roundToAgorot(sale.quantity * unitPrice),
  };
}
