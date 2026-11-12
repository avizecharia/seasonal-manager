import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CreateGoodsReceiptInput, GoodsType, PurchaseRow, PurchaseStatus } from '@seasonal-manager/shared-types';
import { GoodsReceiptDal } from '../Dal/GoodsReceipt.dal';
import { buildBoxes, toPurchaseRows, toReceiptRecord } from '../Helpers/GoodsReceipt.helpers';

export interface CreatedReceipt {
  goodsReceiptId: number;
  boxesCreated: number;
}

@Injectable()
export class GoodsReceiptService {
  constructor(private readonly dal: GoodsReceiptDal) {}

  async list(seasonId: number): Promise<PurchaseRow[]> {
    const [receipts, boxes] = await Promise.all([this.dal.findBySeason(seasonId), this.dal.boxesBySeason(seasonId)]);
    return toPurchaseRows(receipts, boxes);
  }

  create(input: CreateGoodsReceiptInput): Promise<CreatedReceipt> {
    return this.dal.transaction(async (tx) => {
      const season = await tx.findSeason(input.seasonId);
      if (!season) throw new NotFoundException('העונה לא נמצאה');
      const purchase = await tx.findPurchase(input.purchaseId);
      if (!purchase) throw new NotFoundException('הרכישה לא נמצאה');
      if (purchase.seasonId !== input.seasonId) throw new BadRequestException('הרכישה לא שייכת לעונה הזו');
      if (purchase.status !== PurchaseStatus.Active) throw new BadRequestException('אפשר לקלוט סחורה רק נגד רכישה פעילה');
      if (purchase.type === GoodsType.Regular && input.unitCost == null) throw new BadRequestException('חובה להזין עלות ליחידה');
      if (purchase.type === GoodsType.Consignment && input.unitCost != null) throw new BadRequestException('בקבלת קונסיגנציה לא מזינים עלות ליחידה');

      const productIds = [...new Set(input.lines.map((l) => l.productId))];
      const byId = new Map((await tx.findProducts(productIds)).map((p) => [p.id, p]));
      for (const id of productIds) {
        const p = byId.get(id);
        if (!p) throw new NotFoundException(`מוצר ${id} לא נמצא`);
        if (p.categoryId !== season.categoryId) throw new BadRequestException(`המוצר "${p.name}" לא שייך לקטגוריית העונה`);
        if (p.supplierId !== purchase.supplierId) throw new BadRequestException(`המוצר "${p.name}" שייך לספק אחר`);
      }

      const receipt = await tx.saveReceipt(toReceiptRecord(input, purchase));
      const boxes = buildBoxes(input, receipt.id);
      await tx.insertBoxes(boxes);
      return { goodsReceiptId: receipt.id, boxesCreated: boxes.length };
    });
  }
}

