import { Injectable } from '@nestjs/common';
import { GRADE_LABELS, InventoryRow, Season } from '@seasonal-manager/shared-types';
import { BOXES, PRODUCTS, RECEIPTS, SEASONS, SUPPLIERS } from './inventory.data';

@Injectable()
export class InventoryService {
  seasons(): Season[] {
    return SEASONS;
  }

  list(seasonId = 1): InventoryRow[] {
    return BOXES.filter((b) => b.seasonId === seasonId).map((box) => {
      const product = PRODUCTS.find((p) => p.id === box.productId);
      const receipt = RECEIPTS.find((r) => r.id === box.goodsReceiptId);
      const supplier = SUPPLIERS.find((s) => s.id === receipt?.supplierId);
      if (!product || !receipt || !supplier) {
        throw new Error(`נתוני מלאי לא עקביים עבור קרטון ${box.id}`);
      }
      return {
        boxId: box.id,
        productName: product.name,
        gradeLabel: product.grade ? GRADE_LABELS[product.grade] : undefined,
        itemCount: box.itemCount,
        goodsType: receipt.type,
        supplierName: supplier.name,
      };
    });
  }
}
