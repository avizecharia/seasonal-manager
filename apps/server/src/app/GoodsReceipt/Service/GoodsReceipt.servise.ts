import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CreateGoodsReceiptInput, PurchaseRow } from '@seasonal-manager/shared-types';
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
      if (!(await tx.supplierExists(input.supplierId))) throw new NotFoundException('הספק לא נמצא');

      const productIds = [...new Set(input.lines.map((l) => l.productId))];
      const byId = new Map((await tx.findProducts(productIds)).map((p) => [p.id, p]));
      for (const id of productIds) {
        const p = byId.get(id);
        if (!p) throw new NotFoundException(`מוצר ${id} לא נמצא`);
        if (p.categoryId !== season.categoryId) throw new BadRequestException(`המוצר "${p.name}" לא שייך לקטגוריית העונה`);
        if (p.supplierId !== input.supplierId) throw new BadRequestException(`המוצר "${p.name}" שייך לספק אחר`);
      }

      const receipt = await tx.saveReceipt(toReceiptRecord(input));
      const boxes = buildBoxes(input, receipt.id);
      await tx.insertBoxes(boxes);
      return { goodsReceiptId: receipt.id, boxesCreated: boxes.length };
    });
  }
}
