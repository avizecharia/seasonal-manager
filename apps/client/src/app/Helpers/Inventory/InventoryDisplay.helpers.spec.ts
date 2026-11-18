import { GoodsType, InventoryRow, ProductAvailabilityRow } from '@seasonal-manager/shared-types';
import { inventoryDisplayRows } from './InventoryDisplay.helpers';

const stock = (over: Partial<ProductAvailabilityRow> = {}): ProductAvailabilityRow => ({
  productId: 1, productName: 'מוצר', supplierName: 'ספק', physical: 45, reserved: 9, available: 36, ...over,
});
const box = (over: Partial<InventoryRow> = {}): InventoryRow => ({
  boxId: 1, productId: 1, productName: 'מוצר', supplierName: 'ספק', itemCount: 12,
  goodsType: GoodsType.Regular, unitPrice: 1, ...over,
});

describe('inventoryDisplayRows', () => {
  it('keeps one product row with separate carton sizes and goods types, without recalculating stock', () => {
    const source = stock();
    const result = inventoryDisplayRows([source], [box(), box({ boxId: 2 }), box({ boxId: 3, itemCount: 6 }), box({ boxId: 4, itemCount: 6, goodsType: GoodsType.Consignment })]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject(source);
    expect(result[0].availableCartons.map((r) => [r.boxCount, r.itemsPerBox, r.goodsType])).toEqual([
      [2, 12, GoodsType.Regular], [1, 6, GoodsType.Regular], [1, 6, GoodsType.Consignment],
    ]);
    expect(source).not.toHaveProperty('availableCartons');
  });
  it('keeps same-name products separate by product id and supplier, and respects prefiltered availability', () => {
    const result = inventoryDisplayRows([stock({ productId: 2 })], [box(), box({ boxId: 2, productId: 2, itemCount: 5 }), box({ boxId: 3, productId: 2, supplierName: 'אחר' })]);
    expect(result).toHaveLength(1);
    expect(result[0].availableCartons).toHaveLength(1);
    expect(result[0].availableCartons[0].itemsPerBox).toBe(5);
  });
  it('keeps reserved-only and zero-stock products without fabricating carton counts', () => {
    const result = inventoryDisplayRows([stock({ physical: 9, reserved: 9, available: 0 }), stock({ productId: 2, physical: 0, reserved: 0, available: 0 })], []);
    expect(result.map((r) => r.availableCartons)).toEqual([[], []]);
    expect(result[0].reserved).toBe(9);
    expect(result[1].physical).toBe(0);
  });
  it('preserves large stock values and empty results', () => {
    expect(inventoryDisplayRows([stock({ available: 1234567890 })], [])[0].available).toBe(1234567890);
    expect(inventoryDisplayRows([], [box()])).toEqual([]);
  });
});
