import { GRADE_LABELS, InventoryRow, ProductAvailabilityRow } from '@seasonal-manager/shared-types';
import { BoxEntity, SaleEntity } from '../../entities/entities';

export function toInventoryRows(boxes: BoxEntity[], soldBoxIds: Set<number>): InventoryRow[] {
  return boxes.filter((box) => !soldBoxIds.has(box.id) && !box.closedAs).map(toInventoryRow);
}

export function toAvailabilityRows(boxes: BoxEntity[], soldBoxIds: Set<number>, reserved: SaleEntity[]): ProductAvailabilityRow[] {
  const byProduct = new Map<string, { available: number; reserved: number }>();
  const entry = (name: string) => {
    if (!byProduct.has(name)) byProduct.set(name, { available: 0, reserved: 0 });
    return byProduct.get(name) as { available: number; reserved: number };
  };
  for (const box of boxes) {
    if (soldBoxIds.has(box.id) || box.closedAs) continue;
    entry(box.product.name).available += box.itemCount;
  }
  for (const sale of reserved) {
    entry(sale.box.product.name).reserved += sale.quantity;
  }
  return [...byProduct.entries()].map(([productName, sums]) => ({
    productName,
    physical: sums.available + sums.reserved,
    reserved: sums.reserved,
    available: sums.available,
  }));
}

function toInventoryRow(box: BoxEntity): InventoryRow {
  return {
    boxId: box.id,
    productName: box.product.name,
    gradeLabel: box.product.grade ? GRADE_LABELS[box.product.grade] : undefined,
    itemCount: box.itemCount,
    unitPrice: box.product.basePrice,
    goodsType: box.goodsReceipt.type,
    supplierName: box.goodsReceipt.supplier.name,
  };
}

