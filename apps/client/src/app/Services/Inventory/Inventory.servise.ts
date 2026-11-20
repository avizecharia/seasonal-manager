import { getAvailability, getInventory, getLowStock } from './Inventory.dal';

export const fetchInventory = (seasonId: number) => getInventory(seasonId);

export const fetchAvailability = (seasonId: number) => getAvailability(seasonId);


export const fetchLowStock = (seasonId: number) => getLowStock(seasonId);
