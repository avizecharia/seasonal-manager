import { getProductBuyers } from '../Dal/Product.dal';
import { CreateProductInput, UpdateProductInput } from '@seasonal-manager/shared-types';
import { getProducts, patchProduct, postProduct } from '../Dal/Product.dal';

export const fetchProducts = (seasonId: number, supplierId?: number) => getProducts(seasonId, supplierId);

export const createProduct = (input: CreateProductInput) => postProduct(input);

export const updateProduct = (id: number, input: UpdateProductInput) => patchProduct(id, input);

export const fetchProductBuyers = (id: number, seasonId: number) => getProductBuyers(id, seasonId);

