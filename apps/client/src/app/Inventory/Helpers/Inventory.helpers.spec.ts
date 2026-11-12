import { GoodsType, InventoryRow } from '@seasonal-manager/shared-types';
import { groupInventoryRows } from './Inventory.helpers';

const row = (over: Partial<InventoryRow>): InventoryRow => ({
  boxId: 1, productName: 'אתרוג', gradeLabel: 'מהודר', itemCount: 12, unitPrice: 120,
  goodsType: GoodsType.Regular, supplierName: 'ספק א', ...over,
});

describe('groupInventoryRows', () => {
  it('מקבץ קרטונים זהים לשורה אחת עם מספר קרטונים וסך יחידות', () => {
    const groups = groupInventoryRows([row({ boxId: 1 }), row({ boxId: 2 }), row({ boxId: 3 })]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ boxCount: 3, units: 36, itemsPerBox: 12 });
  });
  it('מפריד לפי דרגה, ספק, סוג סחורה וכמות בקרטון', () => {
    const groups = groupInventoryRows([
      row({ boxId: 1 }),
      row({ boxId: 2, gradeLabel: 'א' }),
      row({ boxId: 3, supplierName: 'ספק ב' }),
      row({ boxId: 4, goodsType: GoodsType.Consignment }),
      row({ boxId: 5, itemCount: 10 }),
    ]);
    expect(groups).toHaveLength(5);
  });
  it('מחזיר רשימה ריקה כשאין מלאי', () => {
    expect(groupInventoryRows([])).toEqual([]);
  });
});
