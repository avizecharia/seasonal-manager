import { InventoryRow, LowStockAlertRow, ProductAvailabilityRow } from '@seasonal-manager/shared-types';
import { getJson } from '@seasonal-manager/client-utils';

export const getInventory = (seasonId: number) => getJson<InventoryRow[]>(`/api/inventory?seasonId=${seasonId}`);

export const getAvailability = (seasonId: number) =>
  getJson<ProductAvailabilityRow[]>(`/api/inventory/availability?seasonId=${seasonId}`);

export const getLowStock = (seasonId: number) =>
  getJson<LowStockAlertRow[]>(`/api/inventory/low-stock?seasonId=${seasonId}`);
