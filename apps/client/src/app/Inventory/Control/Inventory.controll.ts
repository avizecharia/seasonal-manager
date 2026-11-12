import { fetchAvailability, fetchInventory } from '../Service/Inventory.servise';
import { useAsync } from '@seasonal-manager/client-utils';

export const useInventory = (seasonId: number) => useAsync(() => fetchInventory(seasonId), [seasonId]);

export const useAvailability = (seasonId: number) => useAsync(() => fetchAvailability(seasonId), [seasonId]);

