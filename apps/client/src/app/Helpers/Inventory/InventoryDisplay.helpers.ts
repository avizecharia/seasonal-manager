import { InventoryRow, ProductAvailabilityRow } from '@seasonal-manager/shared-types';
import { GroupedInventoryRow, groupInventoryRows } from './Inventory.helpers';

export interface InventoryDisplayRow extends ProductAvailabilityRow {
  key: string;
  availableCartons: GroupedInventoryRow[];
}

const groupKey = (productId: number | undefined, supplierName: string | undefined) =>
  `${productId ?? ''}|${supplierName ?? ''}`;

/** Join display details only. Stock totals remain the server's availability values. */
export function inventoryDisplayRows(availability: ProductAvailabilityRow[], boxes: InventoryRow[]): InventoryDisplayRow[] {
  const boxesByGroup = new Map<string, InventoryRow[]>();
  for (const box of boxes) {
    const key = groupKey(box.productId, box.supplierName);
    const list = boxesByGroup.get(key);
    if (list) list.push(box);
    else boxesByGroup.set(key, [box]);
  }
  return availability.map((row) => {
    const key = groupKey(row.productId, row.supplierName);
    return { ...row, key, availableCartons: groupInventoryRows(boxesByGroup.get(key) ?? []) };
  });
}
