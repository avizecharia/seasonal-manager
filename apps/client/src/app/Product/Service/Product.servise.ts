import { getProductBuyers } from '../Dal/Product.dal';
import { CreateProductInput } from '@seasonal-manager/shared-types';
import { getProducts, patchProduct, postProduct } from '../Dal/Product.dal';

export const fetchProducts = (seasonId: number, supplierId?: number) => getProducts(seasonId, supplierId);

export const createProduct = (input: CreateProductInput) => postProduct(input);

export const setProductCarryOver = (id: number, carryOver: boolean) => patchProduct(id, { carryOver });

export const fetchProductBuyers = (id: number, seasonId: number) => getProductBuyers(id, seasonId);
