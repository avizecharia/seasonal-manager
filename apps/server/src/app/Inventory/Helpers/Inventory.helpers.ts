import { GRADE_LABELS, InventoryRow } from '@seasonal-manager/shared-types';
import { BoxEntity } from '../../entities/entities';

export function toInventoryRows(boxes: BoxEntity[], soldBoxIds: Set<number>): InventoryRow[] {
  return boxes.filter((box) => !soldBoxIds.has(box.id) && !box.closedAs).map(toInventoryRow);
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
