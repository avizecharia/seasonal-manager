import { gradeLabel, speciesLabel, InventoryRow, ProductAvailabilityRow } from '@seasonal-manager/shared-types';
import { BoxEntity, SaleEntity } from '../../entities/entities';

export function toInventoryRows(boxes: BoxEntity[], soldBoxIds: Set<number>, costByProduct?: Map<number, number>): InventoryRow[] {
  return boxes.filter((box) => !soldBoxIds.has(box.id) && !box.closedAs).map((box) => toInventoryRow(box, costByProduct));
}

export function toAvailabilityRows(boxes: BoxEntity[], soldBoxIds: Set<number>, reserved: SaleEntity[]): ProductAvailabilityRow[] {
  const byProduct = new Map<number, { productName: string; available: number; reserved: number; supplierName?: string; gradeLabel?: string; speciesLabel?: string }>();
  const entry = (id: number, name: string) => {
    if (!byProduct.has(id)) byProduct.set(id, { productName: name, available: 0, reserved: 0 });
    return byProduct.get(id) as { productName: string; available: number; reserved: number; supplierName?: string; gradeLabel?: string; speciesLabel?: string };
  };
  const labels = (e: { supplierName?: string; gradeLabel?: string; speciesLabel?: string }, product: { grade?: string | null; species?: string | null }, supplierName?: string) => {
    if (!e.gradeLabel && product.grade) e.gradeLabel = gradeLabel(product.grade);
    if (!e.speciesLabel && product.species) e.speciesLabel = speciesLabel(product.species);
    if (!e.supplierName && supplierName) e.supplierName = supplierName;
  };
  for (const box of boxes) {
    if (soldBoxIds.has(box.id) || box.closedAs) continue;
    const e = entry(box.product.id, box.product.name);
    e.available += box.itemCount;
    labels(e, box.product, box.goodsReceipt?.supplier?.name);
  }
  for (const sale of reserved) {
    const e = entry(sale.box.product.id, sale.box.product.name);
    e.reserved += sale.quantity;
    labels(e, sale.box.product, sale.box.goodsReceipt?.supplier?.name);
  }
  return [...byProduct.entries()].map(([productId, sums]) => ({
    productId,
    productName: sums.productName,
    supplierName: sums.supplierName,
    gradeLabel: sums.gradeLabel,
    speciesLabel: sums.speciesLabel,
    physical: sums.available + sums.reserved,
    reserved: sums.reserved,
    available: sums.available,
  }));
}

function toInventoryRow(box: BoxEntity, costByProduct?: Map<number, number>): InventoryRow {
  return {
    boxId: box.id,
    productId: box.productId,
    productName: box.product.name,
    gradeLabel: box.product.grade ? gradeLabel(box.product.grade) : undefined,
    speciesLabel: box.product.species ? speciesLabel(box.product.species) : undefined,
    itemCount: box.itemCount,
    unitPrice: box.product.basePrice,
    lastPurchaseCost: costByProduct?.get(box.productId) ?? null,
    goodsType: box.goodsReceipt.type,
    supplierName: box.goodsReceipt.supplier.name,
  };
}
