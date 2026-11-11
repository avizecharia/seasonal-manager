import { GRADE_LABELS, InventoryRow } from '@seasonal-manager/shared-types';
import { BoxEntity } from '../../entities/entities';

export function toInventoryRow(box: BoxEntity): InventoryRow {
  return {
    boxId: box.id,
    productName: box.product.name,
    gradeLabel: box.product.grade ? GRADE_LABELS[box.product.grade] : undefined,
    itemCount: box.itemCount,
    goodsType: box.goodsReceipt.type,
    supplierName: box.goodsReceipt.supplier.name,
  };
}
