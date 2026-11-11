import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CreateGoodsReceiptInput } from '@seasonal-manager/shared-types';
import { GoodsReceiptDal } from '../dal/goods-receipt.dal';
import { buildBoxes, toReceiptRecord } from '../helpers/receipt.helper';

export interface CreatedReceipt {
  goodsReceiptId: number;
  boxesCreated: number;
}

/** Service: חוקי העסק של קבלת סחורה. הקלט כבר אומת ב-Joi בשכבת ה-Controller. */
@Injectable()
export class GoodsReceiptService {
  constructor(private readonly dal: GoodsReceiptDal) {}

  /** בודק שהעונה/ספק/מוצרים קיימים והמוצרים שייכים לקטגוריית העונה, ויוצר קבלה + קרטונים בטרנזקציה אחת. */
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
      }

      const receipt = await tx.saveReceipt(toReceiptRecord(input));
      const boxes = buildBoxes(input, receipt.id);
      await tx.insertBoxes(boxes);
      return { goodsReceiptId: receipt.id, boxesCreated: boxes.length };
    });
  }
}
