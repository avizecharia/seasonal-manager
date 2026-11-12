import { fetchAvailability, fetchInventory } from '../Service/Inventory.servise';
import { useAsync } from '../../Shared/Helpers/UseAsync';

export const useInventory = (seasonId: number) => useAsync(() => fetchInventory(seasonId), [seasonId]);

export const useAvailability = (seasonId: number) => useAsync(() => fetchAvailability(seasonId), [seasonId]);

