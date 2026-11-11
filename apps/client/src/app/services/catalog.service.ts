import { InventoryRow, Product, Season, Supplier } from '@seasonal-manager/shared-types';
import { getJson } from '../dal/http';

/** Service (צד לקוח): פעולות עסקיות מול ה-API, בלי React. */
export const fetchSeasons = () => getJson<Season[]>('/api/seasons');
export const fetchSuppliers = () => getJson<Supplier[]>('/api/suppliers');
export const fetchProducts = (seasonId: number) => getJson<Product[]>(`/api/products?seasonId=${seasonId}`);
export const fetchInventory = (seasonId: number) => getJson<InventoryRow[]>(`/api/inventory?seasonId=${seasonId}`);
