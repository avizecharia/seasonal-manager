import { getAvailability, getInventory } from '../Dal/Inventory.dal';

export const fetchInventory = (seasonId: number) => getInventory(seasonId);

export const fetchAvailability = (seasonId: number) => getAvailability(seasonId);

