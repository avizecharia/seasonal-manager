import { GoodsType, InventoryRow, groupRows } from '@seasonal-manager/shared-types';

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
  return groupRows<InventoryRow, GroupedInventoryRow>(
    rows,
    (row) => [row.productName, row.gradeLabel ?? '', row.supplierName, row.goodsType, row.itemCount].join('|'),
    (row, key) => ({ key, productName: row.productName, gradeLabel: row.gradeLabel, itemsPerBox: row.itemCount, boxCount: 0, units: 0, goodsType: row.goodsType, supplierName: row.supplierName }),
    (group, row) => { group.boxCount += 1; group.units += row.itemCount; },
  );
}
