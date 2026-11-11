import { getInventory } from '../Dal/Inventory.dal';

export const fetchInventory = (seasonId: number) => getInventory(seasonId);
