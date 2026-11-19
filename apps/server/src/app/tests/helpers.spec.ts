import { toConversation } from "../Assistant/Helpers/Assistant.helpers";
import { BadRequestException } from '@nestjs/common';
import { createPurchaseSchema, GoodsType, PurchaseLineStatus, seasonIdQuerySchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from '../Shared/Helpers/JoiValidation.pipe';
import { buildArrivalBoxes, chunk, toPurchaseLineRecord, toPurchaseRecord } from '../Transactions/Purchase/Helpers/Purchase.helpers';
import { hasConflictingProductPrices, hasDuplicateBoxes } from '../Transactions/Sale/Helpers/Sale.helpers';
import { BoxEntity } from '../entities/entities';

const supplier = { name: 'משה כהן - מושב' };
const purchase = {
  id: 7, seasonId: 1, supplierId: 2, supplier, type: GoodsType.Consignment, consignmentPercent: 25,
  status: 'active', createdAt: new Date('2026-09-01'), activatedAt: new Date('2026-09-02'), fulfilledAt: null, lines: [],
} as never;
const line = {
  id: 3, purchaseId: 7, productId: 3, product: { name: 'אתרוג', grade: 'a' },
  boxCount: 2, itemsPerBox: 12, unitCost: 10, arrivedBoxCount: 2, status: PurchaseLineStatus.Arrived, arrivedAt: '2026-09-10',
} as never;
const input = {
  seasonId: 1, supplierId: 2, type: GoodsType.Regular,
  lines: [{ productId: 3, boxCount: 2, itemsPerBox: 12, unitCost: 10 }],
};

describe('helpers', () => {
  it('buildArrivalBoxes יוצר קרטון לכל יחידה שהגיעה', () => {
    expect(buildArrivalBoxes(1, line, 9, 2).map((b) => [b.seasonId, b.productId, b.itemCount, b.goodsReceiptId])).toEqual([[1, 3, 12, 9], [1, 3, 12, 9]]);
  });
  it('toPurchaseLineRecord ממיר שורה לרשומה כולל שם מוצר ודרגה', () => {
    expect(toPurchaseLineRecord(line)).toMatchObject({ id: 3, productId: 3, productName: 'אתרוג', boxCount: 2, itemsPerBox: 12, unitCost: 10, arrivedBoxCount: 2, status: 'arrived', arrivedAt: '2026-09-10' });
  });
  it('toPurchaseRecord: הסוג והאחוז נגזרים מהרכישה, והשורות ממופות', () => {
    const withLines = { ...(purchase as object), lines: [line] } as never;
    const record = toPurchaseRecord(withLines);
    expect(record).toMatchObject({ id: 7, supplierId: 2, supplierName: 'משה כהן - מושב', consignmentPercent: 25, status: 'active' });
    expect(record.lines).toHaveLength(1);
    expect(record.lines[0]).toMatchObject({ productId: 3, arrivedBoxCount: 2 });
    expect(record.activatedAt).toBeTruthy();
    expect(record.fulfilledAt).toBeNull();
  });
  it('chunk מחלק לחבילות', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});

describe('JoiValidationPipe', () => {
  it('מחזיר ערך נקי ומסיר שדות עודפים', () => {
    const out = new JoiValidationPipe(createPurchaseSchema).transform({ ...input, isAdmin: true }, { type: 'body' }) as Record<string, unknown>;
    expect(out['isAdmin']).toBeUndefined();
    expect(out['seasonId']).toBe(1);
  });
  it('זורק 400 עם שגיאות בעברית', () => {
    expect(() => new JoiValidationPipe(createPurchaseSchema).transform({ ...input, lines: [] }, { type: 'body' })).toThrow(BadRequestException);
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


describe('explicit assistant conversation metadata', () => {
  it.each(['assistant','order_proposal'])('preserves recognized kind %s explicitly', (kind) => {
    expect(toConversation({id:1,title:'fake',createdAt:1,updatedAt:2,kind} as never)).toEqual({id:1,title:'fake',createdAt:1,updatedAt:2,kind});
  });
  it.each([undefined,null,'future_proposal','unknown'])('never erases unsupported kind %s into generic metadata', (kind) => {
    expect(()=>toConversation({id:1,title:'fake',createdAt:1,updatedAt:2,kind} as never)).toThrow('unsupported_conversation_kind');
  });
});
