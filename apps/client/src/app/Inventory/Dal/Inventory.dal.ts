import { InventoryRow } from '@seasonal-manager/shared-types';
import { getJson } from '../../Shared/Dal/Http';

export const getInventory = (seasonId: number) => getJson<InventoryRow[]>(`/api/inventory?seasonId=${seasonId}`);
