import { GRADE_LABELS, InventoryRow } from '@seasonal-manager/shared-types';
import { BoxEntity } from '../../entities/entities';

export function toInventoryRows(boxes: BoxEntity[], soldByBox: Map<number, number>): InventoryRow[] {
  return boxes
    .map((box) => toInventoryRow(box, box.itemCount - (soldByBox.get(box.id) ?? 0)))
    .filter((row) => row.itemCount > 0);
}

function toInventoryRow(box: BoxEntity, remaining: number): InventoryRow {
  return {
    boxId: box.id,
    productName: box.product.name,
    gradeLabel: box.product.grade ? GRADE_LABELS[box.product.grade] : undefined,
    itemCount: remaining,
    unitPrice: box.product.basePrice,
    goodsType: box.goodsReceipt.type,
    supplierName: box.goodsReceipt.supplier.name,
  };
}
