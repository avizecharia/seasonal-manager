import { fetchInventory } from '../services/catalog.service';
import { useAsync } from './use-async';

export const useInventory = (seasonId: number) => useAsync(() => fetchInventory(seasonId), [seasonId]);
