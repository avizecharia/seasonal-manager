import { GoodsType, InventoryRow } from '@seasonal-manager/shared-types';

export interface GroupedInventoryRow {
  key: string;
  productName: string;
  gradeLabel?: string;
  itemsPerBox: number;
  boxCount: number;
  units: number;
  goodsType: GoodsType;
  supplierName: string;
}

export function groupInventoryRows(rows: InventoryRow[]): GroupedInventoryRow[] {
  const groups = new Map<string, GroupedInventoryRow>();
  for (const row of rows) {
    const key = [row.productName, row.gradeLabel ?? '', row.supplierName, row.goodsType, row.itemCount].join('|');
    const group = groups.get(key);
    if (group) {
      group.boxCount += 1;
      group.units += row.itemCount;
    } else {
      groups.set(key, {
        key,
        productName: row.productName,
        gradeLabel: row.gradeLabel,
        itemsPerBox: row.itemCount,
        boxCount: 1,
        units: row.itemCount,
        goodsType: row.goodsType,
        supplierName: row.supplierName,
      });
    }
  }
  return [...groups.values()];
}
