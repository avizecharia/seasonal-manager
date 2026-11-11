import { describe, expect, it } from 'vitest';
import { InventoryRow, GoodsType, SaleMode } from '@seasonal-manager/shared-types';
import { inventoryLabel, lineTotal, saleFormToInput, saleTotal } from '../Helpers/Sale.helpers';

const row: InventoryRow = {
  boxId: 7, productName: 'אתרוג', gradeLabel: 'מהודר', itemCount: 20, unitPrice: 120, goodsType: GoodsType.Regular, supplierName: 'ספק א',
};

describe('חישובי מכירה', () => {
  it('קרטון שלם: יחידות בקרטון כפול מחיר ברירת מחדל או מחיר חריג', () => {
    expect(lineTotal({ boxId: '7', overridePrice: '' }, [row])).toBe(2400);
    expect(lineTotal({ boxId: '7', overridePrice: '100' }, [row])).toBe(2000);
  });

  it('שורה בלי פריט לא נספרת', () => {
    expect(lineTotal({ boxId: '', overridePrice: '' }, [row])).toBe(0);
  });

  it('סכום כולל של כמה שורות', () => {
    const lines = [{ boxId: '7', overridePrice: '' }, { boxId: '7', overridePrice: '5' }];
    expect(saleTotal(lines, [row])).toBe(2500);
  });

  it('ממיר את הטופס לקלט לשרת בלי כמות ובלי מחיר ריק', () => {
    const input = saleFormToInput({ seasonId: 1, customerId: '3', mode: SaleMode.OnSpot, lines: [{ boxId: '7', overridePrice: '' }] });
    expect(input).toEqual({ seasonId: 1, customerId: 3, mode: 'on_spot', lines: [{ boxId: 7, overridePrice: undefined }] });
  });

  it('תווית פריט כוללת יחידות בקרטון וספק', () => {
    expect(inventoryLabel(row)).toBe('אתרוג · מהודר · 20 יחידות בקרטון · ספק א');
  });
});
