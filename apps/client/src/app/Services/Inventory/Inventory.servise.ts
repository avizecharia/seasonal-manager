import { getAvailability, getInventory } from './Inventory.dal';

export const fetchInventory = (seasonId: number) => getInventory(seasonId);

export const fetchAvailability = (seasonId: number) => getAvailability(seasonId);

