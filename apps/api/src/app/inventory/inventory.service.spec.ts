import { GoodsType } from '@seasonal-manager/shared-types';
import { InventoryService } from './inventory.service';

describe('InventoryService', () => {
  const service = new InventoryService();

  it('מחזיר שורה לכל קרטון בעונה', () => {
    expect(service.list(1)).toHaveLength(6);
  });
  it('שורה מכילה מוצר, דרגה, כמות, סוג סחורה וספק', () => {
    const row = service.list(1)[0];
    expect(row).toEqual({
      boxId: 1, productName: 'אתרוג', gradeLabel: 'מהודר', itemCount: 12,
      goodsType: GoodsType.Regular, supplierName: 'משה כהן - מושב',
    });
  });
  it('קונסיגנציה מסומנת נכון', () => {
    expect(service.list(1).find((r) => r.boxId === 3)?.goodsType).toBe(GoodsType.Consignment);
  });
  it('מלאי עונת מצות נפרד ממלאי ארבעת המינים', () => {
    const matzot = service.list(2);
    expect(matzot.map((r) => r.productName)).toEqual(['מצה שמורה', 'מצה מכונה']);
    expect(matzot[0].gradeLabel).toBeUndefined();
  });
  it('שתי עונות באותה שנה בקטגוריות שונות', () => {
    const s = service.seasons();
    expect(s.map((x) => x.name)).toEqual(['ארבעת המינים 2026', 'מצות 2026']);
  });
  it('עונה ללא קרטונים מחזירה רשימה ריקה (מלאי מתאפס בכל עונה)', () => {
    expect(service.list(99)).toEqual([]);
  });
});
