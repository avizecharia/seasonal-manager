import { BadRequestException } from '@nestjs/common';
import { goodsReceiptSchema, GoodsType, seasonIdQuerySchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from '../Shared/Helpers/JoiValidation.pipe';
import { buildBoxes, chunk, toReceiptRecord } from '../GoodsReceipt/Helpers/GoodsReceipt.helpers';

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

