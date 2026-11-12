import { getProductBuyers } from '../Dal/Product.dal';
import { CreateProductInput, Moisture } from '@seasonal-manager/shared-types';
import { getProducts, patchProduct, postProduct } from '../Dal/Product.dal';

export const fetchProducts = (seasonId: number, supplierId?: number) => getProducts(seasonId, supplierId);

export const createProduct = (input: CreateProductInput) => postProduct(input);

export const setProductMoisture = (id: number, moisture: Moisture) => patchProduct(id, { moisture });

export const fetchProductBuyers = (id: number, seasonId: number) => getProductBuyers(id, seasonId);
