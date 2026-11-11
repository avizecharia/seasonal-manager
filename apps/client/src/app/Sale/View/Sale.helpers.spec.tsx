import { describe, expect, it } from 'vitest';
import { InventoryRow, GoodsType, SaleMode } from '@seasonal-manager/shared-types';
import { groupInventory, inventoryLabel, lineTotal, mergeIdenticalLines, quantityErrors, saleFormToInput, saleTotal } from '../Helpers/Sale.helpers';

const row = (boxId: number, itemCount = 20): InventoryRow => ({
  boxId, productName: 'אתרוג', gradeLabel: 'מהודר', itemCount, unitPrice: 120, goodsType: GoodsType.Regular, supplierName: 'ספק א',
});
const groups = groupInventory([row(7), row(8), row(9), row(10, 12)]);
const [twenty, twelve] = groups;
const line = (groupKey: string, quantity = '1', overridePrice = '') => ({ groupKey, quantity, overridePrice });

describe('קבוצות מלאי', () => {
  it('קרטונים זהים מתאחדים לקבוצה אחת, וגודל קרטון שונה הוא קבוצה נפרדת', () => {
    expect(groups.map((g) => g.boxIds)).toEqual([[7, 8, 9], [10]]);
  });
});

describe('חישובי מכירה', () => {
  it('סכום שורה: כמות קרטונים כפול יחידות בקרטון כפול מחיר', () => {
    expect(lineTotal(line(twenty.key, '2'), groups)).toBe(4800);
    expect(lineTotal(line(twenty.key, '1', '100'), groups)).toBe(2000);
  });

  it('שורה בלי פריט או עם כמות לא תקינה לא נספרת', () => {
    expect(lineTotal(line('', '1'), groups)).toBe(0);
    expect(lineTotal(line(twenty.key, 'x'), groups)).toBe(0);
  });

  it('סכום כולל של כמה שורות', () => {
    expect(saleTotal([line(twenty.key), line(twelve.key, '1', '5')], groups)).toBe(2460);
  });
});

describe('איחוד שורות זהות', () => {
  it('אותו פריט באותו מחיר הופך לשורה אחת והכמות מתעדכנת', () => {
    expect(mergeIdenticalLines([line(twenty.key, '1'), line(twenty.key, '2')])).toEqual([line(twenty.key, '3')]);
  });

  it('מחיר שונה או פריט אחר נשארים שורות נפרדות, ושורות ריקות לא מתאחדות', () => {
    const lines = [line(twenty.key, '1'), line(twenty.key, '1', '100'), line(twelve.key), line(''), line('')];
    expect(mergeIdenticalLines(lines)).toHaveLength(5);
  });
});

describe('המרה לשרת', () => {
  it('שורה עם כמות 2 הופכת לשני קרטונים שונים, כל אחד בשורה משלו', () => {
    const input = saleFormToInput({ seasonId: 1, customerId: '3', mode: SaleMode.OnSpot, lines: [line(twenty.key, '2')] }, groups);
    expect(input).toEqual({ seasonId: 1, customerId: 3, mode: 'on_spot', lines: [{ boxId: 7, overridePrice: undefined }, { boxId: 8, overridePrice: undefined }] });
  });

  it('כמות גדולה מהמלאי או לא שלמה נדחית', () => {
    expect(quantityErrors([line(twenty.key, '4')], groups)).toHaveLength(1);
    expect(quantityErrors([line(twenty.key, '0')], groups)).toHaveLength(1);
    expect(quantityErrors([line(twenty.key, '1.5')], groups)).toHaveLength(1);
    expect(quantityErrors([line(twenty.key, '3')], groups)).toEqual([]);
  });

  it('תווית פריט כוללת יחידות בקרטון וספק', () => {
    expect(inventoryLabel(row(7))).toBe('אתרוג · מהודר · 20 יחידות בקרטון · ספק א');
  });
});
