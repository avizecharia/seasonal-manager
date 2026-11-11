import { describe, expect, it } from 'vitest';
import { InventoryRow, GoodsType, SaleMode } from '@seasonal-manager/shared-types';
import { inventoryLabel, lineTotal, saleFormToInput, saleTotal } from '../Helpers/Sale.helpers';

const row: InventoryRow = {
  boxId: 7, productName: 'אתרוג', gradeLabel: 'מהודר', itemCount: 20, unitPrice: 120, goodsType: GoodsType.Regular, supplierName: 'ספק א',
};

describe('חישובי מכירה', () => {
  it('מחיר ברירת מחדל מהמוצר ומחיר חריג כשמוזן', () => {
    expect(lineTotal({ boxId: '7', quantity: '2', overridePrice: '' }, [row])).toBe(240);
    expect(lineTotal({ boxId: '7', quantity: '2', overridePrice: '100' }, [row])).toBe(200);
  });

  it('שורה בלי פריט או עם כמות לא תקינה לא נספרת', () => {
    expect(lineTotal({ boxId: '', quantity: '2', overridePrice: '' }, [row])).toBe(0);
    expect(lineTotal({ boxId: '7', quantity: 'x', overridePrice: '' }, [row])).toBe(0);
  });

  it('סכום כולל של כמה שורות', () => {
    const lines = [{ boxId: '7', quantity: '1', overridePrice: '' }, { boxId: '7', quantity: '1', overridePrice: '5' }];
    expect(saleTotal(lines, [row])).toBe(125);
  });

  it('ממיר את הטופס לקלט לשרת בלי מחיר ריק', () => {
    const input = saleFormToInput({ seasonId: 1, customerId: '3', mode: SaleMode.OnSpot, lines: [{ boxId: '7', quantity: '2', overridePrice: '' }] });
    expect(input).toEqual({ seasonId: 1, customerId: 3, mode: 'on_spot', lines: [{ boxId: 7, quantity: 2, overridePrice: undefined }] });
  });

  it('תווית פריט כוללת מלאי וספק', () => {
    expect(inventoryLabel(row)).toBe('אתרוג · מהודר · 20 במלאי · ספק א');
  });
});
