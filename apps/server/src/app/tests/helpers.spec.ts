import { BadRequestException } from '@nestjs/common';
import { goodsReceiptSchema, GoodsType, seasonIdQuerySchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from '../Shared/Helpers/JoiValidation.pipe';
import { buildBoxes, chunk, toReceiptRecord } from '../GoodsReceipt/Helpers/GoodsReceipt.helpers';
import { hasConflictingProductPrices, hasDuplicateBoxes } from '../Sale/Helpers/Sale.helpers';
import { BoxEntity } from '../entities/entities';

const purchase = {
  id: 7, seasonId: 1, supplierId: 2, type: GoodsType.Consignment, consignmentPercent: 25, status: 'active',
} as never;
const input = {
  seasonId: 1, purchaseId: 7, receivedAt: '2026-09-10',
  lines: [{ productId: 3, boxCount: 2, itemsPerBox: 12 }, { productId: 4, boxCount: 1, itemsPerBox: 5 }],
};

describe('helpers', () => {
  it('buildBoxes יוצר קרטון לכל יחידה', () => {
    expect(buildBoxes(input, 9).map((b) => [b.productId, b.itemCount, b.goodsReceiptId])).toEqual([[3, 12, 9], [3, 12, 9], [4, 5, 9]]);
  });
  it('toReceiptRecord: הסוג והאחוז נגזרים מהרכישה', () => {
    expect(toReceiptRecord(input, purchase)).toMatchObject({ consignmentPercent: 25, unitCost: null, purchaseId: 7, supplierId: 2 });
  });
  it('toReceiptRecord: ברכישה רגילה העלות נגזרת מהרכישה ולא מהקלט', () => {
    const regular = { id: 7, seasonId: 1, supplierId: 2, type: GoodsType.Regular, consignmentPercent: null, unitCost: 33, status: 'active' } as never;
    expect(toReceiptRecord(input, regular)).toMatchObject({ unitCost: 33, consignmentPercent: null });
  });
  it('chunk מחלק לחבילות', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});

describe('JoiValidationPipe', () => {
  it('מחזיר ערך נקי ומסיר שדות עודפים', () => {
    const out = new JoiValidationPipe(goodsReceiptSchema).transform({ ...input, isAdmin: true }, { type: 'body' }) as Record<string, unknown>;
    expect(out['isAdmin']).toBeUndefined();
    expect(out['seasonId']).toBe(1);
  });
  it('זורק 400 עם שגיאות בעברית', () => {
    expect(() => new JoiValidationPipe(goodsReceiptSchema).transform({ ...input, lines: [] }, { type: 'body' })).toThrow(BadRequestException);
  });
  it('seasonId בשאילתה: ברירת מחדל 1, ודוחה קלט לא מספרי', () => {
    const pipe = new JoiValidationPipe(seasonIdQuerySchema);
    expect(pipe.transform({}, { type: 'query' })).toEqual({ seasonId: 1 });
    expect(pipe.transform({ seasonId: '2' }, { type: 'query' })).toEqual({ seasonId: 2 });
    expect(() => pipe.transform({ seasonId: '1e2' }, { type: 'query' })).toThrow(BadRequestException);
    expect(() => pipe.transform({ seasonId: 'abc' }, { type: 'query' })).toThrow(BadRequestException);
  });
});

describe('אכיפת מוצר יחיד בעסקה', () => {
  const box = (id: number, productId: number, basePrice = 45) => ({ id, productId, product: { basePrice } }) as BoxEntity;
  const byId = (...boxes: BoxEntity[]) => new Map(boxes.map((b) => [b.id, b]));

  it('אותו קרטון פעמיים נתפס כבר ב-hasDuplicateBoxes', () => {
    expect(hasDuplicateBoxes({ lines: [{ boxId: 1 }, { boxId: 1 }] } as never)).toBe(true);
  });

  it('אותו מוצר באותו מחיר מותר (הרחבת כמות), במחיר שונה נדחה', () => {
    const boxes = byId(box(1, 7), box(2, 7), box(3, 8));
    expect(hasConflictingProductPrices({ lines: [{ boxId: 1 }, { boxId: 2 }] } as never, boxes)).toBe(false);
    expect(hasConflictingProductPrices({ lines: [{ boxId: 1 }, { boxId: 2, overridePrice: 30 }] } as never, boxes)).toBe(true);
    expect(hasConflictingProductPrices({ lines: [{ boxId: 1 }, { boxId: 3 }] } as never, boxes)).toBe(false);
  });
});
