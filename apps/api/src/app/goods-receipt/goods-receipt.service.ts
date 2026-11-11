import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateGoodsReceiptInput, GoodsType, validateGoodsReceiptInput } from '@seasonal-manager/shared-types';
import { BoxEntity, GoodsReceiptEntity, ProductEntity, SeasonEntity, SupplierEntity } from '../entities/entities';

export interface CreatedReceipt {
  goodsReceiptId: number;
  boxesCreated: number;
}

@Injectable()
export class GoodsReceiptService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  /** מאמת קלט, בודק שהעונה/ספק/מוצרים קיימים והמוצרים שייכים לקטגוריית העונה, ויוצר קבלה + קרטונים בטרנזקציה אחת. */
  async create(raw: unknown): Promise<CreatedReceipt> {
    const parsed = validateGoodsReceiptInput(raw);
    if ('errors' in parsed) throw new BadRequestException({ message: 'קלט לא תקין', errors: parsed.errors });
    const input: CreateGoodsReceiptInput = parsed.value;

    return this.ds.transaction(async (m) => {
      const season = await m.findOne(SeasonEntity, { where: { id: input.seasonId } });
      if (!season) throw new NotFoundException('העונה לא נמצאה');
      if (!(await m.exists(SupplierEntity, { where: { id: input.supplierId } }))) throw new NotFoundException('הספק לא נמצא');

      const productIds = [...new Set(input.lines.map((l) => l.productId))];
      const products = await m.find(ProductEntity, { where: productIds.map((id) => ({ id })) });
      const byId = new Map(products.map((p) => [p.id, p]));
      for (const id of productIds) {
        const p = byId.get(id);
        if (!p) throw new NotFoundException(`מוצר ${id} לא נמצא`);
        if (p.categoryId !== season.categoryId) throw new BadRequestException(`המוצר "${p.name}" לא שייך לקטגוריית העונה`);
      }

      const receipt = await m.save(GoodsReceiptEntity, {
        seasonId: input.seasonId,
        supplierId: input.supplierId,
        type: input.type,
        consignmentPercent: input.type === GoodsType.Consignment ? input.consignmentPercent : null,
        unitCost: input.type === GoodsType.Regular ? input.unitCost ?? null : null,
        receivedAt: input.receivedAt,
      });
      const boxes: Partial<BoxEntity>[] = [];
      for (const l of input.lines) {
        for (let i = 0; i < l.boxCount; i++) {
          boxes.push({ seasonId: input.seasonId, productId: l.productId, goodsReceiptId: receipt.id, itemCount: l.itemsPerBox });
        }
      }
      // שמירה בחבילות כדי לא לחרוג ממגבלת הפרמטרים
      for (let i = 0; i < boxes.length; i += 500) await m.insert(BoxEntity, boxes.slice(i, i + 500));
      return { goodsReceiptId: receipt.id, boxesCreated: boxes.length };
    });
  }
}
