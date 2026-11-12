import { InventoryRow, ProductAvailabilityRow } from '@seasonal-manager/shared-types';
import { getJson } from '../../Shared/Dal/Http';

export const getInventory = (seasonId: number) => getJson<InventoryRow[]>(`/api/inventory?seasonId=${seasonId}`);

export const getAvailability = (seasonId: number) =>
  getJson<ProductAvailabilityRow[]>(`/api/inventory/availability?seasonId=${seasonId}`);

